import { describe,it,expect } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { readFile } from 'node:fs/promises'
import { buildApp } from '../app.js'
import { testAuth } from '../auth/testAuth.js'
import { makeEnv } from './helpers.js'
import { atomicRoutes } from '../../experiments/neon-portable/atomic-routes.js'
import { withAtomicKey } from '../../src/lib/localAtomicKeys.js'
import { localProductRepository } from '../../experiments/neon-portable/app-repository.js'

describe('atomic local product route experiment',()=>{
 it('replays create and first turn, rejects conflicting retries and resumes after a new app instance',async()=>{
  const db=new PGlite()
  try {
   await db.exec(await readFile('experiments/neon-portable/schema.sql','utf8'))
      await db.exec(await readFile('experiments/neon-portable/002_candidate_progress.sql','utf8'))
   await db.exec(`insert into portable_users(id) values ('00000000-0000-0000-0000-000000000001'),('00000000-0000-0000-0000-000000000002'); insert into portable_identities values ('test','alice-atomic','00000000-0000-0000-0000-000000000001'),('test','bob-atomic','00000000-0000-0000-0000-000000000002');`)
   const make=()=>buildApp({env:makeEnv(),auth:testAuth(),repoFor:u=>localProductRepository(db,{issuer:'test',subject:u.id},u.id),provider:null,atomicInterview:atomicRoutes(db,'test')})
   let app=make(); const h={'X-Test-User':'alice-atomic','Content-Type':'application/json','Idempotency-Key':'create_key_0000001'}
   const create=(role='Analyst')=>app.request('/api/interviews',{method:'POST',headers:h,body:JSON.stringify({role,openingQuestion:'Tell me about your work?'})})
   const initial=await create(); expect(initial.status).toBe(201); const a=await initial.json() as {id:string}
   expect(await (await create()).json()).toEqual(a); expect((await create('Engineer')).status).toBe(409)
   const th={...h,'Idempotency-Key':'first_turn_key_0001'}
   const answer=(text='I joined sessions to orders and checked the results.')=>app.request(`/api/interviews/${a.id}/turns`,{method:'POST',headers:th,body:JSON.stringify({questionIndex:0,answer:text,transcriptSource:'text'})})
   const slots=new Map<string,string>(); const storage={getItem:(k:string)=>slots.get(k)??null,setItem:(k:string,v:string)=>slots.set(k,v),removeItem:(k:string)=>slots.delete(k)} as unknown as Storage
   let recorded:unknown
   await expect(withAtomicKey(storage,'turn.synthetic.0',async key=>{ const response=await app.request(`/api/interviews/${a.id}/turns`,{method:'POST',headers:{...h,'Idempotency-Key':key},body:JSON.stringify({questionIndex:0,answer:'I joined sessions to orders and checked the results.',transcriptSource:'text'})});expect(response.status).toBe(201);recorded=await response.json();throw Error('response lost') })).rejects.toThrow('response lost')
   const retained=[...slots.values()][0];app=make()
   const replay=await withAtomicKey(storage,'turn.synthetic.0',async key=>{expect(key).toBe(retained);const response=await app.request(`/api/interviews/${a.id}/turns`,{method:'POST',headers:{...h,'Idempotency-Key':key},body:JSON.stringify({questionIndex:0,answer:'I joined sessions to orders and checked the results.',transcriptSource:'text'})});return response.json()})
   expect(replay).toEqual(recorded);expect(slots.size).toBe(0)
   const conflict=await app.request(`/api/interviews/${a.id}/turns`,{method:'POST',headers:{...h,'Idempotency-Key':retained},body:JSON.stringify({questionIndex:0,answer:'Different answer',transcriptSource:'text'})});expect(conflict.status).toBe(409)
   const resume=await app.request(`/api/interviews/${a.id}`,{headers:h});expect(resume.status).toBe(200); const state=await resume.json() as {turns:unknown[];nextQuestionIndex:number;currentQuestion:string};expect(state.turns).toHaveLength(1);expect(state.nextQuestionIndex).toBe(1);expect(state.currentQuestion).toBeTruthy()
   for (let index=1;index<4;index++) {
     const turn=()=>app.request(`/api/interviews/${a.id}/turns`,{method:'POST',headers:{...h,'Idempotency-Key':`turn_key_00000000${index}`},body:JSON.stringify({questionIndex:index,answer:`I completed synthetic action number ${index}.`,transcriptSource:'text'})})
     const response=await turn();expect(response.status).toBe(201);const payload=await response.json();expect(await (await turn()).json()).toEqual(payload)
   }
   const completed=await app.request(`/api/interviews/${a.id}/complete`,{method:'POST',headers:h});expect(completed.status).toBe(200)
   const reflected=await app.request(`/api/interviews/${a.id}/reflect`,{method:'POST',headers:h});expect(reflected.status).toBe(201);const report=await reflected.json() as {evidence:unknown[]};expect(report.evidence.length).toBeGreaterThan(0)
   app=make();const reopened=await app.request(`/api/interviews/${a.id}`,{headers:h});const full=await reopened.json() as {status:string;turns:unknown[];reflection:{evidence:unknown[]}};expect(full.status).toBe('completed');expect(full.turns).toHaveLength(4);expect(full.reflection.evidence).toEqual(report.evidence)
   expect((await app.request(`/api/interviews/${a.id}`,{headers:{'X-Test-User':'bob-atomic'}})).status).toBe(404)
   expect((await app.request(`/api/interviews/${a.id}/turns`,{method:'POST',headers:{...th,'Idempotency-Key':'other_key_0000001'},body:JSON.stringify({questionIndex:0,answer:'Another answer',transcriptSource:'text'})})).status).toBe(409)
   expect((await db.query<{n:number}>('select count(*)::int n from portable_interviews')).rows[0].n).toBe(1);expect((await db.query<{n:number}>('select count(*)::int n from portable_turns')).rows[0].n).toBe(4)
  } finally {await db.close()}
 },30000)
})
