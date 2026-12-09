import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Heatmap } from '../components/Heatmap.tsx'
import { MovementHistorySearch } from '../components/MovementHistorySearch.tsx'
import { AssignWorkoutToDate } from '../components/AssignWorkoutToDate.tsx'
import { Button, Card, ConfirmLink, DateInput, Field } from '../components/ui.tsx'
import { api } from '../lib/api.ts'
import type {
  ActivityDay,
  ActivityResponse,
  Program,
  ProgramInstance,
  Session,
  TrainerClient,
  WorkoutTemplate,
} from '../../shared/types.ts'

export function ClientDetailPage() {
  const { id } = useParams()
  const [client, setClient] = useState<TrainerClient | null>(null)
  const [templates, setTemplates] = useState<WorkoutTemplate[]>([])
  const [programs, setPrograms] = useState<Program[]>([])
  const [programInstances, setProgramInstances] = useState<ProgramInstance[]>([])
  const [sessions, setSessions] = useState<Session[]>([])
  const [activity, setActivity] = useState<ActivityDay[]>([])
  const [activityYears, setActivityYears] = useState<number[]>([])
  const [templateId, setTemplateId] = useState('')
  const [programId, setProgramId] = useState('')
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10))
  const [year, setYear] = useState(new Date().getFullYear())

  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const load = async () => {
    const [clients, tpls, programRows, instances, sess] = await Promise.all([
      api<TrainerClient[]>('/api/clients'),
      api<WorkoutTemplate[]>('/api/templates'),
      api<Program[]>('/api/programs'),
      api<ProgramInstance[]>(`/api/program-instances?clientId=${id}`),
      api<Session[]>(`/api/sessions?clientId=${id}`),
    ])
    setClient(clients.find((c) => c.id === id) ?? null)
    setTemplates(tpls)
    setPrograms(programRows)
    setProgramInstances(instances)
    setSessions(sess)
    if (!templateId && tpls[0]) setTemplateId(tpls[0].id)
    if (!programId && programRows[0]) setProgramId(programRows[0].id)
  }

  useEffect(() => {
    void load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id])

  useEffect(() => {
    void api<ActivityResponse>(`/api/activity?year=${year}&clientId=${id}`).then((data) => {
      setActivity(data.days)
      setActivityYears(data.years)
    })
  }, [id, year])

  const assignProgram = async () => {
    if (!id || !programId) return
    setSaving(true)
    setError(null)
    try {
      await api(`/api/programs/${programId}/assign`, {
        method: 'POST',
        body: JSON.stringify({ clientId: id, startDate: date }),
      })
      await load()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not assign program')
      throw err
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-6 sm:px-6">
      <h1 className="break-words font-display text-3xl font-bold">{client?.name || 'Client'}</h1>
      <p className="break-all text-muted">{client?.email}</p>
      <Card>
        <h2 className="mb-4 font-semibold">{year} Completed sessions</h2>
        <Heatmap year={year} days={activity} years={activityYears} onYearChange={setYear} />
      </Card>
      {id ? (
        <AssignWorkoutToDate
          templates={templates}
          templateId={templateId}
          onTemplateIdChange={setTemplateId}
          clientId={id}
          onAssigned={load}
        />
      ) : null}
      <Card className="space-y-3">
        <h2 className="font-semibold">Assign a program</h2>
        <p className="text-sm text-muted">
          Places every program workout on the client calendar, starting the week of the date you
          pick. Each day is a unique assigned workout you can edit on its own. Later edits to the
          program or its templates do not apply to sessions already assigned.
        </p>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Program">
            <select
              className="w-full rounded-xl border border-line bg-ink px-3 py-2.5 text-sm"
              value={programId}
              onChange={(e) => setProgramId(e.target.value)}
            >
              {programs.map((program) => (
                <option key={program.id} value={program.id}>
                  {program.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Start week">
            <DateInput value={date} onChange={(e) => setDate(e.target.value)} />
          </Field>
          <div className="flex items-end">
            <Button
              className="w-full sm:w-auto"
              disabled={!programId || saving}
              onClick={() => assignProgram()}
            >
              {saving ? 'Assigning…' : 'Assign program'}
            </Button>
          </div>
        </div>
        {error ? <p className="text-sm text-red-300">{error}</p> : null}
      </Card>
      <Card>
        <h2 className="mb-3 font-semibold">Assigned programs</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          {programInstances.map((instance) => (
            <Link
              key={instance.id}
              to={`/program-instances/${instance.id}`}
              className="rounded-xl border border-line bg-ink p-3 hover:border-lime"
            >
              <span className="block break-words font-medium hover:text-lime">
                {instance.programName}
              </span>
              <span className="mt-1 block text-xs text-muted">
                Starts {instance.startDate} · {instance.weekCount} week
                {instance.weekCount === 1 ? '' : 's'}
              </span>
            </Link>
          ))}
          {programInstances.length === 0 ? (
            <p className="text-sm text-muted">
              No tracked program assignments yet. New program assignments will appear here.
            </p>
          ) : null}
        </div>
      </Card>
      <Card>
        <h2 className="mb-3 font-semibold">Assigned sessions</h2>
        <ul className="divide-y divide-line">
          {sessions.map((s) => (
            <li key={s.id} className="flex flex-col items-start gap-2 py-3 text-sm sm:flex-row sm:items-center sm:justify-between sm:gap-4">
              <Link to={`/sessions/${s.id}`} className="break-words">
                {s.scheduledDate} · {s.name} · {s.status}
              </Link>
              <ConfirmLink
                className="min-h-11 shrink-0 text-xs text-red-300 sm:min-h-0"
                confirmLabel="Confirm unassign"
                onConfirm={async () => {
                  await api(`/api/sessions/${s.id}`, { method: 'DELETE' })
                  await load()
                }}
              >
                Unassign
              </ConfirmLink>
            </li>
          ))}
        </ul>
      </Card>
      {id && <MovementHistorySearch clientId={id} />}
    </div>
  )
}
