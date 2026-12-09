import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import { AddMovementSlot } from './AddMovementSlot.tsx'
import {
  Button,
  Card,
  ConfirmButton,
  Field,
  NumericTextInput,
  Select,
  TextArea,
  TextInput,
} from './ui.tsx'
import {
  BlockDragHelp,
  DurationInput,
  LoadPrescriptionField,
  ModeToggle,
  SaveDefaultButton,
  TempoFields,
  Toggle,
  clearCompletedDefaultSaves,
  type SaveDefaultStatus,
} from './WorkoutEditorControls.tsx'
import {
  MovementNameEditor,
  type MovementRenameMode,
  type MovementRenameResult,
} from './MovementNameEditor.tsx'
import {
  CATEGORIES,
  EQUIPMENT,
  LOGGING_VALUE_LABELS,
  METHODS,
  allowsPerRepTempo,
  arrangeExerciseDrop,
  exerciseBlocks,
  fallbackSetPrescription,
  formatSupersetTag,
  movementDefaultsFromPrescription,
  moveExerciseBlock,
  nextSupersetGroup,
  prescriptionDefaultsForMovement,
  quantityDefaultsForMethod,
  quantityLabel,
  resettleSuperset,
  placeInSupersetOrder,
  supersetColor,
  supersetGroupKey,
  supersetLetter,
  supersetOrderOptions,
  resizeSetPrescriptions,
  resizeTempoPerRep,
  showsRepsField,
  tempoRepCount,
  type ExerciseDropTarget,
} from './WorkoutEditorUtils.ts'
import { api } from '../lib/api.ts'
import { materializeMovement, replaceCatalogMovement, variantIdFor } from '../lib/movements.ts'
import { MovementHistoryContext } from './MovementHistoryContext.tsx'
import type {
  Equipment,
  ExerciseHistoryEntry,
  ExerciseCategory,
  LoggingValueLabel,
  Movement,
  MovementHistoryById,
  PrescribedExercise,
  Prescription,
  SetMethod,
  SetPrescription,
  Tempo,
  TempoMode,
} from '../../shared/types.ts'

function defaultTempoParts(tempo?: Tempo | null) {
  return [tempo?.eccentric, tempo?.pauseBottom, tempo?.concentric, tempo?.pauseTop]
}

function hasConfiguredTempo(ex: PrescribedExercise) {
  if (ex.tempoMode === 'per_rep') return true
  return defaultTempoParts(ex.tempo).some((part) => part != null)
}

function newExercise(movement: Movement): PrescribedExercise {
  const defaults = prescriptionDefaultsForMovement(movement)
  return {
    movementId: movement.id,
    movementName: movement.name,
    ...defaults,
    supersetGroup: null,
    supersetOrder: null,
  }
}

