import { computed, ref, shallowRef } from 'vue'
import { defineStore } from 'pinia'
import {
  InvalidPDFException,
  MissingPDFException,
  PasswordResponses,
  getDocument,
  type PDFDocumentLoadingTask,
  type PDFDocumentProxy
} from 'pdfjs-dist'
import { defaultZoomPreset, normalizeZoomPreset, stepZoomPreset } from '@shared/zoom'
import { buildViewerError, parseViewerIpcError } from '@shared/viewerErrors'
import type {
  DocumentLoadState,
  OutlineNode,
  PdfReadingMemory,
  PdfReadingMemorySnapshot,
  PdfViewStateSnapshot,
  RecentPdfFile,
  ViewerErrorState,
  ZoomPreset
} from '@shared/types'
import { documentAdapter } from '@renderer/adapters/documentAdapter'
import { resolvePdfOutline } from '@renderer/pdf/outline'
import { ensurePdfJsConfigured } from '@renderer/pdf/runtime'

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max)

const formatFileSize = (sizeInBytes: number) => {
  if (sizeInBytes >= 1024 * 1024) {
    return `${(sizeInBytes / (1024 * 1024)).toFixed(1)} MB`
  }

  if (sizeInBytes >= 1024) {
    return `${Math.round(sizeInBytes / 1024)} KB`
  }

  return `${sizeInBytes} B`
}

const getFileNameFromPath = (filePath: string) => {
  const segments = filePath.split(/[/\\]/)
  return segments[segments.length - 1] ?? filePath
}

const getTitleFromFileName = (fileName: string) => fileName.replace(/\.pdf$/i, '')

const isPasswordError = (error: unknown) =>
  typeof error === 'object' && error !== null && 'name' in error && (error as { name?: string }).name === 'PasswordException'

const mapViewerError = (error: unknown) => {
  const ipcError = parseViewerIpcError(error)

  if (ipcError.code) {
    return buildViewerError(ipcError.code, ipcError.message)
  }

  if (error instanceof MissingPDFException) {
    return buildViewerError('invalid-path', error.message)
  }

  if (error instanceof InvalidPDFException) {
    return buildViewerError('corrupted', error.message)
  }

  if (isPasswordError(error)) {
    return buildViewerError('password')
  }

  return buildViewerError('load-failed', error instanceof Error ? error.message : undefined)
}

const normalizeReadingSnapshot = (
  snapshot: PdfReadingMemorySnapshot,
  totalPages: number,
  fallbackZoomPreset: ZoomPreset
): PdfReadingMemorySnapshot => ({
  page: clamp(Math.round(snapshot.page || 1), 1, Math.max(totalPages, 1)),
  scrollTop: Math.max(0, Math.round(snapshot.scrollTop || 0)),
  scrollLeft: Math.max(0, Math.round(snapshot.scrollLeft || 0)),
  zoomPreset: normalizeZoomPreset(snapshot.zoomPreset, fallbackZoomPreset),
  scrollMode: Number.isFinite(snapshot.scrollMode) ? snapshot.scrollMode : 0,
  spreadMode: Number.isFinite(snapshot.spreadMode) ? snapshot.spreadMode : 0
})

export interface NavigationRequest {
  id: number
  page: number
}

export interface PdfDocumentSession {
  key: string
  title: string
  fileName: string
  path: string | null
  sizeLabel: string
  totalPages: number
  outline: OutlineNode[]
  pageLabels: string[] | null
}

type DocumentSource =
  | {
      kind: 'path'
      path: string
      name?: string
    }
  | {
      kind: 'buffer'
      data: ArrayBuffer
      name: string
      path?: string | null
    }

