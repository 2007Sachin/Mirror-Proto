import { describe, expect, it } from 'vitest'
import { buildApp } from '../app.js'
import { createAuthProvider } from '../auth/compose.js'
import { createSupabaseAuth, type AuthClientFactory, type CookieAdapter } from '../auth/supabaseAuth.js'
import { safeNext } from '../routes/auth.js'
import { createMemoryRepository } from '../repo/memory.js'
import { j, makeEnv } from './helpers.js'

const env = makeEnv({ supabaseUrl: 'http://supabase.test', supabaseAnonKey: 'anon' })

interface FakeOpts { claimsFail?: boolean; user?: { id: string; email: string } | null; exchangeFails?: boolean; loginError?: { status: number; code: string } | null; confirmSignup?: boolean }

/** A fake Supabase client: no network. It records calls and writes the cookies the real library would. */
function fake(opts: FakeOpts = {}) {
  const calls: string[] = []
  const factory: AuthClientFactory = (_url, _key, cookies: CookieAdapter) => {
    const has = () => cookies.getAll().some(c => c.name === 'sb-test-auth-token' && c.value === 'good')
    return {
      auth: {
        getClaims: async () => {
          calls.push('getClaims')
          if (opts.claimsFail) return { data: null, error: { message: 'unsupported' } }
          return has() && opts.user ? { data: { claims: { sub: opts.user.id, email: opts.user.email } }, error: null } : { data: null, error: null }
        },
        getUser: async () => {
          calls.push('getUser')
          return has() && opts.user ? { data: { user: opts.user }, error: null } : { data: { user: null }, error: { message: 'no' } }
        },
        getSession: async () => {
          calls.push('getSession')
          return { data: { session: has() ? { access_token: 'jwt-1' } : null }, error: null }
        },
        signInWithPassword: async ({ email }: { email: string }) => {
          calls.push(`login:${email}`)
          if (opts.loginError) return { data: { session: null, user: null }, error: opts.loginError }
          cookies.setAll([{ name: 'sb-test-auth-token', value: 'good' }])
          return { data: { session: { access_token: 'jwt-1' }, user: opts.user }, error: null }
        },
        signUp: async ({ email, options }: { email: string; options: { emailRedirectTo: string } }) => {
          calls.push(`signup:${email}`, options.emailRedirectTo)
          if (opts.confirmSignup) return { data: { session: null, user: opts.user }, error: null }
          cookies.setAll([{ name: 'sb-test-auth-token', value: 'good' }])
          return { data: { session: { access_token: 'jwt-1' }, user: opts.user }, error: null }
        },
        resetPasswordForEmail: async (email: string, options: { redirectTo: string }) => {
          calls.push(`recover:${email}`, options.redirectTo)
          return { error: null }
        },
        updateUser: async () => {
          calls.push('updateUser')
          return { error: null }
        },
        exchangeCodeForSession: async (code: string) => {
          calls.push(`exchange:${code}`)
          if (opts.exchangeFails) return { data: { session: null, user: null }, error: { message: 'bad' } }
          cookies.setAll([{ name: 'sb-test-auth-token', value: 'good', options: { maxAge: 34560000 } }])
          return { data: { session: { access_token: 'jwt-1' }, user: opts.user ?? { id: 'u1', email: 'a@b.co' } }, error: null }
        },
        signOut: async () => {
          calls.push('signOut')
          cookies.setAll([{ name: 'sb-test-auth-token', value: '', options: { maxAge: 0 } }])
          return { error: null }
        },
      },
    } as never
  }
  return { factory, calls }
}

function setup(opts: FakeOpts = {}, e = env) {
  const { factory, calls } = fake({ user: { id: 'u1', email: 'a@b.co' }, ...opts })
  const ensured: string[] = []
  const repo = { ...createMemoryRepository(), ensureWorkspace: async (id: string) => void ensured.push(id) }
  const auth = createSupabaseAuth(e, { clientFactory: factory })
  const app = buildApp({ env: e, auth, repoFor: () => repo, authClientFactory: factory })
  return { app, calls, ensured, auth }
}

const post = (app: ReturnType<typeof setup>['app'], path: string, body: unknown, headers: Record<string, string> = {}) =>
  app.request(path, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) })
