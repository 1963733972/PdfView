<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import type { PdfReadingMemory, PdfViewStateSnapshot, ZoomPreset } from '@shared/types'
import { getScaleValue, wheelZoomStep, zoomPresetFromScale } from '@shared/zoom'
import { useAppearanceStore } from '@renderer/stores/appearance'
import { ensurePdfJsConfigured } from '@renderer/pdf/runtime'
import type { NavigationRequest, PdfDocumentSession } from '@renderer/stores/viewer'

const props = defineProps<{
  document: PdfDocumentSession
  pdfDocument: PDFDocumentProxy
  currentPage: number
  zoomPreset: ZoomPreset
  navigationRequest: NavigationRequest | null
  readingMemory: PdfReadingMemory | null
}>()

const emit = defineEmits<{
  'page-change': [page: number]
  'view-state-change': [state: PdfViewStateSnapshot]
}>()

const appearanceStore = useAppearanceStore()
const containerRef = ref<HTMLDivElement | null>(null)
const viewerRef = ref<HTMLDivElement | null>(null)
const pdfViewer = shallowRef<any>(null)
const linkService = shallowRef<any>(null)
const renderError = ref<string | null>(null)
const debugMessage = ref('等待初始化 Pdf.js')

type PdfPageColors = {
  background: string
  foreground: string
}

type PanDragState = {
  pointerId: number
  startX: number
  startY: number
  startScrollTop: number
  startScrollLeft: number
  moved: boolean
}

let resizeObserver: ResizeObserver | null = null
let pagesInitialized = false
let lastHandledNavigationId = 0
let initializedViewerKey: string | null = null
let viewerInitializationPromise: Promise<void> | null = null
let pendingRestoreState: PdfReadingMemory | null = null
let restoreTimeoutId: number | null = null
let saveViewStateTimeoutId: number | null = null
let lastViewStateSignature = ''
let activeDocumentKey = ''
let activeDocumentPath: string | null = null
let activeZoomPreset: ZoomPreset = props.zoomPreset
let panDragState: PanDragState | null = null
let suppressNextClick = false
const isPanning = ref(false)
const panDragThreshold = 4

const setDebugMessage = (message: string) => {
  debugMessage.value = message
}

const setRenderError = (phase: string, error: unknown) => {
  const message = error instanceof Error ? error.message : String(error)
  renderError.value = `${phase}：${message}`
  setDebugMessage(`失败于 ${phase}`)
  console.error(`[PageStage] ${phase}`, error)
}

const clearRenderError = () => {
  renderError.value = null
}

const clearRestoreTimeout = () => {
  if (restoreTimeoutId !== null) {
    window.clearTimeout(restoreTimeoutId)
    restoreTimeoutId = null
  }
}

const clearSaveViewStateTimeout = () => {
  if (saveViewStateTimeoutId !== null) {
    window.clearTimeout(saveViewStateTimeoutId)
    saveViewStateTimeoutId = null
  }
}

const readCssVariable = (name: string, fallback: string) => {
  if (typeof window === 'undefined') {
    return fallback
  }

  const value = window.getComputedStyle(document.documentElement).getPropertyValue(name).trim()
  return value || fallback
}

const resolvePageColors = (): PdfPageColors | null => {
  if (appearanceStore.activeTheme !== 'dark') {
    return null
  }

  return {
    background: readCssVariable('--pdf-page-bg', '#1a2330'),
    foreground: readCssVariable('--pdf-page-fg', '#edf4ff')
  }
}

const refreshRendering = () => {
  if (!pdfViewer.value) {
    return
  }

  requestAnimationFrame(() => {
    try {
      pdfViewer.value.update()
      pdfViewer.value.forceRendering()
    } catch (error) {
      setRenderError('刷新页面渲染', error)
    }
  })
}

