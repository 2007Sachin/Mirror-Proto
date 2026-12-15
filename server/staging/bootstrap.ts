import { Hono } from 'hono'
import { parseEnv } from '../env-core.js'
import { buildApp } from '../app.js'
import { atomicAttempt } from './atomic-attempt.js'
import { createNeonDriver } from './neon-driver.js'
import { configuredNeonJwks, neonJwtAuth } from '../../experiments/neon-portable/jwt-auth.js'
import { localProductRepository } from '../../experiments/neon-portable/app-repository.js'
import { atomicRoutes } from '../../experiments/neon-portable/atomic-routes.js'
import type { Sql } from '../../experiments/neon-portable/repository.js'
import type { JWTVerifyGetKey } from 'jose'

export type StagingConfig = { mode:'neon-local-staging'; voice:'disabled'; siteOrigin:string; databaseUrl:string; authBaseUrl:string; jwksUrl:string }
type OwnedDb = {forIdentity(issuer:string,subject:string):Sql}
/** Deliberately loopback-only. No default selection by Node or Worker and no remote release flag. */
export function createNeonStagingApp(config:StagingConfig, test?:{db:OwnedDb; keys:JWTVerifyGetKey}) {
  if (config.mode !== 'neon-local-staging' || config.voice !== 'disabled') throw Error('invalid_staging_configuration')
  const site=new URL(config.siteOrigin)
  if (!['http:','https:'].includes(site.protocol) || !['localhost','127.0.0.1','[::1]'].includes(site.hostname) || site.origin !== config.siteOrigin) throw Error('invalid_staging_origin')
  const authConfig=configuredNeonJwks(config.authBaseUrl,config.jwksUrl)
  const db=test?.db ?? createNeonDriver(config.databaseUrl)
  const verified=neonJwtAuth({issuer:authConfig.issuer,keys:test?.keys ?? authConfig.keys})
  const auth:typeof verified={
    async fromContext(c) { const user=await verified.fromContext(c); if(!user) return null; try { await db.forIdentity(authConfig.issuer,user.id).query('select portable_provision_identity()'); return user } catch { return null } },
    async fromUpgrade() { return null },
  }
  const env=parseEnv({NODE_ENV:'production',SITE_URL:config.siteOrigin,DEMO_MODE:'0'})
  const perUser=(subject:string)=>atomicRoutes(db.forIdentity(authConfig.issuer,subject),authConfig.issuer)
  const product=buildApp({env,auth,repoFor:u=>localProductRepository(db.forIdentity(authConfig.issuer,u.id),{issuer:authConfig.issuer,subject:u.id},u.id),provider:null,atomicAttempt:(u,k,b)=>atomicAttempt(db.forIdentity(authConfig.issuer,u),authConfig.issuer)(u,k,b),atomicInterview:{create:(u,k,b)=>perUser(u).create(u,k,b),turn:(u,id,k,b)=>perUser(u).turn(u,id,k,b)}})
  const app=new Hono()
  app.use('*',async(c,next)=>{
    if (!['localhost','127.0.0.1','[::1]'].includes(new URL(c.req.url).hostname)) return c.json({error:'remote_staging_disabled'},503)
    if (c.req.path === '/api/health' && c.req.method === 'GET') return c.json({status:'ok',mode:'neon-local-staging',voice:{configured:false,provider:'none'}})
    if (c.req.path === '/api/staging/session' && c.req.method === 'GET') { const user=await auth.fromContext(c); return user ? c.json({user:{id:user.id,email:user.email},providers:{google:false}}) : c.json({error:'unauthenticated'},401) }
    // Only the bounded text practice flow; all unrelated mutations remain blocked.
    const path=c.req.path, method=c.req.method
    const allowed = (method==='GET' && /^\/api\/(?:health|capabilities|profile|coach-note|practice\/summary|stories|prep-rehearsals|targets(?:\/[0-9a-f-]+)?|interviews(?:\/[0-9a-f-]+)?)$/.test(path)) ||
      (method==='POST' && (/^\/api\/interviews(?:\/[0-9a-f-]+\/(?:turns|complete|reflect))?$/.test(path) || path==='/api/prep-rehearsals' || path==='/api/rehearsal-feedback' || path==='/api/practice/attempts' || path==='/api/onboarding/step')) ||
      (method==='PUT' && path==='/api/profile') ||
      (method==='PATCH' && /^\/api\/prep-rehearsals\/[0-9a-f-]+\/target$/.test(path))
    if (!allowed) return c.json({error:'staging_feature_unavailable'},503)
    await next()
  })
  app.route('/',product)
  return app
}
