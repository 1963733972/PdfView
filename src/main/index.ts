import { readFile, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { app, BrowserWindow, Menu, dialog, ipcMain, nativeTheme } from 'electron'
import type { PdfFileHandle, PdfReadingMemory, RecentPdfFile, ThemePreference, ThemeState } from '../shared/types.js'
import { defaultZoomPreset, normalizeZoomPreset } from '../shared/zoom.js'
import { createViewerIpcError } from '../shared/viewerErrors.js'
import { extractPdfPathFromArgv, resolveInputPath, validatePdfPath } from './openPath.js'

const __dirname = dirname(fileURLToPath(import.meta.url))
const RECENT_FILES_LIMIT = 10
const READING_MEMORY_LIMIT = 50
const validThemePreferences: ThemePreference[] = ['system', 'light', 'dark']

let mainWindow: BrowserWindow | null = null
let pendingOpenPath = extractPdfPathFromArgv(process.argv, process.cwd())
let isRendererLoaded = false
let recentFiles: RecentPdfFile[] = []
let readingMemories: PdfReadingMemory[] = []
let recentFilesStorePath = ''
let readingMemoryStorePath = ''
let themeStorePath = ''
let themePreference: ThemePreference = 'system'

const hasSingleInstanceLock = app.requestSingleInstanceLock()

const resolvePreloadPath = () => {
  const candidates = [join(__dirname, '../preload/index.mjs'), join(__dirname, '../preload/index.js')]
  const match = candidates.find((candidate) => existsSync(candidate))

  if (!match) {
    throw new Error(`Preload entry not found. Checked: ${candidates.join(', ')}`)
  }

  return match
}

const getThemeState = (): ThemeState => ({
  preference: themePreference,
  activeTheme: nativeTheme.shouldUseDarkColors ? 'dark' : 'light'
})

const resolveWindowBackgroundColor = () => (getThemeState().activeTheme === 'dark' ? '#10151d' : '#dfe7f5')

const syncWindowTheme = () => {
  if (!mainWindow || mainWindow.isDestroyed()) {
    return
  }

  mainWindow.setBackgroundColor(resolveWindowBackgroundColor())
}

const emitWindowState = () => {
  if (!mainWindow || mainWindow.isDestroyed()) {
    return
  }

  mainWindow.webContents.send('window:state-changed', {
    isMaximized: mainWindow.isMaximized() || mainWindow.isFullScreen()
  })
}

const emitRecentFilesChanged = () => {
  if (!mainWindow || mainWindow.isDestroyed()) {
    return
  }

  mainWindow.webContents.send('viewer:recent-files-changed', recentFiles)
}

const emitThemeChanged = () => {
  if (!mainWindow || mainWindow.isDestroyed()) {
    return
  }

  mainWindow.webContents.send('viewer:theme-changed', getThemeState())
}

const focusMainWindow = () => {
  if (!mainWindow || mainWindow.isDestroyed()) {
    return
  }

  if (mainWindow.isMinimized()) {
    mainWindow.restore()
  }

  mainWindow.show()
  mainWindow.focus()
}

const queueExternalOpenPath = (candidatePath: string) => {
  if (!candidatePath) {
    return
  }

  if (mainWindow && !mainWindow.isDestroyed() && isRendererLoaded) {
    mainWindow.webContents.send('viewer:open-path', candidatePath)
    return
  }

  pendingOpenPath = candidatePath
}

const toggleDevTools = () => {
  if (!mainWindow || mainWindow.isDestroyed()) {
    return
  }

  if (mainWindow.webContents.isDevToolsOpened()) {
    mainWindow.webContents.closeDevTools()
    return
  }

  mainWindow.webContents.openDevTools({ mode: 'detach', activate: true })
}

const ensureValidPdfPath = (candidatePath: string) => {
  const validation = validatePdfPath(candidatePath)

  if (!validation.ok) {
    throw createViewerIpcError(validation.code!, validation.message!)
  }

  return validation.path!
}

const normalizeThemePreference = (value: unknown): ThemePreference => {
  if (typeof value !== 'string') {
    return 'system'
  }

  return validThemePreferences.includes(value as ThemePreference) ? (value as ThemePreference) : 'system'
}

const persistThemePreference = async () => {
  if (!themeStorePath) {
    return
  }

  try {
    await writeFile(themeStorePath, JSON.stringify({ preference: themePreference }, null, 2), 'utf8')
  } catch (error) {
    console.error('[theme:persist]', error)
  }
}

const normalizeRecentFiles = (value: unknown) => {
  if (!Array.isArray(value)) {
    return [] as RecentPdfFile[]
  }

  const nextFiles: RecentPdfFile[] = []
  const seenPaths = new Set<string>()

  for (const entry of value) {
    if (typeof entry !== 'object' || entry === null) {
      continue
    }

    const record = entry as Partial<RecentPdfFile>

    if (typeof record.path !== 'string') {
      continue
    }

    const validation = validatePdfPath(record.path)

    if (!validation.ok) {
      continue
    }

    const normalizedPath = validation.path!

    if (seenPaths.has(normalizedPath)) {
      continue
    }

    seenPaths.add(normalizedPath)
    nextFiles.push({
      path: normalizedPath,
      name: typeof record.name === 'string' && record.name.trim() ? record.name.trim() : basename(normalizedPath),
      openedAt: typeof record.openedAt === 'number' && Number.isFinite(record.openedAt) ? record.openedAt : Date.now()
    })
  }

  return nextFiles.sort((left, right) => right.openedAt - left.openedAt).slice(0, RECENT_FILES_LIMIT)
}

const normalizeReadingMemories = (value: unknown) => {
  if (!Array.isArray(value)) {
    return [] as PdfReadingMemory[]
  }

  const nextMemories: PdfReadingMemory[] = []
  const seenPaths = new Set<string>()

  for (const entry of value) {
    if (typeof entry !== 'object' || entry === null) {
      continue
    }

    const record = entry as Partial<PdfReadingMemory>

    if (typeof record.path !== 'string') {
      continue
    }

    const validation = validatePdfPath(record.path)

    if (!validation.ok) {
      continue
    }

    const normalizedPath = validation.path!

    if (seenPaths.has(normalizedPath)) {
      continue
    }

    seenPaths.add(normalizedPath)
    nextMemories.push({
      path: normalizedPath,
      page: typeof record.page === 'number' && Number.isFinite(record.page) ? Math.max(1, Math.round(record.page)) : 1,
      scrollTop:
        typeof record.scrollTop === 'number' && Number.isFinite(record.scrollTop) ? Math.max(0, Math.round(record.scrollTop)) : 0,
      scrollLeft:
        typeof record.scrollLeft === 'number' && Number.isFinite(record.scrollLeft)
          ? Math.max(0, Math.round(record.scrollLeft))
          : 0,
      zoomPreset: normalizeZoomPreset(record.zoomPreset, defaultZoomPreset),
      scrollMode: typeof record.scrollMode === 'number' && Number.isFinite(record.scrollMode) ? record.scrollMode : 0,
      spreadMode: typeof record.spreadMode === 'number' && Number.isFinite(record.spreadMode) ? record.spreadMode : 0,
      updatedAt: typeof record.updatedAt === 'number' && Number.isFinite(record.updatedAt) ? record.updatedAt : Date.now()
    })
  }

  return nextMemories.sort((left, right) => right.updatedAt - left.updatedAt).slice(0, READING_MEMORY_LIMIT)
}

const persistRecentFiles = async () => {
  if (!recentFilesStorePath) {
    return
  }

  try {
    await writeFile(recentFilesStorePath, JSON.stringify(recentFiles, null, 2), 'utf8')
  } catch (error) {
    console.error('[recent-files:persist]', error)
  }
}

const persistReadingMemories = async () => {
  if (!readingMemoryStorePath) {
    return
  }

  try {
    await writeFile(readingMemoryStorePath, JSON.stringify(readingMemories, null, 2), 'utf8')
  } catch (error) {
    console.error('[reading-memory:persist]', error)
  }
}

const installApplicationMenu = () => {
  const recentFileSubmenu = recentFiles.length
    ? recentFiles.map((file) => ({
        label: file.name,
        click: () => {
          void openRecentFileFromHistory(file.path)
        }
      }))
    : [{ label: '暂无最近文件', enabled: false }]

  const themeSubmenu = [
    { label: '跟随系统', value: 'system' },
    { label: '浅色主题', value: 'light' },
    { label: '暗色主题', value: 'dark' }
  ].map((item) => ({
    label: item.label,
    type: 'radio' as const,
    checked: themePreference === item.value,
    click: () => {
      void setThemePreference(item.value as ThemePreference)
    }
  }))

  const menu = Menu.buildFromTemplate([
    {
      label: '文件',
      submenu: [
        {
          label: '打开 PDF...',
          accelerator: 'CmdOrCtrl+O',
          click: () => {
            void openPdfFileFromMenu()
          }
        },
        {
          label: '最近打开',
          submenu: recentFileSubmenu
        }
      ]
    },
    {
      label: '视图',
      submenu: [
        {
          label: '主题',
          submenu: themeSubmenu
        },
        {
          label: 'Toggle DevTools',
          accelerator: 'F12',
          click: () => toggleDevTools()
        }
      ]
    }
  ])

  Menu.setApplicationMenu(menu)
}

const setThemePreference = async (
  nextPreference: ThemePreference,
  options: {
    persist?: boolean
    emit?: boolean
  } = {}
) => {
  themePreference = normalizeThemePreference(nextPreference)
  nativeTheme.themeSource = themePreference
  syncWindowTheme()
  installApplicationMenu()

  if (options.persist !== false) {
    await persistThemePreference()
  }

  if (options.emit !== false) {
    emitThemeChanged()
  }

  return getThemeState()
}

const setRecentFiles = async (nextRecentFiles: RecentPdfFile[]) => {
  const normalizedFiles = normalizeRecentFiles(nextRecentFiles)
  const previousSerialized = JSON.stringify(recentFiles)
  const nextSerialized = JSON.stringify(normalizedFiles)
  const changed = previousSerialized !== nextSerialized

  recentFiles = normalizedFiles

  if (changed) {
    await persistRecentFiles()
    installApplicationMenu()
    emitRecentFilesChanged()
  }

  return recentFiles
}

const setReadingMemories = async (nextReadingMemories: PdfReadingMemory[]) => {
  const normalizedMemories = normalizeReadingMemories(nextReadingMemories)
  const previousSerialized = JSON.stringify(readingMemories)
  const nextSerialized = JSON.stringify(normalizedMemories)

  readingMemories = normalizedMemories

  if (previousSerialized !== nextSerialized) {
    await persistReadingMemories()
  }

  return readingMemories
}

const pruneRecentFile = async (candidatePath: string) => {
  const normalizedPath = resolveInputPath(candidatePath)
  return setRecentFiles(recentFiles.filter((entry) => entry.path !== normalizedPath))
}

const pruneReadingMemory = async (candidatePath: string) => {
  const normalizedPath = resolveInputPath(candidatePath)
  await setReadingMemories(readingMemories.filter((entry) => entry.path !== normalizedPath))
  return null
}

const rememberRecentFile = async (file: PdfFileHandle) => {
  const validation = validatePdfPath(file.path)

  if (!validation.ok) {
    return pruneRecentFile(file.path)
  }

  const normalizedPath = validation.path!

  return setRecentFiles([
    {
      path: normalizedPath,
      name: file.name.trim() || basename(normalizedPath),
      openedAt: Date.now()
    },
    ...recentFiles.filter((entry) => entry.path !== normalizedPath)
  ])
}

const rememberReadingMemory = async (memory: PdfReadingMemory) => {
  const validation = validatePdfPath(memory.path)

  if (!validation.ok) {
    return pruneReadingMemory(memory.path)
  }

  const normalizedPath = validation.path!
  const nextMemory: PdfReadingMemory = {
    path: normalizedPath,
    page: typeof memory.page === 'number' && Number.isFinite(memory.page) ? Math.max(1, Math.round(memory.page)) : 1,
    scrollTop: typeof memory.scrollTop === 'number' && Number.isFinite(memory.scrollTop) ? Math.max(0, Math.round(memory.scrollTop)) : 0,
    scrollLeft:
      typeof memory.scrollLeft === 'number' && Number.isFinite(memory.scrollLeft) ? Math.max(0, Math.round(memory.scrollLeft)) : 0,
    zoomPreset: normalizeZoomPreset(memory.zoomPreset, defaultZoomPreset),
    scrollMode: typeof memory.scrollMode === 'number' && Number.isFinite(memory.scrollMode) ? memory.scrollMode : 0,
    spreadMode: typeof memory.spreadMode === 'number' && Number.isFinite(memory.spreadMode) ? memory.spreadMode : 0,
    updatedAt: Date.now()
  }

  await setReadingMemories([nextMemory, ...readingMemories.filter((entry) => entry.path !== normalizedPath)])
  return nextMemory
}

const getRecentFiles = async () => setRecentFiles(recentFiles)

const getReadingMemory = async (candidatePath: string) => {
  const validation = validatePdfPath(candidatePath)

  if (!validation.ok) {
    return pruneReadingMemory(candidatePath)
  }

  const normalizedPath = validation.path!
  return readingMemories.find((entry) => entry.path === normalizedPath) ?? null
}

const loadThemePreference = async () => {
  themeStorePath = join(app.getPath('userData'), 'theme-preference.json')

  try {
    const serialized = await readFile(themeStorePath, 'utf8')
    const parsed = JSON.parse(serialized) as { preference?: unknown } | unknown
    const storedPreference =
      typeof parsed === 'object' && parsed !== null && 'preference' in parsed
        ? (parsed as { preference?: unknown }).preference
        : parsed

    await setThemePreference(normalizeThemePreference(storedPreference), { persist: false, emit: false })
  } catch (error) {
    const errorCode = error && typeof error === 'object' && 'code' in error ? (error as { code?: string }).code : null

    if (errorCode !== 'ENOENT') {
      console.error('[theme:load]', error)
    }

    await setThemePreference('system', { persist: false, emit: false })
  }
}

const loadRecentFiles = async () => {
  recentFilesStorePath = join(app.getPath('userData'), 'recent-files.json')

  try {
    const serialized = await readFile(recentFilesStorePath, 'utf8')
    const parsed = JSON.parse(serialized) as unknown
    await setRecentFiles(normalizeRecentFiles(parsed))
  } catch (error) {
    const errorCode = error && typeof error === 'object' && 'code' in error ? (error as { code?: string }).code : null

    if (errorCode !== 'ENOENT') {
      console.error('[recent-files:load]', error)
    }

    recentFiles = []
  }
}

const loadReadingMemories = async () => {
  readingMemoryStorePath = join(app.getPath('userData'), 'reading-memory.json')

  try {
    const serialized = await readFile(readingMemoryStorePath, 'utf8')
    const parsed = JSON.parse(serialized) as unknown
    await setReadingMemories(normalizeReadingMemories(parsed))
  } catch (error) {
    const errorCode = error && typeof error === 'object' && 'code' in error ? (error as { code?: string }).code : null

    if (errorCode !== 'ENOENT') {
      console.error('[reading-memory:load]', error)
    }

    readingMemories = []
  }
}

const openRecentFileFromHistory = async (candidatePath: string) => {
  const validation = validatePdfPath(candidatePath)

  if (!validation.ok) {
    await pruneRecentFile(candidatePath)
    await pruneReadingMemory(candidatePath)
    return
  }

  focusMainWindow()
  queueExternalOpenPath(validation.path!)
}

const pickPdfFileFromDialog = async () => {
  const dialogOptions: Electron.OpenDialogOptions = {
    title: '打开 PDF',
    properties: ['openFile'],
    filters: [{ name: 'PDF Documents', extensions: ['pdf'] }]
  }
  const result = mainWindow
    ? await dialog.showOpenDialog(mainWindow, dialogOptions)
    : await dialog.showOpenDialog(dialogOptions)

  if (result.canceled || !result.filePaths[0]) {
    return null
  }

  const filePath = ensureValidPdfPath(result.filePaths[0])

  return {
    path: filePath,
    name: basename(filePath)
  }
}

const openPdfFileFromMenu = async () => {
  const fileHandle = await pickPdfFileFromDialog()

  if (!fileHandle) {
    return
  }

  focusMainWindow()
  queueExternalOpenPath(fileHandle.path)
}

const wireDebugHooks = (window: BrowserWindow) => {
  window.webContents.on('before-input-event', (event, input) => {
    const isToggleShortcut =
      input.type === 'keyDown' &&
      (input.key === 'F12' || ((input.control || input.meta) && input.shift && input.key.toLowerCase() === 'i'))

    if (!isToggleShortcut) {
      return
    }

    event.preventDefault()
    toggleDevTools()
  })

  window.webContents.on('console-message', (_event, level, message, line, sourceId) => {
    const levelLabel = ['debug', 'info', 'warn', 'error'][level] ?? `level-${level}`
    console.log(`[renderer:${levelLabel}] ${message} (${sourceId}:${line})`)
  })

  window.webContents.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL, isMainFrame) => {
    console.error(
      `[renderer:did-fail-load] code=${errorCode} description=${errorDescription} url=${validatedURL} mainFrame=${isMainFrame}`
    )
  })

  window.webContents.on('render-process-gone', (_event, details) => {
    console.error(`[renderer:process-gone] reason=${details.reason} exitCode=${details.exitCode}`)
  })

  window.webContents.on('preload-error', (_event, preloadPath, error) => {
    console.error(`[preload:error] ${preloadPath}: ${error?.message ?? error}`)
  })
}