export function SessionPrescriptionEditor({
  name,
  prescription,
  movements,
  clientName,
  movementHistory = {},
  movementHistoryLoading = false,
  movementHistoryError = null,
  readOnly = false,
  showName = true,
  movementRename,
  onChange,
}: {
  name: string
  prescription: Prescription
  movements: Movement[]
  clientName?: string
  movementHistory?: MovementHistoryById
  movementHistoryLoading?: boolean
  movementHistoryError?: string | null
  readOnly?: boolean
  /** Set false when the surrounding page already renders a workout name field. */
  showName?: boolean
  /** When set, movement names can be edited inline. See MovementRenameMode. */
  movementRename?: MovementRenameMode
  onChange: (next: { name: string; prescription: Prescription }) => void
}) {
  const [openSlot, setOpenSlot] = useState<string | null>(null)
  const [catalog, setCatalog] = useState(movements)
  const [defaultSaveStatus, setDefaultSaveStatus] = useState<Record<string, SaveDefaultStatus>>(
    {},
  )
  const skipDefaultSaveClear = useRef(false)
  const sortedMovements = useMemo(
    () => [...catalog].sort((a, b) => a.name.localeCompare(b.name)),
    [catalog],
  )

  useEffect(() => {
    setCatalog(movements)
  }, [movements])

  const setPrescription = (next: Prescription) => {
    if (!skipDefaultSaveClear.current) {
      setDefaultSaveStatus(clearCompletedDefaultSaves)
    }
    onChange({ name, prescription: next })
  }
  const patchExercise = (index: number, patch: Partial<PrescribedExercise>) => {
    const target = prescription.exercises[index]
    const targetGroup = target ? supersetGroupKey(target) : null
    const restPatch: Partial<PrescribedExercise> = {}
    if ('restAfterSetSeconds' in patch) restPatch.restAfterSetSeconds = patch.restAfterSetSeconds
    if ('restAfterExerciseSeconds' in patch) {
      restPatch.restAfterExerciseSeconds = patch.restAfterExerciseSeconds
    }
    const syncRest = Boolean(targetGroup && Object.keys(restPatch).length > 0)
    const exercises = prescription.exercises.map((exercise, i) => {
      if (i === index) return { ...exercise, ...patch }
      if (syncRest && supersetGroupKey(exercise) === targetGroup) {
        return { ...exercise, ...restPatch }
      }
      return exercise
    })
    setPrescription({ ...prescription, exercises })
  }
  const moveExercise = (index: number, direction: -1 | 1) => {
    const target = index + direction
    if (target < 0 || target >= prescription.exercises.length) return
    const exercises = [...prescription.exercises]
    const moving = exercises[index]!
    exercises[index] = exercises[target]!
    exercises[target] = moving
    setPrescription({ ...prescription, exercises })
  }
  const removeExercise = (index: number) => {
    const removed = prescription.exercises[index]
    if (!removed) return
    const removedGroup = removed.supersetGroup?.trim() || null
    const remaining = prescription.exercises.filter((_, i) => i !== index)
    setPrescription({
      ...prescription,
      exercises: removedGroup ? resettleSuperset(remaining, removedGroup) : remaining,
    })
  }
  const nextGroup = nextSupersetGroup(prescription.exercises)
  const existingGroups = useMemo(() => {
    const list: string[] = []
    for (const block of exerciseBlocks(prescription.exercises)) {
      const key = supersetGroupKey(block[0]!)
      if (key && !list.includes(key)) list.push(key)
    }
    return list
  }, [prescription.exercises])
  const assignSuperset = (index: number, group: string | null) => {
    const current = prescription.exercises[index]
    if (!current) return
    const oldGroup = supersetGroupKey(current)
    if (oldGroup === group) return

    const renumberGroup = (list: PrescribedExercise[], key: string) => {
      let order = 0
      return list.map((item) => {
        if (supersetGroupKey(item) !== key) return item
        order += 1
        return { ...item, supersetGroup: key, supersetOrder: order }
      })
    }

    const updatedItem: PrescribedExercise = {
      ...current,
      supersetGroup: group,
      supersetOrder: group ? 1 : null,
    }
    const others = prescription.exercises.filter((_, i) => i !== index)
    let insertAt = index
    if (group) {
      let lastMember = -1
      for (let i = 0; i < others.length; i++) {
        if (supersetGroupKey(others[i]!) === group) lastMember = i
      }
      if (lastMember >= 0) insertAt = lastMember + 1
    }
    let next = [...others]
    next.splice(insertAt, 0, updatedItem)
    if (group) next = renumberGroup(next, group)
    if (oldGroup && oldGroup !== group) next = renumberGroup(next, oldGroup)
    setPrescription({ ...prescription, exercises: next })
  }
  const saveMovementDefault = async (exercise: PrescribedExercise, index: number) => {
    const key = String(index)
    setDefaultSaveStatus((current) => ({ ...current, [key]: 'saving' }))
    try {
      const claimed = await api<Movement>(
        `/api/movements/${exercise.movementId}/defaults`,
        {
          method: 'PUT',
          body: JSON.stringify(movementDefaultsFromPrescription(exercise)),
        },
      )
      setCatalog((current) =>
        replaceCatalogMovement(
          current,
          { id: exercise.movementId, sourceExerciseId: claimed.sourceExerciseId },
          claimed,
        ),
      )
      if (
        claimed.id !== exercise.movementId ||
        (claimed.savedDefaults?.variantId && claimed.savedDefaults.variantId !== exercise.variantId)
      ) {
        skipDefaultSaveClear.current = true
        try {
          setPrescription({
            ...prescription,
            exercises: prescription.exercises.map((item) =>
              item === exercise
                ? {
                    ...item,
                    movementId: claimed.id,
                    movementName: claimed.name,
                    variantId: claimed.savedDefaults?.variantId ?? item.variantId,
                  }
                : item,
            ),
          })
        } finally {
          skipDefaultSaveClear.current = false
        }
      }
      setDefaultSaveStatus((current) => ({ ...current, [key]: 'saved' }))
    } catch {
      setDefaultSaveStatus((current) => {
        const next = { ...current }
        delete next[key]
        return next
      })
    }
  }
  const insertExercise = async (index: number, movement: Movement) => {
    const selectedMovement = await materializeMovement(movement)
    const exercises = [...prescription.exercises]
    exercises.splice(index, 0, newExercise(selectedMovement))
    setPrescription({ ...prescription, exercises })
    setCatalog((current) =>
      current.map((item) => (item.id === movement.id ? selectedMovement : item)),
    )
    setOpenSlot(null)
  }
  const rememberMovement = (movement: Movement) => {
    setCatalog((prev) => {
      if (prev.some((item) => item.id === movement.id)) return prev
      return [...prev, movement]
    })
  }
  const renameExercise = (index: number, result: MovementRenameResult) => {
    const { previousId, movement, choice } = result
    if (choice === 'update') {
      setCatalog((current) =>
        replaceCatalogMovement(current, { id: previousId, sourceExerciseId: null }, movement),
      )
    } else {
      rememberMovement(movement)
    }
    const exercises = prescription.exercises.map((item, i) => {
      // "Update saved" changes every exercise that pointed at the same movement.
      const sameMovement =
        i === index ||
        (choice === 'update' &&
          (item.movementId === previousId || item.movementId === movement.id))
      if (!sameMovement) return item
      return {
        ...item,
        movementId: movement.id,
        movementName: movement.name,
        variantId: variantIdFor(movement, item.equipment ?? movement.defaultEquipment),
      }
    })
    setPrescription({ ...prescription, exercises })
  }
  const createAndInsert = async (
    index: number,
    name: string,
    category: ExerciseCategory,
    equipment: Equipment,
  ) => {
    const movement = await api<Movement>('/api/movements', {
      method: 'POST',
      body: JSON.stringify({ name, category, equipment }),
    })
    rememberMovement(movement)
    await insertExercise(index, movement)
  }
  const renderSlot = (key: string, index: number, label: string) => (
    <AddMovementSlot
      key={key}
      label={label}
      movements={sortedMovements}
      open={openSlot === key}
      onOpen={() => setOpenSlot(key)}
      onCancel={() => setOpenSlot(null)}
      onSelect={(movement) => insertExercise(index, movement)}
      onCreate={(name, category, equipment) =>
        createAndInsert(index, name, category, equipment)
      }
    />
  )

  return (
    <fieldset disabled={readOnly} className="space-y-4">
      <Card className="space-y-4">
        {showName ? (
          <Field label="Workout name">
            <TextInput
              value={name}
              onChange={(event) => {
                setDefaultSaveStatus(clearCompletedDefaultSaves)
                onChange({ name: event.target.value, prescription })
              }}
            />
          </Field>
        ) : null}
        <Field label="Workout / Warmup Notes">
          <TextArea
            rows={3}
            value={prescription.warmup}
            onChange={(event) =>
              setPrescription({ ...prescription, warmup: event.target.value })
            }
          />
        </Field>
      </Card>

      <div className="space-y-4">
        {!readOnly ? (
          <>
            <p className="text-sm text-muted">
              Use the plus buttons to add a movement in that spot. Use Move up and Move down to
              change order.
            </p>
            {renderSlot('start', 0, 'Add movement at the start')}
          </>
        ) : null}
        {prescription.exercises.map((exercise, index) => (
          <div key={`${exercise.movementId}-${index}`} className="space-y-4">
            <SessionExerciseEditor
              exercise={exercise}
              index={index}
              count={prescription.exercises.length}
              clientName={clientName}
              history={movementHistory[exercise.movementId]}
              historyLoading={movementHistoryLoading}
              historyError={movementHistoryError}
              onPatch={(patch) => patchExercise(index, patch)}
              onMove={(direction) => moveExercise(index, direction)}
              onSaveDefault={() => void saveMovementDefault(exercise, index)}
              saveDefaultStatus={defaultSaveStatus[String(index)] ?? 'idle'}
              readOnly={readOnly}
              nextGroup={nextGroup}
              existingGroups={existingGroups}
              groupSize={
                exercise.supersetGroup?.trim()
                  ? prescription.exercises.filter(
                      (item) => item.supersetGroup?.trim() === exercise.supersetGroup?.trim(),
                    ).length
                  : 1
              }
              onAssignSuperset={(groupName) => assignSuperset(index, groupName)}
              onSupersetOrder={(order) =>
                setPrescription({
                  ...prescription,
                  exercises: placeInSupersetOrder(prescription.exercises, index, order),
                })
              }
              onRemove={() => removeExercise(index)}
              restDisabled={
                Boolean(exercise.supersetGroup?.trim()) &&
                prescription.exercises
                  .slice(0, index)
                  .some(
                    (item) => item.supersetGroup?.trim() === exercise.supersetGroup?.trim(),
                  )
              }
              restValue={
                exercise.supersetGroup?.trim()
                  ? prescription.exercises.find(
                      (item) => item.supersetGroup?.trim() === exercise.supersetGroup?.trim(),
                    )
                  : undefined
              }
              movementRename={
                movementRename
                  ? {
                      mode: movementRename,
                      defaultEquipment:
                        catalog.find((item) => item.id === exercise.movementId)
                          ?.defaultEquipment ?? null,
                      onRenamed: (result) => renameExercise(index, result),
                    }
                  : undefined
              }
            />
            {!readOnly
              ? renderSlot(
                  `after-${index}`,
                  index + 1,
                  index === prescription.exercises.length - 1
                    ? 'Add movement at the end'
                    : 'Add movement here',
                )
              : null}
          </div>
        ))}
      </div>
    </fieldset>
  )
}

