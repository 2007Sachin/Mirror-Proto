import { getConnInfo } from '@hono/node-server/conninfo'
import { Hono, type Context } from 'hono'
import { getCookie, setCookie } from 'hono/cookie'
import { z } from 'zod'
import type { Env } from '../env-core.js'
import { originCheck } from '../auth/csrf.js'
import { clientForContext, defaultClientFactory, type AuthClientFactory } from '../auth/supabaseAuth.js'
import type { AuthProvider, RepoFactory } from '../auth/types.js'

export interface AuthRouteDeps {
  env: Env
  auth: AuthProvider
  repoFor: RepoFactory
  clientFactory?: AuthClientFactory
}

const credentials = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  password: z.string().min(1).max(72),
})
const newPassword = z.string().min(8).max(72).refine(password => new TextEncoder().encode(password).length <= 72)
const signupCredentials = credentials.extend({ password: newPassword, next: z.literal('/rehearsals').optional() })

const WINDOW_MS = 10 * 60 * 1000
const MAX_ATTEMPTS = 5

/** Only a path on this site: one leading slash, no `//`, no backslash, no control characters. */
export function safeNext(next: string | undefined): string {
  if (!next || !next.startsWith('/') || next.startsWith('//') || next.includes('\\') || [...next].some(ch => ch.charCodeAt(0) < 32)) return '/'
  return next
}

/**
 * Sign-in, callback and sign-out. Mounted OUTSIDE the guarded groups, at /auth/* and /api/auth/*, because these are
 * how a caller becomes authenticated. Every state-changing request goes through the origin check.
 */
