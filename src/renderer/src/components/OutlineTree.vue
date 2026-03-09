<script setup lang="ts">
import { inject, provide, ref, watch } from 'vue'
import type { Ref } from 'vue'
import type { OutlineNode } from '@shared/types'

defineOptions({ name: 'OutlineTree' })

type OutlineTreeState = {
  collapsedIds: Ref<Set<string>>
  toggleNode: (nodeId: string) => void
  syncActivePage: (nodes: OutlineNode[], page: number) => void
}

const outlineTreeStateKey = Symbol('outline-tree-state')

const props = withDefaults(
  defineProps<{
    nodes: OutlineNode[]
    currentPage: number
    depth?: number
    inheritedEndPage?: number
  }>(),
  {
    depth: 0,
    inheritedEndPage: Number.POSITIVE_INFINITY
  }
)

defineEmits<{
  select: [page: number]
}>()

const injectedState = inject<OutlineTreeState | null>(outlineTreeStateKey, null)
const localCollapsedIds = ref(new Set<string>())
const startPageCache = new Map<string, number | null>()

const updateCollapsedIds = (updater: (current: Set<string>) => Set<string>) => {
  localCollapsedIds.value = updater(localCollapsedIds.value)
}

const resolveNodeStartPage = (node: OutlineNode, cache: Map<string, number | null>): number | null => {
  if (cache.has(node.id)) {
    return cache.get(node.id) ?? null
  }

  if (node.page !== null) {
    cache.set(node.id, node.page)
    return node.page
  }

  let earliestChildPage: number | null = null

  for (const child of node.children ?? []) {
    const childPage = resolveNodeStartPage(child, cache)

    if (childPage === null) {
      continue
    }

    earliestChildPage = earliestChildPage === null ? childPage : Math.min(earliestChildPage, childPage)
  }

  cache.set(node.id, earliestChildPage)
  return earliestChildPage
}

const findNextSiblingStartPage = (
  nodes: OutlineNode[],
  startIndex: number,
  cache: Map<string, number | null>
): number | null => {
  for (let index = startIndex + 1; index < nodes.length; index += 1) {
    const nextStartPage = resolveNodeStartPage(nodes[index], cache)

    if (nextStartPage !== null) {
      return nextStartPage
    }
  }

  return null
}

const findActivePath = (
  nodes: OutlineNode[],
  page: number,
  inheritedEndPage = Number.POSITIVE_INFINITY,
  cache = new Map<string, number | null>()
): string[] => {
  for (let index = 0; index < nodes.length; index += 1) {
    const node = nodes[index]
    const startPage = resolveNodeStartPage(node, cache)

    if (startPage === null || page < startPage) {
      continue
    }

    const nextSiblingStartPage = findNextSiblingStartPage(nodes, index, cache)
    const endPage =
      nextSiblingStartPage === null ? inheritedEndPage : Math.min(inheritedEndPage, nextSiblingStartPage - 1)

    if (page > endPage) {
      continue
    }

    if (node.children?.length) {
      const childPath = findActivePath(node.children, page, endPage, cache)

      if (childPath.length) {
        return [node.id, ...childPath]
      }
    }

    return [node.id]
  }

  return []
}

const localState: OutlineTreeState = {
  collapsedIds: localCollapsedIds,
  toggleNode: (nodeId) => {
    updateCollapsedIds((current) => {
      const next = new Set(current)

      if (next.has(nodeId)) {
        next.delete(nodeId)
      } else {
        next.add(nodeId)
      }

      return next
    })
  },
  syncActivePage: (nodes, page) => {
    const activePath = findActivePath(nodes, page)

    updateCollapsedIds((current) => {
      const next = new Set(current)

      for (const nodeId of activePath) {
        next.delete(nodeId)
      }

      return next
    })
  }
}

const treeState = injectedState ?? localState

if (!injectedState) {
  provide(outlineTreeStateKey, treeState)
}

const hasChildren = (node: OutlineNode) => Boolean(node.children?.length)

