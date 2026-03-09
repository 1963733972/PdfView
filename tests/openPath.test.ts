import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { extractPdfPathFromArgv, validatePdfPath } from '../src/main/openPath.js'

test('extractPdfPathFromArgv returns the PDF argument from packaged argv', () => {
  const actual = extractPdfPathFromArgv(
    ['C:\\PdfView\\PdfView.exe', 'docs\\sample.pdf'],
    'C:\\workspace'
  )

  assert.equal(actual, 'C:\\workspace\\docs\\sample.pdf')
})

test('extractPdfPathFromArgv skips non-PDF arguments and dev entrypoints', () => {
  const actual = extractPdfPathFromArgv(
    ['electron', '.', '--remote-debugging-port=9222', '.\\fixtures\\demo.PDF'],
    'D:\\demo'
  )

  assert.equal(actual, 'D:\\demo\\fixtures\\demo.PDF')
})

test('extractPdfPathFromArgv returns null when no PDF argument exists', () => {
  assert.equal(extractPdfPathFromArgv(['electron', '.', '--inspect']), null)
})

test('validatePdfPath accepts an existing pdf file', () => {
  const tempDir = mkdtempSync(join(tmpdir(), 'pdf-view-'))
  const filePath = join(tempDir, 'contract.pdf')

  try {
    writeFileSync(filePath, 'fake-pdf-data')
    const result = validatePdfPath(filePath)

    assert.equal(result.ok, true)
    assert.equal(result.path, filePath)
  } finally {
    rmSync(tempDir, { recursive: true, force: true })
  }
})

test('validatePdfPath rejects unsupported file extensions', () => {
  const result = validatePdfPath('D:\\demo\\notes.txt')

  assert.equal(result.ok, false)
  assert.equal(result.code, 'unsupported-file')
})

test('validatePdfPath rejects missing files and empty values', () => {
  assert.equal(validatePdfPath('').code, 'invalid-path')
  assert.equal(validatePdfPath('D:\\demo\\missing.pdf').code, 'invalid-path')
})
