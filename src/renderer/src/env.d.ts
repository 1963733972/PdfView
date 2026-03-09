/// <reference types="vite/client" />

import type { PdfViewerApi } from '@shared/types'

declare global {
  interface Window {
    pdfViewer: PdfViewerApi
  }
}

export {}
