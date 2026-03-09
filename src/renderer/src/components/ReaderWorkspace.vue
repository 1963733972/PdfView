<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { getZoomLabel } from '@shared/zoom'
import OutlineTree from '@renderer/components/OutlineTree.vue'
import PageStage from '@renderer/components/PageStage.vue'
import { useViewerStore } from '@renderer/stores/viewer'

const viewerStore = useViewerStore()
const router = useRouter()
const outlineScrollRef = ref<HTMLDivElement | null>(null)

const document = computed(() => viewerStore.currentDocument)
const pdfDocument = computed(() => viewerStore.pdfDocument)
const zoomLabel = computed(() => getZoomLabel(viewerStore.zoomPreset))

const handleOutlineWheel = (event: WheelEvent) => {
  const container = outlineScrollRef.value

  if (!container || container.scrollHeight <= container.clientHeight) {
    return
  }

  container.scrollTop += event.deltaY
  event.preventDefault()
  event.stopPropagation()
}
</script>

<template>
  <section class="reader-workspace">
    <aside class="reader-workspace__sidebar panel-shell">
      <div class="reader-workspace__sidebar-header">
        <div class="reader-workspace__sidebar-copy">
          <span class="reader-workspace__sidebar-eyebrow">Navigation</span>
          <strong>目录</strong>
        </div>
        <span class="reader-workspace__sidebar-count">{{ document?.outline.length ?? 0 }} 项</span>
      </div>

      <div
        ref="outlineScrollRef"
        class="reader-workspace__sidebar-scroll"
        @wheel="handleOutlineWheel"
      >
        <OutlineTree
          :nodes="document?.outline ?? []"
          :current-page="viewerStore.currentPage"
          @select="viewerStore.goToPage"
        />
      </div>
    </aside>

    <section class="reader-workspace__main panel-shell">
      <div
        v-if="document"
        class="workspace-rail"
      >
        <span class="workspace-pill">第 {{ viewerStore.currentPage }} 页 / {{ viewerStore.totalPages }}</span>
        <span class="workspace-pill">目录 {{ document.outline.length }} 项</span>
        <span class="workspace-pill workspace-pill--active">{{ zoomLabel }}</span>
      </div>

      <div class="reader-workspace__stage">
        <div
          v-if="viewerStore.loadState === 'loading'"
          class="stage-overlay"
        >
          <div class="stage-overlay__loader"></div>
          <strong>正在打开文档</strong>
          <p>正在初始化 Pdf.js 阅读器与页面结构，请稍候。</p>
        </div>

        <div
          v-if="!document || !pdfDocument"
          class="reader-empty"
        >
          <strong>还没有打开任何 PDF</strong>
          <p>从启动页、顶部“打开文件”，或直接将 PDF 拖进窗口开始阅读。</p>
          <div class="reader-empty__actions">
            <button @click="viewerStore.pickAndOpenFile()">打开文件</button>
            <button
              class="reader-empty__ghost"
              @click="router.push('/')"
            >
              返回启动页
            </button>
          </div>
        </div>

        <PageStage
          v-else-if="viewerStore.loadState !== 'loading'"
          :document="document"
          :pdf-document="pdfDocument"
          :current-page="viewerStore.currentPage"
          :zoom-preset="viewerStore.zoomPreset"
          :navigation-request="viewerStore.navigationRequest"
          :reading-memory="viewerStore.readingMemory"
          @page-change="viewerStore.syncCurrentPage"
          @view-state-change="viewerStore.handleReadingMemoryChange"
        />
      </div>
    </section>
  </section>
</template>

<style scoped>
.reader-workspace {
  display: grid;
  grid-template-columns: 326px minmax(0, 1fr);
  gap: 12px;
  height: 100%;
  min-height: 0;
  overflow: hidden;
  padding: 10px 12px 12px;
}

