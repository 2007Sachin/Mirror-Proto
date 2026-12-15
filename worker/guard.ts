/** Internal SQLite-backed coordination primitive. It stores only opaque hashes, counters and states. */
type Sql = { exec<T = Record<string, unknown>>(query: string, ...values: (string | number)[]): { toArray(): T[] } }
type Storage = { sql: Sql }
type State = { storage: Storage }
const hash = /^[a-f0-9]{64}$/
export class BetaGuard {
  private sql: Sql
  constructor(state: State) {
    this.sql = state.storage.sql
    this.sql.exec('CREATE TABLE IF NOT EXISTS rate (bucket TEXT PRIMARY KEY, start INTEGER NOT NULL, count INTEGER NOT NULL)')
    this.sql.exec('CREATE TABLE IF NOT EXISTS operations (key TEXT PRIMARY KEY, digest TEXT NOT NULL, state TEXT NOT NULL)')
  }
  async fetch(request: Request): Promise<Response> {
    if (request.method !== 'POST') return Response.json({ error: 'method_not_allowed' }, { status: 405 })
    let input: Record<string, unknown>
    try { input = await request.json() as Record<string, unknown> } catch { return Response.json({ error: 'invalid_request' }, { status: 400 }) }
    const op = input.op
    if (op === 'rate') {
      const bucket = input.bucket, limit = input.limit, windowMs = input.windowMs
      if (typeof bucket !== 'string' || !/^(auth|feedback|api)$/.test(bucket) || typeof limit !== 'number' || !Number.isInteger(limit) || limit < 1 || limit > 1000 || typeof windowMs !== 'number' || !Number.isInteger(windowMs) || windowMs < 1000 || windowMs > 3_600_000) return Response.json({ error: 'invalid_request' }, { status: 400 })
      const now = Date.now()
      const row = this.sql.exec<{ start: number; count: number }>('SELECT start, count FROM rate WHERE bucket = ?', bucket).toArray()[0]
      if (row && now < row.start) return Response.json({ error: 'clock_unavailable' }, { status: 503 })
      const current = !row || now - row.start >= windowMs ? { start: now, count: 0 } : row
      if (current.count >= limit) return Response.json({ allowed: false, retryAfter: Math.max(1, Math.ceil((current.start + windowMs - now) / 1000)) })
      this.sql.exec('INSERT INTO rate (bucket, start, count) VALUES (?, ?, ?) ON CONFLICT(bucket) DO UPDATE SET start = excluded.start, count = excluded.count', bucket, current.start, current.count + 1)
      return Response.json({ allowed: true })
    }
    if (op === 'claim' || op === 'finish') {
      const key = input.key, digest = input.digest
      if (typeof key !== 'string' || !hash.test(key) || typeof digest !== 'string' || !hash.test(digest)) return Response.json({ error: 'invalid_request' }, { status: 400 })
      const row = this.sql.exec<{ digest: string; state: string }>('SELECT digest, state FROM operations WHERE key = ?', key).toArray()[0]
      if (op === 'claim') {
        if (!row) { this.sql.exec('INSERT INTO operations (key, digest, state) VALUES (?, ?, ?)', key, digest, 'pending'); return Response.json({ state: 'claimed' }) }
        if (row.digest !== digest) return Response.json({ state: 'conflict' }, { status: 409 })
        return Response.json({ state: row.state === 'committed' ? 'already_committed' : 'in_doubt' }, { status: 409 })
      }
      if (!row || row.digest !== digest || row.state !== 'pending') return Response.json({ state: 'conflict' }, { status: 409 })
      this.sql.exec('UPDATE operations SET state = ? WHERE key = ?', 'committed', key)
      return Response.json({ state: 'committed' })
    }
    return Response.json({ error: 'invalid_request' }, { status: 400 })
  }
}
