import { useState } from 'react'
import { Button, PencilIcon, TextInput } from './ui.tsx'
import { api } from '../lib/api.ts'
import type { Equipment, ExerciseCategory, Movement } from '../../shared/types.ts'

/**
 * `update-or-add` lets a template or program workout rename the saved movement
 * everywhere it is used. `add-only` is for assigned copies, which should never
 * rewrite the trainer's library by accident.
 */
export type MovementRenameMode = 'update-or-add' | 'add-only'

export type MovementRenameResult = {
  previousId: string
  movement: Movement
  choice: 'update' | 'add'
}

function errorMessage(err: unknown) {
  return err instanceof Error ? err.message : 'Could not rename movement'
}

export function MovementNameEditor({
  movementId,
  name,
  category,
  equipment,
  mode,
  onRenamed,
}: {
  movementId: string
  name: string
  category: ExerciseCategory
  equipment: Equipment | null
  mode: MovementRenameMode
  onRenamed: (result: MovementRenameResult) => void
}) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(name)
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const trimmed = draft.trim()
  const changed = trimmed.length > 0 && trimmed !== name

  const close = () => {
    setEditing(false)
    setAsking(false)
    setError(null)
    setDraft(name)
  }

  const start = () => {
    setDraft(name)
    setError(null)
    setAsking(false)
    setEditing(true)
  }

  const updateSaved = async () => {
    setBusy(true)
    setError(null)
    try {
      // Shared catalog entries are addressed as `shared:<exerciseId>` until materialized.
      let targetId = movementId
      if (movementId.startsWith('shared:')) {
        const materialized = await api<Movement>('/api/movements/materialize', {
          method: 'POST',
          body: JSON.stringify({ sourceExerciseId: movementId.slice('shared:'.length) }),
        })
        targetId = materialized.id
      }
      const updated = await api<Movement>(`/api/movements/${targetId}`, {
        method: 'PUT',
        body: JSON.stringify({ name: trimmed }),
      })
      onRenamed({ previousId: movementId, movement: updated, choice: 'update' })
      close()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  const addAsNew = async () => {
    setBusy(true)
    setError(null)
    try {
      const created = await api<Movement>('/api/movements', {
        method: 'POST',
        body: JSON.stringify({ name: trimmed, category, equipment: equipment ?? 'other' }),
      })
      onRenamed({ previousId: movementId, movement: created, choice: 'add' })
      close()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  if (!editing) {
    return (
      <span className="inline-flex flex-wrap items-center gap-2">
        <span>{name}</span>
        <button
          type="button"
          aria-label={`Rename ${name}`}
          title="Rename"
          className="-my-2 inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-muted hover:text-white"
          onClick={start}
        >
          <PencilIcon />
        </button>
      </span>
    )
  }

  return (
    <span className="block w-full space-y-2 font-normal">
      <span className="flex flex-wrap items-center gap-2">
        <TextInput
          aria-label="Movement name"
          autoFocus
          value={draft}
          disabled={busy}
          className="max-w-xs"
          onChange={(event) => {
            setDraft(event.target.value)
            setAsking(false)
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && changed) {
              event.preventDefault()
              setAsking(true)
            } else if (event.key === 'Escape') {
              close()
            }
          }}
        />
        {!asking ? (
          <>
            <Button
              type="button"
              variant="ghost"
              className="text-xs"
              disabled={!changed || busy}
              onClick={() => setAsking(true)}
            >
              Save name
            </Button>
            <Button type="button" variant="ghost" className="text-xs" onClick={close}>
              Cancel
            </Button>
          </>
        ) : null}
      </span>

      {asking ? (
        <span className="block space-y-2 rounded-xl border border-line bg-ink p-3 text-sm">
          <span className="block">
            Rename to <strong className="font-semibold">{trimmed}</strong>:
          </span>
          <span className="flex flex-wrap gap-2">
            {mode === 'update-or-add' ? (
              <Button type="button" disabled={busy} onClick={() => updateSaved()}>
                Update saved movement
              </Button>
            ) : null}
            <Button
              type="button"
              variant={mode === 'update-or-add' ? 'ghost' : 'primary'}
              disabled={busy}
              onClick={() => addAsNew()}
            >
              Add as new movement
            </Button>
            <Button type="button" variant="ghost" disabled={busy} onClick={close}>
              Cancel
            </Button>
          </span>
          <span className="block text-xs text-muted">
            {mode === 'update-or-add'
              ? 'Update saved movement changes it in every workout that uses it. Add as new creates a separate movement and leaves the saved one unchanged.'
              : 'Assigned workouts keep their own copy, so this only adds a separate movement to your library and leaves the saved one unchanged.'}
          </span>
        </span>
      ) : null}

      {error ? <span className="block text-sm text-red-300">{error}</span> : null}
    </span>
  )
}