export function SessionPrescriptionTable({
  name,
  prescription,
  readOnly = false,
  showName = true,
  onChange,
}: {
  name: string
  prescription: Prescription
  readOnly?: boolean
  /** Set false when the surrounding page already renders a workout name field. */
  showName?: boolean
  onChange: (next: { name: string; prescription: Prescription }) => void
}) {
  const [expandedIndex, setExpandedIndex] = useState<number | null>(null)
  const [draggedIndex, setDraggedIndex] = useState<number | null>(null)
  const [dropTarget, setDropTarget] = useState<ExerciseDropTarget | null>(null)
  const setExercises = (exercises: PrescribedExercise[]) => {
    onChange({ name, prescription: { ...prescription, exercises } })
  }
  const patchExercise = (index: number, patch: Partial<PrescribedExercise>) => {
    const exercises = prescription.exercises.map((exercise, exerciseIndex) =>
      exerciseIndex === index ? { ...exercise, ...patch } : exercise,
    )
    setExercises(exercises)
  }
  const changeMethod = (index: number, method: SetMethod) => {
    const exercise = prescription.exercises[index]
    if (!exercise) return
    const quantities = quantityDefaultsForMethod(method)
    patchExercise(index, {
      method,
      ...quantities,
      ...(!allowsPerRepTempo(method) ? { tempoMode: 'default' as const, tempoPerRep: [] } : {}),
      ...(!showsRepsField(method) ? { perSetEnabled: false, setPrescriptions: [] } : {}),
    })
  }
  const finishDrop = (target: ExerciseDropTarget) => {
    if (draggedIndex == null) return
    setExercises(
      arrangeExerciseDrop(
        prescription.exercises,
        draggedIndex,
        target,
        nextSupersetGroup(prescription.exercises),
      ),
    )
    setDraggedIndex(null)
    setDropTarget(null)
    setExpandedIndex(null)
  }

  const blocks = exerciseBlocks(prescription.exercises)
  const nextGroup = nextSupersetGroup(prescription.exercises)
  type Tagged = PrescribedExercise & { dragId: number }
  const tagged = prescription.exercises.map((exercise, index) => ({
    ...exercise,
    dragId: index,
  }))
  const previewExercises =
    !readOnly && draggedIndex != null && dropTarget?.kind === 'row'
      ? arrangeExerciseDrop(tagged, draggedIndex, dropTarget, nextGroup)
      : null
  const previewById = new Map(
    (previewExercises as Tagged[] | null)?.map((exercise) => [exercise.dragId, exercise]) ?? [],
  )
  const previewTarget =
    dropTarget?.kind === 'row' ? previewById.get(dropTarget.index) : null
  const previewGroup = previewTarget ? supersetGroupKey(previewTarget) : null
  const columnCount = readOnly ? 9 : 10
  const canDrag = !readOnly

  const renderDropLine = (index: number) => {
    if (!canDrag) return null
    const active = dropTarget?.kind === 'line' && dropTarget.index === index
    return (
      <tr key={`drop-line-${index}`} className="h-2">
        <td
          colSpan={columnCount}
          className="p-0"
          onDragOver={(event) => {
            if (draggedIndex == null) return
            event.preventDefault()
            event.dataTransfer.dropEffect = 'move'
            setDropTarget({ kind: 'line', index })
          }}
          onDrop={(event) => {
            event.preventDefault()
            finishDrop({ kind: 'line', index })
          }}
        >
          <div className="flex h-2 items-center px-2">
            <div
              className={`w-full transition-colors ${
                active ? 'h-0.5 bg-lime' : 'h-px bg-line'
              }`}
            />
          </div>
        </td>
      </tr>
    )
  }

  return (
    <fieldset disabled={readOnly} className="space-y-4">
      <Card className="space-y-4">
        {showName ? (
          <Field label="Workout name">
            <TextInput
              value={name}
              onChange={(event) => onChange({ name: event.target.value, prescription })}
            />
          </Field>
        ) : null}
        <Field label="Workout / Warmup Notes">
          <TextArea
            rows={3}
            value={prescription.warmup}
            onChange={(event) =>
              onChange({
                name,
                prescription: { ...prescription, warmup: event.target.value },
              })
            }
          />
        </Field>
      </Card>

      <div className="overflow-x-auto rounded-2xl border border-line bg-panel">
        <table className="w-full min-w-[68rem] border-collapse text-left text-sm">
          <thead className="border-b border-line text-xs uppercase tracking-wide text-muted">
            <tr>
              <th className="relative w-28 px-3 py-3 font-medium">
                <span className="flex items-center gap-1.5">
                  Block
                  {canDrag ? <BlockDragHelp /> : null}
                </span>
              </th>
              <th className="min-w-52 px-3 py-3 font-medium">Movement</th>
              <th className="w-36 px-3 py-3 font-medium">Category</th>
              <th className="w-40 px-3 py-3 font-medium">Method</th>
              <th className="w-20 px-3 py-3 font-medium">Sets</th>
              <th className="w-24 px-3 py-3 font-medium">Target</th>
              <th className="w-40 px-3 py-3 font-medium">Load</th>
              <th className="w-24 px-3 py-3 font-medium">Rest</th>
              <th className="min-w-48 px-3 py-3 font-medium">Notes</th>
              {!readOnly ? <th className="w-24 px-3 py-3 font-medium">Details</th> : null}
            </tr>
          </thead>
          <tbody>
            {blocks.map((block, blockIndex) => {
              const group = supersetGroupKey(block[0]!)
              const blockStart = blocks
                .slice(0, blockIndex)
                .reduce((sum, item) => sum + item.length, 0)

              return block.map((exercise, offset) => {
                const index = prescription.exercises.indexOf(exercise)
                const rowTargeted = dropTarget?.kind === 'row' && dropTarget.index === index
                const previewExercise = previewById.get(index)
                const previewed =
                  Boolean(previewGroup) &&
                  supersetGroupKey(previewExercise ?? exercise) === previewGroup
                const displayGroup = previewed ? supersetGroupKey(previewExercise!) : group
                const displayOrder = previewed
                  ? previewExercise!.supersetOrder
                  : exercise.supersetOrder
                return (
                  <Fragment key={`${exercise.movementId}-${index}`}>
                    {renderDropLine(blockStart + offset)}
                    <tr
                      className={`border-b border-line align-top last:border-b-0 ${
                        rowTargeted
                          ? 'bg-lime/5 outline outline-1 -outline-offset-1 outline-lime'
                          : ''
                      } ${draggedIndex === index ? 'opacity-50' : ''}`}
                      onDragOver={(event) => {
                        if (!canDrag || draggedIndex == null || draggedIndex === index) return
                        event.preventDefault()
                        event.dataTransfer.dropEffect = 'move'
                        setDropTarget({ kind: 'row', index })
                      }}
                      onDragLeave={(event) => {
                        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
                          setDropTarget((current) =>
                            current?.kind === 'row' && current.index === index ? null : current,
                          )
                        }
                      }}
                      onDrop={(event) => {
                        if (!canDrag) return
                        event.preventDefault()
                        finishDrop({ kind: 'row', index })
                      }}
                    >
                      <td
                        className={`px-3 py-2 ${displayGroup ? 'border-l-4' : ''}`}
                        style={
                          displayGroup
                            ? { borderLeftColor: supersetColor(displayGroup) }
                            : undefined
                        }
                      >
                        <div className="flex items-center gap-2">
                          {canDrag ? (
                            <button
                              type="button"
                              draggable
                              className="cursor-grab select-none rounded-lg px-2 py-2 text-base leading-none text-muted hover:bg-panel hover:text-white active:cursor-grabbing"
                              aria-label={`Drag ${exercise.movementName}`}
                              title="Drag movement to reorder or create a superset"
                              onDragStart={(event) => {
                                event.dataTransfer.effectAllowed = 'move'
                                event.dataTransfer.setData('text/plain', String(index))
                                setDraggedIndex(index)
                              }}
                              onKeyDown={(event) => {
                                if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return
                                event.preventDefault()
                                const direction = event.key === 'ArrowUp' ? -1 : 1
                                setExercises(
                                  moveExerciseBlock(prescription.exercises, blockIndex, direction),
                                )
                              }}
                              onDragEnd={() => {
                                setDraggedIndex(null)
                                setDropTarget(null)
                              }}
                            >
                              ⋮⋮
                            </button>
                          ) : null}
                          <span
                            className={`font-medium ${previewed ? 'text-lime' : ''}`}
                            style={
                              displayGroup && !previewed
                                ? { color: supersetColor(displayGroup) }
                                : undefined
                            }
                          >
                            {displayGroup
                              ? formatSupersetTag(displayGroup, displayOrder ?? offset + 1)
                              : blockIndex + 1}
                          </span>
                        </div>
                      </td>
                      <td className="px-3 py-2 font-medium">{exercise.movementName}</td>
                  <td className="px-3 py-2">
                    <Select
                      value={exercise.category ?? 'accessory'}
                      onChange={(event) =>
                        patchExercise(index, {
                          category: event.target.value as ExerciseCategory,
                        })
                      }
                    >
                      {CATEGORIES.map((category) => (
                        <option key={category.value} value={category.value}>
                          {category.label}
                        </option>
                      ))}
                    </Select>
                  </td>
                  <td className="px-3 py-2">
                    <Select
                      value={exercise.method}
                      onChange={(event) => changeMethod(index, event.target.value as SetMethod)}
                    >
                      {METHODS.map((method) => (
                        <option key={method.value} value={method.value}>
                          {method.label}
                        </option>
                      ))}
                    </Select>
                  </td>
                  <td className="px-3 py-2">
                    <NumericTextInput
                      value={exercise.setCount}
                      onChange={(event) =>
                        patchExercise(index, {
                          setCount: event.target.value ? Number(event.target.value) : 0,
                        })
                      }
                    />
                  </td>
                  <td className="px-3 py-2">
                    {showsRepsField(exercise.method) ? (
                      <NumericTextInput
                        aria-label={quantityLabel(exercise.method)}
                        value={exercise.repsMin ?? ''}
                        onChange={(event) =>
                          patchExercise(index, {
                            repsMin: event.target.value ? Number(event.target.value) : 0,
                          })
                        }
                      />
                    ) : (
                      <span className="text-muted">—</span>
                    )}
                  </td>
                  <td className="px-3 py-2">
                    <TextInput
                      value={exercise.loadPrescription ?? ''}
                      onChange={(event) =>
                        patchExercise(index, {
                          loadPrescription: event.target.value || null,
                        })
                      }
                    />
                  </td>
                  <td className="px-3 py-2">
                    {!group || offset === 0 ? (
                      <NumericTextInput
                        aria-label="Rest between sets"
                        value={exercise.restAfterSetSeconds ?? ''}
                        onChange={(event) =>
                          patchExercise(index, {
                            restAfterSetSeconds: event.target.value
                              ? Number(event.target.value)
                              : null,
                          })
                        }
                      />
                    ) : (
                      <span className="text-muted">—</span>
                    )}
                  </td>
                  <td className="px-3 py-2">
                    <TextInput
                      value={exercise.notes ?? ''}
                      onChange={(event) =>
                        patchExercise(index, { notes: event.target.value || null })
                      }
                    />
                  </td>
                  {!readOnly ? (
                    <td className="px-3 py-2">
                      <Button
                        type="button"
                        variant="ghost"
                        onClick={() =>
                          setExpandedIndex(expandedIndex === index ? null : index)
                        }
                      >
                        {expandedIndex === index ? 'Close' : 'Open'}
                      </Button>
                    </td>
                  ) : null}
                </tr>
                    {!readOnly && expandedIndex === index ? (
                      <tr className="border-b border-line bg-ink/25">
                        <td
                          colSpan={columnCount}
                          className={`p-3 ${displayGroup ? 'border-l-4' : ''}`}
                          style={
                            displayGroup
                              ? { borderLeftColor: supersetColor(displayGroup) }
                              : undefined
                          }
                        >
                          <SessionExerciseEditor
                            exercise={exercise}
                            index={index}
                            count={prescription.exercises.length}
                            historyLoading={false}
                            historyError={null}
                            onPatch={(patch) => patchExercise(index, patch)}
                            onMove={() => undefined}
                            onSaveDefault={() => undefined}
                            onRemove={undefined}
                            structureControls={false}
                            showHistory={false}
                            showSaveDefault={false}
                            restDisabled={Boolean(group && offset > 0)}
                            restValue={group ? block[0]! : undefined}
                          />
                        </td>
                      </tr>
                    ) : null}
                  </Fragment>
                )
              })
            })}
            {canDrag ? renderDropLine(prescription.exercises.length) : null}
          </tbody>
        </table>
      </div>
    </fieldset>
  )
}