const isCollapsed = (nodeId: string) => treeState.collapsedIds.value.has(nodeId)

const resolveCachedNodeStartPage = (node: OutlineNode) => resolveNodeStartPage(node, startPageCache)

const resolveNodeEndPage = (nodes: OutlineNode[], index: number, inheritedEndPage: number): number => {
  const nextSiblingStartPage = findNextSiblingStartPage(nodes, index, startPageCache)
  return nextSiblingStartPage === null ? inheritedEndPage : Math.min(inheritedEndPage, nextSiblingStartPage - 1)
}

const isRangeActiveInList = (nodes: OutlineNode[], index: number, inheritedEndPage: number) => {
  const startPage = resolveCachedNodeStartPage(nodes[index])

  if (startPage === null || props.currentPage < startPage) {
    return false
  }

  return props.currentPage <= resolveNodeEndPage(nodes, index, inheritedEndPage)
}

const isRangeActiveAtIndex = (index: number) => isRangeActiveInList(props.nodes, index, props.inheritedEndPage)

const hasActiveChildAtIndex = (index: number) => {
  const node = props.nodes[index]

  if (!node.children?.length) {
    return false
  }

  const childInheritedEndPage = resolveNodeEndPage(props.nodes, index, props.inheritedEndPage)

  return node.children.some((_, childIndex) => isRangeActiveInList(node.children ?? [], childIndex, childInheritedEndPage))
}

const isSectionActiveAtIndex = (index: number) => isRangeActiveAtIndex(index) && !hasActiveChildAtIndex(index)

if (props.depth === 0) {
  watch(
    () => [props.nodes, props.currentPage],
    () => {
      startPageCache.clear()
      treeState.syncActivePage(props.nodes, props.currentPage)
    },
    { immediate: true, deep: true }
  )
}

watch(
  () => props.nodes,
  () => {
    startPageCache.clear()
  },
  { deep: true }
)
</script>

<template>
  <div :class="['outline-tree', { 'outline-tree--root': depth === 0 }]">
    <template v-if="nodes.length">
      <template
        v-for="(node, index) in nodes"
        :key="node.id"
      >
        <div class="outline-tree__item">
          <div
            :class="[
              'outline-tree__row-shell',
              {
                'is-range-active': isRangeActiveAtIndex(index),
                'is-section-active': isSectionActiveAtIndex(index)
              }
            ]"
            :style="{ paddingLeft: `${depth * 14}px` }"
          >
            <button
              v-if="hasChildren(node)"
              type="button"
              :class="['outline-tree__toggle', { 'is-collapsed': isCollapsed(node.id) }]"
              :aria-expanded="!isCollapsed(node.id)"
              :aria-label="`${isCollapsed(node.id) ? '展开' : '折叠'} ${node.title}`"
              @click.stop="treeState.toggleNode(node.id)"
            >
              <span class="outline-tree__toggle-chevron"></span>
            </button>
            <span
              v-else
              class="outline-tree__toggle-spacer"
              aria-hidden="true"
            ></span>

            <button
              :class="[
                'outline-tree__row',
                {
                  'is-active': node.page === currentPage,
                  'is-range-active': isRangeActiveAtIndex(index),
                  'is-section-active': isSectionActiveAtIndex(index),
                  'is-disabled': node.disabled || node.page === null
                }
              ]"
              :disabled="node.disabled || node.page === null"
              @click="node.page !== null && $emit('select', node.page)"
            >
              <div class="outline-tree__copy">
                <strong>{{ node.title }}</strong>
                <span>{{ node.page === null ? '无法定位页码' : '章节导航' }}</span>
              </div>
              <small>{{ node.page === null ? '--' : `P${node.page}` }}</small>
            </button>
          </div>

          <OutlineTree
            v-if="hasChildren(node) && !isCollapsed(node.id)"
            :nodes="node.children ?? []"
            :current-page="currentPage"
            :depth="depth + 1"
            :inherited-end-page="resolveNodeEndPage(nodes, index, inheritedEndPage)"
            @select="$emit('select', $event)"
          />
        </div>
      </template>
    </template>
    <div
      v-else
      class="outline-tree__empty"
    >
      当前文档没有可用目录。
    </div>
  </div>
