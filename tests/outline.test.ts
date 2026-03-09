import test from 'node:test'
import assert from 'node:assert/strict'
import {
  resolveOutlineDestination,
  resolvePdfOutline,
  type OutlineResolutionDocument
} from '../src/renderer/src/pdf/outline.js'

test('resolveOutlineDestination supports named destinations', async () => {
  const document: OutlineResolutionDocument = {
    getDestination: async (name) => (name === 'chapter-2' ? [{ num: 7, gen: 0 }] : null),
    getPageIndex: async (ref) => ((ref as { num: number }).num === 7 ? 4 : 0)
  }

  const actual = await resolveOutlineDestination(document, 'chapter-2')

  assert.equal(actual, 5)
})

test('resolveOutlineDestination supports explicit numeric destinations', async () => {
  const document: OutlineResolutionDocument = {
    getDestination: async () => null,
    getPageIndex: async () => 0
  }

  const actual = await resolveOutlineDestination(document, [2, { name: 'XYZ' }, 0, 0, 0])

  assert.equal(actual, 3)
})

test('resolvePdfOutline marks nodes without destinations as disabled', async () => {
  const document = {
    getOutline: async () => [
      {
        title: '封面',
        dest: [0, { name: 'XYZ' }, 0, 0, 0],
        items: [{ title: '无法解析', dest: null, items: [] }]
      }
    ],
    getDestination: async () => null,
    getPageIndex: async () => 0
  }

  const nodes = await resolvePdfOutline(document as never)

  assert.equal(nodes[0]?.page, 1)
  assert.equal(nodes[0]?.children?.[0]?.page, null)
  assert.equal(nodes[0]?.children?.[0]?.disabled, true)
})
