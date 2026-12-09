import type { SetLog } from './types.ts'

/** Epley estimated 1RM: weight × (1 + reps / 30). */
export function estimatedOneRm(weight: number, reps: number) {
  if (weight <= 0 || reps <= 0) return null
  return weight * (1 + reps / 30)
}

export function bestEstimatedOneRm(logs: SetLog[]) {
  const values = logs
    .map((log) =>
      log.weight == null || log.reps == null ? null : estimatedOneRm(log.weight, log.reps),
    )
    .filter((value): value is number => value != null)
  return values.length > 0 ? Math.max(...values) : null
}
