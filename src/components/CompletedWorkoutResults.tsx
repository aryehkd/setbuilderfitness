import { useEffect, useMemo, useState } from 'react'
import { Card } from './ui.tsx'
import { loggingValueLabel } from './WorkoutEditorUtils.ts'
import { api } from '../lib/api.ts'
import { bestEstimatedOneRm } from '../../shared/resultMetrics.ts'
import type {
  MovementResultHistoryById,
  MovementResultPoint,
  PrescribedExercise,
  Session,
  SetLog,
} from '../../shared/types.ts'

function displayNumber(value: number | null) {
  return value == null ? '—' : Number.isInteger(value) ? String(value) : value.toFixed(1)
}

function metricDelta(current: number | null, previous: number | null, label: string) {
  if (current == null || previous == null) return null
  const delta = current - previous
  if (delta === 0) return { text: `${label} unchanged`, positive: false }
  return {
    text: `${label} ${delta > 0 ? '+' : ''}${displayNumber(delta)}`,
    positive: delta > 0,
  }
}

function TrendChart({
  points,
  metric,
  label,
  yAxisLabel,
  currentSessionId,
}: {
  points: MovementResultPoint[]
  metric: 'bestValue' | 'totalReps' | 'estimatedOneRm'
  label: string
  yAxisLabel: string
  currentSessionId: string
}) {
  const values = points
    .map((point) => ({ point, value: point[metric] }))
    .filter((item): item is { point: MovementResultPoint; value: number } => item.value != null)
  if (values.length === 0) return <p className="text-xs text-muted">No data for {label}.</p>

  const width = 560
  const height = 190
  const padLeft = 62
  const padRight = 18
  const padTop = 18
  const padBottom = 56
  const plotWidth = width - padLeft - padRight
  const plotHeight = height - padTop - padBottom
  const min = Math.min(...values.map((item) => item.value))
  const max = Math.max(...values.map((item) => item.value))
  const range = max - min || 1
  const x = (index: number) =>
    values.length === 1
      ? padLeft + plotWidth / 2
      : padLeft + (index * plotWidth) / (values.length - 1)
  const y = (value: number) => padTop + ((max - value) * plotHeight) / range
  const path = values.map((item, index) => `${x(index)},${y(item.value)}`).join(' ')
  const ticks = max === min ? [max] : [max, (max + min) / 2, min]
  const axisY = padTop + plotHeight

  return (
    <div>
      <div className="mb-1 flex items-baseline justify-between gap-2">
        <p className="text-xs font-medium">{label}</p>
        <p className="text-[10px] text-muted">
          {displayNumber(values[0]!.value)} → {displayNumber(values.at(-1)!.value)}
        </p>
      </div>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-44 w-full rounded-xl bg-ink"
        role="img"
        aria-label={`${label} by workout date`}
      >
        {ticks.map((tick) => (
          <g key={tick}>
            <line
              x1={padLeft}
              y1={y(tick)}
              x2={width - padRight}
              y2={y(tick)}
              stroke="currentColor"
              className="text-line"
            />
            <text
              x={padLeft - 8}
              y={y(tick) + 4}
              textAnchor="end"
              className="fill-muted text-[11px]"
            >
              {displayNumber(tick)}
            </text>
          </g>
        ))}
        <line
          x1={padLeft}
          y1={padTop}
          x2={padLeft}
          y2={axisY}
          stroke="currentColor"
          className="text-line"
        />
        {values.length > 1 ? (
          <polyline
            points={path}
            fill="none"
            stroke="currentColor"
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="text-lime"
          />
        ) : null}
        {values.map((item, index) => (
          <circle
            key={`${item.point.sessionId}-${metric}`}
            cx={x(index)}
            cy={y(item.value)}
            r={item.point.sessionId === currentSessionId ? 5 : 3.5}
            fill="currentColor"
            className={
              item.point.sessionId === currentSessionId ? 'text-white' : 'text-lime'
            }
          >
            <title>
              {item.point.date}: {displayNumber(item.value)}
            </title>
          </circle>
        ))}
        <text
          transform={`rotate(-90 14 ${padTop + plotHeight / 2})`}
          x={14}
          y={padTop + plotHeight / 2}
          textAnchor="middle"
          className="fill-muted text-[11px]"
        >
          {yAxisLabel}
        </text>
        <text x={padLeft} y={axisY + 18} className="fill-muted text-[11px]">
          {values[0]!.point.date}
        </text>
        {values.length > 1 ? (
          <text
            x={width - padRight}
            y={axisY + 18}
            textAnchor="end"
            className="fill-muted text-[11px]"
          >
            {values.at(-1)!.point.date}
          </text>
        ) : null}
        <text
          x={padLeft + plotWidth / 2}
          y={height - 8}
          textAnchor="middle"
          className="fill-muted text-[11px]"
        >
          Workout date
        </text>
      </svg>
    </div>
  )
}

function currentMetrics(logs: SetLog[]) {
  const values = logs
    .map((log) => log.weight)
    .filter((value): value is number => value != null)
  const reps = logs.map((log) => log.reps).filter((value): value is number => value != null)
  return {
    bestValue: values.length > 0 ? Math.max(...values) : null,
    totalReps: reps.length > 0 ? reps.reduce((sum, value) => sum + value, 0) : null,
    estimatedOneRm: bestEstimatedOneRm(logs),
  }
}

function previousPoint(
  points: MovementResultPoint[],
  session: Session,
): MovementResultPoint | null {
  const currentIndex = points.findIndex((point) => point.sessionId === session.id)
  if (currentIndex > 0) return points[currentIndex - 1]!
  if (currentIndex === 0) return null
  return points.filter((point) => point.date < session.scheduledDate).at(-1) ?? null
}

