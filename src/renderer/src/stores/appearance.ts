import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import type { ThemePreference, ThemeState } from '@shared/types'
import { documentAdapter } from '@renderer/adapters/documentAdapter'

const themeLabelMap: Record<ThemePreference, string> = {
  system: '系统',
  light: '浅色',
  dark: '暗色'
}

const resolveFallbackThemeState = (preference: ThemePreference): ThemeState => {
  const prefersDark =
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-color-scheme: dark)').matches
      : false

  return {
    preference,
    activeTheme: preference === 'dark' || (preference === 'system' && prefersDark) ? 'dark' : 'light'
  }
}

const applyThemeToDocument = (state: ThemeState) => {
  const root = document.documentElement
  root.dataset.theme = state.activeTheme
  root.dataset.themePreference = state.preference
  root.style.colorScheme = state.activeTheme
}

export const useAppearanceStore = defineStore('appearance', () => {
  const preference = ref<ThemePreference>('system')
  const activeTheme = ref<ThemeState['activeTheme']>('light')
  const initialized = ref(false)

  const themeLabel = computed(() => themeLabelMap[preference.value])
  const activeThemeLabel = computed(() => (activeTheme.value === 'dark' ? '暗色' : '浅色'))

  const applyState = (state: ThemeState) => {
    preference.value = state.preference
    activeTheme.value = state.activeTheme
    applyThemeToDocument(state)
  }

  const initialize = async () => {
    if (initialized.value) {
      return
    }

    initialized.value = true
    documentAdapter.onThemeChanged((state) => {
      applyState(state)
    })

    try {
      applyState(await documentAdapter.getThemeState())
    } catch {
      applyState(resolveFallbackThemeState(preference.value))
    }
  }

  const setThemePreference = async (nextPreference: ThemePreference) => {
    try {
      const state = await documentAdapter.setThemePreference(nextPreference)
      applyState(state)
      return state
    } catch {
      const fallbackState = resolveFallbackThemeState(nextPreference)
      applyState(fallbackState)
      return fallbackState
    }
  }

  return {
    preference,
    activeTheme,
    themeLabel,
    activeThemeLabel,
    initialize,
    setThemePreference
  }
})