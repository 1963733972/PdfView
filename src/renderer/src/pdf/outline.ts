import type { PDFDocumentProxy } from 'pdfjs-dist'
import type { OutlineNode } from '../../../shared/types.js'

export interface RawOutlineItem {
  title?: string | null
  dest?: string | unknown[] | null
  items?: RawOutlineItem[] | null
}

export interface OutlineResolutionDocument {
  getDestination(name: string): Promise<unknown[] | null>
  getPageIndex(ref: unknown): Promise<number>
}

const resolveExplicitDestinationPage = async (
  document: OutlineResolutionDocument,
  destination: unknown[] | null
) => {
  if (!destination || destination.length === 0) {
    return null
  }

  const pageReference = destination[0]

  if (typeof pageReference === 'number' && Number.isFinite(pageReference)) {
    return pageReference + 1
  }

  try {
    return (await document.getPageIndex(pageReference)) + 1
  } catch {
    return null
  }
}

export const resolveOutlineDestination = async (
  document: OutlineResolutionDocument,
  destination: string | unknown[] | null | undefined
) => {
  if (!destination) {
    return null
  }

  if (typeof destination === 'string') {
    const namedDestination = await document.getDestination(destination)
    return resolveExplicitDestinationPage(document, namedDestination)
  }

  if (Array.isArray(destination)) {
    return resolveExplicitDestinationPage(document, destination)
  }

  return null
}

const mapOutlineItems = async (
  document: OutlineResolutionDocument,
  items: RawOutlineItem[],
  parentId: string
): Promise<OutlineNode[]> => {
  const nodes = await Promise.all(
    items.map(async (item, index) => {
      const nodeId = `${parentId}-${index + 1}`
      const page = await resolveOutlineDestination(document, item.dest)
      const children = item.items?.length ? await mapOutlineItems(document, item.items, nodeId) : undefined

      return {
        id: nodeId,
        title: item.title?.trim() || `未命名章节 ${index + 1}`,
        page,
        disabled: page === null,
        children
      } satisfies OutlineNode
    })
  )

  return nodes
}

export const resolvePdfOutline = async (document: PDFDocumentProxy): Promise<OutlineNode[]> => {
  const outline = (await document.getOutline()) as RawOutlineItem[] | null

  if (!outline?.length) {
    return []
  }

  return mapOutlineItems(document, outline, 'outline')
}
