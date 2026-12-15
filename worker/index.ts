export { BetaGuard } from './guard.js'
import { enforceRate, type GuardNamespace } from './rate.js'
import { buildApp } from '../server/app.js'
import { parseEnv } from '../server/env-core.js'
import { createAuthProvider } from '../server/auth/compose.js'
import { createRepoFactory } from '../server/repo/factory.js'

/** Staging proof: never bind a service-role key or use a remote demo/memory store. */
export interface Bindings {
  ASSETS: { fetch(request: Request): Promise<Response> }
  BETA_GUARD?: GuardNamespace
  GUARD_SECRET?: string
  MIRROR_VOICE?: string
  DEMO_MODE?: string
  SITE_URL?: string
  SUPABASE_URL?: string
  SUPABASE_ANON_KEY?: string
}
interface Context { waitUntil(promise: Promise<unknown>): void }
const unavailable = (error: string) => Response.json({ error }, { status: 503, headers: { 'Cache-Control': 'no-store' } })
const dynamic = (path: string) => path === '/api' || path.startsWith('/api/') || path === '/auth' || path.startsWith('/auth/') || path === '/ws' || path.startsWith('/ws/')

function validHttpsOrigin(value: string | undefined): boolean {
  try { const u = new URL(value ?? ''); return u.protocol === 'https:' && u.origin === u.href.replace(/\/$/, '') && !['localhost', '127.0.0.1', '[::1]'].includes(u.hostname) } catch { return false }
}

export default {
  async fetch(request: Request, bindings: Bindings, ctx: Context): Promise<Response> {
    const url = new URL(request.url)
    const path = url.pathname
    if (!dynamic(path)) return bindings.ASSETS.fetch(request)
    // Deliberately local-only until shared abuse controls and a durable execution model are implemented.
    if (!['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) return unavailable('remote_staging_disabled')
    // Refuse speech before any gateway or provider can be reached.
    if (path === '/ws/voice' || path.startsWith('/ws/voice/') || path === '/api/onboarding/transcribe') return unavailable('voice_unavailable')
    // PDF parsing has not been qualified for Worker CPU/memory limits.
    if (path === '/api/onboarding/resume') return unavailable('feature_unavailable')
    if (bindings.MIRROR_VOICE !== 'disabled' || (bindings.DEMO_MODE && bindings.DEMO_MODE !== '0') ||
        !validHttpsOrigin(bindings.SITE_URL) || !validHttpsOrigin(bindings.SUPABASE_URL) || !bindings.SUPABASE_ANON_KEY?.trim()) {
      return unavailable('staging_not_configured')
    }
    if (path === '/api/integration-status') return unavailable('feature_unavailable')
    if (path !== '/api/health') {
      const limited = await enforceRate(request, bindings.BETA_GUARD, bindings.GUARD_SECRET)
      if (limited) return limited
    }
    // No beta write is allowed to fall back to the Node process-local idempotency map.
    // The ledger primitive is deliberately not wired to Supabase until its cross-system recovery is proven.
    const mutation = !['GET', 'HEAD', 'OPTIONS'].includes(request.method)
    if ((mutation && path !== '/api/rehearsal-feedback') || path === '/auth/callback' || path === '/api/auth/callback') return unavailable('durable_idempotency_unavailable')
    // Only explicit, allowlisted bindings reach the app. No process.env, mock auth, service key, or speech key.
    const env = parseEnv({ NODE_ENV: 'production', DEMO_MODE: '0', SITE_URL: bindings.SITE_URL,
      SUPABASE_URL: bindings.SUPABASE_URL, SUPABASE_ANON_KEY: bindings.SUPABASE_ANON_KEY })
    const app = buildApp({ env, auth: createAuthProvider(env), repoFor: createRepoFactory(env), provider: null,
      waitUntil: promise => ctx.waitUntil(promise) })
    // Override health so the client sees the deliberately disabled voice capability.
    if (path === '/api/health') return Response.json({ status: 'configured', mode: 'supabase', voice: { configured: false, provider: 'none' } }, { headers: { 'Cache-Control': 'no-store' } })
    return app.fetch(request)
  },
}
