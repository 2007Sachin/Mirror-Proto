import { Hono } from 'hono'
import { buildApp } from '../../server/app.js'
import type { Env } from '../../server/env-core.js'
import type { Sql } from './repository.js'
import { localProductRepository } from './app-repository.js'
import { managedSessionAuth, type ManagedSessionVerifier } from './session-provider.js'
import { neonJwtAuth } from './jwt-auth.js'
import type { JWTVerifyGetKey } from 'jose'

/** Explicit, dependency-injected local staging fixture; never selected by server or Worker. */
export function localStagingApp(config: {mode:'local-staging'; env:Env; db:Sql; issuer:string; verifier?:ManagedSessionVerifier; jwt?:{issuer:string; keys:JWTVerifyGetKey}}) {
  if (config.mode !== 'local-staging' || config.env.demoMode || config.env.supabaseUrl || config.env.supabaseAnonKey || config.env.supabaseSecretKey || config.env.nimApiKey || config.env.sarvamApiKey || !config.issuer.trim() || (!!config.verifier === !!config.jwt) || (config.jwt && config.jwt.issuer !== config.issuer)) throw Error('invalid_local_staging_configuration')
  const app = new Hono()
  app.use('*', async (c,next) => {
    if (!['localhost','127.0.0.1','[::1]'].includes(new URL(c.req.url).hostname)) return c.json({error:'remote_staging_disabled'},503)
    // No legacy Supabase auth endpoints or websocket are exposed by this fixture.
    if (/^\/(?:api\/)?auth(?:\/|$)/.test(c.req.path) || c.req.path.startsWith('/ws')) return c.json({error:'feature_unavailable'},503)
    // Every write remains closed until the real app routes have atomic, durable retries.
    if (!['GET','HEAD'].includes(c.req.method)) return c.json({error:'durable_write_unavailable'},503)
    await next()
  })
  const product = buildApp({env:config.env,auth:config.jwt ? neonJwtAuth(config.jwt) : managedSessionAuth(config.verifier!),repoFor:u=>localProductRepository(config.db,{issuer:config.issuer,subject:u.id},u.id),provider:null})
  app.route('/',product)
  return app
}