export const useViewerStore = defineStore('viewer', () => {
  const currentDocument = ref<PdfDocumentSession | null>(null)
  const recentFiles = ref<RecentPdfFile[]>([])
  const readingMemory = ref<PdfReadingMemory | null>(null)
  const pdfDocument = shallowRef<PDFDocumentProxy | null>(null)
  const currentPage = ref(1)
  const zoomPreset = ref<ZoomPreset>(defaultZoomPreset)
  const loadState = ref<DocumentLoadState>('idle')
  const feedback = ref<ViewerErrorState | null>(null)
  const statusMessage = ref('等待打开 PDF 文档')
  const isReady = ref(false)
  const isDraggingFile = ref(false)
  const navigationRequest = ref<NavigationRequest | null>(null)
  const platform = documentAdapter.platform

  const modifierKey = computed(() => (platform === 'darwin' ? 'Cmd' : 'Ctrl'))
  const totalPages = computed(() => currentDocument.value?.totalPages ?? 0)

  let openSequence = 0
  let navigationSequence = 0
  let activeLoadingTask: PDFDocumentLoadingTask | null = null

  const resetViewerState = () => {
    currentPage.value = 1
    navigationRequest.value = null
    zoomPreset.value = defaultZoomPreset
    readingMemory.value = null
  }

  const destroyLoadingTask = async () => {
    if (!activeLoadingTask) {
      return
    }

    const task = activeLoadingTask
    activeLoadingTask = null

    try {
      await task.destroy()
    } catch {
      // Ignore task teardown failures when switching documents quickly.
    }
  }

  const destroyPdfDocument = async (document: PDFDocumentProxy | null) => {
    if (!document) {
      return
    }

    try {
      await document.destroy()
    } catch {
      // Ignore cleanup failures when replacing the active PDF document.
    }
  }

  const refreshRecentFiles = async () => {
    recentFiles.value = await documentAdapter.getRecentFiles()
    return recentFiles.value
  }

  const syncRecentFilesSilently = async () => {
    try {
      await refreshRecentFiles()
    } catch {
      // Ignore recent-files sync failures so the reader stays usable.
    }
  }

  const commitRecentFile = async (path: string, name: string) => {
    try {
      recentFiles.value = await documentAdapter.rememberRecentFile({ path, name })
    } catch {
      await syncRecentFilesSilently()
    }
  }

  const loadReadingMemory = async (path: string) => {
    try {
      readingMemory.value = await documentAdapter.getReadingMemory(path)
    } catch {
      readingMemory.value = null
    }

    return readingMemory.value
  }

  const persistReadingMemory = async (snapshot: PdfViewStateSnapshot) => {
    const targetPath = snapshot.path

    if (!targetPath) {
      return
    }

    const totalPagesForPath = currentDocument.value?.path === targetPath ? (currentDocument.value?.totalPages ?? snapshot.page) : snapshot.page
    const normalizedSnapshot = normalizeReadingSnapshot(snapshot, totalPagesForPath, zoomPreset.value)
    const nextMemory: PdfReadingMemory = {
      path: targetPath,
      updatedAt: Date.now(),
      ...normalizedSnapshot
    }
    const shouldReflectInCurrentSession = currentDocument.value?.path === targetPath

    if (shouldReflectInCurrentSession) {
      readingMemory.value = nextMemory
    }

    try {
      const persistedMemory = (await documentAdapter.rememberReadingMemory(nextMemory)) ?? nextMemory

      if (shouldReflectInCurrentSession) {
        readingMemory.value = persistedMemory
      }
    } catch {
      // Ignore persistence failures so scrolling and paging stay responsive.
    }
  }

  const beginLoad = (fileName: string) => {
    feedback.value = null
    loadState.value = 'loading'
    statusMessage.value = `正在打开 ${fileName}...`
  }

  const finishWithError = (error: ViewerErrorState) => {
    feedback.value = error
    loadState.value = currentDocument.value ? 'ready' : 'error'
    statusMessage.value = error.message
  }

  const requestPage = (page: number) => {
    if (!currentDocument.value) {
      return
    }

    const nextPage = clamp(page, 1, currentDocument.value.totalPages)
    navigationRequest.value = {
      id: ++navigationSequence,
      page: nextPage
    }
    statusMessage.value = `准备跳转到第 ${nextPage} 页`
  }

  const loadPdfDocument = async (data: ArrayBuffer) => {
    ensurePdfJsConfigured()

    let passwordError: Error | null = null
    const loadingTask = getDocument({
      data: new Uint8Array(data),
      useSystemFonts: true,
      isEvalSupported: true,
      enableXfa: false,
      stopAtErrors: false
    })

    loadingTask.onPassword = (_updatePassword: (password: string) => void, reason: number) => {
      const message =
        reason === PasswordResponses.NEED_PASSWORD
          ? '该 PDF 需要密码后才能打开。'
          : '输入的 PDF 密码不正确。'
      passwordError = new Error(message)
      passwordError.name = 'PasswordException'
      void loadingTask.destroy()
    }

    activeLoadingTask = loadingTask

    try {
      return await loadingTask.promise
    } catch (error) {
      if (passwordError) {
        throw passwordError
      }

      throw error
    } finally {
      if (activeLoadingTask === loadingTask) {
        activeLoadingTask = null
      }
    }
  }

  const openDocument = async (source: DocumentSource) => {
    const requestId = ++openSequence
    const fileName = source.kind === 'path' ? source.name ?? getFileNameFromPath(source.path) : source.name

    beginLoad(fileName)
    await destroyLoadingTask()

    const previousPdfDocument = pdfDocument.value
    const path = source.kind === 'path' ? source.path : source.path ?? null
    let restoredReadingMemory: PdfReadingMemory | null = null

    try {
      if (path) {
        restoredReadingMemory = await loadReadingMemory(path)
      }

      const data = source.kind === 'path' ? await documentAdapter.readPdfFile(source.path) : source.data
      const pdf = await loadPdfDocument(data)

      if (requestId !== openSequence) {
        await destroyPdfDocument(pdf)
        return false
      }

      const [outline, pageLabels, metadata] = await Promise.all([
        resolvePdfOutline(pdf).catch(() => []),
        pdf.getPageLabels().catch(() => null),
        pdf.getMetadata().catch(() => null)
      ])

      const metadataInfo = metadata && 'info' in metadata ? (metadata.info as { Title?: unknown }) : null
      const metadataTitle = typeof metadataInfo?.Title === 'string' ? metadataInfo.Title.trim() : ''

      pdfDocument.value = pdf
      currentDocument.value = {
        key: `${path ?? fileName}-${Date.now()}-${requestId}`,
        title: metadataTitle || getTitleFromFileName(fileName),
        fileName,
        path,
        sizeLabel: formatFileSize(data.byteLength),
        totalPages: pdf.numPages,
        outline,
        pageLabels
      }
      resetViewerState()
      loadState.value = 'ready'

      if (restoredReadingMemory) {
        const normalizedMemory = normalizeReadingSnapshot(restoredReadingMemory, pdf.numPages, defaultZoomPreset)
        readingMemory.value = {
          path: restoredReadingMemory.path,
          updatedAt: restoredReadingMemory.updatedAt,
          ...normalizedMemory
        }
        zoomPreset.value = normalizedMemory.zoomPreset
        statusMessage.value = `已恢复 ${fileName} 的上次阅读位置`
        requestPage(normalizedMemory.page)
      } else {
        statusMessage.value = `已打开 ${fileName}`
        requestPage(1)
      }

      if (path) {
        await commitRecentFile(path, fileName)
      }

      await destroyPdfDocument(previousPdfDocument)
      return true
    } catch (error) {
      if (requestId !== openSequence) {
        return false
      }

      const nextError = mapViewerError(error)
      finishWithError(nextError)

      if (path && nextError.code === 'invalid-path') {
        void syncRecentFilesSilently()
      }

      return false
    }
  }

  const initialize = async () => {
    if (isReady.value) {
      return
    }

    isReady.value = true
    documentAdapter.onOpenPath((path) => {
      void openDocument({ kind: 'path', path })
    })
    documentAdapter.onRecentFilesChanged((files) => {
      recentFiles.value = files
    })

    await syncRecentFilesSilently()

    try {
      const pendingOpenPath = await documentAdapter.getPendingOpenPath()

      if (pendingOpenPath) {
        void openDocument({ kind: 'path', path: pendingOpenPath })
      }
    } catch (error) {
      finishWithError(mapViewerError(error))
    }
  }

  const pickAndOpenFile = async () => {
    try {
      const fileHandle = await documentAdapter.pickPdfFile()

      if (!fileHandle) {
        return false
      }

      return openDocument({ kind: 'path', path: fileHandle.path, name: fileHandle.name })
    } catch (error) {
      finishWithError(mapViewerError(error))
      return false
    }
  }

  const openDocumentFromPath = async (path: string) => openDocument({ kind: 'path', path })

  const openRecentFile = async (path: string) => {
    const opened = await openDocument({ kind: 'path', path })

    if (!opened) {
      await syncRecentFilesSilently()
    }

    return opened
  }

  const openDroppedFile = async (file: File) => {
    if (!file.name.toLowerCase().endsWith('.pdf')) {
      finishWithError(buildViewerError('unsupported-file'))
      return false
    }

    try {
      const droppedFile = file as File & { path?: string }
      const data = await file.arrayBuffer()

      return openDocument({
        kind: 'buffer',
        data,
        name: file.name,
        path: droppedFile.path ?? null
      })
    } catch (error) {
      finishWithError(mapViewerError(error))
      return false
    }
  }

  const syncCurrentPage = (page: number) => {
    if (!currentDocument.value) {
      return
    }

    currentPage.value = clamp(page, 1, currentDocument.value.totalPages)
  }

  const handleReadingMemoryChange = (snapshot: PdfViewStateSnapshot) => {
    if (currentDocument.value?.key === snapshot.documentKey) {
      const normalizedZoomPreset = normalizeZoomPreset(snapshot.zoomPreset, zoomPreset.value)

      if (zoomPreset.value !== normalizedZoomPreset) {
        zoomPreset.value = normalizedZoomPreset
      }
    }

    void persistReadingMemory(snapshot)
  }

  const nextPage = () => requestPage(currentPage.value + 1)
  const previousPage = () => requestPage(currentPage.value - 1)
  const firstPage = () => requestPage(1)
  const lastPage = () => requestPage(totalPages.value)
  const goToPage = (page: number) => requestPage(page)

  const setZoomPreset = (preset: ZoomPreset) => {
    const normalizedPreset = normalizeZoomPreset(preset, zoomPreset.value)

    if (zoomPreset.value === normalizedPreset) {
      return
    }

    zoomPreset.value = normalizedPreset
    statusMessage.value = `缩放已切换为 ${normalizedPreset}`
  }

  const stepZoom = (direction: -1 | 1) => {
    setZoomPreset(stepZoomPreset(zoomPreset.value, direction))
  }

  const setDragActive = (active: boolean) => {
    isDraggingFile.value = active
  }

  const dismissFeedback = () => {
    feedback.value = null

    if (loadState.value === 'error') {
      loadState.value = currentDocument.value ? 'ready' : 'idle'
      statusMessage.value = currentDocument.value
        ? `已打开 ${currentDocument.value.fileName}`
        : '等待打开 PDF 文档'
    }
  }

  return {
    currentDocument,
    recentFiles,
    readingMemory,
    pdfDocument,
    currentPage,
    totalPages,
    zoomPreset,
    loadState,
    feedback,
    statusMessage,
    isDraggingFile,
    navigationRequest,
    platform,
    modifierKey,
    initialize,
    refreshRecentFiles,
    pickAndOpenFile,
    openDocumentFromPath,
    openRecentFile,
    openDroppedFile,
    syncCurrentPage,
    handleReadingMemoryChange,
    goToPage,
    nextPage,
    previousPage,
    firstPage,
    lastPage,
    setZoomPreset,
    stepZoom,
    setDragActive,
    dismissFeedback
  }
})