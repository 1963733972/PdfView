<script setup lang="ts">
import type { ViewerErrorState } from '@shared/types'

defineProps<{
  error: ViewerErrorState
}>()

defineEmits<{
  close: []
}>()
</script>

<template>
  <div class="feedback-dialog__overlay">
    <div class="feedback-dialog">
      <div :class="['feedback-dialog__icon', `feedback-dialog__icon--${error.tone}`]"></div>
      <strong>{{ error.title }}</strong>
      <p>{{ error.message }}</p>
      <button @click="$emit('close')">知道了</button>
    </div>
  </div>
</template>

<style scoped>
.feedback-dialog__overlay {
  position: fixed;
  inset: 0;
  z-index: 20;
  display: grid;
  place-items: center;
  background: var(--bg-dialog-overlay);
  backdrop-filter: blur(10px);
}

.feedback-dialog {
  width: min(420px, calc(100vw - 32px));
  padding: 28px;
  border: 1px solid var(--border-soft);
  border-radius: 28px;
  text-align: center;
  background: var(--bg-dialog);
  box-shadow: var(--shadow-xl);
}

.feedback-dialog__icon {
  width: 56px;
  height: 56px;
  margin: 0 auto 16px;
  border-radius: 18px;
}

.feedback-dialog__icon--critical {
  background: linear-gradient(135deg, rgba(255, 112, 112, 0.92), rgba(255, 153, 153, 0.72));
}

.feedback-dialog__icon--warning {
  background: linear-gradient(135deg, rgba(255, 195, 94, 0.92), rgba(255, 220, 150, 0.72));
}

.feedback-dialog strong {
  display: block;
  margin-bottom: 10px;
  font-size: 22px;
}

.feedback-dialog p {
  margin: 0;
  color: var(--text-secondary);
  line-height: 1.7;
}

.feedback-dialog button {
  margin-top: 24px;
  height: 44px;
  padding: 0 16px;
  border-radius: 999px;
  color: var(--text-inverse);
  background: var(--bg-accent);
}
</style>