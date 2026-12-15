export interface GuardNamespace {
  idFromName(name: string): unknown
  get(id: unknown): { fetch(request: Request): Promise<Response> }
}
const json = (error: string, status: number, headers?: Record<string, string>) => Response.json({ error }, { status, headers: { 'Cache-Control': 'no-store', ...headers } })
/** Hash the platform-provided client address before using it as a Durable Object name. */
export async function enforceRate(request: Request, namespace: GuardNamespace | undefined, secret: string | undefined, bucketOverride?: 'auth' | 'api' | 'feedback'): Promise<Response | null> {
  const ip = request.headers.get('CF-Connecting-IP')?.trim()
  if (!namespace || !secret || new TextEncoder().encode(secret).length < 32 || !ip || ip.length > 64 || !/^[0-9a-fA-F:.]+$/.test(ip)) return json('staging_guard_unavailable', 503)
  const path = new URL(request.url).pathname
  const bucket = bucketOverride ?? (path.startsWith('/auth/') || path.startsWith('/api/auth/') || path === '/_staging/unlock' ? 'auth' : path === '/api/rehearsal-feedback' ? 'feedback' : 'api')
  const limit = bucket === 'auth' ? 5 : bucket === 'feedback' ? 20 : 60
  const windowMs = bucket === 'api' ? 60_000 : 600_000
  try {
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
    const bytes = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(ip)))
    const opaque = [...bytes].map(n => n.toString(16).padStart(2, '0')).join('')
    const stub = namespace.get(namespace.idFromName(opaque))
    const response = await stub.fetch(new Request('https://guard.internal/rate', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ op: 'rate', bucket, limit, windowMs }) }))
    if (!response.ok) return json('staging_guard_unavailable', 503)
    const result = await response.json() as { allowed?: unknown; retryAfter?: unknown }
    if (result.allowed === true) return null
    if (result.allowed === false && typeof result.retryAfter === 'number' && Number.isFinite(result.retryAfter)) return json('too_many_requests', 429, { 'Retry-After': String(Math.max(1, Math.ceil(result.retryAfter))) })
    return json('staging_guard_unavailable', 503)
  } catch { return json('staging_guard_unavailable', 503) }
}