const SESSION = { cookie: 'sb-test-auth-token=good' }

const credentials = { email: 'a@b.co', password: 'a test password' }

describe('POST /auth/login and /auth/signup', () => {
  it('validates credentials and signs in with a hardened session cookie', async () => {
    const { app, calls, ensured } = setup()
    expect((await post(app, '/auth/login', { email: 'nope' })).status).toBe(400)
    expect((await post(app, '/auth/signup', { ...credentials, password: 'short' })).status).toBe(400)
    const ok = await post(app, '/api/auth/login', { ...credentials, email: '  Me@Example.COM ' })
    expect(ok.status).toBe(200)
    expect(await j(ok)).toEqual({ confirmationRequired: false })
    expect(calls).toContain('login:me@example.com')
    expect(ensured).toEqual(['u1'])
    const cookie = ok.headers.get('set-cookie') ?? ''
    expect(cookie).toMatch(/sb-test-auth-token=good/)
    expect(cookie).toMatch(/HttpOnly/i)
    expect(cookie).toMatch(/SameSite=Lax/i)
  })

  it('rejects invalid credentials without setting a session cookie', async () => {
    const { app } = setup({ loginError: { status: 400, code: 'invalid_credentials' } })
    const res = await post(app, '/auth/login', credentials)
    expect(res.status).toBe(401)
    expect(res.headers.get('set-cookie')).toBeNull()
  })

  it('creates the account and provisions a workspace when signup returns a session', async () => {
    const { app, calls, ensured } = setup()
    const res = await post(app, '/auth/signup', credentials)
    expect(await j(res)).toEqual({ confirmationRequired: false })
    expect(calls).toContain('signup:a@b.co')
    expect(ensured).toEqual(['u1'])
  })

  it('returns rehearsal signups to the timeline after email confirmation', async () => {
    const { app, calls } = setup({ confirmSignup: true })
    const res = await post(app, '/auth/signup', { ...credentials, next: '/rehearsals' })
    expect(res.status).toBe(200)
    expect(calls).toContain('http://localhost:3000/auth/callback?next=/rehearsals')
    expect((await post(app, '/auth/signup', { ...credentials, next: '//outside.test' })).status).toBe(400)
  })

  it('waits for confirmation before provisioning when signup has no session', async () => {
    const { app, calls, ensured } = setup({ confirmSignup: true })
    const res = await post(app, '/auth/signup', credentials)
    expect(await j(res)).toEqual({ confirmationRequired: true })
    expect(res.headers.get('set-cookie')).toBeNull()
    expect(calls).toContain('http://localhost:3000/auth/callback?next=/workspace')
    expect(ensured).toEqual([])
  })

  it('rate limits per email after five attempts', async () => {
    const { app } = setup()
    for (let i = 0; i < 5; i++) expect((await post(app, '/auth/login', { ...credentials, email: 'x@y.co' }, { 'x-forwarded-for': `1.1.1.${i}` })).status).toBe(200)
    const res = await post(app, '/auth/login', { ...credentials, email: 'x@y.co' }, { 'x-forwarded-for': '9.9.9.9' })
    expect(res.status).toBe(429)
    expect((await j<{ error: string }>(res)).error).toMatch(/wait/i)
  })

  it('rate limits per IP', async () => {
    const { app } = setup()
    for (let i = 0; i < 5; i++) await post(app, '/auth/login', { ...credentials, email: `u${i}@y.co` }, { 'x-forwarded-for': '2.2.2.2' })
    expect((await post(app, '/auth/login', { ...credentials, email: 'new@y.co' }, { 'x-forwarded-for': '2.2.2.2' })).status).toBe(429)
  })

  it('ignores a spoofed X-Forwarded-For unless TRUST_PROXY=1', async () => {
    const { app } = setup()
    for (let i = 0; i < 5; i++) await post(app, '/auth/login', { ...credentials, email: `s${i}@y.co` }, { 'x-forwarded-for': `3.3.3.${i}` })
    expect((await post(app, '/auth/login', { ...credentials, email: 'fresh@y.co' }, { 'x-forwarded-for': '8.8.8.8' })).status).toBe(429)
    const { app: proxied } = setup({}, makeEnv({ ...env, trustProxy: true }))
    for (let i = 0; i < 5; i++) await post(proxied, '/auth/login', { ...credentials, email: `t${i}@y.co` }, { 'x-forwarded-for': '4.4.4.4' })
    expect((await post(proxied, '/auth/login', { ...credentials, email: 'other@y.co' }, { 'x-forwarded-for': '5.5.5.5' })).status).toBe(200)
  })
})

