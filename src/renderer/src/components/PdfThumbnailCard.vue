<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'

const props = defineProps<{
  pageNumber: number
  label: string
  currentPage: number
  previewUrl?: string
}>()

const emit = defineEmits<{
  select: [page: number]
  visible: [page: number]
}>()

const cardRef = ref<HTMLButtonElement | null>(null)
let observer: IntersectionObserver | null = null
let hasRequestedPreview = false

onMounted(() => {
  if (!cardRef.value) {
    return
  }

  observer = new IntersectionObserver(
    (entries) => {
      const isVisible = entries.some((entry) => entry.isIntersecting)

      if (isVisible && !hasRequestedPreview) {
        hasRequestedPreview = true
        emit('visible', props.pageNumber)
      }
    },
    {
      rootMargin: '280px 0px'
    }
  )

  observer.observe(cardRef.value)
})

onBeforeUnmount(() => {
  observer?.disconnect()
})
</script>

<template>
  <button
    ref="cardRef"
    :class="['thumbnail-card', { 'is-active': pageNumber === currentPage }]"
    @click="$emit('select', pageNumber)"
  >
    <div class="thumbnail-card__header">
      <strong>第 {{ pageNumber }} 页</strong>
      <small>{{ label }}</small>
    </div>
    <div class="thumbnail-card__preview">
      <img
        v-if="previewUrl"
        :src="previewUrl"
        :alt="`第 ${pageNumber} 页缩略图`"
      />
      <span v-else>生成缩略图中</span>
    </div>
  </button>
</template>

<style scoped>
.thumbnail-card {
  display: grid;
  gap: 10px;
  padding: 14px;
  border: 1px solid rgba(32, 36, 42, 0.06);
  border-radius: 18px;
  text-align: left;
  background: rgba(255, 255, 255, 0.66);
}

.thumbnail-card__header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
}

.thumbnail-card__header strong {
  font-size: 13px;
  font-weight: 610;
}

.thumbnail-card__header small {
  font-size: 11.5px;
  color: var(--text-tertiary);
}

.thumbnail-card__preview {
  display: grid;
  place-items: center;
  min-height: 144px;
  border-radius: 14px;
  overflow: hidden;
  font-size: 11.5px;
  color: var(--text-tertiary);
  background: linear-gradient(180deg, rgba(255, 255, 255, 0.98), rgba(244, 246, 249, 0.96));
  box-shadow: inset 0 0 0 1px rgba(32, 36, 42, 0.05);
}

.thumbnail-card__preview img {
  display: block;
  width: 100%;
  height: auto;
}

.is-active {
  border-color: rgba(20, 150, 255, 0.24);
  background: rgba(240, 247, 255, 0.82);
  box-shadow: 0 12px 22px rgba(19, 85, 153, 0.08);
}
</style>

