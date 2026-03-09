<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import type { ThemePreference } from '@shared/types'
import { getZoomLabel } from '@shared/zoom'
import { useAppearanceStore } from '@renderer/stores/appearance'
import { useViewerStore } from '@renderer/stores/viewer'

const viewerStore = useViewerStore()
const appearanceStore = useAppearanceStore()
const route = useRoute()
const router = useRouter()

const pageInput = ref('1')
const isWindowMaximized = ref(false)
let disposeWindowStateListener: (() => void) | null = null

const hasDocument = computed(() => Boolean(viewerStore.currentDocument))
const currentTitle = computed(() => viewerStore.currentDocument?.fileName ?? 'PDF Desktop Viewer')
const themeOptions = [
  { value: 'light' as ThemePreference, label: '浅色' },
  { value: 'dark' as ThemePreference, label: '暗色' },
  { value: 'system' as ThemePreference, label: '系统' }
] as const

const trafficLightButtons = computed(() => [
  { action: 'close', label: '关闭窗口', tone: 'close', glyph: '×', active: false },
  { action: 'minimize', label: '最小化窗口', tone: 'minimize', glyph: '−', active: false },
  {
    action: 'maximize',
    label: isWindowMaximized.value ? '还原窗口' : '最大化窗口',
    tone: 'maximize',
    glyph: isWindowMaximized.value ? '❐' : '+',
    active: isWindowMaximized.value
  }
] as const)

const zoomLabel = computed(() => getZoomLabel(viewerStore.zoomPreset))

const themeTitle = computed(() =>
  appearanceStore.preference === 'system'
    ? `跟随系统，当前${appearanceStore.activeThemeLabel}`
    : `${appearanceStore.themeLabel}主题`
)

watch(
  () => viewerStore.currentPage,
  (value) => {
    pageInput.value = String(value)
  },
  { immediate: true }
)

onMounted(async () => {
  try {
    const state = await window.pdfViewer.windowControls.getState()
    isWindowMaximized.value = state.isMaximized
    disposeWindowStateListener = window.pdfViewer.windowControls.onStateChange((nextState) => {
      isWindowMaximized.value = nextState.isMaximized
    })
  } catch {
    isWindowMaximized.value = false
  }
})

onBeforeUnmount(() => {
  disposeWindowStateListener?.()
  disposeWindowStateListener = null
})

const commitPage = () => {
  const nextPage = Number(pageInput.value)

  if (!Number.isInteger(nextPage)) {
    pageInput.value = String(viewerStore.currentPage)
    return
  }

  viewerStore.goToPage(nextPage)
}

const openFile = async () => {
  await viewerStore.pickAndOpenFile()
}

const goHome = async () => {
  await router.push('/')
}

const setThemePreference = async (preference: ThemePreference) => {
  await appearanceStore.setThemePreference(preference)
}

const handleWindowAction = async (action: 'minimize' | 'maximize' | 'close') => {
  await window.pdfViewer.windowControls[action]()
}
</script>

