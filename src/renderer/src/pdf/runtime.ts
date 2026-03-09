import * as pdfjsLib from 'pdfjs-dist'
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

let configured = false

export const ensurePdfJsConfigured = () => {
  if (configured) {
    return
  }

  pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl
  ;(globalThis as typeof globalThis & { pdfjsLib?: typeof pdfjsLib }).pdfjsLib = pdfjsLib
  configured = true
}
