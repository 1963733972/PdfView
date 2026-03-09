import { existsSync, statSync } from 'node:fs'
import { extname, isAbsolute, resolve } from 'node:path'
import type { FileOpenErrorCode } from '../shared/types.js'

export interface PdfPathValidationResult {
  ok: boolean
  path?: string
  code?: FileOpenErrorCode
  message?: string
}

export const isPdfPath = (value: string) => extname(value).toLowerCase() === '.pdf'

export const resolveInputPath = (value: string, cwd = process.cwd()) =>
  isAbsolute(value) ? value : resolve(cwd, value)

export const extractPdfPathFromArgv = (argv: string[], cwd = process.cwd()) => {
  for (const arg of argv.slice(1)) {
    if (!arg || arg.startsWith('-')) {
      continue
    }

    if (!isPdfPath(arg)) {
      continue
    }

    return resolveInputPath(arg, cwd)
  }

  return null
}

export const validatePdfPath = (candidate: string, cwd = process.cwd()): PdfPathValidationResult => {
  const trimmed = candidate.trim()

  if (!trimmed) {
    return {
      ok: false,
      code: 'invalid-path',
      message: '未提供可用的 PDF 文件路径。'
    }
  }

  const normalizedPath = resolveInputPath(trimmed, cwd)

  if (!isPdfPath(normalizedPath)) {
    return {
      ok: false,
      code: 'unsupported-file',
      message: '只能打开扩展名为 .pdf 的文件。'
    }
  }

  if (!existsSync(normalizedPath)) {
    return {
      ok: false,
      code: 'invalid-path',
      message: '目标 PDF 不存在，可能已被移动或删除。'
    }
  }

  try {
    if (!statSync(normalizedPath).isFile()) {
      return {
        ok: false,
        code: 'invalid-path',
        message: '目标路径不是一个可读取的文件。'
      }
    }
  } catch {
    return {
      ok: false,
      code: 'invalid-path',
      message: '无法读取目标 PDF 文件。'
    }
  }

  return {
    ok: true,
    path: normalizedPath
  }
}