<template>
  <header class="window-toolbar">
    <div class="window-toolbar__drag-layer"></div>
    <div class="window-toolbar__content">
      <div class="window-toolbar__leading no-drag">
        <div class="traffic-lights">
          <button
            v-for="item in trafficLightButtons"
            :key="item.action"
            :class="['traffic-lights__button', `traffic-lights__button--${item.tone}`, { 'is-active': item.active }]"
            :aria-label="item.label"
            :title="item.label"
            @click="handleWindowAction(item.action)"
          >
            <span class="traffic-lights__glyph">{{ item.glyph }}</span>
          </button>
        </div>

        <div class="document-hub">
          <div class="document-hub__badge">PDF</div>
          <div class="title-stack">
            <span class="title-stack__eyebrow">Viewer</span>
            <strong>{{ currentTitle }}</strong>
          </div>
        </div>
      </div>

      <div
        v-if="hasDocument"
        class="window-toolbar__center no-drag"
      >
        <div class="mini-controls">
          <button
            class="mini-controls__icon"
            aria-label="首页"
            @click="viewerStore.firstPage()"
          >
            |&lt;
          </button>
          <button
            class="mini-controls__icon"
            aria-label="上一页"
            @click="viewerStore.previousPage()"
          >
            &lt;
          </button>
          <button
            class="mini-controls__icon"
            aria-label="下一页"
            @click="viewerStore.nextPage()"
          >
            &gt;
          </button>
          <button
            class="mini-controls__icon"
            aria-label="末页"
            @click="viewerStore.lastPage()"
          >
            &gt;|
          </button>
        </div>

        <div class="status-chip page-chip">
          <input
            v-model="pageInput"
            inputmode="numeric"
            aria-label="页码"
            @blur="commitPage"
            @keydown.enter.prevent="commitPage"
          />
          <span>/ {{ viewerStore.totalPages }}</span>
        </div>

        <button
          class="toolbar-chip"
          @click="openFile"
        >
          打开
        </button>
      </div>

      <div class="window-toolbar__trailing no-drag">
        <button
          v-if="hasDocument"
          class="zoom-step"
          aria-label="缩小"
          @click="viewerStore.stepZoom(-1)"
        >
          −
        </button>
        <div
          v-if="hasDocument"
          class="zoom-chip"
        >
          {{ zoomLabel }}
        </div>
        <button
          v-if="hasDocument"
          class="zoom-step"
          aria-label="放大"
          @click="viewerStore.stepZoom(1)"
        >
          +
        </button>
        <button
          v-if="hasDocument"
          :class="['status-chip', { 'status-chip--active': viewerStore.zoomPreset === 'fit-width' }]"
          @click="viewerStore.setZoomPreset('fit-width')"
        >
          适应宽度
        </button>

        <div
          class="theme-switcher"
          :title="themeTitle"
        >
          <button
            v-for="option in themeOptions"
            :key="option.value"
            :class="['theme-switcher__button', { 'is-active': appearanceStore.preference === option.value }]"
            :aria-label="`切换到${option.label}`"
            @click="setThemePreference(option.value)"
          >
            {{ option.label }}
          </button>
        </div>

        <button
          v-if="route.name === 'reader'"
          class="toolbar-link"
          @click="goHome"
        >
          启动页
        </button>
        <button
          v-if="!hasDocument"
          class="toolbar-primary"
          @click="openFile"
        >
          打开文件
        </button>
      </div>
    </div>
  </header>
</template>

<style scoped>
.window-toolbar {
  position: relative;
  height: var(--toolbar-height);
  padding: 0 16px;
  border-bottom: 1px solid var(--border-soft);
  background: var(--bg-toolbar);
  backdrop-filter: blur(20px);
}

.window-toolbar__drag-layer {
  position: absolute;
  inset: 0;
  -webkit-app-region: drag;
}

.window-toolbar__content {
  position: relative;
  z-index: 1;
  display: grid;
  grid-template-columns: minmax(280px, 1.1fr) minmax(320px, 1fr) minmax(320px, auto);
  align-items: center;
  gap: 16px;
  height: 100%;
}

.window-toolbar__leading,
.window-toolbar__center,
.window-toolbar__trailing {
  display: flex;
  align-items: center;
  gap: 12px;
}

.window-toolbar__center {
  justify-content: center;
}

.window-toolbar__trailing {
  justify-content: flex-end;
  flex-wrap: wrap;
}

.traffic-lights {
  display: flex;
  align-items: center;
  gap: 9px;
  padding-right: 12px;
  border-right: 1px solid var(--border-strong);
}

.traffic-lights__button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 15px;
  height: 15px;
  border-radius: 50%;
  box-shadow: inset 0 1px 1px rgba(255, 255, 255, 0.52), 0 0 0 1px rgba(0, 0, 0, 0.06);
  transition: transform 140ms ease, box-shadow 140ms ease, filter 140ms ease;
}

.traffic-lights__button:hover {
  transform: translateY(-0.5px) scale(1.04);
  box-shadow:
    inset 0 1px 1px rgba(255, 255, 255, 0.56),
    0 0 0 1px rgba(0, 0, 0, 0.08),
    0 4px 8px rgba(22, 26, 32, 0.12);
}

.traffic-lights__button:active {
  transform: scale(0.96);
}

