import type { AppContext, AppUser } from './handlers.ts'
import { cookieHeader, readCookie } from './cookies.ts'
import { devAuthEnabled } from './devAuth.ts'
import { error, json } from './http.ts'

export const IMPERSONATE_COOKIE = 'sb_impersonate'

export function isAdminEmail(email: string | undefined | null) {
  if (devAuthEnabled()) return true
  const needle = email?.trim().toLowerCase()
  if (!needle) return false
  return adminEmails().includes(needle)
}

function adminEmails() {
  return (process.env.ADMIN_EMAILS ?? '')
    .split(',')
    .map((part) => part.trim().toLowerCase())
    .filter(Boolean)
}

export function impersonationUserIdFromRequest(req: Request | undefined, actorId: string) {
  const value = readCookie(req, IMPERSONATE_COOKIE)?.trim()
  if (!value) return null
  const separator = value.indexOf(':')
  if (separator <= 0) return null
  const cookieActorId = value.slice(0, separator)
  const targetId = value.slice(separator + 1).trim()
  if (cookieActorId !== actorId || !targetId) return null
  return targetId
}

function requireActorAdmin(ctx: AppContext) {
  if (!ctx.actor.isAdmin) return error('Admin account required', 403)
  return null
}

export async function handleListAdminUsers(ctx: AppContext) {
  const denied = requireActorAdmin(ctx)
  if (denied) return denied

  const rows = await ctx.db.sql<{
    id: string
    name: string
    email: string
    role: 'trainer' | 'client' | null
    onboarding_completed_at: unknown
    trainer_code: string | null
  }>`
    SELECT
      u.id,
      u.name,
      u.email,
      u.role,
      u.onboarding_completed_at,
      t.code AS trainer_code
    FROM users u
    LEFT JOIN trainers t ON t.user_id = u.id
    WHERE u.id <> ${ctx.actor.user.id}
    ORDER BY
      CASE u.role WHEN 'trainer' THEN 0 WHEN 'client' THEN 1 ELSE 2 END,
      LOWER(u.name),
      LOWER(u.email)
  `

  return json(
    rows.map((row) => ({
      id: row.id,
      name: row.name,
      email: row.email,
      role: row.role,
      onboardingCompleted: Boolean(row.onboarding_completed_at),
      trainerCode: row.trainer_code,
    })),
  )
}

export async function handleStartImpersonation(ctx: AppContext, req: Request) {
  const denied = requireActorAdmin(ctx)
  if (denied) return denied

  const body = (await req.json()) as { userId?: string }
  const userId = body.userId?.trim()
  if (!userId) return error('userId is required')
  if (userId === ctx.actor.user.id) return error('You are already that account')

  const rows = await ctx.db.sql<AppUser>`
    SELECT id, email, name, role, bio, phone, location, website, timezone, accent_color, onboarding_completed_at
    FROM users WHERE id = ${userId}
  `
  if (!rows[0]) return error('User not found', 404)

  return jsonWithCookie(
    { ok: true },
    cookieHeader(IMPERSONATE_COOKIE, `${ctx.actor.user.id}:${userId}`, 60 * 60 * 12),
  )
}

export async function handleStopImpersonation(ctx: AppContext) {
  const denied = requireActorAdmin(ctx)
  if (denied) return denied
  return jsonWithCookie({ ok: true }, cookieHeader(IMPERSONATE_COOKIE, '', 0))
}

function jsonWithCookie(data: unknown, cookie: string, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Set-Cookie': cookie,
    },
  })
}
