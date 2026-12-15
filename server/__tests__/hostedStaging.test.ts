import { describe,it,expect,vi } from 'vitest'
import { generateKeyPair,exportJWK,createLocalJWKSet,SignJWT } from 'jose'
import { makeHostedHandler } from '../../worker/hosted-staging.js'

describe('separate hosted staging gate',()=>{
 it('fails closed before assets or API unless configuration, origin, signed Access and rate guard pass',async()=>{
  const {publicKey,privateKey}=await generateKeyPair('RS256',{extractable:true}), keys=createLocalJWKSet({keys:[{...await exportJWK(publicKey),kid:'test',alg:'RS256'}]})
  const team='https://team.cloudflareaccess.com',site='https://stage.example.invalid',aud='a'.repeat(64)
  const assets={fetch:vi.fn(async()=>new Response('private asset'))},api=vi.fn(async()=>new Response('private api'))
  const guard={idFromName:(s:string)=>s,get:()=>({fetch:async()=>Response.json({allowed:true})})}
  const env={MIRROR_HOSTED_STAGING:'1',STAGING_GATE_MODE:'access',MIRROR_VOICE:'disabled',STAGING_ORIGIN:site,STAGING_DATABASE_URL:'postgres://synthetic:synthetic@db.invalid/db?sslmode=require',NEON_AUTH_BASE_URL:'https://auth.example.invalid/neondb/auth',NEON_AUTH_JWKS_URL:'https://auth.example.invalid/neondb/auth/.well-known/jwks.json',ACCESS_TEAM_ORIGIN:team,ACCESS_AUD:aud,ACCESS_ALLOWED_EMAILS:'tester@example.invalid',GUARD_SECRET:'synthetic-test-secret-32-characters-long',ASSETS:assets,BETA_GUARD:guard}
  const handler=makeHostedHandler({keys,api});const sign=(claims:{iss?:string;aud?:string;email?:string;exp?:string}={})=>new SignJWT({email:claims.email??'tester@example.invalid'}).setProtectedHeader({alg:'RS256',kid:'test'}).setIssuer(claims.iss??team).setAudience(claims.aud??aud).setSubject('tester').setIssuedAt().setExpirationTime(claims.exp??'5m').sign(privateKey)
  const req=(path:string,t?:string,method='GET',from=site)=>new Request(from+path,{method,headers:{...(t?{'Cf-Access-Jwt-Assertion':t}:{}),'CF-Connecting-IP':'192.0.2.1',...(method==='POST'?{Origin:site}:{})}})
  for(const override of [{MIRROR_HOSTED_STAGING:'0'},{MIRROR_VOICE:'on'},{DEMO_MODE:'1'},{ASSETS:undefined},{BETA_GUARD:undefined},{ACCESS_AUD:''},{ACCESS_ALLOWED_EMAILS:''},{GUARD_SECRET:''},{STAGING_DATABASE_URL:''},{NEON_AUTH_JWKS_URL:''},{NEON_AUTH_BASE_URL:''},{ACCESS_TEAM_ORIGIN:''},{STAGING_ORIGIN:''},{STAGING_DATABASE_URL:'postgres://x:y@db.invalid/db'},{NEON_AUTH_JWKS_URL:'https://other.invalid/jwks'}])expect((await handler.fetch(req('/'),{...env,...override})).status).toBe(503)
  expect(assets.fetch).not.toHaveBeenCalled();expect(api).not.toHaveBeenCalled()
  expect((await handler.fetch(req('/'),env)).status).toBe(401)
  for(const t of [await sign({iss:'https://wrong.cloudflareaccess.com'}),await sign({aud:'b'.repeat(64)}),await sign({email:'other@example.invalid'}),await sign({exp:'-1s'}),'a.b.c'])expect((await handler.fetch(req('/',t),env)).status).toBe(401)
  const valid=await sign();expect((await handler.fetch(req('/',valid,'GET','https://other.invalid'),env)).status).toBe(403)
  expect((await handler.fetch(req('/',valid),env)).status).toBe(200);expect(assets.fetch).toHaveBeenCalledTimes(1)
  const protectedApi=await handler.fetch(req('/api/interviews',valid),env);expect(protectedApi.status).toBe(200);expect(protectedApi.headers.get('cache-control')).toBe('private, no-store');expect(api).toHaveBeenCalledTimes(1)
  const noIp=new Request(site+'/api/interviews',{headers:{'Cf-Access-Jwt-Assertion':valid}});expect((await handler.fetch(noIp,env)).status).toBe(503);expect(api).toHaveBeenCalledTimes(1)
  const badOrigin=new Request(site+'/api/interviews',{method:'POST',headers:{'Cf-Access-Jwt-Assertion':valid,'CF-Connecting-IP':'192.0.2.1',Origin:'https://evil.invalid'}})
  expect((await handler.fetch(badOrigin,env)).status).toBe(403);expect(api).toHaveBeenCalledTimes(1)
 })
})

