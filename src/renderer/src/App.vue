<script setup lang="ts">
import { onMounted, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import AppShell from '@renderer/components/AppShell.vue'
import { useViewerStore } from '@renderer/stores/viewer'

const viewerStore = useViewerStore()
const router = useRouter()
const route = useRoute()

onMounted(() => {
  void viewerStore.initialize()
})

watch(
  [() => viewerStore.loadState, () => viewerStore.currentDocument],
  async ([loadState, currentDocument]) => {
    if ((loadState === 'loading' || currentDocument) && route.name !== 'reader') {
      await router.push('/reader')
    }
  },
  { immediate: true }
)
</script>

<template>
  <AppShell />
</template>