</template>

<style scoped>
.outline-tree {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
}

.outline-tree--root {
  width: 100%;
  padding: 12px 4px 16px 10px;
}

.outline-tree__item {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.outline-tree__row-shell {
  position: relative;
  display: flex;
  align-items: stretch;
  gap: 8px;
  min-width: 0;
  border-radius: 20px;
  transition:
    transform 220ms ease,
    box-shadow 220ms ease;
}

.outline-tree__row-shell::before {
  content: '';
  position: absolute;
  inset: -5px -6px;
  border-radius: 22px;
  border: 1px solid transparent;
  pointer-events: none;
  transition:
    transform 220ms ease,
    border-color 180ms ease,
    background-color 180ms ease,
    box-shadow 180ms ease,
    opacity 180ms ease;
  opacity: 0;
}

.outline-tree__row-shell::after {
  content: '';
  position: absolute;
  top: 10px;
  bottom: 10px;
  left: -2px;
  width: 2px;
  border-radius: 999px;
  background: linear-gradient(180deg, transparent 0%, transparent 100%);
  pointer-events: none;
  opacity: 0;
  transition:
    opacity 180ms ease,
    transform 220ms ease,
    box-shadow 220ms ease,
    background 180ms ease;
}

.outline-tree__row-shell > * {
  position: relative;
  z-index: 1;
}

.outline-tree__row-shell.is-range-active::before {
  border-color: color-mix(in srgb, var(--border-accent) 54%, transparent);
  background:
    linear-gradient(135deg, color-mix(in srgb, var(--bg-chip-active) 50%, transparent) 0%, transparent 78%),
    radial-gradient(circle at left center, color-mix(in srgb, var(--text-accent) 14%, transparent) 0%, transparent 72%);
  box-shadow:
    inset 0 1px 0 color-mix(in srgb, white 18%, transparent),
    0 10px 24px rgba(20, 150, 255, 0.08);
  opacity: 1;
}

.outline-tree__row-shell.is-section-active::before {
  border-color: color-mix(in srgb, var(--border-accent) 86%, transparent);
  background:
    linear-gradient(135deg, color-mix(in srgb, var(--bg-chip-active) 82%, transparent) 0%, transparent 86%),
    radial-gradient(circle at left center, color-mix(in srgb, var(--text-accent) 22%, transparent) 0%, transparent 74%);
  box-shadow:
    inset 0 1px 0 color-mix(in srgb, white 22%, transparent),
    0 14px 30px rgba(20, 150, 255, 0.16);
  transform: scale(1.01);
  opacity: 1;
}

.outline-tree__row {
  position: relative;
  display: flex;
  flex: 1;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
  min-height: 48px;
  padding: 0 12px;
  border: 1px solid var(--border-soft);
  border-radius: 16px;
  text-align: left;
  color: var(--text-primary);
  background: var(--bg-card);
  transition:
    transform 220ms ease,
    border-color 180ms ease,
    background 180ms ease,
    box-shadow 220ms ease,
    color 180ms ease;
}

.outline-tree__toggle,
.outline-tree__toggle-spacer {
  flex: 0 0 32px;
  width: 32px;
  min-width: 32px;
}

.outline-tree__toggle {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  align-self: center;
  height: 32px;
  margin-top: 8px;
  border: 1px solid var(--border-soft);
  border-radius: 12px;
  color: var(--text-secondary);
  background: var(--bg-chip);
  transition:
    transform 220ms ease,
    transform 160ms ease,
    border-color 160ms ease,
    background-color 160ms ease,
    color 160ms ease,
    box-shadow 220ms ease;
}

.outline-tree__toggle:hover {
  color: var(--text-primary);
  background: var(--bg-chip-hover);
}

.outline-tree__toggle-chevron {
  width: 8px;
  height: 8px;
  border-right: 1.5px solid currentColor;
  border-bottom: 1.5px solid currentColor;
  transform: rotate(45deg);
  transition: transform 180ms ease;
}

.outline-tree__toggle.is-collapsed .outline-tree__toggle-chevron {
  transform: rotate(-45deg);
}

.outline-tree__toggle-spacer {
  display: block;
}

.outline-tree__row-shell.is-range-active .outline-tree__toggle {
  border-color: color-mix(in srgb, var(--border-accent) 78%, transparent);
  color: var(--text-accent);
  background: linear-gradient(180deg, color-mix(in srgb, var(--bg-chip-active) 90%, var(--bg-chip)) 0%, var(--bg-chip) 100%);
  box-shadow: inset 0 1px 0 color-mix(in srgb, white 18%, transparent);
}

.outline-tree__row-shell.is-section-active .outline-tree__toggle {
  box-shadow:
    inset 0 1px 0 color-mix(in srgb, white 22%, transparent),
    0 10px 18px rgba(20, 150, 255, 0.14);
}

.outline-tree__row:hover:not(.is-disabled) {
  background: var(--bg-chip-hover);
  transform: translateX(2px);
}

.outline-tree__row.is-active {
  border-color: var(--border-accent);
  background: var(--bg-chip-active);
}

.outline-tree__row.is-range-active {
  border-color: color-mix(in srgb, var(--border-accent) 78%, transparent);
  background:
    linear-gradient(135deg, color-mix(in srgb, var(--bg-chip-active) 92%, var(--bg-card)) 0%, color-mix(in srgb, var(--bg-card) 94%, transparent) 100%);
  box-shadow:
    inset 0 1px 0 color-mix(in srgb, white 16%, transparent),
    inset 0 0 0 1px color-mix(in srgb, var(--border-accent) 70%, transparent),
    0 10px 22px rgba(20, 150, 255, 0.1);
  transform: translateX(2px);
}

.outline-tree__row.is-section-active {
  border-color: color-mix(in srgb, var(--border-accent) 96%, transparent);
  background:
    linear-gradient(135deg, color-mix(in srgb, var(--bg-chip-active) 100%, var(--bg-card)) 0%, color-mix(in srgb, var(--bg-chip) 46%, var(--bg-card)) 100%);
  box-shadow:
    inset 0 1px 0 color-mix(in srgb, white 24%, transparent),
    inset 0 0 0 1px color-mix(in srgb, var(--border-accent) 94%, transparent),
    0 14px 30px rgba(20, 150, 255, 0.18);
  transform: translateX(4px);
}

.outline-tree__row.is-range-active::before,
.outline-tree__row.is-section-active::before {
  content: '';
  position: absolute;
  top: 7px;
  bottom: 7px;
  left: 9px;
  width: 4px;
  border-radius: 999px;
  background: linear-gradient(
    180deg,
    color-mix(in srgb, white 38%, var(--text-accent)) 0%,
    var(--text-accent) 55%,
    color-mix(in srgb, var(--text-accent) 74%, transparent) 100%
  );
  box-shadow: 0 0 16px color-mix(in srgb, var(--text-accent) 26%, transparent);
  opacity: 0.9;
}

.outline-tree__row.is-range-active .outline-tree__copy strong,
.outline-tree__row.is-section-active .outline-tree__copy strong {
  color: var(--text-accent);
  letter-spacing: 0.01em;
}

.outline-tree__row.is-range-active .outline-tree__copy span,
.outline-tree__row.is-range-active small,
.outline-tree__row.is-section-active .outline-tree__copy span,
.outline-tree__row.is-section-active small {
  color: color-mix(in srgb, var(--text-accent) 70%, var(--text-secondary));
}

.outline-tree__row-shell.is-range-active::after {
  opacity: 0.75;
  background: linear-gradient(180deg, transparent 0%, color-mix(in srgb, var(--text-accent) 46%, transparent) 20%, color-mix(in srgb, var(--text-accent) 24%, transparent) 80%, transparent 100%);
}

.outline-tree__row-shell.is-section-active::after {
  opacity: 1;
  transform: translateX(1px);
  background: linear-gradient(
    180deg,
    transparent 0%,
    color-mix(in srgb, white 32%, var(--text-accent)) 18%,
    var(--text-accent) 52%,
    color-mix(in srgb, var(--text-accent) 34%, transparent) 100%
  );
  box-shadow: 0 0 18px color-mix(in srgb, var(--text-accent) 20%, transparent);
}

.outline-tree__row.is-disabled {
  opacity: 0.65;
  cursor: not-allowed;
}

.outline-tree__copy {
  display: grid;
  gap: 2px;
  min-width: 0;
}

.outline-tree__copy strong {
  font-size: 13px;
  font-weight: 610;
  line-height: 1.35;
}

.outline-tree__copy span,
.outline-tree__empty,
.outline-tree__row small {
  font-size: 11.5px;
  color: var(--text-tertiary);
}

.outline-tree__row small {
  flex-shrink: 0;
  min-width: 42px;
  padding: 4px 0 4px 8px;
  text-align: right;
  border-left: 1px solid color-mix(in srgb, var(--border-soft) 72%, transparent);
  transition:
    border-color 180ms ease,
    color 180ms ease,
    transform 220ms ease;
}

.outline-tree__row.is-range-active small,
.outline-tree__row.is-section-active small {
  border-left-color: color-mix(in srgb, var(--border-accent) 54%, transparent);
}

.outline-tree__row.is-section-active small {
  transform: translateX(1px);
}

.outline-tree__row-shell::before,
.outline-tree__row-shell::after,
.outline-tree__row.is-range-active::before,
.outline-tree__row.is-section-active::before {
  content: none;
}

.outline-tree__row-shell.is-range-active .outline-tree__toggle {
  border-color: color-mix(in srgb, var(--border-accent) 68%, var(--border-soft));
  color: color-mix(in srgb, var(--text-accent) 52%, var(--text-secondary));
  background: var(--bg-chip);
  box-shadow: 0 0 0 1px color-mix(in srgb, var(--border-accent) 18%, transparent);
}

.outline-tree__row-shell.is-section-active .outline-tree__toggle {
  border-color: color-mix(in srgb, var(--border-accent) 100%, transparent);
  color: var(--text-accent);
  background: var(--bg-chip);
  box-shadow:
    0 0 0 1px color-mix(in srgb, var(--border-accent) 38%, transparent),
    0 0 0 4px color-mix(in srgb, var(--border-accent) 10%, transparent);
}

.outline-tree__row.is-active,
.outline-tree__row.is-range-active,
.outline-tree__row.is-section-active {
  background: var(--bg-card);
  transform: none;
}

.outline-tree__row.is-range-active {
  border-color: color-mix(in srgb, var(--border-accent) 82%, transparent);
  box-shadow:
    0 0 0 1px color-mix(in srgb, var(--border-accent) 34%, transparent),
    0 0 0 5px color-mix(in srgb, var(--border-accent) 12%, transparent);
}

.outline-tree__row.is-section-active {
  border-color: color-mix(in srgb, var(--border-accent) 100%, transparent);
  box-shadow:
    0 0 0 2px color-mix(in srgb, var(--border-accent) 55%, transparent),
    0 0 0 6px color-mix(in srgb, var(--border-accent) 16%, transparent);
}

.outline-tree__row.is-range-active .outline-tree__copy strong,
.outline-tree__row.is-section-active .outline-tree__copy strong {
  color: var(--text-primary);
  letter-spacing: 0;
}

.outline-tree__row.is-range-active .outline-tree__copy span,
.outline-tree__row.is-range-active small,
.outline-tree__row.is-section-active .outline-tree__copy span,
.outline-tree__row.is-section-active small {
  color: var(--text-tertiary);
}

.outline-tree__row.is-range-active small,
.outline-tree__row.is-section-active small {
  border-left-color: color-mix(in srgb, var(--border-soft) 72%, transparent);
  transform: none;
}

.outline-tree__empty {
  padding: 16px;
}
</style>
