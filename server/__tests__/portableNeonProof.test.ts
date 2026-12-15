import { describe, it, expect } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { Hono } from 'hono'
import { readFile } from 'node:fs/promises'
import { portableInterviews } from '../../experiments/neon-portable/repository.js'

describe('portable interview proof', () => {
  it('creates, replays and loads only for the mapped identity through a synthetic HTTP entry', async () => {
    const db = new PGlite()
    try {
      await db.exec(await readFile('experiments/neon-portable/schema.sql', 'utf8'))
      await db.exec(await readFile('experiments/neon-portable/002_candidate_progress.sql','utf8'))
      await db.exec(`insert into portable_users(id) values ('00000000-0000-0000-0000-000000000001'), ('00000000-0000-0000-0000-000000000002'); insert into portable_identities values ('test-issuer','alice','00000000-0000-0000-0000-000000000001'), ('test-issuer','bob','00000000-0000-0000-0000-000000000002');`)
      const app = new Hono()
      // A test fixture, not authentication: never use a client header as identity in production.
      app.use('*', async (c,next) => { if (!['alice','bob'].includes(c.req.header('test-identity') ?? '')) return c.json({error:'unauthorized'},401); await next() })
      const repo = (subject: string) => portableInterviews(db, {issuer:'test-issuer', subject})
      app.post('/api/interviews', async c => { const b = await c.req.json(); try { return c.json(await repo(c.req.header('test-identity')!).create(c.req.header('Idempotency-Key')!,b.role,b.question),201) } catch { return c.json({error:'conflict'},409) } })
      app.get('/api/interviews/:id', async c => { const value = await repo(c.req.header('test-identity')!).load(c.req.param('id')); return value ? c.json(value) : c.json({error:'not_found'},404) })
      const create = (who: string, role = 'Analyst') => app.request('/api/interviews',{method:'POST',headers:{'test-identity':who,'Idempotency-Key':'synthetic_key_000001','content-type':'application/json'},body:JSON.stringify({role,question:'Tell me about your work?'})})
      expect((await app.request('/api/interviews')).status).toBe(401)
      const first = await create('alice'); expect(first.status).toBe(201); const data = await first.json() as {id:string}
      expect(await (await create('alice')).json()).toEqual(data)
      expect((await create('alice','Engineer')).status).toBe(409)
      expect((await app.request(`/api/interviews/${data.id}`,{headers:{'test-identity':'alice'}})).status).toBe(200)
      expect((await app.request(`/api/interviews/${data.id}`,{headers:{'test-identity':'bob'}})).status).toBe(404)
      const other = await (await create('bob')).json() as {id:string}; expect(other.id).not.toBe(data.id)
      expect((await db.query<{n:number}>('select count(*)::int n from portable_interviews')).rows[0].n).toBe(2)
      await expect(repo('unknown').load(data.id)).rejects.toThrow('identity_not_found')
    } finally { await db.close() }
  },30000)
})
