<script setup lang="ts">
import { onBeforeUnmount, onMounted } from 'vue'
import { RouterView } from 'vue-router'
import WindowToolbar from '@renderer/components/WindowToolbar.vue'
import FeedbackDialog from '@renderer/components/FeedbackDialog.vue'
import { useViewerStore } from '@renderer/stores/viewer'

const viewerStore = useViewerStore()

let dragDepth = 0

const hasFiles = (event: DragEvent) => Array.from(event.dataTransfer?.types ?? []).includes('Files')

const handleDragEnter = (event: DragEvent) => {
  if (!hasFiles(event)) {
    return
  }

  event.preventDefault()
  dragDepth += 1
  viewerStore.setDragActive(true)
}

const handleDragOver = (event: DragEvent) => {
  if (!hasFiles(event)) {
    return
  }

  event.preventDefault()

  if (event.dataTransfer) {
    event.dataTransfer.dropEffect = 'copy'
  }

  viewerStore.setDragActive(true)
}

const handleDragLeave = (event: DragEvent) => {
  if (!hasFiles(event)) {
    return
  }

  event.preventDefault()
  dragDepth = Math.max(0, dragDepth - 1)

  if (dragDepth === 0) {
    viewerStore.setDragActive(false)
  }
}

const handleDrop = async (event: DragEvent) => {
  if (!hasFiles(event)) {
    return
  }

  event.preventDefault()
  dragDepth = 0
  viewerStore.setDragActive(false)

  const [file] = Array.from(event.dataTransfer?.files ?? [])

  if (!file) {
    return
  }

  await viewerStore.openDroppedFile(file)
}

onMounted(() => {
  window.addEventListener('dragenter', handleDragEnter)
  window.addEventListener('dragover', handleDragOver)
  window.addEventListener('dragleave', handleDragLeave)
  window.addEventListener('drop', handleDrop)
})

onBeforeUnmount(() => {
  window.removeEventListener('dragenter', handleDragEnter)
  window.removeEventListener('dragover', handleDragOver)
  window.removeEventListener('dragleave', handleDragLeave)
  window.removeEventListener('drop', handleDrop)
})
</script>

<template>
  <div class="app-shell">
    <div class="app-shell__noise"></div>
    <div class="app-shell__surface">
      <WindowToolbar />
      <main class="app-shell__content">
        <RouterView />
      </main>
    </div>

    <div
      v-if="viewerStore.isDraggingFile"
      class="drop-overlay"
    >
      <div class="drop-overlay__card">
        <strong>释放鼠标以打开 PDF</strong>
        <p>支持从系统文件管理器直接把 PDF 拖入窗口。</p>
      </div>
    </div>

    <FeedbackDialog
      v-if="viewerStore.feedback"
      :error="viewerStore.feedback"
      @close="viewerStore.dismissFeedback()"
    />
  </div>
</template>

<style scoped>
.app-shell {
  position: relative;
  height: 100%;
  min-height: 100vh;
  padding: 0;
}

.app-shell__noise {
  position: absolute;
  inset: 0;
  pointer-events: none;
  background-image:
    linear-gradient(var(--grid-line) 1px, transparent 1px),
    linear-gradient(90deg, var(--grid-line-alt) 1px, transparent 1px);
  background-size: 32px 32px;
  mask-image: var(--grid-mask);
  opacity: 0.16;
}

.app-shell__surface {
  position: relative;
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 100vh;
  overflow: hidden;
  border: 0;
  border-radius: 0;
  background: var(--bg-shell);
  box-shadow: none;
  backdrop-filter: blur(20px);
}

.app-shell__content {
  position: relative;
  display: flex;
  flex: 1;
  min-height: 0;
}

.app-shell__content > * {
  flex: 1;
  min-width: 0;
  min-height: 0;
}

.drop-overlay {
  position: fixed;
  inset: 0;
  z-index: 18;
  display: grid;
  place-items: center;
  background: var(--bg-drop-overlay);
  backdrop-filter: blur(10px);
}

.drop-overlay__card {
  width: min(440px, calc(100vw - 40px));
  padding: 28px;
  border: 1px dashed var(--border-accent);
  border-radius: 28px;
  text-align: center;
  background: var(--bg-dialog);
  box-shadow: var(--shadow-xl);
}

.drop-overlay__card strong {
  display: block;
  margin-bottom: 10px;
  font-size: 22px;
}

.drop-overlay__card p {
  margin: 0;
  color: var(--text-secondary);
  line-height: 1.7;
}
</style>