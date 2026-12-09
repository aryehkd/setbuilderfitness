import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  Button,
  CheckIcon,
  Field,
  NumericTextInput,
  Select,
  SpinnerIcon,
  TextInput,
  type ButtonActionStatus,
} from './ui.tsx'
import type {
  LoadPrescriptionConfig,
  LoadPrescriptionMode,
  Movement,
  Tempo,
} from '../../shared/types.ts'
import { resolveLoadConfig } from '../lib/oneRm.ts'

export type SaveDefaultStatus = 'idle' | 'saving' | 'saved'

export function clearCompletedDefaultSaves(
  current: Record<string, SaveDefaultStatus>,
): Record<string, SaveDefaultStatus> {
  let changed = false
  const next: Record<string, SaveDefaultStatus> = {}
  for (const [key, status] of Object.entries(current)) {
    if (status === 'saving') next[key] = 'saving'
    else changed = true
  }
  return changed ? next : current
}

function defaultButtonStatus(status: SaveDefaultStatus): ButtonActionStatus {
  if (status === 'saving') return 'pending'
  if (status === 'saved') return 'success'
  return 'idle'
}

export { CheckIcon, SpinnerIcon }

export function SaveDefaultButton({
  status = 'idle',
  onClick,
  label = 'save config as default',
}: {
  status?: SaveDefaultStatus
  onClick: () => void
  label?: string
}) {
  return (
    <Button
      type="button"
      variant="ghost"
      className="gap-2"
      status={defaultButtonStatus(status)}
      disabled={status === 'saving'}
      aria-label={status === 'saved' ? `${label} (saved)` : label}
      onClick={onClick}
    >
      {label}
    </Button>
  )
}

/**
 * Yes/No switch. When onChange returns a promise the chosen side shows a
 * spinner until it settles, so slow saves are not mistaken for a dead click.
 */
export function Toggle({
  value,
  onChange,
}: {
  value: boolean
  onChange: (next: boolean) => void | Promise<void>
}) {
  const [pending, setPending] = useState<boolean | null>(null)
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  const choose = async (next: boolean) => {
    if (pending != null) return
    const result = onChange(next)
    if (!(result instanceof Promise)) return
    setPending(next)
    try {
      await result
    } finally {
      if (mounted.current) setPending(null)
    }
  }

  const option = (next: boolean, label: string) => (
    <button
      type="button"
      disabled={pending != null}
      aria-busy={pending === next}
      className={`inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg px-4 py-1.5 disabled:opacity-60 ${
        value === next ? 'bg-lime text-accent-contrast' : 'text-muted'
      }`}
      onClick={() => void choose(next)}
    >
      {pending === next ? <SpinnerIcon /> : null}
      {label}
    </button>
  )

  return (
    <div className="inline-flex rounded-xl border border-line p-1 text-sm">
      {option(false, 'No')}
      {option(true, 'Yes')}
    </div>
  )
}

export function ModeToggle<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T
  options: { value: T; label: string }[]
  onChange: (next: T) => void
}) {
  return (
    <div className="inline-flex shrink-0 rounded-xl border border-line p-1 text-sm">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          className={`min-h-11 whitespace-nowrap rounded-lg px-3 py-1.5 sm:px-4 ${
            value === option.value ? 'bg-lime text-accent-contrast' : 'text-muted'
          }`}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  )
}

export function TempoFields({
  value,
  onChange,
}: {
  value: Tempo
  onChange: (next: Tempo, persist?: boolean) => void
}) {
  const num = (raw: string) => (raw ? Number(raw) : null)
  return (
    <div className="grid gap-3 sm:grid-cols-4">
      <Field label="Time down (s)">
        <NumericTextInput
          value={value.eccentric ?? ''}
          onChange={(e) => onChange({ ...value, eccentric: num(e.target.value) })}
          onBlur={(e) => onChange({ ...value, eccentric: num(e.target.value) }, true)}
        />
      </Field>
      <Field label="Pause (s)">
        <NumericTextInput
          value={value.pauseBottom ?? ''}
          onChange={(e) => onChange({ ...value, pauseBottom: num(e.target.value) })}
          onBlur={(e) => onChange({ ...value, pauseBottom: num(e.target.value) }, true)}
        />
      </Field>
      <Field label="Time up (s)">
        <NumericTextInput
          value={value.concentric ?? ''}
          onChange={(e) => onChange({ ...value, concentric: num(e.target.value) })}
          onBlur={(e) => onChange({ ...value, concentric: num(e.target.value) }, true)}
        />
      </Field>
      <Field label="Pause top (s)">
        <NumericTextInput
          value={value.pauseTop ?? ''}
          onChange={(e) => onChange({ ...value, pauseTop: num(e.target.value) })}
          onBlur={(e) => onChange({ ...value, pauseTop: num(e.target.value) }, true)}
        />
      </Field>
    </div>
  )
}

