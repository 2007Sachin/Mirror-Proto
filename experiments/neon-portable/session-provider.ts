import type { AuthProvider } from '../../server/auth/types.js'

/**
 * Local staging seam for a trusted server-side Managed Better Auth getSession call.
 * A real SDK adapter must verify the incoming cookie with Neon and return its result;
 * passing decoded client claims or an unverified cookie here is unsafe.
 */
export interface ManagedSessionVerifier {
  getSession(headers: Headers): Promise<{ data: unknown; error?: unknown }>
}
export function managedSessionAuth(verifier: ManagedSessionVerifier, now: () => number = Date.now): AuthProvider {
  return {
    async fromContext(c) {
      try {
        if (!c.req.header('cookie')) return null
        // Only forward the cookie to the trusted verifier; never use X-Test-User or caller IDs.
        const result = await verifier.getSession(new Headers({ cookie: c.req.header('cookie')! }))
        if (result.error || !result.data || typeof result.data !== 'object') return null
        const value = result.data as {user?: {id?: unknown; email?: unknown}; session?: {userId?: unknown; expiresAt?: unknown}}
        if (typeof value.user?.id !== 'string' || !value.user.id.trim() || value.user.id.length > 256 || value.session?.userId !== value.user.id) return null
        const expires = value.session.expiresAt
        if (typeof expires !== 'string' && !(expires instanceof Date)) return null
        const deadline = new Date(expires).getTime()
        if (!Number.isFinite(deadline) || deadline <= now()) return null
        return { id:value.user.id, email: typeof value.user.email === 'string' ? value.user.email : null, accessToken:null }
      } catch { return null }
    },
    async fromUpgrade() { return null }, // voice is explicitly out of scope
  }
}