describe('card-free staging code gate',()=>{
 it('serves only the unlock page until a correct code issues a short secure cookie, then gates app and API',async()=>{
  const site='https://stage.example.invalid', assets={fetch:vi.fn(async()=>new Response('private app'))},api=vi.fn(async()=>new Response('private api'))
  const guard={idFromName:(s:string)=>s,get:()=>({fetch:async()=>Response.json({allowed:true})})}
  const code='A'.repeat(43), env={MIRROR_HOSTED_STAGING:'1',STAGING_GATE_MODE:'code',MIRROR_VOICE:'disabled',STAGING_ORIGIN:site,STAGING_DATABASE_URL:'postgres://synthetic:synthetic@db.invalid/db?sslmode=require',NEON_AUTH_BASE_URL:'https://auth.example.invalid/neondb/auth',NEON_AUTH_JWKS_URL:'https://auth.example.invalid/neondb/auth/.well-known/jwks.json',STAGING_ACCESS_CODE:code,STAGING_COOKIE_SECRET:'B'.repeat(43),GUARD_SECRET:'synthetic-test-secret-32-characters-long',ASSETS:assets,BETA_GUARD:guard}
  const handler=makeHostedHandler({keys:async()=>{throw Error('not used')},api})
  const noCookie=await handler.fetch(new Request(site+'/'),env);expect(noCookie.status).toBe(200);expect(await noCookie.text()).toContain('Enter the staging access code');expect(assets.fetch).not.toHaveBeenCalled()
  const noCookieApi=await handler.fetch(new Request(site+'/api/interviews'),env);expect(noCookieApi.status).toBe(401);expect(api).not.toHaveBeenCalled()
  for(const override of [{STAGING_GATE_MODE:undefined},{STAGING_ACCESS_CODE:''},{STAGING_COOKIE_SECRET:''},{STAGING_ORIGIN:'http://stage.example.invalid'}])expect((await handler.fetch(new Request(site+'/'),{...env,...override})).status).toBe(503)
  const unlockGet=await handler.fetch(new Request(site+'/_staging/unlock'),env);expect(await unlockGet.text()).toContain('<form')
  const wrong=await handler.fetch(new Request(site+'/_staging/unlock',{method:'POST',headers:{Origin:site,'CF-Connecting-IP':'192.0.2.9','content-type':'application/x-www-form-urlencoded'},body:'code=wrong'}),env);expect(wrong.status).toBe(401)
  const badOrigin=await handler.fetch(new Request(site+'/_staging/unlock',{method:'POST',headers:{Origin:'https://evil.invalid','CF-Connecting-IP':'192.0.2.9','content-type':'application/x-www-form-urlencoded'},body:'code=x'}),env);expect(badOrigin.status).toBe(403)
  const good=await handler.fetch(new Request(site+'/_staging/unlock',{method:'POST',headers:{Origin:site,'CF-Connecting-IP':'192.0.2.9','content-type':'application/x-www-form-urlencoded'},body:`code=${code}`}),env)
  expect(good.status).toBe(303);const set=good.headers.get('set-cookie')!;expect(set).toContain('HttpOnly');expect(set).toContain('Secure');expect(set).toContain('SameSite=Strict');expect(set).toContain('Max-Age=3600');expect(set).not.toContain(code)
  const cookie=set.split(';')[0]
  const app=await handler.fetch(new Request(site+'/',{headers:{Cookie:cookie}}),env);expect(app.status).toBe(200);expect(assets.fetch).toHaveBeenCalledTimes(1)
  const protectedApi=await handler.fetch(new Request(site+'/api/interviews',{headers:{Cookie:cookie,'CF-Connecting-IP':'192.0.2.9'}}),env);expect(protectedApi.status).toBe(200);expect(api).toHaveBeenCalledTimes(1)
  const forged=await handler.fetch(new Request(site+'/',{headers:{Cookie:`${cookie.slice(0,-1)}x`}}),env);expect(await forged.text()).toContain('Enter the staging access code')
  const logout=await handler.fetch(new Request(site+'/_staging/lock',{method:'POST',headers:{Origin:site}}),env);expect(logout.headers.get('set-cookie')).toContain('Max-Age=0')
 })
})
