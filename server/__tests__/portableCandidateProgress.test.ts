import { describe,it,expect } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { readFile } from 'node:fs/promises'
import { buildApp } from '../app.js'
import { testAuth } from '../auth/testAuth.js'
import { makeEnv } from './helpers.js'
import { localProductRepository } from '../../experiments/neon-portable/app-repository.js'
import { atomicRoutes } from '../../experiments/neon-portable/atomic-routes.js'
import { focusedDrill } from '../../src/features/sessions/focusedDrill.js'

describe('portable candidate progress through app handlers',()=>{
 it('saves a profile and rehearsal, links an owned job, records a matching SQL drill and resumes safely',async()=>{
  const db=new PGlite()
  try {
   await db.exec(await readFile('experiments/neon-portable/schema.sql','utf8'))
   await db.exec(await readFile('experiments/neon-portable/002_candidate_progress.sql','utf8'))
   await db.exec(`insert into portable_users(id) values ('00000000-0000-0000-0000-000000000001'),('00000000-0000-0000-0000-000000000002'); insert into portable_identities values ('test','new-candidate','00000000-0000-0000-0000-000000000001'),('test','other-candidate','00000000-0000-0000-0000-000000000002'); insert into portable_targets(id,user_id,company,role,jd) values ('10000000-0000-4000-8000-000000000001','00000000-0000-0000-0000-000000000001','Example Co','Analyst','SQL joins');`)
   const make=()=>buildApp({env:makeEnv(),auth:testAuth(),repoFor:u=>localProductRepository(db,{issuer:'test',subject:u.id},u.id),provider:null,atomicInterview:atomicRoutes(db,'test')})
   let app=make();const headers={'X-Test-User':'new-candidate','Content-Type':'application/json'};const other={'X-Test-User':'other-candidate','Content-Type':'application/json'}
   expect((await app.request('/api/profile',{headers})).status).toBe(404)
   const profile={role:'Analyst',story:'I improved a report.',pressureQuestion:'What did you do?',pressureAnswer:'I joined tables.',summary:'I checked the result.',focus:'Explain the join',firstQuestion:'How did you check the join?',resumeText:null,resumeName:null,mode:'text'}
   expect((await app.request('/api/profile',{method:'PUT',headers,body:JSON.stringify(profile)})).status).toBe(200)
   const targets=await app.request('/api/targets',{headers});expect((await targets.json() as unknown[])).toHaveLength(1);expect(await (await app.request('/api/targets',{headers:other})).json()).toEqual([])
   const rehearsal={id:'20000000-0000-4000-8000-000000000001',requirement:'Use SQL joins to reconcile orders',question:'How did you join sessions to orders?',firstAnswer:'I joined sessions to orders.',secondAnswer:'I joined sessions to orders and checked counts.',interviewDate:null,role:'Analyst'}
   const save=()=>app.request('/api/prep-rehearsals',{method:'POST',headers,body:JSON.stringify(rehearsal)})
   expect((await save()).status).toBe(201);expect((await save()).status).toBe(200)
   expect((await app.request('/api/prep-rehearsals',{method:'POST',headers,body:JSON.stringify({...rehearsal,secondAnswer:'Different answer.'})})).status).toBe(409)
   const targetId='10000000-0000-4000-8000-000000000001';expect((await app.request(`/api/prep-rehearsals/${rehearsal.id}/target`,{method:'PATCH',headers,body:JSON.stringify({targetId})})).status).toBe(200)
   expect((await app.request(`/api/prep-rehearsals/${rehearsal.id}/target`,{method:'PATCH',headers:other,body:JSON.stringify({targetId})})).status).toBe(404)
   const drill=focusedDrill(rehearsal.question,rehearsal.firstAnswer);expect(drill?.id).toBe('sql-big-orders')
   const attempt={itemId:drill!.id,track:'sql',topic:'Joins',level:1,correct:true,seconds:120,hintsUsed:0}
   expect((await app.request('/api/practice/attempts',{method:'POST',headers,body:JSON.stringify(attempt)})).status).toBe(201)
   const start=await app.request('/api/interviews',{method:'POST',headers:{...headers,'Idempotency-Key':'new_candidate_create'},body:JSON.stringify({role:'Analyst',warmUp:true,targetId})});expect(start.status).toBe(201);const session=await start.json() as {id:string}
   const answer=await app.request(`/api/interviews/${session.id}/turns`,{method:'POST',headers:{...headers,'Idempotency-Key':'new_candidate_turn_1'},body:JSON.stringify({questionIndex:0,answer:'I joined sessions to orders.',transcriptSource:'text'})});expect(answer.status).toBe(201)
   app=make();const saved=await app.request('/api/prep-rehearsals',{headers});const data=await saved.json() as {rehearsals:{id:string;targetId:string}[]};expect(data.rehearsals[0]).toMatchObject({id:rehearsal.id,targetId})
   const summary=await app.request('/api/practice/summary',{headers});expect((await summary.json() as {items:{itemId:string}[]}).items[0].itemId).toBe(drill!.id)
   const resume=await app.request(`/api/interviews/${session.id}`,{headers});expect((await resume.json() as {nextQuestionIndex:number}).nextQuestionIndex).toBe(1)
   expect((await app.request(`/api/interviews/${session.id}`,{headers:other})).status).toBe(404)
   expect((await (await app.request('/api/prep-rehearsals',{headers:other})).json() as {rehearsals:unknown[]}).rehearsals).toHaveLength(0)
   expect((await (await app.request('/api/practice/summary',{headers:other})).json() as {items:unknown[]}).items).toHaveLength(0)
   expect((await app.request('/api/profile',{headers:other})).status).toBe(404)
  } finally {await db.close()}
 },30000)
})
