import type { PdfFileHandle, PdfReadingMemory, PdfViewerApi, RecentPdfFile, ThemePreference, ThemeState } from '@shared/types'

const missingBridgeError = () =>
  new Error('preload bridge `window.pdfViewer` 未注入，通常表示 Electron preload 没有成功加载。')

const resolveFallbackThemeState = (preference: ThemePreference): ThemeState => {
  const prefersDark =
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-color-scheme: dark)').matches
      : false

  return {
    preference,
    activeTheme: preference === 'dark' || (preference === 'system' && prefersDark) ? 'dark' : 'light'
  }
}

const createFallbackApi = (): PdfViewerApi => ({
  platform: 'win32',
  pickPdfFile: async () => {
    throw missingBridgeError()
  },
  readPdfFile: async () => {
    throw missingBridgeError()
  },
  getPendingOpenPath: async () => null,
  getRecentFiles: async () => [],
  rememberRecentFile: async () => {
    throw missingBridgeError()
  },
  getReadingMemory: async () => null,
  rememberReadingMemory: async () => {
    throw missingBridgeError()
  },
  getThemeState: async () => resolveFallbackThemeState('system'),
  setThemePreference: async (preference) => resolveFallbackThemeState(preference),
  onOpenPath: () => () => undefined,
  onRecentFilesChanged: () => () => undefined,
  onThemeChanged: () => () => undefined,
  windowControls: {
    minimize: async () => {
      throw missingBridgeError()
    },
    maximize: async () => {
      throw missingBridgeError()
    },
    close: async () => {
      throw missingBridgeError()
    },
    getState: async () => ({ isMaximized: false }),
    onStateChange: () => () => undefined
  }
})

const bridge = window.pdfViewer ?? createFallbackApi()

export interface DocumentAdapter {
  readonly platform: PdfViewerApi['platform']
  pickPdfFile: () => Promise<PdfFileHandle | null>
  readPdfFile: (path: string) => Promise<ArrayBuffer>
  getPendingOpenPath: () => Promise<string | null>
  getRecentFiles: () => Promise<RecentPdfFile[]>
  rememberRecentFile: (file: PdfFileHandle) => Promise<RecentPdfFile[]>
  getReadingMemory: (path: string) => Promise<PdfReadingMemory | null>
  rememberReadingMemory: (memory: PdfReadingMemory) => Promise<PdfReadingMemory | null>
  getThemeState: () => Promise<ThemeState>
  setThemePreference: (preference: ThemePreference) => Promise<ThemeState>
  onOpenPath: (listener: (path: string) => void) => () => void
  onRecentFilesChanged: (listener: (files: RecentPdfFile[]) => void) => () => void
  onThemeChanged: (listener: (state: ThemeState) => void) => () => void
}

class ElectronDocumentAdapter implements DocumentAdapter {
  readonly platform = bridge.platform

  pickPdfFile() {
    return bridge.pickPdfFile()
  }

  readPdfFile(path: string) {
    return bridge.readPdfFile(path)
  }

  getPendingOpenPath() {
    return bridge.getPendingOpenPath()
  }

  getRecentFiles() {
    return bridge.getRecentFiles()
  }

  rememberRecentFile(file: PdfFileHandle) {
    return bridge.rememberRecentFile(file)
  }

  getReadingMemory(path: string) {
    return bridge.getReadingMemory(path)
  }

  rememberReadingMemory(memory: PdfReadingMemory) {
    return bridge.rememberReadingMemory(memory)
  }

  getThemeState() {
    return bridge.getThemeState()
  }

  setThemePreference(preference: ThemePreference) {
    return bridge.setThemePreference(preference)
  }

  onOpenPath(listener: (path: string) => void) {
    return bridge.onOpenPath(listener)
  }

  onRecentFilesChanged(listener: (files: RecentPdfFile[]) => void) {
    return bridge.onRecentFilesChanged(listener)
  }

  onThemeChanged(listener: (state: ThemeState) => void) {
    return bridge.onThemeChanged(listener)
  }
}

export const documentAdapter: DocumentAdapter = new ElectronDocumentAdapter()