function MovementResult({
  exercise,
  exerciseIndex,
  session,
  history,
}: {
  exercise: PrescribedExercise
  exerciseIndex: number
  session: Session
  history: MovementResultPoint[]
}) {
  const logs = session.logs
    .filter((log) => log.exerciseIndex === exerciseIndex)
    .sort((a, b) => a.setIndex - b.setIndex)
  const metrics = currentMetrics(logs)
  const previous = previousPoint(history, session)
  const valueLabel = loggingValueLabel(exercise)
  const repsLabel = exercise.method === 'timed' ? 'Seconds' : 'Reps'
  const showEstimatedOneRm =
    exercise.method !== 'timed' && (exercise.loggingValueLabel ?? 'weight') === 'weight'
  const changes = [
    showEstimatedOneRm
      ? metricDelta(metrics.estimatedOneRm, previous?.estimatedOneRm ?? null, 'Est. 1RM')
      : null,
    metricDelta(metrics.bestValue, previous?.bestValue ?? null, valueLabel),
    metricDelta(metrics.totalReps, previous?.totalReps ?? null, repsLabel),
  ].filter((change): change is NonNullable<typeof change> => change != null)

  return (
    <Card className="space-y-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="font-semibold">{exercise.movementName}</h2>
          <p className="text-xs text-muted">
            {logs.length} logged set{logs.length === 1 ? '' : 's'}
            {showEstimatedOneRm && metrics.estimatedOneRm != null
              ? ` · Est. 1RM ${displayNumber(metrics.estimatedOneRm)}`
              : ''}
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {previous ? (
            changes.length > 0 ? (
              changes.map((change) => (
                <span
                  key={change.text}
                  className={`rounded-full px-2 py-1 text-xs ${
                    change.positive ? 'bg-lime/15 text-lime' : 'bg-ink text-muted'
                  }`}
                >
                  {change.text}
                </span>
              ))
            ) : (
              <span className="rounded-full bg-ink px-2 py-1 text-xs text-muted">
                No comparable values
              </span>
            )
          ) : (
            <span className="rounded-full bg-ink px-2 py-1 text-xs text-muted">
              First completed result
            </span>
          )}
        </div>
      </div>

      <div className="space-y-2">
        {logs.map((log) => (
          <div
            key={log.setIndex}
            className="grid grid-cols-[auto_1fr_auto] items-center gap-3 rounded-xl bg-ink px-3 py-2 text-sm"
          >
            <span className="text-xs text-muted">Set {log.setIndex + 1}</span>
            <span>
              {valueLabel} {displayNumber(log.weight)}
            </span>
            <span>
              {repsLabel} {displayNumber(log.reps)}
              {log.rpe != null ? (
                <span className="ml-2 text-xs text-lime">RPE {log.rpe}</span>
              ) : null}
            </span>
          </div>
        ))}
        {logs.length === 0 ? <p className="text-sm text-muted">No values were logged.</p> : null}
      </div>

      <details className="border-t border-line pt-3">
        <summary className="cursor-pointer text-sm font-medium text-muted hover:text-white">
          View all-time progress
        </summary>
        <div className="mt-3 grid gap-4 lg:grid-cols-2">
          <TrendChart
            points={history}
            metric="bestValue"
            label={`Best ${valueLabel}`}
            yAxisLabel={valueLabel}
            currentSessionId={session.id}
          />
          <TrendChart
            points={history}
            metric="totalReps"
            label={`Total ${repsLabel}`}
            yAxisLabel={repsLabel}
            currentSessionId={session.id}
          />
          {showEstimatedOneRm ? (
            <TrendChart
              points={history}
              metric="estimatedOneRm"
              label="Estimated 1RM"
              yAxisLabel="Est. 1RM"
              currentSessionId={session.id}
            />
          ) : null}
        </div>
        {showEstimatedOneRm ? (
          <p className="mt-2 text-[11px] text-muted">
            Estimated 1RM uses the heaviest comparable set: weight × (1 + reps / 30). That lets
            10 reps at 125 compare with 6 reps at 145.
          </p>
        ) : null}
      </details>
    </Card>
  )
}

export function CompletedWorkoutResults({ session }: { session: Session }) {
  const [history, setHistory] = useState<MovementResultHistoryById>({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    void api<MovementResultHistoryById>(`/api/sessions/${session.id}/result-history`)
      .then(setHistory)
      .catch((err) =>
        setError(err instanceof Error ? err.message : 'Could not load movement history'),
      )
      .finally(() => setLoading(false))
  }, [session.id])

  const duration = useMemo(
    () =>
      session.loggedDurationSeconds == null
        ? null
        : Math.round(session.loggedDurationSeconds / 60),
    [session.loggedDurationSeconds],
  )

  return (
    <div className="space-y-3">
      <Card className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs uppercase text-muted">Completed workout</p>
          <p className="font-semibold">
            {session.prescription.exercises.length} movement
            {session.prescription.exercises.length === 1 ? '' : 's'}
            {duration != null ? ` · ${duration} min` : ''}
          </p>
        </div>
        {loading ? <p className="text-sm text-muted">Loading comparisons…</p> : null}
        {error ? <p className="text-sm text-red-300">{error}</p> : null}
      </Card>
      {session.prescription.exercises.map((exercise, exerciseIndex) => (
        <MovementResult
          key={`${exercise.movementId}-${exerciseIndex}`}
          exercise={exercise}
          exerciseIndex={exerciseIndex}
          session={session}
          history={history[exercise.movementId] ?? []}
        />
      ))}
    </div>
  )
}
