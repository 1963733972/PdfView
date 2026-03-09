<script setup lang="ts">
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import { useViewerStore } from '@renderer/stores/viewer'

const router = useRouter()
const viewerStore = useViewerStore()
const recentFileFormatter = new Intl.DateTimeFormat('zh-CN', {
  month: 'numeric',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit'
})

const hasDocument = computed(() => Boolean(viewerStore.currentDocument))
const recentFiles = computed(() => viewerStore.recentFiles)

const openFile = async () => {
  await viewerStore.pickAndOpenFile()
}

const continueReading = async () => {
  if (!viewerStore.currentDocument) {
    return
  }

  await router.push('/reader')
}

const openRecentFile = async (path: string) => {
  await viewerStore.openRecentFile(path)
}

const formatOpenedAt = (value: number) => recentFileFormatter.format(value)
</script>

<template>
  <section class="welcome-view">
    <div class="welcome-view__hero panel-glass panel-glass--hero">
      <div class="eyebrow-row">
        <span class="eyebrow-pill">PDF.js Desktop</span>
        <span class="eyebrow-note">本地文件阅读器</span>
      </div>
      <h1>为桌面阅读而设计的真实 PDF 工作台</h1>
      <p>
        通过文件选择器、拖拽到窗口、应用菜单的最近打开，或命令行传入路径直接打开本地 PDF。左侧目录树、页码状态和最近文件列表会自动保持同步。
      </p>

      <div class="hero-actions">
        <button
          class="hero-button hero-button--primary"
          @click="openFile"
        >
          打开本地 PDF
        </button>
        <button
          v-if="hasDocument"
          class="hero-button"
          @click="continueReading"
        >
          返回阅读器
        </button>
      </div>

      <div class="dropzone-card">
        <div>
          <strong>拖拽导入</strong>
          <p>把 PDF 直接拖进窗口任意位置即可打开，阅读状态会切换到新文档，最近文件列表也会自动更新。</p>
        </div>
        <span class="dropzone-card__chip">仅支持 PDF</span>
      </div>
    </div>

    <div class="welcome-view__column">
      <section class="panel-glass panel-glass--soft recent-panel">
        <div class="panel-header">
          <div>
            <h2>最近打开</h2>
            <p>最近文件保存在本机，失效路径会在加载时自动移除。</p>
          </div>
          <span class="panel-badge">{{ recentFiles.length }} 项</span>
        </div>

        <div
          v-if="recentFiles.length"
          class="recent-list"
        >
          <button
            v-for="file in recentFiles"
            :key="file.path"
            class="recent-file"
            @click="openRecentFile(file.path)"
          >
            <div class="recent-file__copy">
              <strong>{{ file.name }}</strong>
              <p>{{ file.path }}</p>
            </div>
            <span class="recent-file__time">{{ formatOpenedAt(file.openedAt) }}</span>
          </button>
        </div>
        <div
          v-else
          class="recent-empty"
        >
          <strong>还没有最近文件</strong>
          <p>打开过的 PDF 会出现在这里，也能从应用菜单里再次打开。</p>
        </div>
      </section>

      <section class="panel-glass panel-glass--soft feature-panel">
        <div class="panel-header">
          <div>
            <h2>本期已支持</h2>
            <p>围绕真实文档阅读的核心链路收敛到同一套状态流。</p>
          </div>
        </div>

        <div class="feature-grid">
          <article class="feature-card">
            <strong>文件入口</strong>
            <p>文件选择器、拖拽到窗口、命令行路径打开和最近文件复用都已接到同一个文档加载流程。</p>
          </article>
          <article class="feature-card">
            <strong>页码同步</strong>
            <p>翻页按钮、首页末页、页码输入和滚动阅读始终映射到同一个当前页。</p>
          </article>
          <article class="feature-card">
            <strong>目录导航</strong>
            <p>读取 PDF outline 目录，点击后可准确跳转到对应页码。</p>
          </article>
          <article class="feature-card">
            <strong>主题切换</strong>
            <p>支持浅色、暗色与跟随系统，并会记住你上次使用的界面外观。</p>
          </article>
        </div>
      </section>

      <section class="panel-glass info-panel">
        <div class="panel-header">
          <div>
            <h2>打开方式</h2>
            <p>推荐先从文件选择器开始，也支持外部路径唤起和最近文件快速重开。</p>
          </div>
        </div>

        <div class="info-list">
          <div class="info-row">
            <strong>{{ viewerStore.modifierKey }} + O</strong>
            <p>通过顶部工具栏或应用菜单调出系统文件选择器。</p>
          </div>
          <div class="info-row">
            <strong>最近打开</strong>
            <p>启动页和应用菜单都会展示最近文件，点击即可重新进入阅读器。</p>
          </div>
          <div class="info-row">
            <strong>命令行路径</strong>
            <p>支持以 `PdfView.exe C:\docs\sample.pdf` 的方式启动并直接进入阅读器。</p>
          </div>
        </div>
      </section>
    </div>
  </section>
