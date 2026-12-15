import { describe, expect, it, vi } from 'vitest'
const calls = vi.hoisted(() => ({ build: vi.fn((_deps: unknown) => ({ fetch: vi.fn(async () => new Response('app')) })) }))
vi.mock('../app.js', () => ({ buildApp: calls.build }))
vi.mock('../auth/compose.js', () => ({ createAuthProvider: vi.fn(() => ({})) }))
vi.mock('../repo/factory.js', () => ({ createRepoFactory: vi.fn(() => ({})) }))
import worker, { type Bindings } from '../../worker/index'
const ctx = { waitUntil: vi.fn() }
const assets = { fetch: vi.fn(async () => new Response('spa')) }
const guard = { idFromName: (name: string) => name, get: () => ({ fetch: async () => Response.json({ allowed: true }) }) }
const valid: Bindings = { ASSETS: assets, BETA_GUARD: guard, GUARD_SECRET: 'synthetic-test-secret-32-characters-long', MIRROR_VOICE: 'disabled', SITE_URL: 'https://staging.example.invalid', SUPABASE_URL: 'https://project.example.invalid', SUPABASE_ANON_KEY: 'synthetic-anon' }
const req = (path: string) => new Request(`http://localhost:8787${path}`, { headers: { 'CF-Connecting-IP': '127.0.0.1' } })
describe('Worker staging boundary', () => {
  it('serves SPA assets while missing configuration fails closed for API and auth', async () => {
    expect(await (await worker.fetch(req('/practice'), { ASSETS: assets }, ctx)).text()).toBe('spa')
    for (const path of ['/api/profile', '/api/rehearsal-feedback', '/auth/session']) {
      const res = await worker.fetch(req(path), { ASSETS: assets }, ctx)
      expect(res.status).toBe(503)
      expect(await res.json()).toEqual({ error: 'staging_not_configured' })
    }
  })
  it('refuses remote API and auth even with synthetic settings', async () => {
    for (const path of ['/api/profile', '/auth/session', '/ws/voice']) {
      const res = await worker.fetch(new Request(`https://mirror.example.invalid${path}`), valid, ctx)
      expect(res.status).toBe(503)
      expect(await res.json()).toEqual({ error: 'remote_staging_disabled' })
    }
  })
  it('rejects demo, missing voice opt-out and insecure or malformed origins', async () => {
    for (const override of [{ DEMO_MODE: '1' }, { MIRROR_VOICE: 'on' }, { SITE_URL: 'http://localhost:3000' }, { SUPABASE_URL: 'http://localhost:54321' }, { SUPABASE_ANON_KEY: '' }]) {
      expect((await worker.fetch(req('/api/profile'), { ...valid, ...override }, ctx)).status).toBe(503)
    }
  })
  it('disables voice even if staging is otherwise misconfigured', async () => {
    for (const path of ['/ws/voice', '/api/onboarding/transcribe']) {
      const res = await worker.fetch(req(path), { ...valid, DEMO_MODE: '1' }, ctx)
      expect(res.status).toBe(503)
      expect(await res.json()).toEqual({ error: 'voice_unavailable' })
    }
  })
  it('keeps unqualified PDF parsing disabled', async () => {
    const res = await worker.fetch(req('/api/onboarding/resume'), valid, ctx)
    expect(res.status).toBe(503)
    expect(await res.json()).toEqual({ error: 'feature_unavailable' })
  })
  it('blocks the whole typed-session write journey before the app is reached', async () => {
    const before = calls.build.mock.calls.length
    for (const path of ['/api/interviews', '/api/interviews/synthetic/turns', '/api/interviews/synthetic/next-question', '/api/interviews/synthetic/complete', '/api/interviews/synthetic/reflect', '/auth/login']) {
      const request = new Request(`http://localhost:8787${path}`, { method: 'POST', headers: { 'CF-Connecting-IP': '127.0.0.1', 'Idempotency-Key': 'synthetic-key' } })
      const response = await worker.fetch(request, valid, ctx)
      expect(response.status).toBe(503)
      expect(await response.json()).toEqual({ error: 'durable_idempotency_unavailable' })
    }
    expect(calls.build.mock.calls.length).toBe(before)
  })
  it('routes API and auth to the app with demo and providers disabled', async () => {
    expect(await (await worker.fetch(req('/api/profile'), valid, ctx)).text()).toBe('app')
    expect(await (await worker.fetch(req('/auth/session'), valid, ctx)).text()).toBe('app')
    const deps = calls.build.mock.calls.at(-1)![0] as unknown as { env: { demoMode: boolean; sarvamApiKey: unknown }; provider: unknown; waitUntil: (p: Promise<unknown>) => void }
    expect(deps.env.demoMode).toBe(false)
    expect(deps.env.sarvamApiKey).toBeNull()
    expect(deps.provider).toBeNull()
    const task = Promise.resolve()
    deps.waitUntil(task)
    expect(ctx.waitUntil).toHaveBeenCalledWith(task)
    const blocked = await worker.fetch(new Request('http://localhost:8787/api/interviews', { method: 'POST', headers: { 'CF-Connecting-IP': '127.0.0.1' } }), valid, ctx)
    expect(blocked.status).toBe(503)
    expect(await blocked.json()).toEqual({ error: 'durable_idempotency_unavailable' })
    const health = await worker.fetch(req('/api/health'), valid, ctx)
    expect(await health.json()).toMatchObject({ mode: 'supabase', voice: { provider: 'none' } })
  })
})