export function registerAuthRoutes(app: Hono, { env, auth, repoFor, clientFactory = defaultClientFactory }: AuthRouteDeps): void {
  const a = new Hono()
  a.use('*', originCheck(env))
  const providers = { google: false }
  const client = (c: Context) => clientForContext(c, env, clientFactory)
  const configured = Boolean(env.supabaseUrl && env.supabaseAnonKey)

  // shortcut: limits are per process, move them to a shared store when running multiple instances.
  const hits = new Map<string, number[]>()
  const limited = (key: string) => {
    const now = Date.now()
    const recent = (hits.get(key) ?? []).filter(t => now - t < WINDOW_MS)
    if (recent.length >= MAX_ATTEMPTS) { hits.set(key, recent); return true }
    hits.set(key, [...recent, now])
    return false
  }
  const ipOf = (c: Context) => {
    if (env.trustProxy) { const f = c.req.header('x-forwarded-for')?.split(',')[0]?.trim(); if (f) return f }
    try { return getConnInfo(c).remote.address || 'unknown' } catch { return 'unknown' }
  }

  for (const action of ['login', 'signup'] as const) {
    a.post(`/${action}`, async c => {
      const signup = action === 'signup'
      const schema = signup ? signupCredentials : credentials
      const parsed = schema.safeParse(await c.req.json().catch(() => null))
      if (!parsed.success) return c.json({ error: signup ? 'Enter a valid email and a password of 8 to 72 characters.' : 'Enter a valid email and password.' }, 400)
      const { email, password } = parsed.data
      const destination = 'next' in parsed.data && parsed.data.next === '/rehearsals' ? '/rehearsals' : '/workspace'
      if (limited(`${action}:ip:${ipOf(c)}`) || limited(`${action}:email:${email}`)) {
        return c.json({ error: 'Too many attempts. Please wait a few minutes and try again.' }, 429)
      }
      if (!configured) return c.json({ error: 'Sign-in is unavailable. Please try again later.' }, 503)
      const supabase = client(c)
      const { data, error } = signup
        ? await supabase.auth.signUp({
            email, password,
            options: { emailRedirectTo: `${env.siteUrl}/auth/callback?next=${destination}` },
          })
        : await supabase.auth.signInWithPassword({ email, password })
      if (error?.status === 429) return c.json({ error: 'Too many attempts. Please wait a few minutes and try again.' }, 429)
      if (error?.code === 'email_not_confirmed') return c.json({ error: 'Confirm your email before signing in.' }, 401)
      if (signup && (error?.code === 'user_already_exists' || error?.code === 'email_exists')) {
        return c.json({ confirmationRequired: true })
      }
      if (error?.code === 'weak_password') return c.json({ error: 'Choose a stronger password.' }, 400)
      if (error?.code === 'invalid_credentials') return c.json({ error: 'The email or password is incorrect.' }, 401)
      if (error) return c.json({ error: 'We could not complete your request. Please try again.' }, 502)
      const { user, session } = data
      if (signup && !session) return c.json({ confirmationRequired: true })
      if (!user || !session) return c.json({ error: 'The email or password is incorrect.' }, 401)
      await ensureWorkspace(user, session.access_token)
      return c.json({ confirmationRequired: false })
    })
  }

  const ensureWorkspace = (user: { id: string; email?: string }, accessToken: string) =>
    // The next protected request retries provisioning if it fails here.
    repoFor({ id: user.id, email: user.email ?? null, accessToken })
      .ensureWorkspace(user.id)
      .catch(() => undefined)

  a.post('/recover', async c => {
    const parsed = credentials.pick({ email: true }).safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return c.json({ error: 'Enter a valid email.' }, 400)
    const { email } = parsed.data
    if (limited(`recover:ip:${ipOf(c)}`) || limited(`recover:email:${email}`)) {
      return c.json({ error: 'Too many attempts. Please wait a few minutes and try again.' }, 429)
    }
    if (!configured) return c.json({ error: 'Password setup is unavailable. Please try again later.' }, 503)
    const { error } = await client(c).auth.resetPasswordForEmail(email, {
      redirectTo: `${env.siteUrl}/auth/callback?next=/reset-password`,
    })
    if (error?.status === 429) return c.json({ error: 'Too many attempts. Please wait a few minutes and try again.' }, 429)
    if (error) return c.json({ error: 'We could not send the email. Please try again.' }, 502)
    return c.json({ ok: true })
  })

  a.post('/password', async c => {
    if (!configured) return c.json({ error: 'Open a new password setup link and try again.' }, 401)
    const parsed = z.object({ password: newPassword }).safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return c.json({ error: 'Use at least 8 characters and at most 72 bytes.' }, 400)
    const supabase = client(c)
    const { data } = await supabase.auth.getUser()
    if (!data.user) return c.json({ error: 'Open a new password setup link and try again.' }, 401)
    const { error } = await supabase.auth.updateUser(parsed.data)
    if (error) return c.json({ error: 'We could not set that password. Try a different password or request a new link.' }, 400)
    return c.json({ ok: true })
  })

  a.get('/callback', async c => {
    const code = c.req.query('code')
    const next = c.req.query('next')
    const failure = next === '/rehearsals' ? '/login?auth=failed&next=/rehearsals' : '/login?auth=failed'
    if (!code || !configured) return c.redirect(failure, 302)
    const { data, error } = await client(c).auth.exchangeCodeForSession(code)
    if (error || !data.session) return c.redirect(failure, 302)
    const { user, session } = data
    await ensureWorkspace(user, session.access_token)
    return c.redirect(safeNext(next), 302)
  })

  a.post('/signout', async c => {
    if (configured) await client(c).auth.signOut({ scope: 'local' }).catch(() => undefined)
    for (const name of Object.keys(getCookie(c))) {
      if (name.startsWith('sb-')) setCookie(c, name, '', { maxAge: 0, path: '/', httpOnly: true, sameSite: 'Lax' })
    }
    return c.json({ ok: true })
  })

  a.get('/session', async c => {
    if (env.demoMode) return c.json({ demo: true })
    const user = await auth.fromContext(c)
    if (!user) return c.json({ error: 'unauthenticated', providers }, 401)
    return c.json({ user: { id: user.id, email: user.email }, providers })
  })

  a.all('*', c => c.json({ error: 'not_found' }, 404))
  app.route('/auth', a)
  app.route('/api/auth', a)
}
