import { contextBridge, ipcRenderer } from 'electron'
import type { PdfViewerApi, PdfReadingMemory, RecentPdfFile, ThemeState, WindowState } from '../shared/types.js'

const normalizedPlatform: PdfViewerApi['platform'] =
  process.platform === 'darwin' || process.platform === 'win32' ? process.platform : 'linux'

const toArrayBuffer = (value: Uint8Array | number[]) => {
  const bytes = value instanceof Uint8Array ? value : Uint8Array.from(value)
  const clone = Uint8Array.from(bytes)
  return clone.buffer as ArrayBuffer
}

const api: PdfViewerApi = {
  platform: normalizedPlatform,
  pickPdfFile: () => ipcRenderer.invoke('viewer:pick-file'),
  readPdfFile: async (path) => {
    const data = (await ipcRenderer.invoke('viewer:read-file', path)) as Uint8Array | number[]
    return toArrayBuffer(data)
  },
  getPendingOpenPath: () => ipcRenderer.invoke('viewer:get-pending-open-path'),
  getRecentFiles: () => ipcRenderer.invoke('viewer:get-recent-files'),
  rememberRecentFile: (file) => ipcRenderer.invoke('viewer:remember-recent-file', file),
  getReadingMemory: (path) => ipcRenderer.invoke('viewer:get-reading-memory', path),
  rememberReadingMemory: (memory) => ipcRenderer.invoke('viewer:remember-reading-memory', memory),
  getThemeState: () => ipcRenderer.invoke('viewer:get-theme-state'),
  setThemePreference: (preference) => ipcRenderer.invoke('viewer:set-theme-preference', preference),
  onOpenPath: (listener) => {
    const wrappedListener = (_event: Electron.IpcRendererEvent, path: string) => {
      listener(path)
    }

    ipcRenderer.on('viewer:open-path', wrappedListener)

    return () => {
      ipcRenderer.removeListener('viewer:open-path', wrappedListener)
    }
  },
  onRecentFilesChanged: (listener) => {
    const wrappedListener = (_event: Electron.IpcRendererEvent, files: RecentPdfFile[]) => {
      listener(files)
    }

    ipcRenderer.on('viewer:recent-files-changed', wrappedListener)

    return () => {
      ipcRenderer.removeListener('viewer:recent-files-changed', wrappedListener)
    }
  },
  onThemeChanged: (listener) => {
    const wrappedListener = (_event: Electron.IpcRendererEvent, state: ThemeState) => {
      listener(state)
    }

    ipcRenderer.on('viewer:theme-changed', wrappedListener)

    return () => {
      ipcRenderer.removeListener('viewer:theme-changed', wrappedListener)
    }
  },
  windowControls: {
    minimize: () => ipcRenderer.invoke('window:minimize'),
    maximize: () => ipcRenderer.invoke('window:maximize'),
    close: () => ipcRenderer.invoke('window:close'),
    getState: () => ipcRenderer.invoke('window:get-state'),
    onStateChange: (listener) => {
      const wrappedListener = (_event: Electron.IpcRendererEvent, state: WindowState) => {
        listener(state)
      }

      ipcRenderer.on('window:state-changed', wrappedListener)

      return () => {
        ipcRenderer.removeListener('window:state-changed', wrappedListener)
      }
    }
  }
}

contextBridge.exposeInMainWorld('pdfViewer', api)