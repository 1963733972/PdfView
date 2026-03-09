import type { FileOpenErrorCode, ViewerErrorState } from './types.js'

const IPC_ERROR_PREFIX = 'PDF_VIEWER_ERROR::'

export const createViewerIpcError = (code: FileOpenErrorCode, message: string) =>
  new Error(`${IPC_ERROR_PREFIX}${code}::${message}`)

export const parseViewerIpcError = (
  error: unknown
): { code: FileOpenErrorCode | null; message?: string } => {
  const rawMessage =
    error instanceof Error
      ? error.message
      : typeof error === 'string'
        ? error
        : typeof error === 'object' && error && 'message' in error
          ? String((error as { message?: unknown }).message ?? '')
          : ''

  if (!rawMessage.startsWith(IPC_ERROR_PREFIX)) {
    return { code: null, message: rawMessage || undefined }
  }

  const payload = rawMessage.slice(IPC_ERROR_PREFIX.length)
  const separatorIndex = payload.indexOf('::')

  if (separatorIndex === -1) {
    return { code: null, message: rawMessage }
  }

  const code = payload.slice(0, separatorIndex) as FileOpenErrorCode
  const message = payload.slice(separatorIndex + 2)

  return { code, message }
}

export const buildViewerError = (
  code: FileOpenErrorCode,
  message?: string
): ViewerErrorState => {
  switch (code) {
    case 'unsupported-file':
      return {
        code,
        title: '暂不支持该文件类型',
        message: message ?? '只能打开扩展名为 .pdf 的文件，请重新选择 PDF 文档。',
        tone: 'warning'
      }
    case 'invalid-path':
      return {
        code,
        title: '文件路径不可用',
        message: message ?? '文件不存在、已被移动，或当前路径无法访问。',
        tone: 'warning'
      }
    case 'password':
      return {
        code,
        title: '文档受密码保护',
        message: message ?? '当前版本暂不支持输入密码，请先在其他工具中解锁后再打开。',
        tone: 'warning'
      }
    case 'corrupted':
      return {
        code,
        title: 'PDF 已损坏或格式异常',
        message: message ?? '无法解析该 PDF 文件，请确认文件完整性后重试。',
        tone: 'critical'
      }
    case 'load-failed':
      return {
        code,
        title: '打开文档失败',
        message: message ?? 'Pdf.js 未能完成加载，请稍后重试或更换文件。',
        tone: 'critical'
      }
  }
}