export function MovementDefaultsEditorCard({
  exercise,
  onChange,
  onSave,
  onDelete,
  saveStatus = 'idle',
}: {
  exercise: PrescribedExercise
  onChange: (exercise: PrescribedExercise) => void
  onSave: () => void
  onDelete?: () => void
  saveStatus?: SaveDefaultStatus
}) {
  return (
    <SessionExerciseEditor
      exercise={exercise}
      index={0}
      count={1}
      historyLoading={false}
      historyError={null}
      onPatch={(patch) => onChange({ ...exercise, ...patch })}
      onMove={() => undefined}
      onSaveDefault={onSave}
      saveDefaultStatus={saveStatus}
      onRemove={onDelete}
      structureControls={false}
      showHistory={false}
      saveLabel="Save changes"
      removeLabel="Remove default"
      removeQuestion="Remove these saved defaults?"
    />
  )
}

function SessionExerciseEditor({
  exercise: ex,
  index,
  count,
  clientName,
  history,
  historyLoading,
  historyError,
  onPatch,
  onMove,
  onSaveDefault,
  saveDefaultStatus = 'idle',
  readOnly = false,
  nextGroup = '1',
  existingGroups = [],
  groupSize = 1,
  onAssignSuperset,
  onSupersetOrder,
  onRemove,
  structureControls = true,
  showHistory = true,
  showSaveDefault = true,
  restDisabled = false,
  restValue,
  saveLabel = 'save config as default',
  removeLabel = 'Remove',
  removeQuestion = 'Remove this movement?',
  movementRename,
}: {
  exercise: PrescribedExercise
  index: number
  count: number
  clientName?: string
  history?: ExerciseHistoryEntry[]
  historyLoading: boolean
  historyError: string | null
  onPatch: (patch: Partial<PrescribedExercise>) => void
  onMove: (direction: -1 | 1) => void
  onSaveDefault: () => void
  saveDefaultStatus?: SaveDefaultStatus
  readOnly?: boolean
  nextGroup?: string
  existingGroups?: string[]
  groupSize?: number
  onAssignSuperset?: (group: string | null) => void
  onSupersetOrder?: (order: number) => void
  onRemove?: () => void
  structureControls?: boolean
  showHistory?: boolean
  showSaveDefault?: boolean
  restDisabled?: boolean
  restValue?: Pick<PrescribedExercise, 'restAfterSetSeconds' | 'restAfterExerciseSeconds'>
  saveLabel?: string
  removeLabel?: string
  removeQuestion?: string
  movementRename?: {
    mode: MovementRenameMode
    /** Library default equipment, used when the exercise has no override. */
    defaultEquipment: Equipment | null
    onRenamed: (result: MovementRenameResult) => void
  }
}) {
  const [tempoOpen, setTempoOpen] = useState(() => hasConfiguredTempo(ex))
  const isRange = ex.method === 'reps_range'
  const showReps = showsRepsField(ex.method)
  const allowPerRep = allowsPerRepTempo(ex.method)
  const isSuperset = Boolean(ex.supersetGroup?.trim())
  const tempoMode: TempoMode =
    allowPerRep && ex.tempoMode === 'per_rep' ? 'per_rep' : 'default'

  const setCount = (value: number) => {
    const countValue = Math.max(0, value)
    onPatch({
      setCount: countValue,
      ...(ex.perSetEnabled
        ? {
            setPrescriptions: resizeSetPrescriptions(
              ex.setPrescriptions,
              countValue,
              fallbackSetPrescription(ex),
            ),
          }
        : {}),
    })
  }

  const changeMethod = (method: SetMethod) => {
    const quantities = quantityDefaultsForMethod(method)
    const patch: Partial<PrescribedExercise> = { method, ...quantities }
    if (!allowsPerRepTempo(method)) {
      patch.tempoMode = 'default'
      patch.tempoPerRep = []
    }
    if (!showsRepsField(method)) {
      patch.perSetEnabled = false
      patch.setPrescriptions = []
    } else if (ex.perSetEnabled) {
      patch.setPrescriptions = Array.from({ length: ex.setCount }, () => ({
        repsMin: quantities.repsMin,
        repsMax: quantities.repsMax,
        loadPrescription: ex.loadPrescription,
      }))
    }
    onPatch(patch)
  }

  const setPerSet = (enabled: boolean) =>
    onPatch({
      perSetEnabled: enabled,
      setPrescriptions: enabled
        ? resizeSetPrescriptions(ex.setPrescriptions, ex.setCount, fallbackSetPrescription(ex))
        : [],
    })

  const patchSet = (setIndex: number, patch: Partial<SetPrescription>) => {
    const sets = resizeSetPrescriptions(
      ex.setPrescriptions,
      ex.setCount,
      fallbackSetPrescription(ex),
    )
    sets[setIndex] = { ...sets[setIndex]!, ...patch }
    onPatch({ setPrescriptions: sets })
  }

  const equipmentUnset = !ex.equipment
  const equipmentField = (
    <Field label={equipmentUnset ? 'Equipment' : 'Equipment override'}>
      <Select
        value={ex.equipment ?? ''}
        onChange={(event) =>
          onPatch({ equipment: (event.target.value || null) as Equipment | null })
        }
      >
        <option value="">None</option>
        {EQUIPMENT.map((equipment) => (
          <option key={equipment.value} value={equipment.value}>
            {equipment.label}
          </option>
        ))}
      </Select>
    </Field>
  )

  const supersetKey = supersetGroupKey(ex)
  return (
    <Card
      className={`space-y-4 ${supersetKey ? 'border-l-4' : ''}`}
      style={supersetKey ? { borderLeftColor: supersetColor(supersetKey) } : undefined}
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <p className="font-semibold">
            {structureControls
              ? supersetKey
                ? `${formatSupersetTag(supersetKey, ex.supersetOrder ?? 1)} · `
                : `${index + 1}. `
              : null}
            {movementRename && !readOnly ? (
              <MovementNameEditor
                movementId={ex.movementId}
                name={ex.movementName}
                category={ex.category ?? 'accessory'}
                equipment={ex.equipment ?? movementRename.defaultEquipment}
                mode={movementRename.mode}
                onRenamed={movementRename.onRenamed}
              />
            ) : (
              ex.movementName
            )}
          </p>
          <p className="text-xs uppercase text-muted">
            {CATEGORIES.find((category) => category.value === ex.category)?.label ?? 'Accessory'}
          </p>
        </div>
        {!readOnly && (structureControls || showSaveDefault || onRemove) ? (
          <div className="flex flex-wrap gap-2">
          {structureControls ? (
            <>
              <Button type="button" variant="ghost" disabled={index === 0} onClick={() => onMove(-1)}>
                Move up
              </Button>
              <Button
                type="button"
                variant="ghost"
                disabled={index === count - 1}
                onClick={() => onMove(1)}
              >
                Move down
              </Button>
            </>
          ) : null}
          {showSaveDefault ? (
            <SaveDefaultButton
              status={saveDefaultStatus}
              onClick={onSaveDefault}
              label={saveLabel}
            />
          ) : null}
          {onRemove ? (
            <ConfirmButton onConfirm={onRemove} question={removeQuestion}>
              {removeLabel}
            </ConfirmButton>
          ) : null}
          </div>
        ) : null}
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Category">
          <Select
            value={ex.category ?? 'accessory'}
            onChange={(event) =>
              onPatch({ category: event.target.value as ExerciseCategory })
            }
          >
            {CATEGORIES.map((category) => (
              <option key={category.value} value={category.value}>
                {category.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Method">
          <Select
            value={ex.method}
            onChange={(event) => changeMethod(event.target.value as SetMethod)}
          >
            {METHODS.map((method) => (
              <option key={method.value} value={method.value}>
                {method.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Logging value">
          <Select
            value={ex.loggingValueLabel ?? 'weight'}
            onChange={(event) =>
              onPatch({ loggingValueLabel: event.target.value as LoggingValueLabel })
            }
          >
            {LOGGING_VALUE_LABELS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      {equipmentUnset ? equipmentField : null}

      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Sets">
          <NumericTextInput
            min={0}
            value={ex.setCount}
            onChange={(event) => setCount(Number(event.target.value))}
          />
        </Field>
        {showReps && !isRange && ex.method === 'timed' && (
          <Field label="Duration">
            <DurationInput
              key={ex.method}
              label="Duration"
              preferenceKey={`${ex.movementId}-${index}:duration`}
              value={ex.repsMin}
              onChange={(seconds) => onPatch({ repsMin: seconds ?? 0, repsMax: null })}
            />
          </Field>
        )}
        {showReps && !isRange && ex.method !== 'timed' && (
          <Field label={quantityLabel(ex.method)}>
            <NumericTextInput
              key={ex.method}
              value={ex.repsMin}
              onChange={(event) => onPatch({ repsMin: Number(event.target.value), repsMax: null })}
            />
          </Field>
        )}
        {ex.method === 'rpe' && (
          <>
            <Field label="Target RPE">
              <TextInput
                key="rpe-target"
                inputMode="decimal"
                placeholder="8"
                value={ex.methodTarget ?? ''}
                onChange={(event) => {
                  const raw = event.target.value.trim()
                  onPatch({ methodTarget: raw === '' ? null : Number(raw) })
                }}
              />
            </Field>
            <Field label="Reps">
              <NumericTextInput
                key="rpe-reps"
                value={ex.repsMin}
                onChange={(event) =>
                  onPatch({ repsMin: Number(event.target.value), repsMax: null })
                }
              />
            </Field>
          </>
        )}
        {showReps && isRange && (
          <>
            <Field label="Reps min">
              <NumericTextInput
                key={`${ex.method}-min`}
                value={ex.repsMin}
                onChange={(event) => onPatch({ repsMin: Number(event.target.value) })}
              />
            </Field>
            <Field label="Reps max">
              <NumericTextInput
                key={`${ex.method}-max`}
                value={ex.repsMax ?? ''}
                onChange={(event) =>
                  onPatch({
                    repsMax: event.target.value ? Number(event.target.value) : null,
                  })
                }
              />
            </Field>
          </>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line p-3">
        <div>
          <p className="text-sm font-medium">Set-specific targets</p>
          <p className="text-xs text-muted">Use different method, reps, or load for each set.</p>
        </div>
        <Toggle value={Boolean(ex.perSetEnabled)} onChange={setPerSet} />
      </div>

      {ex.perSetEnabled ? (
        <div className="space-y-3 rounded-xl border border-line p-3">
          {resizeSetPrescriptions(
            ex.setPrescriptions,
            ex.setCount,
            fallbackSetPrescription(ex),
          ).map((set, setIndex) => {
            const setMethod = set.method ?? ex.method
            const setIsRange = setMethod === 'reps_range'
            const setShowReps = showsRepsField(setMethod)
            return (
              <div
                key={setIndex}
                className="space-y-2 border-b border-line pb-3 last:border-0 last:pb-0"
              >
                <div className="grid gap-3 sm:grid-cols-3">
                  <Field label={`Set ${setIndex + 1} method`}>
                    <Select
                      value={setMethod}
                      onChange={(event) => {
                        const nextMethod = event.target.value as SetMethod
                        const defaults = quantityDefaultsForMethod(nextMethod)
                        patchSet(setIndex, {
                          method: nextMethod,
                          repsMin:
                            nextMethod === 'timed' || nextMethod === 'reps_range'
                              ? defaults.repsMin
                              : set.repsMin,
                          repsMax:
                            nextMethod === 'reps_range'
                              ? (set.repsMax ?? defaults.repsMax)
                              : null,
                          methodTarget:
                            nextMethod === 'rpe' ? (set.methodTarget ?? ex.methodTarget ?? 8) : null,
                        })
                      }}
                    >
                      {METHODS.map((m) => (
                        <option key={m.value} value={m.value}>
                          {m.label}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  {setMethod === 'timed' && (
                    <Field label="Duration">
                      <DurationInput
                        key={`${setMethod}-${setIndex}-min`}
                        label={`Set ${setIndex + 1} duration`}
                        preferenceKey={`${ex.movementId}-${index}:set:${setIndex}:duration`}
                        value={set.repsMin}
                        onChange={(seconds) => patchSet(setIndex, { repsMin: seconds ?? 0 })}
                      />
                    </Field>
                  )}
                  {setMethod === 'rpe' && (
                    <>
                      <Field label="Target RPE">
                        <TextInput
                          key={`rpe-target-${setIndex}`}
                          inputMode="decimal"
                          placeholder="8"
                          value={set.methodTarget ?? ''}
                          onChange={(event) => {
                            const raw = event.target.value.trim()
                            patchSet(setIndex, {
                              methodTarget: raw === '' ? null : Number(raw),
                            })
                          }}
                        />
                      </Field>
                      <Field label="Reps">
                        <NumericTextInput
                          key={`rpe-reps-${setIndex}`}
                          value={set.repsMin}
                          onChange={(event) =>
                            patchSet(setIndex, { repsMin: Number(event.target.value) })
                          }
                        />
                      </Field>
                    </>
                  )}
                  {setShowReps && setMethod !== 'timed' && (
                    <Field label={setIsRange ? 'Min reps' : quantityLabel(setMethod)}>
                      <NumericTextInput
                        key={`${setMethod}-${setIndex}-min`}
                        value={set.repsMin}
                        onChange={(event) =>
                          patchSet(setIndex, { repsMin: Number(event.target.value) })
                        }
                      />
                    </Field>
                  )}
                  {setIsRange && (
                    <Field label="Max reps">
                      <NumericTextInput
                        key={`${setMethod}-${setIndex}-max`}
                        value={set.repsMax ?? ''}
                        onChange={(event) =>
                          patchSet(setIndex, {
                            repsMax: event.target.value ? Number(event.target.value) : null,
                          })
                        }
                      />
                    </Field>
                  )}
                </div>
                <LoadPrescriptionField
                  compact
                  label="Prescribed load"
                  loadPrescription={set.loadPrescription}
                  loadConfig={set.loadConfig}
                  movementId={ex.movementId}
                  onChange={({ loadPrescription, loadConfig }) =>
                    patchSet(setIndex, { loadPrescription, loadConfig })
                  }
                />
              </div>
            )
          })}
        </div>
      ) : (
        <LoadPrescriptionField
          label="Prescribed load"
          loadPrescription={ex.loadPrescription}
          loadConfig={ex.loadConfig}
          movementId={ex.movementId}
          onChange={({ loadPrescription, loadConfig }) =>
            onPatch({ loadPrescription, loadConfig })
          }
        />
      )}
      {showHistory ? (
        <MovementHistoryContext
          movementName={ex.movementName}
          clientName={clientName}
          entries={history}
          loading={historyLoading}
          error={historyError}
          showSelectPrompt
        />
      ) : null}

      <div className="space-y-2">
        {!tempoOpen ? (
          <Button
            type="button"
            variant="ghost"
            className="text-xs"
            onClick={() => setTempoOpen(true)}
          >
            Configure tempo
          </Button>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3">
                <p className="text-xs font-medium uppercase tracking-wide text-muted">Tempo</p>
                {allowPerRep && (
                  <ModeToggle
                    value={tempoMode}
                    options={[
                      { value: 'default' as const, label: 'Default' },
                      { value: 'per_rep' as const, label: 'Per rep' },
                    ]}
                    onChange={(mode) =>
                      onPatch(
                        mode === 'per_rep'
                          ? {
                              tempoMode: mode,
                              tempoPerRep: resizeTempoPerRep(ex.tempoPerRep, tempoRepCount(ex)),
                            }
                          : { tempoMode: mode, tempoPerRep: [] },
                      )
                    }
                  />
                )}
              </div>
              <Button
                type="button"
                variant="ghost"
                className="text-xs"
                onClick={() => {
                  setTempoOpen(false)
                  onPatch({
                    tempo: {},
                    tempoMode: 'default',
                    tempoPerRep: [],
                  })
                }}
              >
                Remove tempo
              </Button>
            </div>
            {tempoMode === 'per_rep' && allowPerRep ? (
              <div className="space-y-4">
                {resizeTempoPerRep(ex.tempoPerRep, tempoRepCount(ex)).map((tempo, repIndex) => (
                  <div key={repIndex} className="space-y-2">
                    <p className="text-xs text-muted">Rep {repIndex + 1}</p>
                    <TempoFields
                      value={tempo}
                      onChange={(next) => {
                        const tempos = resizeTempoPerRep(ex.tempoPerRep, tempoRepCount(ex))
                        tempos[repIndex] = next
                        onPatch({ tempoPerRep: tempos })
                      }}
                    />
                  </div>
                ))}
              </div>
            ) : (
              <TempoFields value={ex.tempo ?? {}} onChange={(tempo) => onPatch({ tempo })} />
            )}
          </>
        )}
      </div>

      {structureControls ? (
        <div className="space-y-3">
          <div className="flex items-center gap-3">
            <span className="text-xs font-medium uppercase tracking-wide text-muted">
              Superset
            </span>
            <Toggle
              value={isSuperset}
              onChange={(next) =>
                onAssignSuperset
                  ? onAssignSuperset(next ? nextGroup : null)
                  : onPatch({
                      supersetGroup: next ? nextGroup : null,
                      supersetOrder: next ? 1 : null,
                    })
              }
            />
          </div>
          {isSuperset ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Superset group">
                <Select
                  value={ex.supersetGroup ?? nextGroup}
                  onChange={(event) => {
                    const group = event.target.value || null
                    if (onAssignSuperset) onAssignSuperset(group)
                    else onPatch({ supersetGroup: group, supersetOrder: group ? 1 : null })
                  }}
                >
                  {[
                    ...existingGroups,
                    ...(ex.supersetGroup && !existingGroups.includes(ex.supersetGroup)
                      ? [ex.supersetGroup]
                      : []),
                    ...(!existingGroups.includes(nextGroup) && nextGroup !== ex.supersetGroup
                      ? [nextGroup]
                      : []),
                  ].map((groupName) => (
                    <option key={groupName} value={groupName}>
                      {groupName}
                      {groupName === nextGroup && !existingGroups.includes(groupName)
                        ? ' (new)'
                        : ''}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Order in group">
                <Select
                  value={String(ex.supersetOrder ?? 1)}
                  onChange={(event) => onSupersetOrder?.(Number(event.target.value))}
                >
                  {supersetOrderOptions(groupSize, ex.supersetOrder ?? null).map((order) => (
                    <option key={order} value={order}>
                      {supersetLetter(order)}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
          ) : null}
        </div>
      ) : null}

      {!restDisabled ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Rest between sets">
            <DurationInput
              label="Rest between sets"
              preferenceKey={`${ex.movementId}-${index}:restSet`}
              value={(restValue ?? ex).restAfterSetSeconds}
              onChange={(seconds) => onPatch({ restAfterSetSeconds: seconds })}
            />
          </Field>
          <Field label="Rest after movement">
            <DurationInput
              label="Rest after movement"
              preferenceKey={`${ex.movementId}-${index}:restAfter`}
              value={(restValue ?? ex).restAfterExerciseSeconds}
              onChange={(seconds) => onPatch({ restAfterExerciseSeconds: seconds })}
            />
          </Field>
        </div>
      ) : null}

      {equipmentUnset ? null : equipmentField}
      <Field label="YouTube link">
        <TextInput
          value={ex.youtubeUrl ?? ''}
          onChange={(event) => onPatch({ youtubeUrl: event.target.value || null })}
        />
      </Field>
      <Field label="Notes">
        <TextArea
          autoGrow
          value={ex.notes ?? ''}
          onChange={(event) => onPatch({ notes: event.target.value || null })}
        />
      </Field>
    </Card>
  )
}
