<script setup lang="ts">
defineProps<{
  activeTab: 'outline' | 'thumbnails'
}>()

defineEmits<{
  change: [tab: 'outline' | 'thumbnails']
}>()
</script>

<template>
  <div class="sidebar-tabs">
    <button
      :class="['sidebar-tabs__button', { 'is-active': activeTab === 'thumbnails' }]"
      @click="$emit('change', 'thumbnails')"
    >
      缩略图
    </button>
    <button
      :class="['sidebar-tabs__button', { 'is-active': activeTab === 'outline' }]"
      @click="$emit('change', 'outline')"
    >
      目录
    </button>
    <button class="sidebar-tabs__button sidebar-tabs__button--disabled">书签</button>
  </div>
</template>

<style scoped>
.sidebar-tabs {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 11px 12px;
  border-bottom: 1px solid var(--border-soft);
}

.sidebar-tabs__button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 36px;
  padding: 0 16px;
  border-radius: 18px;
  font-size: 13px;
  color: var(--text-secondary);
  background: transparent;
}

.sidebar-tabs__button:hover {
  background: rgba(255, 255, 255, 0.52);
}

.is-active {
  color: var(--text-primary);
  background: rgba(255, 255, 255, 0.92);
  box-shadow: var(--shadow-md);
}

.sidebar-tabs__button--disabled {
  color: var(--text-tertiary);
  cursor: default;
}
</style>
