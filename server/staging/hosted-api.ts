// Only invoked behind the separate hosted Worker's Access gate; never mounted by default.
import { Hono } from 'hono'
import { parseEnv } from '../env-core.js'
import { buildApp } from '../app.js'
import { createNeonDriver } from './neon-driver.js'
import { atomicAttempt } from './atomic-attempt.js'
import { configuredNeonJwks,neonJwtAuth } from '../../experiments/neon-portable/jwt-auth.js'
import { localProductRepository } from '../../experiments/neon-portable/app-repository.js'
import { atomicRoutes } from '../../experiments/neon-portable/atomic-routes.js'
export function createHostedApi(c:{siteOrigin:string;databaseUrl:string;authBaseUrl:string;jwksUrl:string}) {
 const authConfig=configuredNeonJwks(c.authBaseUrl,c.jwksUrl), db=createNeonDriver(c.databaseUrl)
 const verified=neonJwtAuth({issuer:authConfig.issuer,keys:authConfig.keys})
 const auth:typeof verified={async fromContext(ctx){const user=await verified.fromContext(ctx);if(!user)return null;try{await db.forIdentity(authConfig.issuer,user.id).query('select portable_provision_identity()');return user}catch{return null}},async fromUpgrade(){return null}}
 const env=parseEnv({NODE_ENV:'production',SITE_URL:c.siteOrigin,DEMO_MODE:'0'})
 const per=(u:string)=>atomicRoutes(db.forIdentity(authConfig.issuer,u),authConfig.issuer)
 const product=buildApp({env,auth,repoFor:u=>localProductRepository(db.forIdentity(authConfig.issuer,u.id),{issuer:authConfig.issuer,subject:u.id},u.id),provider:null,atomicAttempt:(u,k,b)=>atomicAttempt(db.forIdentity(authConfig.issuer,u),authConfig.issuer)(u,k,b),atomicInterview:{create:(u,k,b)=>per(u).create(u,k,b),turn:(u,id,k,b)=>per(u).turn(u,id,k,b)}})
 const app=new Hono()
 app.use('*',async(ctx,next)=>{
  const p=ctx.req.path,m=ctx.req.method
  if(p==='/api/health' && m==='GET')return ctx.json({status:'ok',mode:'neon-private-staging',voice:{configured:false,provider:'none'}})
  if(p==='/api/staging/session' && m==='GET'){const u=await auth.fromContext(ctx);return u?ctx.json({user:{id:u.id,email:u.email},providers:{google:false}}):ctx.json({error:'unauthenticated'},401)}
  const allowed=(m==='GET' && /^\/api\/(?:capabilities|profile|coach-note|practice\/summary|stories|prep-rehearsals|targets(?:\/[0-9a-f-]+)?|interviews(?:\/[0-9a-f-]+)?)$/.test(p)) || (m==='POST' && (/^\/api\/interviews(?:\/[0-9a-f-]+\/(?:turns|complete|reflect))?$/.test(p) || p==='/api/prep-rehearsals' || p==='/api/rehearsal-feedback' || p==='/api/practice/attempts' || p==='/api/onboarding/step')) || (m==='PUT' && p==='/api/profile') || (m==='PATCH' && /^\/api\/prep-rehearsals\/[0-9a-f-]+\/target$/.test(p))
  if(!allowed)return ctx.json({error:'staging_feature_unavailable'},503)
  await next()
 })
 app.route('/',product);return app
}
