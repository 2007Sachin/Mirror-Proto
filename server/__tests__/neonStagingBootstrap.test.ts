import { describe,it,expect } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { readFile } from 'node:fs/promises'
import { generateKeyPair,exportJWK,createLocalJWKSet,SignJWT } from 'jose'
import { createNeonStagingApp } from '../staging/bootstrap.js'
import { createNeonDriver } from '../staging/neon-driver.js'
import { neonConfig } from '@neondatabase/serverless'

describe('controlled Neon staging bootstrap',()=>{
 it('applies versioned schema and RLS, then uses verified synthetic identities for a bounded app journey',async()=>{
  const db=new PGlite()
  try {
   await db.exec('create role mirror_staging_runtime nologin nobypassrls')
   await db.exec(await readFile('neon/staging/001_base.sql','utf8'));await db.exec(await readFile('neon/staging/002_progress.sql','utf8'))
   await db.exec(`insert into mirror_staging.portable_users(id) values ('00000000-0000-0000-0000-000000000001'),('00000000-0000-0000-0000-000000000002'); insert into mirror_staging.portable_identities values ('https://auth.example.invalid','alice','00000000-0000-0000-0000-000000000001'),('https://auth.example.invalid','bob','00000000-0000-0000-0000-000000000002');`)
   await db.exec(await readFile('neon/staging/003_runtime_rls.sql','utf8'));await db.exec(await readFile('neon/staging/004_invited_identity.sql','utf8'));await db.exec(await readFile('neon/staging/005_atomic_attempt.sql','utf8'));await db.exec("insert into mirror_staging.portable_invites values ('https://auth.example.invalid','new-invited')");await db.exec('reset search_path; set role mirror_staging_runtime')
   const owned={forIdentity:(issuer:string,subject:string)=>({query:async<T>(q:string,params:unknown[]=[])=>db.transaction(async tx=>{await tx.query("select set_config('search_path','mirror_staging,pg_catalog',true),set_config('mirror.issuer',$1,true),set_config('mirror.subject',$2,true)",[issuer,subject]);const r=await tx.query(q,params);return {rows:r.rows as T[]}})})}
   const issuer='https://auth.example.invalid', alice=owned.forIdentity(issuer,'alice'), bob=owned.forIdentity(issuer,'bob')
   expect((await alice.query('select * from portable_identities')).rows).toHaveLength(1)
   await expect(alice.query("insert into portable_invites values ('x','y')")).rejects.toThrow(/permission denied/i)
   expect((await bob.query('select * from portable_identities')).rows).toHaveLength(1)
   await expect(alice.query('delete from portable_interviews')).rejects.toThrow(/permission denied/i)
   const {publicKey,privateKey}=await generateKeyPair('EdDSA',{extractable:true}), keys=createLocalJWKSet({keys:[{...await exportJWK(publicKey),kid:'local',alg:'EdDSA'}]})
   const token=async(sub:string)=>new SignJWT({}).setProtectedHeader({alg:'EdDSA',kid:'local'}).setIssuer(issuer).setAudience(issuer).setSubject(sub).setIssuedAt().setExpirationTime('10m').sign(privateKey)
   const app=createNeonStagingApp({mode:'neon-local-staging',voice:'disabled',siteOrigin:'http://localhost:3000',databaseUrl:'unused',authBaseUrl:issuer,jwksUrl:issuer+'/jwks'},{db:owned,keys})
   const inviteHeaders={authorization:`Bearer ${await token('new-invited')}`}
   const invited=await app.request('/api/staging/session',{headers:inviteHeaders});expect(invited.status).toBe(200)
   const again=await app.request('/api/staging/session',{headers:inviteHeaders});expect(again.status).toBe(200)
   const identity=owned.forIdentity(issuer,'new-invited');expect((await identity.query('select * from portable_identities')).rows).toHaveLength(1)
   // A newly invited user has no profile. The First Interview's existing deterministic fallback and profile upsert are now available through the same guarded product API.
   expect((await app.request('/api/profile',{headers:inviteHeaders})).status).toBe(404)
   const intro={step:'contract',story:'I joined sessions to orders and checked the counts.',question:'Tell me about a project you are proud of.',answer:'I verified the totals before sharing them.'}
   const onboarding=await app.request('/api/onboarding/step',{method:'POST',headers:{...inviteHeaders,'Content-Type':'application/json'},body:JSON.stringify(intro)})
   expect(onboarding.status).toBe(200);const fallback=await onboarding.json() as {source:string;role:string;summary:string};expect(fallback.source).toBe('fallback');expect(fallback.role).toBe('Interview practice');expect(fallback.summary).toContain('I joined sessions to orders')
   const profile={role:fallback.role,story:intro.story,pressureQuestion:intro.question,pressureAnswer:intro.answer,summary:fallback.summary,focus:'Explain the check',firstQuestion:'How did you check the totals?',resumeText:null,resumeName:null,mode:'text'}
   const savedProfile=await app.request('/api/profile',{method:'PUT',headers:{...inviteHeaders,'Content-Type':'application/json'},body:JSON.stringify(profile)})
   expect(savedProfile.status).toBe(200);expect((await (await app.request('/api/profile',{headers:inviteHeaders})).json() as {story:string}).story).toBe(intro.story)
   expect((await app.request('/api/profile',{headers:{authorization:`Bearer ${await token('bob')}`}})).status).toBe(404)
   expect((await app.request('/api/onboarding/step',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(intro)})).status).toBe(401)
   expect((await app.request('/api/staging/session',{headers:{authorization:`Bearer ${await token('uninvited')}`}})).status).toBe(401)
   expect((await app.request('/api/staging/session')).status).toBe(401)
   const headers={authorization:`Bearer ${await token('alice')}`,'Content-Type':'application/json','Idempotency-Key':'staging_create_0001'}
   const start=await app.request('/api/interviews',{method:'POST',headers,body:JSON.stringify({role:'Analyst',warmUp:true})});expect(start.status).toBe(201);const created=await start.json() as {id:string}
   const send=()=>app.request(`/api/interviews/${created.id}/turns`,{method:'POST',headers:{...headers,'Idempotency-Key':'staging_turn_00001'},body:JSON.stringify({questionIndex:0,answer:'I joined synthetic tables.',transcriptSource:'text'})})
   const first=await send();expect(first.status).toBe(201);expect(await (await send()).json()).toEqual(await first.json())
   const reopened=await app.request(`/api/interviews/${created.id}`,{headers});expect((await reopened.json() as {nextQuestionIndex:number}).nextQuestionIndex).toBe(1)
   expect((await app.request(`/api/interviews/${created.id}`,{headers:{authorization:`Bearer ${await token('bob')}`}})).status).toBe(404)
   expect((await bob.query('select * from portable_interviews')).rows).toHaveLength(0)
   const rehearsal={id:'20000000-0000-4000-8000-000000000001',requirement:'Use SQL joins to reconcile orders',question:'How did you join sessions to orders?',firstAnswer:'I joined sessions to orders.',secondAnswer:'I joined sessions and checked counts.',interviewDate:null,role:'Analyst'}
   const saveTake=()=>app.request('/api/prep-rehearsals',{method:'POST',headers,body:JSON.stringify(rehearsal)})
   expect((await saveTake()).status).toBe(201);expect((await saveTake()).status).toBe(200)
   expect((await (await app.request('/api/prep-rehearsals',{headers:{authorization:`Bearer ${await token('bob')}`}})).json() as {rehearsals:unknown[]}).rehearsals).toHaveLength(0)
   const attemptBody={itemId:'sql-big-orders',track:'sql',topic:'Joins',level:1,correct:true,seconds:3,hintsUsed:0}
   const attempt=()=>app.request('/api/practice/attempts',{method:'POST',headers:{...headers,'Idempotency-Key':'staging_attempt_001'},body:JSON.stringify(attemptBody)})
   const firstAttempt=await attempt();expect(firstAttempt.status).toBe(201);expect(await (await attempt()).json()).toEqual(await firstAttempt.json())
   expect((await app.request('/api/practice/attempts',{method:'POST',headers:{...headers,'Idempotency-Key':'staging_attempt_001'},body:JSON.stringify({...attemptBody,correct:false})})).status).toBe(409)
   expect((await app.request('/api/practice/summary',{headers:{authorization:`Bearer ${await token('bob')}`}})).status).toBe(200)
   expect((await (await app.request('/api/practice/summary',{headers:{authorization:`Bearer ${await token('bob')}`}})).json() as {items:unknown[]}).items).toHaveLength(0)
   expect((await app.request('https://remote.invalid/api/interviews',{headers})).status).toBe(503)
  } finally {await db.close()}
 },30000)
 it('uses the Neon driver transaction protocol with a synthetic mock transport and rejects bad config',async()=>{
  expect(()=>createNeonDriver('postgres://synthetic:synthetic@db.invalid/db')).toThrow('invalid_staging_database_configuration')
  const original=neonConfig.fetchFunction;let payload:unknown
  try {
   neonConfig.fetchFunction=async(_url:unknown,init:{body:string})=>{payload=JSON.parse(init.body);return new Response(JSON.stringify({results:[{command:'SELECT',fields:[],rows:[],rowCount:1},{command:'SELECT',fields:[{name:'n',dataTypeID:23}],rows:[[7]],rowCount:1}]}),{status:200,headers:{'Content-Type':'application/json'}})}
   const db=createNeonDriver('postgres://synthetic:synthetic@db.invalid/db?sslmode=require').forIdentity('issuer','alice')
   expect((await db.query<{n:number}>('select $1::int n',[7])).rows).toEqual([{n:7}])
   expect(JSON.stringify(payload)).toContain('mirror.subject')
  } finally {neonConfig.fetchFunction=original}
 })
})
