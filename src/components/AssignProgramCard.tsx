import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Button, Card, DateInput, Field } from './ui.tsx'
import { api } from '../lib/api.ts'
import type { TrainerClient } from '../../shared/types.ts'

type AssignedInstance = {
  id: string
  clientId: string
  clientName: string
  sessionCount: number
}

export function AssignProgramCard({
  programId,
  hasWorkouts,
}: {
  programId: string
  /** A program with no workouts would create empty assignments, so block it. */
  hasWorkouts: boolean
}) {
  const [clients, setClients] = useState<TrainerClient[]>([])
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [startDate, setStartDate] = useState(() => new Date().toISOString().slice(0, 10))
  const [error, setError] = useState<string | null>(null)
  const [assigned, setAssigned] = useState<AssignedInstance[]>([])

  useEffect(() => {
    void api<TrainerClient[]>('/api/clients').then(setClients)
  }, [])

  const toggle = (clientId: string) => {
    setSelected((current) => {
      const next = new Set(current)
      if (next.has(clientId)) next.delete(clientId)
      else next.add(clientId)
      return next
    })
  }

  const assign = async () => {
    setError(null)
    setAssigned([])
    try {
      const result = await api<{ instances: AssignedInstance[] }>(
        `/api/programs/${programId}/assign`,
        {
          method: 'POST',
          body: JSON.stringify({ clientIds: [...selected], startDate }),
        },
      )
      setAssigned(result.instances)
      setSelected(new Set())
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not assign program')
    }
  }

  return (
    <Card className="space-y-4">
      <div>
        <h2 className="font-semibold">Assign program to clients</h2>
        <p className="mt-1 text-sm text-muted">
          Places every program workout on each selected client&apos;s calendar, starting the week
          of the date you pick. Program updates sync automatically to untouched workouts; editing
          a client&apos;s workout detaches just that workout.
        </p>
      </div>

      {!hasWorkouts ? (
        <p className="text-sm text-muted">Add workouts to this program before assigning it.</p>
      ) : null}

      {clients.length === 0 ? (
        <p className="text-sm text-muted">No clients yet. Invite clients to assign programs.</p>
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="ghost"
              className="text-xs"
              onClick={() => setSelected(new Set(clients.map((client) => client.id)))}
            >
              Select all
            </Button>
            <Button
              type="button"
              variant="ghost"
              className="text-xs"
              disabled={selected.size === 0}
              onClick={() => setSelected(new Set())}
            >
              Clear
            </Button>
          </div>
          <ul className="grid gap-1 sm:grid-cols-2">
            {clients.map((client) => (
              <li key={client.id}>
                <label className="flex min-h-11 items-center gap-2 rounded-xl px-2 text-sm hover:bg-ink">
                  <input
                    type="checkbox"
                    checked={selected.has(client.id)}
                    onChange={() => toggle(client.id)}
                  />
                  <span className="min-w-0 break-words">{client.name}</span>
                </label>
              </li>
            ))}
          </ul>
        </>
      )}

      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Start week">
          <DateInput value={startDate} onChange={(event) => setStartDate(event.target.value)} />
        </Field>
        <div className="flex items-end">
          <Button
            className="w-full sm:w-auto"
            disabled={!hasWorkouts || selected.size === 0 || !startDate}
            onClick={() => assign()}
          >
            {selected.size > 1
              ? `Assign to ${selected.size} clients`
              : 'Assign program'}
          </Button>
        </div>
      </div>

      {error ? <p className="text-sm text-red-300">{error}</p> : null}
      {assigned.length > 0 ? (
        <div className="space-y-1 text-sm">
          <p className="text-lime">
            Assigned to {assigned.length} client{assigned.length === 1 ? '' : 's'}.
          </p>
          <ul className="space-y-0.5 text-muted">
            {assigned.map((instance) => (
              <li key={instance.id}>
                <Link to={`/program-instances/${instance.id}`} className="hover:text-lime">
                  {instance.clientName}
                </Link>{' '}
                · {instance.sessionCount} workout{instance.sessionCount === 1 ? '' : 's'}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </Card>
  )
}