describe('GET /auth/callback', () => {
  it('exchanges the code, sets hardened cookies, provisions the workspace and redirects', async () => {
    const { app, ensured } = setup()
    const res = await app.request('/auth/callback?code=abc&next=/profile')
    expect(res.status).toBe(302)
    expect(res.headers.get('location')).toBe('/profile')
    const cookie = res.headers.get('set-cookie') ?? ''
    expect(cookie).toMatch(/sb-test-auth-token=good/)
    expect(cookie).toMatch(/HttpOnly/i)
    expect(cookie).toMatch(/SameSite=Lax/i)
    expect(cookie).toMatch(/Path=\//)
    expect(cookie).toMatch(/Max-Age=34560000/)
    expect(ensured).toEqual(['u1'])
  })

  it('marks the cookie Secure on an https site', async () => {
    const { app } = setup({}, makeEnv({ ...env, siteUrl: 'https://mirror.example' }))
    const res = await app.request('/auth/callback?code=abc')
    expect(res.headers.get('set-cookie')).toMatch(/Secure/i)
  })

  it('redirects to /?auth=failed when the exchange fails or the code is missing', async () => {
    const { app, ensured } = setup({ exchangeFails: true })
    expect((await app.request('/auth/callback?code=abc')).headers.get('location')).toBe('/login?auth=failed')
    expect((await app.request('/auth/callback')).headers.get('location')).toBe('/login?auth=failed')
    expect(ensured).toEqual([])
  })

  it.each(['//evil.com', 'https://evil.com', '/\\evil.com', '/\\\\evil', 'javascript:alert(1)', '/ok\nx'])('never follows next=%j off site', async next => {
    const { app } = setup()
    const res = await app.request(`/auth/callback?code=abc&next=${encodeURIComponent(next)}`)
    expect(res.headers.get('location')).toBe('/')
  })

  it('safeNext keeps only same-site paths', () => {
    expect(safeNext('/a/b?c=1')).toBe('/a/b?c=1')
    expect(safeNext(undefined)).toBe('/')
    expect(safeNext('a')).toBe('/')
  })
})

describe('GET /auth/session and POST /auth/signout', () => {
  it('answers the user, 401 with providers, and demo', async () => {
    const { app } = setup()
    const ok = await app.request('/auth/session', { headers: SESSION })
    expect(ok.status).toBe(200)
    expect(await j(ok)).toEqual({ user: { id: 'u1', email: 'a@b.co' }, providers: { google: false } })
    const out = await app.request('/api/auth/session')
    expect(out.status).toBe(401)
    expect(await j(out)).toEqual({ error: 'unauthenticated', providers: { google: false } })
    const demo = buildApp({ env: makeEnv({ demoMode: true }), auth: createAuthProvider(makeEnv({ demoMode: true })), repoFor: () => createMemoryRepository() })
    expect(await j(await demo.request('/auth/session'))).toEqual({ demo: true })
  })

  it('sign-out expires every sb- cookie', async () => {
    const { app, calls } = setup()
    const res = await post(app, '/auth/signout', {}, { cookie: 'sb-test-auth-token=good; sb-other-1=x; keep=1' })
    expect(res.status).toBe(200)
    expect(calls).toContain('signOut')
    const cookies = res.headers.get('set-cookie') ?? ''
    expect(cookies).toMatch(/sb-test-auth-token=;/)
    expect(cookies).toMatch(/sb-other-1=;/)
    expect(cookies).toMatch(/Max-Age=0/)
    expect(cookies).not.toMatch(/keep=/)
  })
})

it('disables magic-link requests and Google sign-in', async () => {
  const { app } = setup()
  expect((await post(app, '/auth/magic-link', credentials)).status).toBe(404)
  expect((await app.request('/auth/google')).status).toBe(404)
})

it('sends a recovery link and requires a verified session to set a password', async () => {
  const { app, calls } = setup()
  expect((await post(app, '/auth/recover', { email: credentials.email })).status).toBe(200)
  expect(calls).toContain('recover:a@b.co')
  expect(calls).toContain('http://localhost:3000/auth/callback?next=/reset-password')
  expect((await post(app, '/auth/password', { password: credentials.password })).status).toBe(401)
  expect((await post(app, '/auth/password', { password: credentials.password }, SESSION)).status).toBe(200)
  expect(calls.filter(call => call === 'updateUser')).toHaveLength(1)
})

describe('origin check', () => {
  it('refuses a mismatched Origin on writes, allows none or a matching one', async () => {
    const { app } = setup()
    expect((await post(app, '/auth/signup', credentials, { Origin: 'https://evil.example' })).status).toBe(403)
    expect(await j(await post(app, '/auth/signout', {}, { Origin: 'https://evil.example' }))).toEqual({ error: 'bad_origin' })
    expect((await post(app, '/auth/signout', {}, { Origin: 'http://localhost:3000' })).status).toBe(200)
    expect((await post(app, '/auth/signout', {})).status).toBe(200)
    const guarded = await post(app, '/interviews', { role: 'x' }, { Origin: 'https://evil.example', ...SESSION })
    expect(guarded.status).toBe(403)
  })
})

describe('guarded routes with the real requireUser', () => {
  it('401 without a verified session, 200 with one', async () => {
    const { app } = setup()
    expect((await app.request('/profile')).status).toBe(401)
    expect((await app.request('/api/interviews')).status).toBe(401)
    expect((await app.request('/profile', { headers: { cookie: 'sb-test-auth-token=forged' } })).status).toBe(401)
    expect((await app.request('/interviews', { headers: SESSION })).status).toBe(200)
  })
})

describe('createSupabaseAuth', () => {
  it('fromContext verifies with getClaims before reading the token, and returns the token', async () => {
    const { auth, calls } = setup()
    const { Hono } = await import('hono')
    const h = new Hono()
    h.get('/x', async c => c.json(await auth.fromContext(c)))
    const res = await h.request('/x', { headers: SESSION })
    expect(await j(res)).toEqual({ id: 'u1', email: 'a@b.co', accessToken: 'jwt-1' })
    expect(calls).toEqual(['getClaims', 'getSession'])
    expect(await j(await h.request('/x', { headers: { cookie: 'sb-test-auth-token=forged' } }))).toBeNull()
  })

  it('falls back to getUser only when getClaims errors', async () => {
    const { auth, calls } = setup({ claimsFail: true })
    const req = (cookie: string) => ({ headers: { cookie } }) as never
    expect(await auth.fromUpgrade(req('sb-test-auth-token=good'))).toEqual({ id: 'u1', email: 'a@b.co', accessToken: 'jwt-1' })
    expect(await auth.fromUpgrade(req('sb-test-auth-token=forged'))).toBeNull()
    expect(calls.filter(c => c === 'getUser')).toHaveLength(2)
  })

  it('fromUpgrade is read-only and verifies via getClaims', async () => {
    const { auth, calls } = setup()
    const req = (cookie?: string) => ({ headers: cookie ? { cookie } : {} }) as never
    expect(await auth.fromUpgrade(req('sb-test-auth-token=good'))).toEqual({ id: 'u1', email: 'a@b.co', accessToken: 'jwt-1' })
    expect(await auth.fromUpgrade(req('sb-test-auth-token=forged'))).toBeNull()
    expect(await auth.fromUpgrade(req())).toBeNull()
    expect(calls.filter(c => c === 'getClaims')).toHaveLength(3)
    expect(calls).not.toContain('getUser')
  })

  it('compose picks demo, supabase or nobody', async () => {
    expect(await createAuthProvider(makeEnv({ demoMode: true })).fromUpgrade({ headers: {} } as never)).toMatchObject({ id: 'dev' })
    expect(await createAuthProvider(makeEnv()).fromUpgrade({ headers: {} } as never)).toBeNull()
  })
})
