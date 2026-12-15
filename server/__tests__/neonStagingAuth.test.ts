import { describe, it, expect, vi } from 'vitest'
import { generateKeyPair, exportJWK, createLocalJWKSet, SignJWT } from 'jose'
import { PGlite } from '@electric-sql/pglite'
import { readFile } from 'node:fs/promises'
import { makeEnv } from './helpers.js'
import { localStagingApp } from '../../experiments/neon-portable/local-staging-app.js'

describe('local Neon staging boundary', () => {
  it('accepts only a verified current session, isolates users and blocks writes and remote traffic', async () => {
    const db=new PGlite()
    try {
      await db.exec(await readFile('experiments/neon-portable/schema.sql','utf8'))
      await db.exec(await readFile('experiments/neon-portable/002_candidate_progress.sql','utf8'))
      await db.exec(`insert into portable_users(id) values ('00000000-0000-0000-0000-000000000001'),('00000000-0000-0000-0000-000000000002'); insert into portable_identities values ('issuer','alice','00000000-0000-0000-0000-000000000001'),('issuer','bob','00000000-0000-0000-0000-000000000002'); insert into portable_interviews(id,user_id,role,opening_question,asked_questions) values ('10000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000001','Analyst','Tell me about your work?', '["Tell me about your work?"]');`)
      const future=new Date(Date.now()+60000).toISOString()
      const getSession=vi.fn(async (headers:Headers):Promise<{data:unknown; error?:unknown}> => {
        const cookie=headers.get('cookie')
        if(cookie==='session=outage') throw Error('unavailable')
        if(cookie==='session=error') return {data:null,error:'error'}
        if(cookie==='session=malformed') return {data:{user:{id:'alice'},session:{userId:'bob',expiresAt:future}}}
        if(cookie==='session=expired') return {data:{user:{id:'alice'},session:{userId:'alice',expiresAt:'2000-01-01T00:00:00Z'}}}
        const who=cookie==='session=alice'?'alice':cookie==='session=bob'?'bob':null
        return {data:who?{user:{id:who},session:{userId:who,expiresAt:future}}:null}
      })
      const app=localStagingApp({mode:'local-staging',env:makeEnv(),db,issuer:'issuer',verifier:{getSession}})
      const path='/api/interviews/10000000-0000-0000-0000-000000000001'
      for (const cookie of ['', 'session=outage','session=error','session=malformed','session=expired','session=unknown']) {
        const res=await app.request(path,{headers:{cookie,'X-Test-User':'alice'}}); expect(res.status).toBe(401)
      }
      expect((await app.request(path,{headers:{cookie:'session=alice'}})).status).toBe(200)
      expect((await app.request(path,{headers:{cookie:'session=bob'}})).status).toBe(404)
      for (const path of ['/api/interviews','/api/interviews/10000000-0000-0000-0000-000000000001/turns','/api/interviews/10000000-0000-0000-0000-000000000001/complete']) {
        const denied=await app.request(path,{method:'POST',headers:{cookie:'session=alice'}}); expect(denied.status).toBe(503); expect(await denied.json()).toEqual({error:'durable_write_unavailable'})
      }
      expect((await app.request('/auth/callback',{headers:{cookie:'session=alice'}})).status).toBe(503)
      expect((await app.request('https://remote.example.invalid'+path,{headers:{cookie:'session=alice'}})).status).toBe(503)
      expect(getSession.mock.calls.every(([h])=>!h.has('X-Test-User'))).toBe(true)
      expect(()=>localStagingApp({mode:'local-staging',env:makeEnv({demoMode:true}),db,issuer:'issuer',verifier:{getSession}})).toThrow('invalid_local_staging_configuration')
      const issuer='https://auth.example.invalid'
      await db.exec(`insert into portable_identities values ('https://auth.example.invalid','alice','00000000-0000-0000-0000-000000000001');`)
      const {publicKey,privateKey}=await generateKeyPair('EdDSA',{extractable:true})
      const keys=createLocalJWKSet({keys:[{...await exportJWK(publicKey),kid:'test',alg:'EdDSA'}]})
      const jwt=await new SignJWT({}).setProtectedHeader({alg:'EdDSA',kid:'test'}).setSubject('alice').setIssuer(issuer).setAudience(issuer).setIssuedAt().setExpirationTime('10m').sign(privateKey)
      const jwtApp=localStagingApp({mode:'local-staging',env:makeEnv(),db,issuer,jwt:{issuer,keys}})
      expect((await jwtApp.request(path,{headers:{authorization:`Bearer ${jwt}`}})).status).toBe(200)
      expect((await jwtApp.request('/api/interviews',{method:'POST',headers:{authorization:`Bearer ${jwt}`}})).status).toBe(503)
      expect(()=>localStagingApp({mode:'local-staging',env:makeEnv(),db,issuer:'https://wrong.invalid',jwt:{issuer,keys}})).toThrow('invalid_local_staging_configuration')
    } finally { await db.close() }
  },30000)
})