export type DurationUnit = 's' | 'min'

const durationUnitCache = new Map<string, DurationUnit>()

function readDurationUnit(key?: string): DurationUnit {
  if (!key) return 's'
  const cached = durationUnitCache.get(key)
  if (cached) return cached
  try {
    const stored = window.localStorage.getItem(`duration-unit:${key}`)
    if (stored === 'min' || stored === 's') {
      durationUnitCache.set(key, stored)
      return stored
    }
  } catch {
    // Ignore storage errors (private browsing / SSR).
  }
  return 's'
}

function writeDurationUnit(key: string | undefined, unit: DurationUnit) {
  if (!key) return
  durationUnitCache.set(key, unit)
  try {
    window.localStorage.setItem(`duration-unit:${key}`, unit)
  } catch {
    // Ignore storage errors.
  }
}

function formatDuration(seconds: number | null | undefined, unit: DurationUnit) {
  if (seconds == null) return ''
  return unit === 's' ? String(seconds) : String(Number((seconds / 60).toFixed(2)))
}

function parseDuration(raw: string, unit: DurationUnit): number | null {
  if (raw.trim() === '') return null
  const amount = Number(raw)
  if (!Number.isFinite(amount)) return null
  return Math.round(unit === 's' ? amount : amount * 60)
}

/**
 * Compact duration box with an s / min toggle. The value is always seconds;
 * the toggle only changes how the number is shown and typed. Defaults to seconds.
 */
