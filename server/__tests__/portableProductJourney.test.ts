import { describe, it, expect } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { readFile } from 'node:fs/promises'
import { buildApp } from '../app.js'
import { testAuth } from '../auth/testAuth.js'
import { makeEnv } from './helpers.js'
import { localProductRepository } from '../../experiments/neon-portable/app-repository.js'

describe('opt-in local portable product routes', () => {
  it('starts, saves and resumes a typed interview with two isolated synthetic identities', async () => {
    const db=new PGlite()
    try {
      await db.exec(await readFile('experiments/neon-portable/schema.sql','utf8'))
      await db.exec(await readFile('experiments/neon-portable/002_candidate_progress.sql','utf8'))
      await db.exec(`insert into portable_users(id) values ('00000000-0000-0000-0000-000000000001'),('00000000-0000-0000-0000-000000000002'); insert into portable_identities values ('test','local-alice','00000000-0000-0000-0000-000000000001'),('test','local-bob','00000000-0000-0000-0000-000000000002');`)
      // Explicit injection only. testAuth trusts a header and must never be used outside tests.
      const app=buildApp({env:makeEnv(),auth:testAuth(),repoFor:u=>localProductRepository(db,{issuer:'test',subject:u.id},u.id),provider:null})
      const headers={'X-Test-User':'local-alice','Content-Type':'application/json'}
      const start=await app.request('/api/interviews',{method:'POST',headers,body:JSON.stringify({role:'Data Analyst',openingQuestion:'Tell me about your work?'})})
      expect(start.status).toBe(201); const first=await start.json() as {id:string;currentQuestion:string}
      const saved=await app.request(`/api/interviews/${first.id}/turns`,{method:'POST',headers,body:JSON.stringify({questionIndex:0,answer:'I joined sessions to orders and checked the result.',transcriptSource:'text'})})
      expect(saved.status).toBe(201)
      const resume=await app.request(`/api/interviews/${first.id}`,{headers}); expect(resume.status).toBe(200)
      const state=await resume.json() as {turns:unknown[];nextQuestionIndex:number;currentQuestion:string}
      expect(state.turns).toHaveLength(1); expect(state.nextQuestionIndex).toBe(1); expect(state.currentQuestion).toBeTruthy()
      const restarted=buildApp({env:makeEnv(),auth:testAuth(),repoFor:u=>localProductRepository(db,{issuer:'test',subject:u.id},u.id),provider:null})
      const afterRestart=await restarted.request(`/api/interviews/${first.id}`,{headers}); expect((await afterRestart.json() as {turns:unknown[]}).turns).toHaveLength(1)
      const other=await app.request(`/api/interviews/${first.id}`,{headers:{'X-Test-User':'local-bob'}}); expect(other.status).toBe(404)
      const bob=await app.request('/api/interviews',{method:'POST',headers:{'X-Test-User':'local-bob','Content-Type':'application/json'},body:JSON.stringify({role:'Analyst',openingQuestion:'Tell me about your work?'})}); expect(bob.status).toBe(201)
      expect((await bob.json() as {id:string}).id).not.toBe(first.id)
      expect((await app.request(`/api/interviews/${first.id}`)).status).toBe(401)
    } finally { await db.close() }
  },30000)
})