.traffic-lights__button--close {
  background: linear-gradient(180deg, #ff6d66, #ff564d);
}

.traffic-lights__button--minimize {
  background: linear-gradient(180deg, #ffd75e, #f7bc26);
}

.traffic-lights__button--maximize {
  background: linear-gradient(180deg, #44d760, #27bf43);
}

.traffic-lights__button.is-active {
  box-shadow:
    inset 0 1px 1px rgba(255, 255, 255, 0.56),
    0 0 0 1px rgba(0, 0, 0, 0.08),
    0 0 0 3px rgba(39, 191, 67, 0.12);
}

.traffic-lights__glyph {
  font-size: 9px;
  font-weight: 700;
  line-height: 1;
  color: rgba(24, 26, 31, 0.76);
  opacity: 0;
  transition: opacity 140ms ease;
}

.traffic-lights__button:hover .traffic-lights__glyph,
.traffic-lights__button:focus-visible .traffic-lights__glyph,
.traffic-lights__button.is-active .traffic-lights__glyph {
  opacity: 0.78;
}

.document-hub {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
}

.document-hub__badge {
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  border-radius: 50%;
  font-size: 15px;
  font-weight: 700;
  color: var(--text-inverse);
  background: linear-gradient(135deg, #1496ff, #37abff);
  box-shadow: var(--shadow-sm);
}

.title-stack {
  display: grid;
  gap: 1px;
  min-width: 0;
}

.title-stack__eyebrow {
  font-size: 9px;
  letter-spacing: 0.3em;
  text-transform: uppercase;
  color: var(--text-tertiary);
}

.title-stack strong {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 14px;
  font-weight: 620;
}

.mini-controls {
  display: flex;
  align-items: center;
  gap: 8px;
}

.toolbar-chip,
.status-chip,
.zoom-chip,
.mini-controls__icon,
.zoom-step,
.toolbar-primary {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 38px;
  padding: 0 14px;
  border: 1px solid var(--border-soft);
  border-radius: 999px;
  font-size: 13px;
  color: var(--text-primary);
  background: var(--bg-chip);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.08);
}

.toolbar-chip:hover,
.status-chip:hover,
.mini-controls__icon:hover,
.zoom-step:hover,
.toolbar-link:hover {
  background: var(--bg-chip-hover);
}

.toolbar-primary {
  color: var(--text-inverse);
  background: var(--bg-accent);
}

.mini-controls__icon,
.zoom-step {
  min-width: 38px;
  padding: 0 10px;
  font-size: 13px;
}

.page-chip {
  gap: 6px;
  padding: 0 12px;
}

.page-chip input {
  width: 42px;
  border: 0;
  background: transparent;
  text-align: right;
  font-size: 13px;
  color: var(--text-primary);
}

.page-chip span,
.zoom-chip {
  font-size: 13px;
  color: var(--text-secondary);
}

.status-chip--active {
  color: var(--text-accent);
  border-color: var(--border-accent);
  background: var(--bg-chip-active);
}

.theme-switcher {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 4px;
  border: 1px solid var(--border-soft);
  border-radius: 999px;
  background: var(--bg-switcher);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.06);
}

.theme-switcher__button {
  min-width: 54px;
  height: 30px;
  padding: 0 12px;
  border-radius: 999px;
  font-size: 12px;
  color: var(--text-secondary);
}

.theme-switcher__button:hover {
  color: var(--text-primary);
}

.theme-switcher__button.is-active {
  color: var(--text-primary);
  background: var(--bg-switcher-active);
  box-shadow: var(--shadow-sm);
}

.toolbar-link {
  padding: 0 10px;
  border-radius: 999px;
  font-size: 13px;
  color: var(--text-secondary);
}

.no-drag {
  -webkit-app-region: no-drag;
}

@media (max-width: 1480px) {
  .window-toolbar__content {
    grid-template-columns: minmax(240px, 1fr) minmax(260px, 1fr) minmax(280px, auto);
  }

  .window-toolbar__center {
    gap: 10px;
  }
}

@media (max-width: 1200px) {
  .window-toolbar {
    height: auto;
    padding: 12px 14px;
  }

  .window-toolbar__content {
    grid-template-columns: 1fr;
    gap: 10px;
  }

  .window-toolbar__center,
  .window-toolbar__trailing {
    justify-content: flex-start;
    flex-wrap: wrap;
  }
}
</style>