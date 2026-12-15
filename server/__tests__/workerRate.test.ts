import { describe, expect, it, vi } from 'vitest'
import { enforceRate, type GuardNamespace } from '../../worker/rate'
const secret = 'synthetic-only-rate-secret-32-bytes-long'
const request = (path: string, ip = '192.0.2.1') => new Request(`http://localhost${path}`, { headers: { 'CF-Connecting-IP': ip } })
describe('Worker durable rate boundary', () => {
  it('uses stable opaque names, distinct subjects and route-specific buckets', async () => {
    const names: string[] = [], buckets: string[] = []
    const ns: GuardNamespace = { idFromName: name => { names.push(name); return name }, get: () => ({ fetch: async r => { const body = await r.json() as { bucket: string }; buckets.push(body.bucket); return Response.json({ allowed: true }) } }) }
    expect(await enforceRate(request('/auth/login'), ns, secret)).toBeNull()
    expect(await enforceRate(request('/api/rehearsal-feedback'), ns, secret)).toBeNull()
    expect(await enforceRate(request('/api/profile', '192.0.2.2'), ns, secret)).toBeNull()
    expect(names[0]).toMatch(/^[a-f0-9]{64}$/)
    expect(names[0]).toBe(names[1]); expect(names[0]).not.toBe(names[2]); expect(names[0]).not.toContain('192.0.2.1')
    expect(buckets).toEqual(['auth', 'feedback', 'api'])
  })
  it('fails closed on missing binding, identity, secret or storage error', async () => {
    const down: GuardNamespace = { idFromName: x => x, get: () => ({ fetch: vi.fn(async () => { throw new Error('down') }) }) }
    for (const result of [await enforceRate(request('/api/profile'), undefined, secret), await enforceRate(request('/api/profile', ''), down, secret), await enforceRate(request('/api/profile'), down, 'short'), await enforceRate(request('/api/profile'), down, secret)]) expect(result?.status).toBe(503)
  })
  it('propagates a bounded retry signal for durable rejection', async () => {
    const ns: GuardNamespace = { idFromName: x => x, get: () => ({ fetch: async () => Response.json({ allowed: false, retryAfter: 45 }) }) }
    const res = await enforceRate(request('/auth/login'), ns, secret)
    expect(res?.status).toBe(429); expect(res?.headers.get('Retry-After')).toBe('45')
  })
})