const applyPageTheme = () => {
  if (!pdfViewer.value || !viewerRef.value) {
    return
  }

  try {
    const pageColors = resolvePageColors()
    const container = containerRef.value
    const preservedScrollTop = container?.scrollTop ?? 0
    const preservedScrollLeft = container?.scrollLeft ?? 0

    pdfViewer.value.pageColors = pageColors

    if (pageColors?.background) {
      viewerRef.value.style.setProperty('--page-bg-color', pageColors.background)
    } else {
      viewerRef.value.style.removeProperty('--page-bg-color')
    }

    const pageViews = Array.isArray(pdfViewer.value._pages) ? pdfViewer.value._pages : []

    for (const pageView of pageViews) {
      pageView.pageColors = pageColors
    }

    if (pageViews.length) {
      pdfViewer.value.refresh(false, {
        scale: pdfViewer.value.currentScale || 1
      })
    }

    requestAnimationFrame(() => {
      const activeContainer = containerRef.value

      if (activeContainer) {
        activeContainer.scrollTop = preservedScrollTop
        activeContainer.scrollLeft = preservedScrollLeft
      }

      refreshRendering()
    })
  } catch (error) {
    setRenderError('更新页面主题', error)
  }
}

const collectViewState = (): PdfViewStateSnapshot | null => {
  if (!containerRef.value || !pdfViewer.value || !activeDocumentKey) {
    return null
  }

  return {
    documentKey: activeDocumentKey,
    path: activeDocumentPath,
    page: pdfViewer.value.currentPageNumber ?? props.currentPage,
    scrollTop: Math.round(containerRef.value.scrollTop),
    scrollLeft: Math.round(containerRef.value.scrollLeft),
    zoomPreset: activeZoomPreset,
    scrollMode: typeof pdfViewer.value.scrollMode === 'number' ? pdfViewer.value.scrollMode : 0,
    spreadMode: typeof pdfViewer.value.spreadMode === 'number' ? pdfViewer.value.spreadMode : 0
  }
}

const emitViewState = () => {
  const snapshot = collectViewState()

  if (!snapshot) {
    return
  }

  const signature = JSON.stringify(snapshot)

  if (signature === lastViewStateSignature) {
    return
  }

  lastViewStateSignature = signature
  emit('view-state-change', snapshot)
}

const scheduleViewStateEmit = (delay = 220) => {
  clearSaveViewStateTimeout()
  saveViewStateTimeoutId = window.setTimeout(() => {
    emitViewState()
  }, delay)
}

const applyDisplayMode = (state: PdfReadingMemory | null) => {
  if (!state || !pdfViewer.value) {
    return
  }

  try {
    if (typeof pdfViewer.value.scrollMode === 'number' && pdfViewer.value.scrollMode !== state.scrollMode) {
      pdfViewer.value.scrollMode = state.scrollMode
    }
  } catch {
    // Ignore unsupported scroll mode changes in the embedded viewer.
  }

  try {
    if (typeof pdfViewer.value.spreadMode === 'number' && pdfViewer.value.spreadMode !== state.spreadMode) {
      pdfViewer.value.spreadMode = state.spreadMode
    }
  } catch {
    // Ignore unsupported spread mode changes in the embedded viewer.
  }
}

const restoreReadingPosition = () => {
  clearRestoreTimeout()

  if (!pendingRestoreState) {
    return
  }

  restoreTimeoutId = window.setTimeout(() => {
    const container = containerRef.value
    const state = pendingRestoreState

    if (!container || !state) {
      return
    }

    requestAnimationFrame(() => {
      const activeContainer = containerRef.value

      if (!activeContainer) {
        return
      }

      activeContainer.scrollLeft = state.scrollLeft
      activeContainer.scrollTop = state.scrollTop
      pendingRestoreState = null
      refreshRendering()
      scheduleViewStateEmit(80)
    })
  }, 140)
}

const applyScale = () => {
  if (!pdfViewer.value) {
    return
  }

  try {
    activeZoomPreset = props.zoomPreset
    pdfViewer.value.currentScaleValue = getScaleValue(props.zoomPreset)
    setDebugMessage(`缩放模式：${activeZoomPreset}`)
    refreshRendering()
  } catch (error) {
    setRenderError('更新缩放', error)
  }
}

const handleZoomWheel = (event: WheelEvent) => {
  if (!pdfViewer.value || !pagesInitialized || event.deltaY === 0) {
    return
  }

  if (!event.ctrlKey && !event.metaKey) {
    return
  }

  event.preventDefault()
  event.stopPropagation()

  const steps = Math.max(1, Math.round(Math.abs(event.deltaY) / 100))
  const origin: [number, number] = [event.clientX, event.clientY]

  try {
    if (event.deltaY < 0) {
      pdfViewer.value.increaseScale({ steps, origin })
    } else {
      pdfViewer.value.decreaseScale({ steps, origin })
    }

    setDebugMessage(`滚轮缩放 ${event.deltaY < 0 ? '+' : '-'}${steps * wheelZoomStep}%`)
    scheduleViewStateEmit(60)
  } catch (error) {
    setRenderError('执行滚轮缩放', error)
  }
}

