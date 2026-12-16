import { useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../lib/api.ts'
import { useAuth } from '../lib/auth.tsx'
import type { Session } from '../../shared/types.ts'
import { Button, Card, DateInput, Field } from './ui.tsx'

/** Lets a client put a workout they authored on their own schedule. */
export function ClientScheduleCard({ templateId }: { templateId: string }) {
  const { me } = useAuth()
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [added, setAdded] = useState<Session | null>(null)
  const hasTrainer = Boolean(me?.client?.trainerId)

  const schedule = async () => {
    setSaving(true)
    setError(null)
    setAdded(null)
    try {
      const session = await api<Session>('/api/sessions', {
        method: 'POST',
        body: JSON.stringify({ templateId, date }),
      })
      setAdded(session)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add workout')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Card className="space-y-3">
      <h2 className="font-semibold">Add to my schedule</h2>
      <p className="text-sm text-muted">
        Adds this workout to your calendar. Changes to the workout update that session until you
        start logging it. Your trainer can see the workout and your results.
      </p>
      {hasTrainer ? null : (
        <p className="text-sm text-muted">
          Connect a trainer to schedule workouts. You can still build them now.
        </p>
      )}
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Date">
          <DateInput value={date} onChange={(event) => setDate(event.target.value)} />
        </Field>
        <div className="flex items-end">
          <Button
            className="w-full sm:w-auto"
            disabled={!hasTrainer || !date || saving}
            onClick={() => void schedule()}
          >
            {saving ? 'Adding…' : 'Add to schedule'}
          </Button>
        </div>
      </div>
      {error ? <p className="text-sm text-red-300">{error}</p> : null}
      {added ? (
        <p className="text-sm text-lime">
          Added{' '}
          <Link to={`/sessions/${added.id}`} className="underline">
            {added.name}
          </Link>{' '}
          for {added.scheduledDate}.
        </p>
      ) : null}
    </Card>
  )
}
