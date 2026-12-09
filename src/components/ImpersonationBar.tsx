import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Button } from './ui.tsx'
import { api } from '../lib/api.ts'
import { useAuth } from '../lib/auth.tsx'

export function ImpersonationBar() {
  const { me } = useAuth()
  const [busy, setBusy] = useState(false)
  const impersonating = me?.admin.impersonating
  if (!me?.admin.isAdmin || !impersonating) return null

  const stop = async () => {
    setBusy(true)
    try {
      await api('/api/admin/impersonate', { method: 'DELETE' })
      window.location.assign('/admin')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-violet-400/30 bg-violet-500/15 px-4 py-1.5 text-xs text-violet-100">
      <span className="font-semibold uppercase tracking-wide">Admin</span>
      <span>
        Viewing as {impersonating.name || impersonating.email}
        {impersonating.role ? ` (${impersonating.role})` : ''}
      </span>
      <span className="text-violet-200/70">signed in as {me.admin.actor?.email}</span>
      <Link to="/admin" className="min-h-10 rounded-md px-2 py-0.5 hover:bg-violet-500/20">
        Switch
      </Link>
      <Button
        type="button"
        variant="ghost"
        className="min-h-10 rounded-md px-2 py-0.5 text-xs sm:ml-auto"
        disabled={busy}
        onClick={() => stop()}
      >
        {busy ? 'Stopping…' : 'Stop impersonating'}
      </Button>
    </div>
  )
}