if (!hasSingleInstanceLock) {
  app.quit()
} else {
  app.on('second-instance', (_event, argv, workingDirectory) => {
    const nextPath = extractPdfPathFromArgv(argv, workingDirectory)

    focusMainWindow()

    if (nextPath) {
      queueExternalOpenPath(nextPath)
    }
  })
}

const createWindow = async () => {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 940,
    minWidth: 1180,
    minHeight: 760,
    show: false,
    frame: false,
    backgroundColor: resolveWindowBackgroundColor(),
    autoHideMenuBar: true,
    webPreferences: {
      preload: resolvePreloadPath(),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  })

  wireDebugHooks(mainWindow)

  mainWindow.on('ready-to-show', () => {
    mainWindow?.show()
  })

  mainWindow.on('focus', () => {
    void getRecentFiles()
  })
  mainWindow.on('maximize', emitWindowState)
  mainWindow.on('unmaximize', emitWindowState)
  mainWindow.on('enter-full-screen', emitWindowState)
  mainWindow.on('leave-full-screen', emitWindowState)
  mainWindow.on('closed', () => {
    mainWindow = null
    isRendererLoaded = false
  })
  mainWindow.webContents.on('did-finish-load', () => {
    isRendererLoaded = true
    emitWindowState()
    emitRecentFilesChanged()
    emitThemeChanged()
  })

  if (process.env.ELECTRON_RENDERER_URL) {
    await mainWindow.loadURL(process.env.ELECTRON_RENDERER_URL)
  } else {
    await mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

if (hasSingleInstanceLock) {
  app.whenReady().then(async () => {
    await loadThemePreference()
    await loadRecentFiles()
    await loadReadingMemories()
    installApplicationMenu()

    nativeTheme.on('updated', () => {
      if (themePreference !== 'system') {
        return
      }

      syncWindowTheme()
      emitThemeChanged()
    })

    ipcMain.handle('viewer:pick-file', async () => pickPdfFileFromDialog())

    ipcMain.handle('viewer:read-file', async (_event, candidatePath: string) => {
      const filePath = ensureValidPdfPath(candidatePath)
      const buffer = await readFile(filePath)

      return Uint8Array.from(buffer)
    })

    ipcMain.handle('viewer:get-pending-open-path', async () => {
      const nextPath = pendingOpenPath
      pendingOpenPath = null
      return nextPath
    })

    ipcMain.handle('viewer:get-recent-files', async () => getRecentFiles())
    ipcMain.handle('viewer:remember-recent-file', async (_event, fileHandle: PdfFileHandle) => rememberRecentFile(fileHandle))
    ipcMain.handle('viewer:get-reading-memory', async (_event, path: string) => getReadingMemory(path))
    ipcMain.handle('viewer:remember-reading-memory', async (_event, memory: PdfReadingMemory) =>
      rememberReadingMemory(memory)
    )
    ipcMain.handle('viewer:get-theme-state', async () => getThemeState())
    ipcMain.handle('viewer:set-theme-preference', async (_event, preference: ThemePreference) => setThemePreference(preference))

    ipcMain.handle('window:minimize', async () => mainWindow?.minimize())
    ipcMain.handle('window:maximize', async () => {
      if (!mainWindow) {
        return
      }

      if (mainWindow.isMaximized()) {
        mainWindow.unmaximize()
        return
      }

      mainWindow.maximize()
    })
    ipcMain.handle('window:close', async () => mainWindow?.close())
    ipcMain.handle('window:get-state', async () => ({
      isMaximized: mainWindow?.isMaximized() || mainWindow?.isFullScreen() || false
    }))

    await createWindow()

    app.on('activate', async () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        await createWindow()
      } else {
        focusMainWindow()
      }
    })
  })
}

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})