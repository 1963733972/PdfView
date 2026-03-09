export type DocumentLoadState = 'idle' | 'loading' | 'ready' | 'error'

export type RuntimePlatform = 'darwin' | 'win32' | 'linux'

export type ZoomModePreset = 'fit-page' | 'fit-width' | 'actual'
export type ZoomPreset = ZoomModePreset | `${number}%`

export type ThemePreference = 'system' | 'light' | 'dark'

export type EffectiveTheme = 'light' | 'dark'

export type FileOpenErrorCode =
  | 'unsupported-file'
  | 'invalid-path'
  | 'password'
  | 'corrupted'
  | 'load-failed'

export interface PdfFileHandle {
  path: string
  name: string
}

export interface RecentPdfFile {
  path: string
  name: string
  openedAt: number
}

export interface PdfReadingMemorySnapshot {
  page: number
  scrollTop: number
  scrollLeft: number
  zoomPreset: ZoomPreset
  scrollMode: number
  spreadMode: number
}

export interface PdfReadingMemory extends PdfReadingMemorySnapshot {
  path: string
  updatedAt: number
}

export interface PdfViewStateSnapshot extends PdfReadingMemorySnapshot {
  documentKey: string
  path: string | null
}

export interface OutlineNode {
  id: string
  title: string
  page: number | null
  disabled?: boolean
  children?: OutlineNode[]
}

export interface ViewerErrorState {
  code: FileOpenErrorCode
  title: string
  message: string
  tone: 'critical' | 'warning'
}

export interface WindowState {
  isMaximized: boolean
}

export interface ThemeState {
  preference: ThemePreference
  activeTheme: EffectiveTheme
}

export interface PdfViewerApi {
  platform: RuntimePlatform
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
  windowControls: {
    minimize: () => Promise<void>
    maximize: () => Promise<void>
    close: () => Promise<void>
    getState: () => Promise<WindowState>
    onStateChange: (listener: (state: WindowState) => void) => () => void
  }
}