import { Fragment, useEffect, useMemo, useRef, useState, type InputHTMLAttributes } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import {
  Button,
  Card,
  CheckIcon,
  ConfirmButton,
  Field,
  SyncStatusBadge,
  TextInput,
} from '../components/ui.tsx'
import {
  PrescribedExerciseCard,
  RestAfterMovement,
  SupersetFrame,
  groupBySuperset,
  setTarget,
} from '../components/PrescribedExerciseCard.tsx'
import { formatSupersetTag, loggingValueLabel } from '../components/WorkoutEditorUtils.ts'
import { CompletedWorkoutResults } from '../components/CompletedWorkoutResults.tsx'
import {
  SessionPrescriptionEditor,
  SessionPrescriptionTable,
} from '../components/SessionPrescriptionEditor.tsx'
import { VersionHistory } from '../components/VersionHistory.tsx'
import { ModeToggle } from '../components/WorkoutEditorControls.tsx'
import { useMovementHistoryContext } from '../hooks/useMovementHistoryContext.ts'
import { api } from '../lib/api.ts'
import { useAuth } from '../lib/auth.tsx'
import { parsePrescribedNumericWeight, resolveLoadConfig } from '../lib/oneRm.ts'
import type {
  ExerciseHistoryEntry,
  Movement,
  PrescribedExercise,
  Prescription,
  Session,
  SetLog,
} from '../../shared/types.ts'
import { warmupToText } from '../../shared/types.ts'

const RPE_OPTIONS = [6, 7, 7.5, 8, 8.5, 9, 9.5, 10]

function computeSetHints(
  ex: PrescribedExercise,
  exerciseIndex: number,
  setIndex: number,
  logMap: Map<string, SetLog>,
  estimatedOneRms?: Record<string, number>,
): { weight: number | null; reps: number | null } {
  const set = ex.perSetEnabled ? ex.setPrescriptions?.[setIndex] : undefined
  const setMethod = set?.method ?? ex.method

  let weight: number | null = null
  if (ex.perSetEnabled && set) {
    weight =
      resolveLoadConfig(set.loadConfig, ex.movementId, estimatedOneRms).suggestedWeight ??
      parsePrescribedNumericWeight(set.loadPrescription)
  } else if (setIndex > 0) {
    weight = logMap.get(`${exerciseIndex}-${setIndex - 1}`)?.weight ?? null
  } else {
    weight =
      resolveLoadConfig(ex.loadConfig, ex.movementId, estimatedOneRms).suggestedWeight ??
      parsePrescribedNumericWeight(ex.loadPrescription)
  }

  let reps: number | null = null
  if (setMethod !== 'amrap' && setMethod !== 'to_failure') {
    const rawReps = ex.perSetEnabled && set ? set.repsMin : ex.repsMin
    if (Number.isFinite(rawReps) && rawReps > 0) reps = rawReps
  }

  return { weight, reps }
}

type TrainerMode = 'results' | 'cards' | 'table' | 'log'

type LogValueField = 'weight' | 'reps'