export function DurationInput({
  label,
  value,
  onChange,
  onBlur,
  placeholder,
  disabled = false,
  preferenceKey,
}: {
  label: string
  /** Stored value in seconds. */
  value: number | null | undefined
  onChange: (seconds: number | null) => void
  onBlur?: (seconds: number | null) => void
  placeholder?: string
  disabled?: boolean
  /** Optional stable key so the s/min choice is remembered for this movement/field. */
  preferenceKey?: string
}) {
  const [unit, setUnit] = useState<DurationUnit>(() => readDurationUnit(preferenceKey))
  const [draft, setDraft] = useState(() => formatDuration(value, readDurationUnit(preferenceKey)))
  const focused = useRef(false)

  useEffect(() => {
    setUnit(readDurationUnit(preferenceKey))
  }, [preferenceKey])

  useEffect(() => {
    if (!focused.current) setDraft(formatDuration(value, unit))
  }, [value, unit])

  const chooseUnit = (next: DurationUnit) => {
    setUnit(next)
    writeDurationUnit(preferenceKey, next)
  }

  return (
    <div className={`grid grid-cols-2 items-center gap-2 ${disabled ? 'opacity-50' : ''}`}>
      <div className="w-full">
        <TextInput
          aria-label={label}
          inputMode="decimal"
          placeholder={placeholder}
          disabled={disabled}
          value={draft}
          onFocus={() => {
            focused.current = true
          }}
          onChange={(event) => {
            const raw = event.target.value
            if (!/^\d*\.?\d*$/.test(raw)) return
            setDraft(raw)
            onChange(parseDuration(raw, unit))
          }}
          onBlur={(event) => {
            focused.current = false
            const seconds = parseDuration(event.target.value, unit)
            setDraft(formatDuration(seconds, unit))
            onBlur?.(seconds)
          }}
        />
      </div>
      <div
        role="group"
        aria-label={`${label} unit`}
        className="grid w-full grid-cols-2 rounded-xl border border-line p-0.5 text-xs"
      >
        {(
          [
            { value: 's', label: 'seconds' },
            { value: 'min', label: 'minutes' },
          ] as const
        ).map((option) => (
          <button
            key={option.value}
            type="button"
            disabled={disabled}
            aria-pressed={unit === option.value}
            className={`min-h-11 rounded-lg px-2.5 text-center ${
              unit === option.value
                ? 'bg-lime text-accent-contrast'
                : 'text-muted hover:text-white'
            }`}
            onClick={() => chooseUnit(option.value)}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  )
}

export function InfoTip({
  label,
  children,
  align = 'left',
}: {
  label: string
  children: ReactNode
  /** Which corner of the tooltip is pinned to the icon. */
  align?: 'left' | 'right'
}) {
  const [anchor, setAnchor] = useState<{ left?: number; right?: number; top: number } | null>(null)

  const show = (event: { currentTarget: HTMLElement }) => {
    const rect = event.currentTarget.getBoundingClientRect()
    setAnchor(
      align === 'right'
        ? { right: window.innerWidth - rect.right, top: rect.bottom + 8 }
        : { left: rect.left, top: rect.bottom + 8 },
    )
  }

  return (
    <span className="inline-flex">
      <button
        type="button"
        aria-label={label}
        className="flex h-4 w-4 items-center justify-center rounded-full border border-line text-[10px] leading-none text-muted hover:border-muted hover:text-white"
        onMouseEnter={show}
        onMouseLeave={() => setAnchor(null)}
        onFocus={show}
        onBlur={() => setAnchor(null)}
      >
        i
      </button>
      {anchor ? (
        <span
          role="tooltip"
          style={{ left: anchor.left, right: anchor.right, top: anchor.top }}
          className="pointer-events-none fixed z-30 w-72 rounded-xl border border-line bg-ink p-3 text-[11px] font-normal normal-case leading-relaxed tracking-normal text-muted shadow-lg"
        >
          {children}
        </span>
      ) : null}
    </span>
  )
}

export function BlockDragHelp() {
  return (
    <InfoTip label="How dragging blocks works">
      Drag a movement by its handle, then drop it on:
      <span className="mt-2 block">
        <span className="block">
          <strong className="text-white">A line</strong> to move it there. Dragging a
          superset&rsquo;s first movement moves the whole group.
        </span>
        <span className="mt-1 block">
          <strong className="text-white">Another movement</strong> to superset them; the
          highlighted letter previews the result.
        </span>
        <span className="mt-1 block">
          Leaving a superset drops the movement out of it, and a group left with one
          movement becomes a single again.
        </span>
      </span>
    </InfoTip>
  )
}

const LOAD_MODES: { value: LoadPrescriptionMode; label: string }[] = [
  { value: 'text', label: 'Text' },
  { value: 'percent_1rm', label: '% 1RM' },
  { value: 'percent_1rm_range', label: '% range' },
]

export function LoadPrescriptionField({
  label = 'Load prescription',
  loadPrescription,
  loadConfig,
  movementId,
  movements,
  estimatedOneRms,
  onChange,
  onBlur,
  compact = false,
}: {
  label?: string
  loadPrescription: string | null | undefined
  loadConfig: LoadPrescriptionConfig | null | undefined
  movementId: string
  movements?: Movement[]
  estimatedOneRms?: Record<string, number>
  onChange: (next: {
    loadPrescription: string | null
    loadConfig: LoadPrescriptionConfig | null
  }) => void
  onBlur?: (next: {
    loadPrescription: string | null
    loadConfig: LoadPrescriptionConfig | null
  }) => void
  compact?: boolean
}) {
  const mode: LoadPrescriptionMode = loadConfig?.mode ?? 'text'

  const emit = (
    nextText: string | null,
    nextConfig: LoadPrescriptionConfig | null,
    commit = false,
  ) => {
    const payload = { loadPrescription: nextText, loadConfig: nextConfig }
    onChange(payload)
    if (commit) onBlur?.(payload)
  }

  const handleModeChange = (nextMode: LoadPrescriptionMode) => {
    if (nextMode === 'text') {
      emit(loadPrescription ?? null, null, true)
      return
    }
    const nextConfig: LoadPrescriptionConfig = {
      mode: nextMode,
      percentMin: loadConfig?.percentMin ?? 75,
      percentMax: nextMode === 'percent_1rm_range' ? (loadConfig?.percentMax ?? 85) : null,
      referenceMovementId: loadConfig?.referenceMovementId ?? null,
      referenceMovementName: loadConfig?.referenceMovementName ?? null,
    }
    const resolved = resolveLoadConfig(nextConfig, movementId, estimatedOneRms)
    emit(resolved.baseText ?? loadPrescription ?? null, nextConfig, true)
  }

  const updateConfig = (patch: Partial<LoadPrescriptionConfig>, commit = false) => {
    const nextConfig: LoadPrescriptionConfig = {
      mode,
      percentMin: loadConfig?.percentMin ?? null,
      percentMax: loadConfig?.percentMax ?? null,
      referenceMovementId: loadConfig?.referenceMovementId ?? null,
      referenceMovementName: loadConfig?.referenceMovementName ?? null,
      ...patch,
    }
    const resolved = resolveLoadConfig(nextConfig, movementId, estimatedOneRms)
    emit(resolved.baseText, nextConfig, commit)
  }

  const preview =
    mode !== 'text' ? resolveLoadConfig(loadConfig, movementId, estimatedOneRms) : null

  const modeButtons = (
    <div
      className="grid shrink-0 grid-cols-3 overflow-hidden rounded-xl border border-line bg-ink-2 p-0.5 text-xs"
      role="group"
      aria-label="Load prescription mode"
    >
      {LOAD_MODES.map((opt) => (
        <button
          key={opt.value}
          type="button"
          onClick={() => handleModeChange(opt.value)}
          className={`whitespace-nowrap rounded-lg px-2.5 py-2 font-medium transition ${
            mode === opt.value
              ? 'bg-lime text-ink'
              : 'text-muted hover:text-white'
          }`}
        >
          {opt.label}
        </button>
      ))}
    </div>
  )

  return (
    <div className={compact ? 'space-y-1.5' : 'space-y-2'}>
      <span className="flex items-center gap-1.5 text-xs text-muted">
        {label}
        <InfoTip label="Prescribed load autofill info">
          Numeric weights (e.g. 135, 135 lb, 60 kg) and % of 1RM prescriptions autofill
          as suggested weights for the client. Descriptive text (e.g. moderate, BW) displays
          as a note without autofilling.
        </InfoTip>
      </span>

      <div className="grid grid-cols-1 items-center gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
        {mode === 'text' ? (
          <TextInput
            placeholder="135 lb, moderate, BW..."
            value={loadPrescription ?? ''}
            onChange={(e) => emit(e.target.value || null, null)}
            onBlur={(e) => emit(e.target.value || null, null, true)}
          />
        ) : (
          <div className={mode === 'percent_1rm_range' ? 'grid grid-cols-2 gap-2' : ''}>
            <TextInput
              inputMode="decimal"
              placeholder={mode === 'percent_1rm_range' ? 'Min % (e.g. 70)' : '% of 1RM (e.g. 75)'}
              value={loadConfig?.percentMin ?? ''}
              onChange={(e) => {
                const raw = e.target.value.trim()
                const num = raw === '' ? null : Number(raw)
                if (raw !== '' && !Number.isFinite(num)) return
                updateConfig({ percentMin: num })
              }}
              onBlur={(e) => {
                const raw = e.target.value.trim()
                const num = raw === '' ? null : Number(raw)
                updateConfig({ percentMin: Number.isFinite(num) ? num : null }, true)
              }}
            />
            {mode === 'percent_1rm_range' && (
              <TextInput
                inputMode="decimal"
                placeholder="Max % (e.g. 80)"
                value={loadConfig?.percentMax ?? ''}
                onChange={(e) => {
                  const raw = e.target.value.trim()
                  const num = raw === '' ? null : Number(raw)
                  if (raw !== '' && !Number.isFinite(num)) return
                  updateConfig({ percentMax: num })
                }}
                onBlur={(e) => {
                  const raw = e.target.value.trim()
                  const num = raw === '' ? null : Number(raw)
                  updateConfig({ percentMax: Number.isFinite(num) ? num : null }, true)
                }}
              />
            )}
          </div>
        )}
        {modeButtons}
      </div>

      {mode !== 'text' && (
        <div className="space-y-1.5">
          {movements && movements.length > 0 && (
            <Select
              aria-label="Reference movement for 1RM"
              value={loadConfig?.referenceMovementId ?? ''}
              onChange={(e) => {
                const refId = e.target.value || null
                const refMovement = refId ? movements.find((m) => m.id === refId) : null
                updateConfig(
                  {
                    referenceMovementId: refId,
                    referenceMovementName: refMovement?.name ?? null,
                  },
                  true,
                )
              }}
            >
              <option value="">Based on: This movement</option>
              {movements.map((m) => (
                <option key={m.id} value={m.id}>
                  Based on: {m.name}
                </option>
              ))}
            </Select>
          )}
          {preview?.resolvedText && (
            <p className="text-[11px] text-lime">{preview.resolvedText}</p>
          )}
        </div>
      )}
    </div>
  )
}