const isInteractiveTarget = (target: EventTarget | null) => {
  if (!(target instanceof Element)) {
    return false
  }

  return Boolean(
    target.closest(
      'a, button, input, textarea, select, option, label, summary, details, [role="button"], [contenteditable="true"]'
    )
  )
}

const applyPanDragStyles = () => {
  document.documentElement.style.cursor = 'grabbing'
  document.documentElement.style.userSelect = 'none'
}

const clearPanDragStyles = () => {
  document.documentElement.style.removeProperty('cursor')
  document.documentElement.style.removeProperty('user-select')
}

const detachPanDragListeners = () => {
  window.removeEventListener('pointermove', handlePointerMove)
  window.removeEventListener('pointerup', handlePointerUp)
  window.removeEventListener('pointercancel', handlePointerCancel)
  window.removeEventListener('blur', handlePointerCancel)
}

const stopPanDrag = (pointerId?: number) => {
  if (!panDragState || (typeof pointerId === 'number' && panDragState.pointerId !== pointerId)) {
    return
  }

  const dragged = panDragState.moved

  panDragState = null
  detachPanDragListeners()
  clearPanDragStyles()

  if (isPanning.value) {
    isPanning.value = false
  }

  if (dragged) {
    suppressNextClick = true
    window.setTimeout(() => {
      suppressNextClick = false
    }, 0)
    scheduleViewStateEmit(80)
  }
}

function handlePointerMove(event: PointerEvent) {
  const container = containerRef.value

  if (!container || !panDragState || event.pointerId !== panDragState.pointerId) {
    return
  }

  const deltaX = event.clientX - panDragState.startX
  const deltaY = event.clientY - panDragState.startY

  if (!panDragState.moved) {
    if (Math.hypot(deltaX, deltaY) < panDragThreshold) {
      return
    }

    panDragState.moved = true
    isPanning.value = true
    applyPanDragStyles()
  }

  event.preventDefault()
  container.scrollLeft = panDragState.startScrollLeft - deltaX
  container.scrollTop = panDragState.startScrollTop - deltaY
}

function handlePointerUp(event: PointerEvent) {
  stopPanDrag(event.pointerId)
}

function handlePointerCancel(event?: PointerEvent | Event) {
  const pointerId = event instanceof PointerEvent ? event.pointerId : undefined
  stopPanDrag(pointerId)
}

const handlePointerDown = (event: PointerEvent) => {
  const container = containerRef.value

  if (
    !container ||
    !pagesInitialized ||
    event.pointerType === 'touch' ||
    event.button !== 0 ||
    event.ctrlKey ||
    event.metaKey ||
    isInteractiveTarget(event.target)
  ) {
    return
  }

  panDragState = {
    pointerId: event.pointerId,
    startX: event.clientX,
    startY: event.clientY,
    startScrollTop: container.scrollTop,
    startScrollLeft: container.scrollLeft,
    moved: false
  }

  suppressNextClick = false
  detachPanDragListeners()
  window.addEventListener('pointermove', handlePointerMove, { passive: false })
  window.addEventListener('pointerup', handlePointerUp, { passive: true })
  window.addEventListener('pointercancel', handlePointerCancel, { passive: true })
  window.addEventListener('blur', handlePointerCancel, { passive: true })
}

const handleClickCapture = (event: MouseEvent) => {
  if (!suppressNextClick) {
    return
  }

  event.preventDefault()
  event.stopPropagation()
  suppressNextClick = false
}

const navigateToPage = (request: NavigationRequest | null) => {
  if (!request || !linkService.value || !pagesInitialized) {
    return
  }

  if (request.id === lastHandledNavigationId) {
    return
  }

  try {
    lastHandledNavigationId = request.id
    linkService.value.goToPage(request.page)
    setDebugMessage(`跳转到第 ${request.page} 页`)
    refreshRendering()
    restoreReadingPosition()
  } catch (error) {
    setRenderError('执行页码跳转', error)
  }
}

const handleContainerScroll = () => {
  scheduleViewStateEmit()
}

