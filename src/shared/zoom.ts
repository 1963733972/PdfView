import type { ZoomModePreset, ZoomPreset } from './types.js'

export const defaultZoomPreset: ZoomPreset = 'fit-width'
export const minZoomPercent = 50
export const maxZoomPercent = 400
export const wheelZoomStep = 10

const zoomModeLabels: Record<ZoomModePreset, string> = {
  'fit-page': '整页',
  'fit-width': '适应宽度',
  actual: '实际大小'
}

const percentageZoomPattern = /^(\d+(?:\.\d+)?)%$/

const clampZoomPercent = (value: number) => Math.min(Math.max(Math.round(value), minZoomPercent), maxZoomPercent)

export const formatZoomPercent = (value: number): ZoomPreset => `${clampZoomPercent(value)}%` as ZoomPreset

export const parseZoomPercent = (value: string): number | null => {
  if (value === 'actual') {
    return 100
  }

  const match = percentageZoomPattern.exec(value.trim())

  if (!match) {
    return null
  }

  const percent = Number.parseFloat(match[1])
  return Number.isFinite(percent) ? clampZoomPercent(percent) : null
}

export const normalizeZoomPreset = (value: unknown, fallback: ZoomPreset = defaultZoomPreset): ZoomPreset => {
  if (value === 'fit-page' || value === 'fit-width' || value === 'actual') {
    return value
  }

  if (typeof value === 'string') {
    const percent = parseZoomPercent(value)

    if (percent !== null) {
      return formatZoomPercent(percent)
    }
  }

  return fallback
}

export const getZoomLabel = (preset: ZoomPreset) => {
  if (preset === 'fit-page' || preset === 'fit-width' || preset === 'actual') {
    return zoomModeLabels[preset]
  }

  return preset
}

export const getScaleValue = (preset: ZoomPreset) => {
  switch (preset) {
    case 'fit-page':
      return 'page-fit'
    case 'fit-width':
      return 'page-width'
    case 'actual':
      return 'page-actual'
    default: {
      const percent = parseZoomPercent(preset)
      return percent === null ? 'page-width' : String(percent / 100)
    }
  }
}

export const stepZoomPreset = (current: ZoomPreset, direction: -1 | 1): ZoomPreset => {
  const basePercent = current === 'fit-page' || current === 'fit-width' ? 100 : (parseZoomPercent(current) ?? 100)
  return formatZoomPercent(basePercent + direction * wheelZoomStep)
}

export const zoomPresetFromScale = (scale: number, presetValue?: unknown): ZoomPreset => {
  if (presetValue === 'page-fit') {
    return 'fit-page'
  }

  if (presetValue === 'page-width') {
    return 'fit-width'
  }

  if (presetValue === 'page-actual' || presetValue === 'actual') {
    return 'actual'
  }

  if (typeof presetValue === 'string') {
    const normalizedPreset = normalizeZoomPreset(presetValue)

    if (normalizedPreset !== defaultZoomPreset || presetValue === defaultZoomPreset) {
      return normalizedPreset
    }
  }

  return formatZoomPercent(scale * 100)
}