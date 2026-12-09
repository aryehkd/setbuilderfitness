import type { LoadPrescriptionConfig } from '../../shared/types'

export function roundTargetWeight(weight: number): number {
  if (!Number.isFinite(weight) || weight <= 0) return 0
  return Math.round(weight / 2.5) * 2.5
}

export function resolveLoadConfig(
  loadConfig: LoadPrescriptionConfig | null | undefined,
  movementId: string,
  estimatedOneRms?: Record<string, number>,
): {
  minWeight: number | null
  maxWeight: number | null
  suggestedWeight: number | null
  baseText: string | null
  resolvedText: string | null
} {
  if (!loadConfig || loadConfig.mode === 'text') {
    return {
      minWeight: null,
      maxWeight: null,
      suggestedWeight: null,
      baseText: null,
      resolvedText: null,
    }
  }
  const refId = loadConfig.referenceMovementId || movementId
  const refLabel =
    loadConfig.referenceMovementId && loadConfig.referenceMovementName
      ? ` of ${loadConfig.referenceMovementName}`
      : ''
  const oneRm = estimatedOneRms?.[refId] ?? null

  if (loadConfig.mode === 'percent_1rm') {
    const pct = loadConfig.percentMin
    if (pct == null || !Number.isFinite(pct) || pct <= 0) {
      return {
        minWeight: null,
        maxWeight: null,
        suggestedWeight: null,
        baseText: null,
        resolvedText: null,
      }
    }
    const baseText = `${pct}%${refLabel} 1RM`
    if (oneRm != null && oneRm > 0) {
      const target = roundTargetWeight((oneRm * pct) / 100)
      return {
        minWeight: target,
        maxWeight: target,
        suggestedWeight: target,
        baseText,
        resolvedText: `${baseText} (~${target})`,
      }
    }
    return {
      minWeight: null,
      maxWeight: null,
      suggestedWeight: null,
      baseText,
      resolvedText: baseText,
    }
  }

  // percent_1rm_range
  const minPct = loadConfig.percentMin
  const maxPct = loadConfig.percentMax
  if (
    minPct == null ||
    maxPct == null ||
    !Number.isFinite(minPct) ||
    !Number.isFinite(maxPct) ||
    minPct <= 0 ||
    maxPct <= 0
  ) {
    return {
      minWeight: null,
      maxWeight: null,
      suggestedWeight: null,
      baseText: null,
      resolvedText: null,
    }
  }
  const low = Math.min(minPct, maxPct)
  const high = Math.max(minPct, maxPct)
  const baseText = `${low}–${high}%${refLabel} 1RM`
  if (oneRm != null && oneRm > 0) {
    const minW = roundTargetWeight((oneRm * low) / 100)
    const maxW = roundTargetWeight((oneRm * high) / 100)
    return {
      minWeight: minW,
      maxWeight: maxW,
      suggestedWeight: minW,
      baseText,
      resolvedText: `${baseText} (~${minW}–${maxW})`,
    }
  }
  return {
    minWeight: null,
    maxWeight: null,
    suggestedWeight: null,
    baseText,
    resolvedText: baseText,
  }
}

export function formatLoadDisplay(
  loadPrescription: string | null | undefined,
  loadConfig: LoadPrescriptionConfig | null | undefined,
  movementId: string,
  estimatedOneRms?: Record<string, number>,
): string | null {
  if (loadConfig && loadConfig.mode !== 'text') {
    const resolved = resolveLoadConfig(loadConfig, movementId, estimatedOneRms)
    if (resolved.resolvedText) return resolved.resolvedText
  }
  const trimmed = loadPrescription?.trim()
  return trimmed ? trimmed : null
}

/** Parse a plain numeric weight from a free-text loadPrescription (e.g. "135", "135 lb", "60 kg"). */
export function parsePrescribedNumericWeight(loadPrescription: string | null | undefined): number | null {
  if (!loadPrescription) return null
  const match = loadPrescription.trim().match(/^(\d+(?:\.\d+)?)\s*(?:lb|lbs|kg|kgs|#)?$/i)
  if (!match) return null
  const num = Number(match[1])
  return Number.isFinite(num) && num > 0 ? num : null
}
