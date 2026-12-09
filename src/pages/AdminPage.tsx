import { useEffect, useMemo, useState } from 'react'
import { api, ApiError } from '../lib/api.ts'
import type { AdminDirectoryUser } from '../../shared/types.ts'
import { Button, Card, TextInput } from '../components/ui.tsx'
import { useAuth } from '../lib/auth.tsx'

export function AdminPage() {
  const { me } = useAuth()
  const [users, setUsers] = useState<AdminDirectoryUser[]>([])
  const [query, setQuery] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)

  useEffect(() => {
    void api<AdminDirectoryUser[]>('/api/admin/users')
      .then(setUsers)
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'Could not load accounts')
      })
  }, [])

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase()
    if (!needle) return users
    return users.filter((user) =>
      [user.name, user.email, user.role, user.trainerCode]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(needle)),
    )
  }, [query, users])

  const impersonate = async (userId: string) => {
    setBusyId(userId)
    setError(null)
    try {
      await api('/api/admin/impersonate', {
        method: 'POST',
        body: JSON.stringify({ userId }),
      })
      window.location.assign('/')
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not switch accounts')
      setBusyId(null)
      throw err
    }
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-6 sm:px-6">
      <div>
        <h1 className="font-display text-3xl font-bold">Admin</h1>
        <p className="mt-1 text-sm text-muted">
          Switch into a registered trainer or client. Assignments and edits run as that account
          until you stop.
        </p>
        {me?.admin.actor && (
          <p className="mt-1 text-sm text-muted">Signed in as {me.admin.actor.email}</p>
        )}
      </div>
      <TextInput
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder="Search by name, email, or trainer code"
      />
      {error && <p className="text-sm text-red-300">{error}</p>}
      <div className="grid gap-3">
        {filtered.map((user) => (
          <Card key={user.id} className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="break-words font-medium">{user.name || user.email}</p>
              <p className="break-all text-sm text-muted">
                {user.email}
                <span aria-hidden="true"> · </span>
                {user.role ?? 'no role'}
                {user.trainerCode ? ` · ${user.trainerCode}` : ''}
                {!user.onboardingCompleted ? ' · onboarding incomplete' : ''}
              </p>
            </div>
            <Button
              className="shrink-0"
              disabled={busyId === user.id}
              onClick={() => impersonate(user.id)}
            >
              {busyId === user.id ? 'Switching…' : 'View as'}
            </Button>
          </Card>
        ))}
        {filtered.length === 0 && (
          <p className="text-sm text-muted">
            {users.length === 0 ? 'No other registered accounts yet.' : 'No matching accounts.'}
          </p>
        )}
      </div>
    </div>
  )
}