</template>

<style scoped>
.welcome-view {
  display: grid;
  grid-template-columns: minmax(420px, 1.05fr) minmax(420px, 0.95fr);
  gap: 22px;
  height: 100%;
  padding: 24px;
}

.panel-glass {
  border: 1px solid var(--border-soft);
  border-radius: 28px;
  background: var(--bg-card);
  box-shadow: var(--shadow-lg);
  backdrop-filter: blur(24px);
}

.panel-glass--hero {
  position: relative;
  overflow: hidden;
  padding: 36px;
  background: var(--bg-hero);
}

.panel-glass--soft {
  background: var(--bg-hero-soft);
}

.welcome-view__column {
  display: grid;
  gap: 22px;
  min-height: 0;
}

.eyebrow-row {
  display: flex;
  align-items: center;
  gap: 12px;
}

.eyebrow-pill {
  display: inline-flex;
  align-items: center;
  height: 30px;
  padding: 0 12px;
  border-radius: 999px;
  color: var(--text-inverse);
  background: var(--bg-hero-badge);
}

.eyebrow-note {
  color: var(--text-secondary);
}

h1 {
  margin: 22px 0 14px;
  max-width: 12ch;
  font-size: clamp(36px, 5vw, 58px);
  line-height: 1.02;
  letter-spacing: -0.04em;
}

p {
  margin: 0;
  color: var(--text-secondary);
  line-height: 1.7;
}

.hero-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 14px;
  margin-top: 28px;
}

.hero-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 48px;
  padding: 0 18px;
  border: 1px solid var(--border-soft);
  border-radius: 999px;
  color: var(--text-primary);
  background: var(--bg-chip);
  box-shadow: var(--shadow-sm);
}

.hero-button--primary {
  color: var(--text-inverse);
  background: var(--bg-accent);
}

.dropzone-card {
  display: flex;
  justify-content: space-between;
  gap: 16px;
  margin-top: 34px;
  padding: 18px 20px;
  border: 1px dashed var(--border-dashed);
  border-radius: 22px;
  background: var(--bg-dropzone);
}

.dropzone-card strong,
.panel-header h2,
.feature-card strong,
.info-row strong,
.recent-file__copy strong,
.recent-empty strong {
  display: block;
  margin-bottom: 6px;
  font-size: 16px;
}

.dropzone-card__chip,
.panel-badge {
  display: inline-flex;
  align-items: center;
  height: 28px;
  padding: 0 10px;
  border-radius: 999px;
  background: var(--bg-chip-muted);
  color: var(--text-secondary);
}

.panel-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 16px;
  padding: 24px 24px 0;
}

.panel-header h2 {
  margin: 0;
}

.recent-panel,
.feature-panel,
.info-panel {
  display: grid;
  gap: 18px;
}

.recent-list,
.feature-grid,
.info-list {
  display: grid;
  gap: 14px;
  padding: 0 24px 24px;
}

.feature-grid {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}

.recent-file,
.feature-card,
.info-row,
.recent-empty {
  padding: 18px;
  border: 1px solid var(--border-soft);
  border-radius: 22px;
  background: var(--bg-card-strong);
  box-shadow: var(--shadow-md);
}

.recent-file {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  text-align: left;
}

.recent-file:hover {
  transform: translateY(-1px);
  border-color: var(--border-accent);
  background: var(--bg-chip-hover);
}

.recent-file__copy {
  min-width: 0;
}

.recent-file__copy p {
  overflow: hidden;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  word-break: break-all;
}

.recent-file__time {
  flex-shrink: 0;
  font-size: 12px;
  color: var(--text-tertiary);
}

.recent-empty {
  margin: 0 24px 24px;
}

@media (max-width: 1180px) {
  .welcome-view {
    grid-template-columns: 1fr;
    overflow: auto;
  }
}

@media (max-width: 780px) {
  .welcome-view {
    padding: 16px;
  }

  .feature-grid {
    grid-template-columns: 1fr;
  }

  .dropzone-card,
  .recent-file {
    flex-direction: column;
  }
}
</style>