const attachDocument = () => {
  if (!pdfViewer.value || !linkService.value || initializedViewerKey === props.document.key) {
    return
  }

  try {
    emitViewState()
    clearSaveViewStateTimeout()
    pagesInitialized = false
    lastHandledNavigationId = 0
    lastViewStateSignature = ''
    pendingRestoreState = props.readingMemory
    initializedViewerKey = props.document.key
    activeDocumentKey = props.document.key
    activeDocumentPath = props.document.path
    activeZoomPreset = props.zoomPreset
    clearRenderError()
    clearRestoreTimeout()
    setDebugMessage(`绑定文档：${props.document.fileName}`)
    viewerRef.value!.innerHTML = ''
    linkService.value.setDocument(props.pdfDocument, null)
    pdfViewer.value.setDocument(props.pdfDocument)
    applyPageTheme()
    refreshRendering()
  } catch (error) {
    setRenderError('附加 Pdf.js 文档', error)
  }
}

const initializeViewer = async () => {
  if (pdfViewer.value) {
    return
  }

  if (viewerInitializationPromise) {
    await viewerInitializationPromise
    return
  }

  viewerInitializationPromise = (async () => {
    await nextTick()

    if (!containerRef.value || !viewerRef.value) {
      setDebugMessage('等待页面容器挂载')
      return
    }

    clearRenderError()
    setDebugMessage('加载 Pdf.js viewer 模块')
    ensurePdfJsConfigured()

    const { EventBus, PDFLinkService, PDFViewer } = await import('pdfjs-dist/web/pdf_viewer.mjs')
    const eventBus = new EventBus()
    const nextLinkService = new PDFLinkService({
      eventBus,
      ignoreDestinationZoom: true
    })

    setDebugMessage('创建 Pdf.js 阅读器实例')
    const nextPdfViewer = new PDFViewer({
      container: containerRef.value,
      viewer: viewerRef.value,
      eventBus,
      linkService: nextLinkService,
      removePageBorders: true,
      enableHWA: false,
      maxCanvasPixels: 4096 * 4096,
      pageColors: resolvePageColors() ?? undefined
    })

    nextLinkService.setViewer(nextPdfViewer)
    eventBus.on('pagechanging', (event: { pageNumber: number }) => {
      setDebugMessage(`当前页：${event.pageNumber}`)
      emit('page-change', event.pageNumber)
      scheduleViewStateEmit(120)
    })
    eventBus.on('scalechanging', (event: { scale: number; presetValue?: string | number }) => {
      activeZoomPreset = zoomPresetFromScale(event.scale, event.presetValue)
      setDebugMessage(`缩放：${activeZoomPreset}`)
      scheduleViewStateEmit(80)
    })
    eventBus.on('pagesinit', () => {
      pagesInitialized = true
      setDebugMessage(`页面结构已初始化，共 ${props.pdfDocument.numPages} 页`)
      applyPageTheme()
      applyDisplayMode(pendingRestoreState)
      applyScale()

      if (props.navigationRequest) {
        navigateToPage(props.navigationRequest)
      } else {
        nextLinkService.goToPage(props.currentPage)
        refreshRendering()
      }

      restoreReadingPosition()
    })
    eventBus.on('pagesloaded', (event: { pagesCount: number }) => {
      setDebugMessage(`已载入 ${event.pagesCount} 页`)
      applyPageTheme()
      refreshRendering()
      restoreReadingPosition()
      scheduleViewStateEmit(120)
    })
    eventBus.on('pagerendered', (event: { pageNumber: number }) => {
      setDebugMessage(`已渲染第 ${event.pageNumber} 页`)

      if (pendingRestoreState && event.pageNumber >= pendingRestoreState.page) {
        restoreReadingPosition()
      }
    })
    eventBus.on('scrollmodechanged', () => {
      scheduleViewStateEmit(120)
    })
    eventBus.on('spreadmodechanged', () => {
      scheduleViewStateEmit(120)
    })

    pdfViewer.value = nextPdfViewer
    linkService.value = nextLinkService
    containerRef.value.addEventListener('scroll', handleContainerScroll, { passive: true })
    containerRef.value.addEventListener('wheel', handleZoomWheel, { passive: false })
    containerRef.value.addEventListener('pointerdown', handlePointerDown)
    containerRef.value.addEventListener('click', handleClickCapture, true)
    resizeObserver = new ResizeObserver(() => {
      if (props.zoomPreset === 'fit-width' || props.zoomPreset === 'fit-page') {
        applyScale()
      } else {
        refreshRendering()
      }

      scheduleViewStateEmit(160)
    })
    resizeObserver.observe(containerRef.value)
    attachDocument()
  })()

  try {
    await viewerInitializationPromise
  } catch (error) {
    setRenderError('初始化 Pdf.js 阅读器', error)
  } finally {
    viewerInitializationPromise = null
  }
}

