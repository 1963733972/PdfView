<script setup lang="ts">
import { computed, onMounted, watch } from 'vue'
import PdfThumbnailCard from '@renderer/components/PdfThumbnailCard.vue'
import type { PdfDocumentSession } from '@renderer/stores/viewer'

const props = defineProps<{
  document: PdfDocumentSession
  currentPage: number
  thumbnailCache: Record<number, string>
}>()

const emit = defineEmits<{
  select: [page: number]
  requestThumbnail: [page: number]
}>()

const items = computed(() =>
  Array.from({ length: props.document.totalPages }, (_, index) => ({
    page: index + 1,
    label: props.document.pageLabels?.[index] ?? `P.${String(index + 1).padStart(2, '0')}`
  }))
)

const warmInitialThumbnails = () => {
  const warmCount = Math.min(props.document.totalPages, 8)

  for (let page = 1; page <= warmCount; page += 1) {
    emit('requestThumbnail', page)
  }
}

onMounted(() => {
  warmInitialThumbnails()
})

watch(
  () => props.document.key,
  () => {
    warmInitialThumbnails()
  }
)
</script>

<template>
  <div class="thumbnail-rail">
    <div
      v-for="item in items"
      :key="`${document.key}-${item.page}`"
      class="thumbnail-rail__item"
      :data-page="item.page"
    >
      <PdfThumbnailCard
        :page-number="item.page"
        :label="item.label"
        :current-page="currentPage"
        :preview-url="thumbnailCache[item.page]"
        @select="$emit('select', $event)"
        @visible="$emit('requestThumbnail', $event)"
      />
    </div>
  </div>
</template>

<style scoped>
.thumbnail-rail {
  display: grid;
  gap: 10px;
  height: 100%;
  min-height: 0;
  padding: 12px 10px 16px;
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-gutter: stable;
  scrollbar-width: thin;
  scrollbar-color: rgba(32, 36, 42, 0.22) transparent;
}

.thumbnail-rail__item {
  min-width: 0;
}

.thumbnail-rail::-webkit-scrollbar {
  width: 10px;
}

.thumbnail-rail::-webkit-scrollbar-track {
  background: transparent;
}

.thumbnail-rail::-webkit-scrollbar-thumb {
  border: 3px solid transparent;
  border-radius: 999px;
  background: rgba(32, 36, 42, 0.16);
  background-clip: padding-box;
}
</style>