function FillDownIcon() {
  return (
    <svg viewBox="0 0 20 20" fill="none" className="h-4 w-4" aria-hidden="true">
      <path
        d="M10 3v8m0 0 3-3m-3 3-3-3M4 16h12"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

/** Logging input with an optional fill-down control tucked inside the field. */
function LogValueInput({
  wrapperClassName = '',
  fillDownLabel,
  onFillDown,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & {
  wrapperClassName?: string
  /** Omit to hide the inline fill-down control. */
  fillDownLabel?: string
  onFillDown?: () => void
}) {
  const showFillDown = fillDownLabel != null && onFillDown != null
  return (
    <div className={`relative ${wrapperClassName}`}>
      <TextInput {...props} className={showFillDown ? 'pr-10' : ''} />
      {showFillDown ? (
        <button
          type="button"
          aria-label={fillDownLabel}
          className="group/fill absolute inset-y-1 right-1 flex w-8 items-center justify-center rounded-lg text-muted hover:bg-panel hover:text-lime"
          onClick={onFillDown}
        >
          <FillDownIcon />
          <span
            role="tooltip"
            className="pointer-events-none invisible absolute right-0 top-full z-30 mt-1 w-max max-w-56 rounded-xl border border-line bg-ink px-3 py-2 text-left text-[11px] font-normal leading-relaxed text-muted shadow-lg group-hover/fill:visible group-focus-visible/fill:visible"
          >
            {fillDownLabel}
          </span>
        </button>
      ) : null}
    </div>
  )
}

export function SessionDetailPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { me } = useAuth()
  const isClient = me?.user.role === 'client'
  const [session, setSession] = useState<Session | null>(null)
  const [duration, setDuration] = useState('')
  const [historyFor, setHistoryFor] = useState<string | null>(null)
  const [history, setHistory] = useState<ExerciseHistoryEntry[]>([])
  const [editing, setEditing] = useState(false)
  const [trainerMode, setTrainerMode] = useState<TrainerMode>('cards')
  const [draft, setDraft] = useState<{ name: string; prescription: Prescription } | null>(null)
  const [movements, setMovements] = useState<Movement[]>([])
  const [savingAssignment, setSavingAssignment] = useState(false)
  const [completeStatus, setCompleteStatus] = useState<'idle' | 'saving' | 'saved'>('idle')
  const [autoSaveStatus, setAutoSaveStatus] = useState<'idle' | 'saving' | 'saved'>('idle')
  const [expandedOverrides, setExpandedOverrides] = useState<Record<number, boolean>>({})
  const [rpeModal, setRpeModal] = useState<{
    exerciseIndex: number
    setIndex: number
    value: number | null
  } | null>(null)
  const autoSaveTimerRef = useRef<number | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [editError, setEditError] = useState<string | null>(null)
  const isOwnWorkout = !isClient && Boolean(session?.isTrainerWorkout)
  const assignmentHistory = useMovementHistoryContext(
    !isClient && editing ? (session?.clientId ?? '') : '',
    draft?.prescription.exercises.map((exercise) => exercise.movementId) ?? [],
  )

  const logMap = useMemo(() => {
    const map = new Map<string, SetLog>()
    for (const log of session?.logs ?? []) {
      map.set(`${log.exerciseIndex}-${log.setIndex}`, log)
    }
    return map
  }, [session])

  const orderedSteps = useMemo(() => {
    if (!session) return []
    const steps: { exerciseIndex: number; setIndex: number }[] = []
    for (const block of groupBySuperset(session.prescription.exercises)) {
      if (!block.group) {
        const { exercise, index } = block.items[0]!
        for (let s = 0; s < exercise.setCount; s += 1) {
          steps.push({ exerciseIndex: index, setIndex: s })
        }
      } else {
        const maxSets = Math.max(0, ...block.items.map((item) => item.exercise.setCount))
        for (let s = 0; s < maxSets; s += 1) {
          for (const item of block.items) {
            if (s < item.exercise.setCount) {
              steps.push({ exerciseIndex: item.index, setIndex: s })
            }
          }
        }
      }
    }
    return steps
  }, [session])

  const activeStep = useMemo(
    () =>
      orderedSteps.find(
        (step) => !logMap.get(`${step.exerciseIndex}-${step.setIndex}`)?.completed,
      ) ?? null,
    [orderedSteps, logMap],
  )

  useEffect(() => {
    return () => {
      if (autoSaveTimerRef.current != null) window.clearTimeout(autoSaveTimerRef.current)
    }
  }, [])

  const scheduleAutoSave = (nextLogs: SetLog[]) => {
    if (!id) return
    setAutoSaveStatus('saving')
    if (autoSaveTimerRef.current != null) window.clearTimeout(autoSaveTimerRef.current)
    autoSaveTimerRef.current = window.setTimeout(async () => {
      try {
        await api<Session>(`/api/sessions/${id}/logs`, {
          method: 'PUT',
          body: JSON.stringify({
            logs: nextLogs,
            durationSeconds: duration ? Number(duration) * 60 : null,
          }),
        })
        setAutoSaveStatus('saved')
      } catch {
        setAutoSaveStatus('idle')
      }
    }, 500)
  }

  const load = async () => {
    if (!id) return
    const data = await api<Session>(`/api/sessions/${id}`)
    setSession(data)
    setDuration(
      data.loggedDurationSeconds ? String(Math.round(data.loggedDurationSeconds / 60)) : '',
    )
    setCompleteStatus(data.status === 'completed' ? 'saved' : 'idle')
    if (me?.user.role !== 'client') {
      // Client-authored workouts are read-only for the trainer: start on results, never on log.
      const hasResults = data.status === 'completed' || (data.clientAuthored && data.logs.length > 0)
      setTrainerMode(
        hasResults
          ? 'results'
          : data.clientAuthored
            ? 'cards'
            : data.isTrainerWorkout || data.logs.length > 0
              ? 'log'
              : 'cards',
      )
    }
  }

  useEffect(() => {
    void load()
  }, [id])

  const updateLog = (exerciseIndex: number, setIndex: number, patch: Partial<SetLog>) => {
    if (!session) return
    const key = `${exerciseIndex}-${setIndex}`
    const current = logMap.get(key) ?? {
      exerciseIndex,
      setIndex,
      weight: null,
      reps: null,
      rpe: null,
      completed: false,
    }
    const next: SetLog = { ...current, ...patch }
    const others = session.logs.filter(
      (l) => !(l.exerciseIndex === exerciseIndex && l.setIndex === setIndex),
    )
    const nextLogs = [...others, next]
    setSession({ ...session, logs: nextLogs })
    scheduleAutoSave(nextLogs)
  }

  const toggleSetCompleted = (
    ex: PrescribedExercise,
    exerciseIndex: number,
    setIndex: number,
  ) => {
    if (!session) return
    const key = `${exerciseIndex}-${setIndex}`
    const current = logMap.get(key) ?? {
      exerciseIndex,
      setIndex,
      weight: null,
      reps: null,
      rpe: null,
      completed: false,
    }
    if (current.completed) {
      updateLog(exerciseIndex, setIndex, { completed: false })
      return
    }
    const hints = computeSetHints(ex, exerciseIndex, setIndex, logMap, session.estimatedOneRms)
    updateLog(exerciseIndex, setIndex, {
      weight: current.weight ?? hints.weight,
      reps: current.reps ?? hints.reps,
      completed: true,
    })
  }

  /** Last set that has a value for this field, so fill-down sits on the deepest entry. */
  const lastFilledSetIndex = (
    exerciseIndex: number,
    setCount: number,
    field: LogValueField,
  ) => {
    for (let setIndex = setCount - 1; setIndex >= 0; setIndex -= 1) {
      if (logMap.get(`${exerciseIndex}-${setIndex}`)?.[field] != null) return setIndex
    }
    return -1
  }

  const fillDown = (
    exerciseIndex: number,
    setCount: number,
    fromSetIndex: number,
    field: LogValueField,
  ) => {
    if (!session) return
    const value = logMap.get(`${exerciseIndex}-${fromSetIndex}`)?.[field]
    if (value == null) return

    const nextLogs = session.logs.filter(
      (log) => !(log.exerciseIndex === exerciseIndex && log.setIndex > fromSetIndex),
    )
    for (let setIndex = fromSetIndex + 1; setIndex < setCount; setIndex += 1) {
      const current = logMap.get(`${exerciseIndex}-${setIndex}`)
      const next: SetLog = current
        ? { ...current }
        : { exerciseIndex, setIndex, weight: null, reps: null, rpe: null, completed: false }
      next[field] = value
      nextLogs.push(next)
    }
    setSession({ ...session, logs: nextLogs })
    scheduleAutoSave(nextLogs)
  }

  const save = async (status?: Session['status']) => {
    if (!id || !session) return
    const markingComplete = status === 'completed'
    if (markingComplete) setCompleteStatus('saving')
    try {
      const updated = await api<Session>(`/api/sessions/${id}/logs`, {
        method: 'PUT',
        body: JSON.stringify({
          logs: session.logs,
          durationSeconds: duration ? Number(duration) * 60 : null,
          status,
        }),
      })
      setSession({
        ...updated,
        clientName: session.clientName ?? updated.clientName,
      })
      if (markingComplete) {
        setCompleteStatus('saved')
        if (!isClient) setTrainerMode('results')
      }
    } catch (err) {
      if (markingComplete) setCompleteStatus('idle')
      throw err
    }
  }

  const openHistory = async (movementId: string) => {
    if (!session) return
    setHistoryFor(movementId)
    const query = new URLSearchParams({ movementId })
    if (!isClient && session.clientId) query.set('clientId', session.clientId)
    const rows = await api<ExerciseHistoryEntry[]>(
      `/api/exercise-history?${query.toString()}`,
    )
    setHistory(rows)
  }

  const startEditing = async () => {
    if (!session) return
    setEditError(null)
    setDraft({
      name: session.name,
      prescription: structuredClone(session.prescription),
    })
    setEditing(true)
    if (movements.length === 0) {
      try {
        setMovements(await api<Movement[]>('/api/movements?q='))
      } catch (err) {
        setEditError(err instanceof Error ? err.message : 'Could not load movements')
      }
    }
  }

  const saveAssignment = async () => {
    if (!id || !session || !draft) return
    setSavingAssignment(true)
    setEditError(null)
    try {
      const updated = await api<Session>(`/api/sessions/${id}`, {
        method: 'PUT',
        body: JSON.stringify(draft),
      })
      setSession({
        ...updated,
        clientName: session.clientName,
      })
      setEditing(false)
      setDraft(null)
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Could not save assigned workout')
      await load()
      setEditing(false)
      setDraft(null)
      throw err
    } finally {
      setSavingAssignment(false)
    }
  }

  const cancelEditing = () => {
    setEditing(false)
    setDraft(null)
    setEditError(null)
  }

  const deleteOwnWorkout = async () => {
    if (!id || !session) return
    setDeleting(true)
    setEditError(null)
    try {
      await api(`/api/sessions/${id}`, { method: 'DELETE' })
      navigate(
        session.programInstanceId
          ? `/program-instances/${session.programInstanceId}`
          : isOwnWorkout
            ? '/'
            : `/clients/${session.clientId}`,
      )
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Could not delete workout')
      setDeleting(false)
    }
  }

  if (!session) return <p className="p-6 text-muted">Loading session…</p>

  // Trainers never edit or log a workout the client created for themself.
  const assignmentEditable =
    !isClient && !session.clientAuthored && session.status === 'assigned' && session.logs.length === 0
  const canLog = isClient || trainerMode === 'log'
  const showResults =
    session.status === 'completed' || (session.clientAuthored && session.logs.length > 0)
  const clientOwnedTemplateId = isClient && session.clientAuthored ? session.templateId : null
  const trainerModeOptions: { value: TrainerMode; label: string }[] = [
    ...(showResults ? [{ value: 'results', label: 'Results' } as const] : []),
    { value: 'cards', label: 'Card' },
    { value: 'table', label: 'Table' },
    ...(session.clientAuthored
      ? []
      : [
          {
            value: 'log',
            label: session.status === 'completed' ? 'Edit logged results' : 'Log results',
          } as const,
        ]),
  ]
  const shownName = editing && draft ? draft.name : session.name
  const shownPrescription =
    editing && draft ? draft.prescription : session.prescription
  const warmup = warmupToText(session.prescription.warmup)

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-6 sm:px-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm text-muted">
            {session.scheduledDate}
            {!isClient && !isOwnWorkout && session.clientName ? ` · ${session.clientName}` : ''}
          </p>
          <h1 className="break-words font-display text-2xl font-bold sm:text-3xl">
            {shownName}
          </h1>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <p className="text-xs uppercase text-muted">{session.status}</p>
            {!isClient && session.clientAuthored ? (
              <p className="text-xs uppercase text-lime">Created by client</p>
            ) : null}
            {!isClient && (session.templateId || session.programInstanceId) ? (
              <SyncStatusBadge matchesTemplate={session.matchesTemplate} />
            ) : null}
          </div>
          {editing ? (
            <p className="text-sm text-muted">
              {isOwnWorkout
                ? 'Editing your scheduled copy only.'
                : "Editing this client's assigned copy only."}
            </p>
          ) : null}
        </div>
        <div className="flex flex-wrap gap-2">
          {assignmentEditable && !editing && (isOwnWorkout || trainerMode !== 'log') ? (
            <Button
              type="button"
              onClick={() => {
                if (trainerMode === 'log') setTrainerMode('cards')
                return startEditing()
              }}
            >
              {isOwnWorkout ? 'Edit workout' : 'Edit assigned workout'}
            </Button>
          ) : null}
          {editing && draft ? (
            <>
              <Button
                type="button"
                variant="ghost"
                disabled={savingAssignment}
                onClick={cancelEditing}
              >
                Cancel
              </Button>
              <Button
                type="button"
                disabled={savingAssignment || !draft.name.trim()}
                onClick={() => saveAssignment()}
              >
                {savingAssignment ? 'Saving…' : 'Save changes'}
              </Button>
            </>
          ) : null}
          {clientOwnedTemplateId && !editing ? (
            <Button type="button" onClick={() => navigate(`/my-workouts/${clientOwnedTemplateId}`)}>
              Edit workout
            </Button>
          ) : null}
          {isOwnWorkout && !editing ? (
            <ConfirmButton
              disabled={deleting}
              confirmLabel="Confirm delete"
              question="Remove this workout from your schedule?"
              onConfirm={() => deleteOwnWorkout()}
            >
              {deleting ? 'Deleting…' : 'Delete workout'}
            </ConfirmButton>
          ) : null}
          <Button
            type="button"
            variant="ghost"
            onClick={() =>
              navigate(
                session.programInstanceId && !isClient
                  ? `/program-instances/${session.programInstanceId}`
                  : isClient || isOwnWorkout
                    ? '/'
                    : `/clients/${session.clientId}`,
              )
            }
          >
            Exit
          </Button>
        </div>
      </div>

      {!isClient ? (
        <ModeToggle
          value={trainerMode}
          options={trainerModeOptions}
          onChange={(mode) => {
            if (editing && mode === 'log') cancelEditing()
            setTrainerMode(mode)
          }}
        />
      ) : null}

      {!isClient && trainerMode === 'results' && showResults ? (
        <CompletedWorkoutResults key={session.id} session={session} />
      ) : null}

      {!isClient &&
      trainerMode !== 'log' &&
      trainerMode !== 'results' &&
      !assignmentEditable ? (
        <Card>
          <p className="text-sm text-muted">
            {session.clientAuthored
              ? `${session.clientName || 'The client'} created this workout. Only they can edit it or log results.`
              : isOwnWorkout
                ? 'This workout is locked because logging has started or it is no longer scheduled.'
                : 'This assigned workout is locked because logging has started or the session is no longer assigned.'}
          </p>
        </Card>
      ) : null}
      {!editing && editError && <p className="text-sm text-red-300">{editError}</p>}

      {!isClient && trainerMode === 'cards' ? (
        <SessionPrescriptionEditor
          name={shownName}
          prescription={shownPrescription}
          movements={movements}
          clientName={isOwnWorkout ? 'You' : session.clientName || 'Client'}
          movementHistory={assignmentHistory.history}
          movementHistoryLoading={assignmentHistory.loading}
          movementHistoryError={assignmentHistory.error}
          movementRename="add-only"
          readOnly={!editing}
          onChange={(next) => {
            if (editing) setDraft(next)
          }}
        />
      ) : null}

      {!isClient && trainerMode === 'table' ? (
        <SessionPrescriptionTable
          name={shownName}
          prescription={shownPrescription}
          readOnly={!editing}
          onChange={(next) => {
            if (editing) setDraft(next)
          }}
        />
      ) : null}

      {(isClient || trainerMode === 'log') && warmup ? (
        <Card>
          <h2 className="mb-2 font-semibold">Warmup</h2>
          <p className="whitespace-pre-wrap text-sm">{warmup}</p>
        </Card>
      ) : null}

      {(isClient || trainerMode === 'log') &&
        groupBySuperset(session.prescription.exercises).map((block) => {
        const cards = block.items.map(({ exercise: ex, index: exerciseIndex }, itemIndex) => {
          const showRest = !block.group || itemIndex === block.items.length - 1
          const valueLabel = loggingValueLabel(ex)
          const repsLabel = ex.method === 'timed' ? 'Seconds' : 'Reps'
          const lastFilled: Record<LogValueField, number> = {
            weight: lastFilledSetIndex(exerciseIndex, ex.setCount, 'weight'),
            reps: lastFilledSetIndex(exerciseIndex, ex.setCount, 'reps'),
          }
          const fillDownProps = (field: LogValueField, setIndex: number) =>
            canLog && lastFilled[field] === setIndex && setIndex < ex.setCount - 1
              ? {
                  fillDownLabel: `Fill ${field === 'weight' ? valueLabel : repsLabel} into the remaining sets`,
                  onFillDown: () => fillDown(exerciseIndex, ex.setCount, setIndex, field),
                }
              : {}
          const completedCount = Array.from({ length: ex.setCount }).filter((_, s) =>
            Boolean(logMap.get(`${exerciseIndex}-${s}`)?.completed),
          ).length
          const allCompleted = ex.setCount > 0 && completedCount === ex.setCount
          const isCollapsed = allCompleted && !expandedOverrides[exerciseIndex]

          if (isCollapsed) {
            return (
              <Fragment key={exerciseIndex}>
                <button
                  type="button"
                  onClick={() =>
                    setExpandedOverrides((prev) => ({ ...prev, [exerciseIndex]: true }))
                  }
                  className="flex w-full items-center justify-between gap-3 rounded-2xl border border-line bg-panel px-4 py-3 text-left transition hover:border-lime/50"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-lime/20 text-lime">
                      <CheckIcon className="h-3.5 w-3.5" />
                    </span>
                    <span className="truncate font-semibold">
                      {ex.supersetGroup
                        ? `${formatSupersetTag(ex.supersetGroup, ex.supersetOrder)} · `
                        : ''}
                      {ex.movementName}
                    </span>
                  </div>
                  <span className="shrink-0 text-xs text-muted">
                    {completedCount}/{ex.setCount} sets · Expand
                  </span>
                </button>
                {showRest ? <RestAfterMovement seconds={ex.restAfterExerciseSeconds} /> : null}
              </Fragment>
            )
          }

          return (
            <Fragment key={exerciseIndex}>
            <PrescribedExerciseCard
              exercise={ex}
              showRest={showRest}
              estimatedOneRms={session.estimatedOneRms}
              actions={
                <div className="flex items-center gap-2">
                  {allCompleted && (
                    <Button
                      variant="ghost"
                      onClick={() =>
                        setExpandedOverrides((prev) => ({ ...prev, [exerciseIndex]: false }))
                      }
                    >
                      Collapse
                    </Button>
                  )}
                  {canLog && (
                    <Button variant="ghost" onClick={() => openHistory(ex.movementId)}>
                      History
                    </Button>
                  )}
                </div>
              }
            >
              <div className="space-y-2">
                {Array.from({ length: ex.setCount }, (_, setIndex) => {
                  const log = logMap.get(`${exerciseIndex}-${setIndex}`)
                  const isActive =
                    canLog &&
                    activeStep?.exerciseIndex === exerciseIndex &&
                    activeStep?.setIndex === setIndex
                  const hints = isActive
                    ? computeSetHints(ex, exerciseIndex, setIndex, logMap, session.estimatedOneRms)
                    : { weight: null, reps: null }
                  const target = ex.perSetEnabled
                    ? setTarget(ex, setIndex, session.estimatedOneRms)
                    : null
                  return (
                    <div
                      key={setIndex}
                      className={`space-y-1 rounded-xl transition ${
                        isActive
                          ? 'border border-lime bg-lime/10 p-2 ring-1 ring-lime/60'
                          : log?.completed
                            ? 'opacity-75'
                            : ''
                      }`}
                    >
                      {target ? (
                        <p className="text-xs text-muted">
                          Set {setIndex + 1}: {target}
                        </p>
                      ) : null}
                      <div className="grid grid-cols-[auto_auto_minmax(0,1fr)_auto] items-center gap-2 sm:grid-cols-[auto_auto_minmax(0,1fr)_minmax(0,1fr)_auto]">
                        <button
                          type="button"
                          disabled={!canLog}
                          aria-label={`Mark set ${setIndex + 1} ${log?.completed ? 'incomplete' : 'complete'}`}
                          aria-pressed={Boolean(log?.completed)}
                          onClick={() => toggleSetCompleted(ex, exerciseIndex, setIndex)}
                          className={`flex h-7 w-7 items-center justify-center rounded-lg border transition ${
                            log?.completed
                              ? 'border-lime bg-lime text-ink'
                              : isActive
                                ? 'border-lime/80 bg-ink text-transparent hover:border-lime'
                                : 'border-line bg-ink text-transparent hover:border-muted'
                          }`}
                        >
                          <CheckIcon className="h-4 w-4" />
                        </button>
                        <span className="text-xs text-muted">Set {setIndex + 1}</span>
                        <LogValueInput
                          disabled={!canLog}
                          placeholder={
                            hints.weight != null ? String(hints.weight) : valueLabel
                          }
                          value={log?.weight ?? ''}
                          onChange={(e) =>
                            updateLog(exerciseIndex, setIndex, {
                              weight: e.target.value ? Number(e.target.value) : null,
                            })
                          }
                          {...fillDownProps('weight', setIndex)}
                        />
                        <LogValueInput
                          disabled={!canLog}
                          wrapperClassName="col-start-3 sm:col-start-auto"
                          placeholder={
                            hints.reps != null
                              ? String(hints.reps)
                              : ex.perSetEnabled
                                ? (setTarget(ex, setIndex, session.estimatedOneRms) ?? repsLabel)
                                : repsLabel
                          }
                          value={log?.reps ?? ''}
                          onChange={(e) =>
                            updateLog(exerciseIndex, setIndex, {
                              reps: e.target.value ? Number(e.target.value) : null,
                            })
                          }
                          {...fillDownProps('reps', setIndex)}
                        />
                        <button
                          type="button"
                          disabled={!canLog}
                          onClick={() =>
                            setRpeModal({
                              exerciseIndex,
                              setIndex,
                              value: log?.rpe ?? null,
                            })
                          }
                          className={`h-9 rounded-xl border px-2.5 text-xs font-medium transition ${
                            log?.rpe != null
                              ? 'border-lime/60 bg-lime/15 text-lime'
                              : 'border-line bg-ink text-muted hover:border-muted hover:text-white'
                          }`}
                        >
                          {log?.rpe != null ? `RPE ${log.rpe}` : 'RPE'}
                        </button>
                      </div>
                    </div>
                  )
                })}
              </div>
              {historyFor === ex.movementId && (
                <div className="rounded-xl bg-ink p-3 text-sm">
                  <div className="mb-2 font-medium">Past results</div>
                  {history.length === 0 && <p className="text-muted">No logged sets yet.</p>}
                  {history.map((h, i) => (
                    <div key={i} className="text-muted">
                      {h.date} · set {h.setIndex + 1}: {loggingValueLabel(ex)}{' '}
                      {h.weight ?? '—'} × {h.reps ?? '—'}
                    </div>
                  ))}
                </div>
              )}
            </PrescribedExerciseCard>
            {showRest ? <RestAfterMovement seconds={ex.restAfterExerciseSeconds} /> : null}
          </Fragment>
          )
        })
        if (!block.group) {
          return <Fragment key={block.items[0]!.index}>{cards}</Fragment>
        }
        return (
          <SupersetFrame key={`superset-${block.group}`} group={block.group}>
            {cards}
          </SupersetFrame>
        )
        })}

      {canLog && (
        <Card className="space-y-3">
          <Field label="Total workout time (minutes)">
            <TextInput value={duration} onChange={(e) => setDuration(e.target.value)} />
          </Field>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-col gap-2 sm:flex-row">
              <Button className="w-full sm:w-auto" variant="ghost" onClick={() => save()}>
                Save log
              </Button>
              <Button
                className="w-full gap-2 sm:w-auto"
                status={
                  completeStatus === 'saving'
                    ? 'pending'
                    : completeStatus === 'saved'
                      ? 'success'
                      : 'idle'
                }
                onClick={() => save('completed')}
              >
                Mark completed
              </Button>
            </div>
            {autoSaveStatus !== 'idle' && (
              <span className="text-xs text-muted">
                {autoSaveStatus === 'saving' ? 'Saving…' : 'Saved'}
              </span>
            )}
          </div>
        </Card>
      )}
      {rpeModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Select RPE"
        >
          <Card className="w-full max-w-md space-y-4">
            <div>
              <h3 className="text-base font-semibold">
                Set {rpeModal.setIndex + 1} RPE
              </h3>
              <p className="text-xs text-muted">
                Rate of Perceived Exertion (6 = light, 10 = max effort)
              </p>
            </div>
            <div className="grid grid-cols-4 gap-2">
              {RPE_OPTIONS.map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => setRpeModal({ ...rpeModal, value: opt })}
                  className={`rounded-xl border py-2.5 text-sm font-semibold transition ${
                    rpeModal.value === opt
                      ? 'border-lime bg-lime text-ink'
                      : 'border-line bg-ink-2 text-white hover:border-muted'
                  }`}
                >
                  {opt}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <Button
                type="button"
                variant="ghost"
                onClick={() => setRpeModal({ ...rpeModal, value: null })}
              >
                Clear
              </Button>
              <div className="flex gap-2">
                <Button type="button" variant="ghost" onClick={() => setRpeModal(null)}>
                  Cancel
                </Button>
                <Button
                  type="button"
                  onClick={() => {
                    updateLog(rpeModal.exerciseIndex, rpeModal.setIndex, {
                      rpe: rpeModal.value,
                    })
                    setRpeModal(null)
                  }}
                >
                  Save
                </Button>
              </div>
            </div>
          </Card>
        </div>
      )}
      {!isClient && trainerMode !== 'log' ? (
        <VersionHistory events={session.versionHistory} />
      ) : null}
    </div>
  )
}