watch(
  () => props.document.key,
  async () => {
    await initializeViewer()
    attachDocument()
  },
  { immediate: true }
)

watch(
  () => props.zoomPreset,
  () => {
    if (pagesInitialized && props.zoomPreset !== activeZoomPreset) {
      applyScale()
      scheduleViewStateEmit(120)
    }
  }
)

watch(
  () => props.navigationRequest?.id,
  () => {
    navigateToPage(props.navigationRequest)
  }
)

watch(
  () => props.currentPage,
  (page) => {
    if (!pagesInitialized || !pdfViewer.value || props.navigationRequest) {
      return
    }

    try {
      if (pdfViewer.value.currentPageNumber !== page) {
        pdfViewer.value.currentPageNumber = page
        refreshRendering()
        scheduleViewStateEmit(120)
      }
    } catch (error) {
      setRenderError('同步当前页', error)
    }
  }
)

watch(
  () => appearanceStore.activeTheme,
  async () => {
    await nextTick()
    applyPageTheme()
  }
)

onMounted(() => {
  void initializeViewer()
})

onBeforeUnmount(() => {
  stopPanDrag()
  clearRestoreTimeout()
  clearSaveViewStateTimeout()
  resizeObserver?.disconnect()
  containerRef.value?.removeEventListener('scroll', handleContainerScroll)
  containerRef.value?.removeEventListener('wheel', handleZoomWheel)
  containerRef.value?.removeEventListener('pointerdown', handlePointerDown)
  containerRef.value?.removeEventListener('click', handleClickCapture, true)
})
</script>

<template>
  <div class="page-stage">
    <div
      ref="containerRef"
      :class="['page-stage__container', { 'page-stage__container--dragging': isPanning }]"
    >
      <div
        ref="viewerRef"
        class="page-stage__viewer pdfViewer"
      ></div>
    </div>

    <div
      v-if="renderError"
      class="page-stage__error"
    >
      <strong>Pdf.js 渲染失败</strong>
      <p>{{ renderError }}</p>
      <p class="page-stage__error-debug">当前阶段：{{ debugMessage }}</p>
      <span>按 F12 打开控制台查看完整错误栈。</span>
    </div>
  </div>
</template>

<style scoped>
.page-stage {
  position: relative;
  height: 100%;
}

.page-stage__container {
  position: absolute;
  inset: 0;
  overflow: auto;
  padding: 18px 22px 20px;
  cursor: grab;
  scrollbar-width: none;
  -ms-overflow-style: none;
}

.page-stage__container::-webkit-scrollbar {
  display: none;
  width: 0;
  height: 0;
}

.page-stage__container--dragging {
  cursor: grabbing;
}

.page-stage__viewer {
  min-height: 100%;
}

.page-stage__error {
  position: absolute;
  inset: 18px 22px 20px;
  z-index: 3;
  display: grid;
  align-content: center;
  gap: 10px;
  padding: 24px;
  border: 1px solid var(--border-danger);
  border-radius: 20px;
  text-align: center;
  color: var(--danger-text);
  background: var(--danger-bg);
  box-shadow: var(--shadow-lg);
  backdrop-filter: blur(8px);
}

.page-stage__error strong {
  font-size: 17px;
  font-weight: 620;
}

.page-stage__error p,
.page-stage__error span {
  margin: 0;
  font-size: 13px;
  line-height: 1.55;
}

.page-stage__error-debug {
  color: var(--danger-text);
  opacity: 0.82;
}

:deep(.pdfViewer) {
  --scale-factor: 1;
}

:deep(.pdfViewer .page) {
  margin: 0 auto 20px;
  border: 1px solid var(--page-border);
  border-radius: 18px;
  box-shadow: var(--page-shadow);
  overflow: hidden;
}

:deep(.pdfViewer .page:last-child) {
  margin-bottom: 0;
}

:deep(.pdfViewer .canvasWrapper) {
  overflow: hidden;
}

:deep(.pdfViewer .textLayer) {
  border-radius: 0 0 18px 18px;
}

:deep(.pdfViewer .annotationLayer) {
  border-radius: 0 0 18px 18px;
}
</style>
