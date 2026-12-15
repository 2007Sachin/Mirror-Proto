import { describe,it,expect } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { readFile } from 'node:fs/promises'
import { buildApp } from '../app.js'
import { testAuth } from '../auth/testAuth.js'
import { makeEnv } from './helpers.js'
import { atomicRoutes } from '../../experiments/neon-portable/atomic-routes.js'
import { localProductRepository } from '../../experiments/neon-portable/app-repository.js'

describe('ordinary candidate local product journey',()=>{
 it('opens an owned job, starts the default warm-up, resumes, and retries a lost report response',async()=>{
  const db=new PGlite()
  try {
   await db.exec(await readFile('experiments/neon-portable/schema.sql','utf8'))
      await db.exec(await readFile('experiments/neon-portable/002_candidate_progress.sql','utf8'))
   await db.exec(`insert into portable_users(id) values ('00000000-0000-0000-0000-000000000001'),('00000000-0000-0000-0000-000000000002'); insert into portable_identities values ('test','candidate-local','00000000-0000-0000-0000-000000000001'),('test','other-local','00000000-0000-0000-0000-000000000002'); insert into portable_targets(id,user_id,company,role,interview_date,jd) values ('10000000-0000-4000-8000-000000000001','00000000-0000-0000-0000-000000000001','Example Co','Analyst','2030-01-01','Synthetic requirement');`)
   const make=()=>buildApp({env:makeEnv(),auth:testAuth(),repoFor:u=>localProductRepository(db,{issuer:'test',subject:u.id},u.id),provider:null,atomicInterview:atomicRoutes(db,'test')})
   let app=make();const h={'X-Test-User':'candidate-local','Content-Type':'application/json','Idempotency-Key':'candidate_create_001'};const targetId='10000000-0000-4000-8000-000000000001'
   const targets=await app.request('/api/targets',{headers:h});expect((await targets.json() as {id:string}[])[0].id).toBe(targetId)
   const post=()=>app.request('/api/interviews',{method:'POST',headers:h,body:JSON.stringify({role:'Analyst',targetId,warmUp:true})})
   const started=await post();expect(started.status).toBe(201);const session=await started.json() as {id:string;targetId:string;questionCap:number;currentQuestion:string};expect(session.targetId).toBe(targetId);expect(session.questionCap).toBe(5);expect(session.currentQuestion).toMatch(/tell me a little about yourself/i);expect(await (await post()).json()).toEqual(session)
   const forbidden=await app.request('/api/interviews',{method:'POST',headers:{...h,'X-Test-User':'other-local'},body:JSON.stringify({role:'Analyst',targetId,warmUp:true})});expect(forbidden.status).toBe(404)
   for(let index=0;index<5;index++) {
    const response=await app.request(`/api/interviews/${session.id}/turns`,{method:'POST',headers:{...h,'Idempotency-Key':`candidate_turn_000${index}`},body:JSON.stringify({questionIndex:index,answer:`I completed synthetic step number ${index}.`,transcriptSource:'text'})});expect(response.status).toBe(201)
    if(index===1) {app=make();const resumed=await app.request(`/api/interviews/${session.id}`,{headers:h});const data=await resumed.json() as {nextQuestionIndex:number;targetId:string};expect(data.nextQuestionIndex).toBe(2);expect(data.targetId).toBe(targetId)}
   }
   expect((await app.request(`/api/interviews/${session.id}/complete`,{method:'POST',headers:h})).status).toBe(200)
   const reportPath=`/api/interviews/${session.id}/reflect`; const first=await app.request(reportPath,{method:'POST',headers:h});expect(first.status).toBe(201);const report=await first.json() as {id:string;evidence:unknown[]};expect(report.evidence.length).toBeGreaterThan(0)
   // Simulate the response being lost after commit and retry from a new app instance.
   app=make();const retry=await app.request(reportPath,{method:'POST',headers:h});expect(retry.status).toBe(201);expect((await retry.json() as {id:string}).id).toBe(report.id)
   const resumed=await app.request(`/api/interviews/${session.id}`,{headers:h});const full=await resumed.json() as {targetId:string;status:string;turns:unknown[];reflection:{id:string}};expect(full.targetId).toBe(targetId);expect(full.status).toBe('completed');expect(full.turns).toHaveLength(5);expect(full.reflection.id).toBe(report.id)
   expect((await db.query<{n:number}>('select count(*)::int n from portable_reflections')).rows[0].n).toBe(1)
  } finally {await db.close()}
 },30000)
})
