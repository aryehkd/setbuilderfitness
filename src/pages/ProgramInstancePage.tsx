import { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Card, SyncStatusBadge } from '../components/ui.tsx'
import { api } from '../lib/api.ts'
import type { ProgramInstance, Session } from '../../shared/types.ts'

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

function addUtcDays(iso: string, days: number) {
  const date = new Date(`${iso}T00:00:00Z`)
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

function shortDate(iso: string) {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  })
}

function statusClass(status: Session['status']) {
  if (status === 'completed') return 'bg-lime/15 text-lime'
  if (status === 'skipped') return 'bg-line text-muted'
  return 'bg-amber-400/10 text-amber-200'
}

export function ProgramInstancePage() {
  const { id } = useParams()
  const [instance, setInstance] = useState<ProgramInstance | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!id) return
    void api<ProgramInstance>(`/api/program-instances/${id}`)
      .then(setInstance)
      .catch((err) => setError(err instanceof Error ? err.message : 'Could not load program'))
  }, [id])

  const byDate = useMemo(() => {
    const map = new Map<string, Session[]>()
    for (const session of instance?.sessions ?? []) {
      const items = map.get(session.scheduledDate) ?? []
      items.push(session)
      map.set(session.scheduledDate, items)
    }
    return map
  }, [instance])

  if (error) return <p className="p-6 text-red-300">{error}</p>
  if (!instance) return <p className="p-6 text-muted">Loading assigned program…</p>

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6">
      <div className="space-y-2">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-sm text-muted">
              Assigned to{' '}
              <Link className="text-white hover:text-lime" to={`/clients/${instance.clientId}`}>
                {instance.clientName}
              </Link>
            </p>
            <h1 className="break-words font-display text-3xl font-bold">
              {instance.programName}
            </h1>
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <p className="text-sm text-muted">
                {instance.weekCount} week{instance.weekCount === 1 ? '' : 's'} · starts{' '}
                {instance.startDate}
              </p>
              <SyncStatusBadge matchesTemplate={instance.matchesTemplate} label="program" />
            </div>
          </div>
          {instance.programId ? (
            <Link
              to={`/programs/${instance.programId}`}
              className="inline-flex min-h-11 items-center rounded-xl border border-line px-4 py-2.5 text-sm font-semibold text-muted hover:border-muted hover:text-white"
            >
              View original program
            </Link>
          ) : null}
        </div>
        <p className="text-sm text-muted">
          Updates to the program sync automatically to untouched workouts. Select a workout to
          edit just this client&apos;s copy. Workouts are locked after logging starts.
        </p>
      </div>

      <Card className="overflow-hidden p-0">
        <div className="overflow-x-auto p-4 sm:p-5">
          <div className="min-w-[52rem]">
            <div className="grid grid-cols-8 gap-2 text-xs uppercase text-muted">
              <div className="px-1 py-2">Week</div>
              {WEEKDAYS.map((day) => (
                <div key={day} className="px-1 py-2 text-center">
                  {day}
                </div>
              ))}
            </div>
            {Array.from({ length: instance.weekCount }, (_, weekIndex) => (
              <div key={weekIndex} className="mb-2 grid grid-cols-8 gap-2">
                <div className="flex items-center px-1 text-sm font-semibold">
                  W{weekIndex + 1}
                </div>
                {WEEKDAYS.map((_, weekday) => {
                  const date = addUtcDays(instance.startDate, weekIndex * 7 + weekday)
                  const sessions = byDate.get(date) ?? []
                  return (
                    <div
                      key={weekday}
                      className="min-h-24 space-y-1 rounded-xl border border-line bg-panel p-1.5"
                    >
                      <p className="px-1 text-[10px] text-muted">{shortDate(date)}</p>
                      {sessions.map((session) => (
                        <Link
                          key={session.id}
                          to={`/sessions/${session.id}`}
                          title={session.name}
                          className="block rounded-lg border border-transparent bg-ink px-1.5 py-1.5 hover:border-lime"
                        >
                          <span className="block truncate text-xs font-medium hover:text-lime">
                            {session.name}
                          </span>
                          <span
                            className={`mt-1 inline-block rounded-full px-1.5 py-0.5 text-[9px] uppercase ${statusClass(session.status)}`}
                          >
                            {session.status}
                          </span>
                        </Link>
                      ))}
                    </div>
                  )
                })}
              </div>
            ))}
          </div>
        </div>
      </Card>
    </div>
  )
}