.panel-shell {
  display: flex;
  flex-direction: column;
  min-height: 0;
  border: 1px solid var(--border-soft);
  border-radius: 22px;
  background: var(--bg-panel);
  box-shadow: var(--shadow-md);
  backdrop-filter: blur(16px);
}

.reader-workspace__sidebar,
.reader-workspace__main {
  min-height: 0;
  overflow: hidden;
}

.reader-workspace__sidebar-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 16px 16px 14px;
  border-bottom: 1px solid var(--border-soft);
}

.reader-workspace__sidebar-copy {
  display: grid;
  gap: 4px;
}

.reader-workspace__sidebar-copy strong {
  font-size: 16px;
  font-weight: 620;
}

.reader-workspace__sidebar-eyebrow {
  font-size: 10px;
  letter-spacing: 0.24em;
  text-transform: uppercase;
  color: var(--text-tertiary);
}

.reader-workspace__sidebar-count {
  display: inline-flex;
  align-items: center;
  height: 30px;
  padding: 0 12px;
  border: 1px solid var(--border-soft);
  border-radius: 999px;
  font-size: 12px;
  color: var(--text-secondary);
  background: var(--bg-chip-muted);
}

.reader-workspace__sidebar-scroll,
.reader-workspace__stage {
  flex: 1;
  min-height: 0;
}

.reader-workspace__sidebar-scroll {
  min-width: 0;
  overflow-y: auto;
  overflow-x: hidden;
  overscroll-behavior: contain;
  scrollbar-width: none;
  -ms-overflow-style: none;
}

.reader-workspace__sidebar-scroll::-webkit-scrollbar {
  display: none;
  width: 0;
}

.workspace-rail {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 14px;
  border-bottom: 1px solid var(--border-soft);
}

.workspace-pill {
  display: inline-flex;
  align-items: center;
  height: 34px;
  padding: 0 14px;
  border: 1px solid var(--border-soft);
  border-radius: 999px;
  font-size: 12.5px;
  color: var(--text-secondary);
  background: var(--bg-chip);
}

.workspace-pill--active {
  color: var(--text-accent);
  border-color: var(--border-accent);
  background: var(--bg-chip-active);
}

.reader-workspace__stage {
  position: relative;
  overflow: hidden;
  padding: 0;
  background: var(--bg-stage);
}

.stage-overlay,
.reader-empty {
  position: absolute;
  inset: 0;
  z-index: 2;
  display: grid;
  place-items: center;
  gap: 10px;
  text-align: center;
  font-size: 13px;
  color: var(--text-secondary);
  background: var(--bg-stage-overlay);
  backdrop-filter: blur(6px);
}

.reader-empty {
  position: static;
  height: 100%;
  background: transparent;
  backdrop-filter: none;
}

.stage-overlay strong,
.reader-empty strong {
  font-size: 16px;
  font-weight: 620;
  color: var(--text-primary);
}

.stage-overlay__loader {
  width: 40px;
  height: 40px;
  border: 3px solid var(--border-soft);
  border-top-color: #1496ff;
  border-radius: 50%;
  animation: spin 1s linear infinite;
}

.reader-empty__actions {
  display: flex;
  gap: 12px;
}

.reader-empty button {
  height: 38px;
  padding: 0 15px;
  border-radius: 999px;
  font-size: 12.5px;
  color: var(--text-inverse);
  background: var(--bg-accent);
}

.reader-empty__ghost {
  color: var(--text-primary) !important;
  background: var(--bg-chip) !important;
  border: 1px solid var(--border-soft);
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}

@media (max-width: 1450px) {
  .reader-workspace {
    grid-template-columns: 286px minmax(0, 1fr);
  }
}

@media (max-width: 1120px) {
  .reader-workspace {
    grid-template-columns: 1fr;
    grid-template-rows: 280px minmax(0, 1fr);
    overflow: auto;
  }

  .reader-empty__actions {
    flex-direction: column;
  }
}
</style>
