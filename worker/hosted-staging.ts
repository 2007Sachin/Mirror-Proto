// Separate, explicitly opt-in staging entry. No routes are configured in its Wrangler file.
import { createRemoteJWKSet,jwtVerify,type JWTVerifyGetKey } from 'jose'
import { createHostedApi } from '../server/staging/hosted-api.js'
import { enforceRate,type GuardNamespace } from './rate.js'
export { BetaGuard } from './guard.js'
interface Env { ASSETS?:{fetch(r:Request):Promise<Response>};BETA_GUARD?:GuardNamespace;GUARD_SECRET?:string;MIRROR_HOSTED_STAGING?:string;MIRROR_VOICE?:string;DEMO_MODE?:string;STAGING_ORIGIN?:string;STAGING_DATABASE_URL?:string;NEON_AUTH_BASE_URL?:string;NEON_AUTH_JWKS_URL?:string;STAGING_GATE_MODE?:string;STAGING_ACCESS_CODE?:string;STAGING_COOKIE_SECRET?:string;ACCESS_TEAM_ORIGIN?:string;ACCESS_AUD?:string;ACCESS_ALLOWED_EMAILS?:string }
const fail=(error:string,status:number)=>Response.json({error},{status,headers:{'Cache-Control':'no-store','Referrer-Policy':'no-referrer'}})
const COOKIE='mirror_stage_gate', encoder=new TextEncoder()
const toB64=(bytes:Uint8Array)=>btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')
const fromB64=(value:string)=>Uint8Array.from(atob(value.replace(/-/g,'+').replace(/_/g,'/').padEnd(Math.ceil(value.length/4)*4,'=')),c=>c.charCodeAt(0))
function constantEqual(a:Uint8Array,b:Uint8Array){let diff=a.length^b.length;for(let i=0;i<Math.max(a.length,b.length);i++)diff|=(a[i]??0)^(b[i]??0);return diff===0}
async function signCookie(secret:string,message:string){const key=await crypto.subtle.importKey('raw',encoder.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);return new Uint8Array(await crypto.subtle.sign('HMAC',key,encoder.encode(message)))}
const unlockHtml='<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Private staging</title><main><h1>Private staging</h1><p>Enter the staging access code to continue.</p><form method="post" action="/_staging/unlock"><label>Access code <input name="code" type="password" autocomplete="current-password" required></label><button type="submit">Continue</button></form></main></html>'
const resetUnlockHtml=unlockHtml.replace(' action="/_staging/unlock"','')
function unlockPage(status=200,selfPost=false){return new Response(selfPost?resetUnlockHtml:unlockHtml,{status,headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Referrer-Policy':'strict-origin','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'"}})}
const setCookie=(token:string,age=3600)=>`${COOKIE}=${token}; Path=/; Max-Age=${age}; Secure; HttpOnly; SameSite=Strict`
function origin(value:string|undefined):URL {const u=new URL(value ?? '');if(u.protocol!=='https:' || u.username || u.password || u.origin!==value || ['localhost','127.0.0.1','[::1]'].includes(u.hostname))throw Error('invalid');return u}
function configuration(e:Env) {
 if(e.MIRROR_HOSTED_STAGING!=='1' || e.MIRROR_VOICE!=='disabled' || (e.DEMO_MODE && e.DEMO_MODE!=='0') || !e.ASSETS || !e.BETA_GUARD || !e.GUARD_SECRET || new TextEncoder().encode(e.GUARD_SECRET).length<32)throw Error('invalid')
 const site=origin(e.STAGING_ORIGIN)
 const base=new URL(e.NEON_AUTH_BASE_URL ?? ''),jwks=new URL(e.NEON_AUTH_JWKS_URL ?? ''),db=new URL(e.STAGING_DATABASE_URL ?? '')
 if(base.protocol!=='https:' || base.username || base.password || base.search || base.hash || jwks.protocol!=='https:' || jwks.origin!==base.origin || jwks.username || jwks.password || jwks.search || jwks.hash || !['postgres:','postgresql:'].includes(db.protocol) || !db.username || !db.password || !db.hostname || !db.pathname.slice(1) || db.searchParams.get('sslmode')!=='require')throw Error('invalid')
 if(e.STAGING_GATE_MODE==='code') {
  if(!e.STAGING_ACCESS_CODE || !/^[A-Za-z0-9_-]{43,}$/.test(e.STAGING_ACCESS_CODE) || !e.STAGING_COOKIE_SECRET || !/^[A-Za-z0-9_-]{43,}$/.test(e.STAGING_COOKIE_SECRET))throw Error('invalid')
  return {mode:'code' as const,site:site.origin,accessCode:e.STAGING_ACCESS_CODE,cookieSecret:e.STAGING_COOKIE_SECRET,base:base.href.replace(/\/$/,''),jwks:jwks.href,db:e.STAGING_DATABASE_URL!}
 }
 if(e.STAGING_GATE_MODE!=='access' || !e.ACCESS_AUD || !/^[a-f0-9]{64}$/.test(e.ACCESS_AUD))throw Error('invalid')
 const team=origin(e.ACCESS_TEAM_ORIGIN)
 if(!/^[a-z0-9-]+\.cloudflareaccess\.com$/.test(team.hostname))throw Error('invalid')
 const emails=(e.ACCESS_ALLOWED_EMAILS ?? '').split(',').map(x=>x.trim().toLowerCase()).filter(Boolean)
 if(!emails.length || emails.length>50 || emails.some(x=>! /^[^\s@,]+@[^\s@,]+\.[^\s@,]+$/.test(x)))throw Error('invalid')
 return {mode:'access' as const,site:site.origin,team:team.origin,audience:e.ACCESS_AUD,emails,base:base.href.replace(/\/$/,''),jwks:jwks.href,db:e.STAGING_DATABASE_URL!}
}
async function validStageCookie(request:Request,secret:string){
 const raw=request.headers.get('Cookie')?.split(';').map(x=>x.trim()).find(x=>x.startsWith(`${COOKIE}=`))?.slice(COOKIE.length+1)
 if(!raw || raw.length>256)return false
 const [expires,nonce,signature,...rest]=raw.split('.');if(rest.length || !/^\d{10}$/.test(expires) || !/^[A-Za-z0-9_-]{24}$/.test(nonce))return false
 const now=Math.floor(Date.now()/1000),exp=Number(expires);if(!Number.isSafeInteger(exp)||exp<=now||exp>now+3601)return false
 try{return constantEqual(fromB64(signature),await signCookie(secret,`${expires}.${nonce}`))}catch{return false}
}
async function newStageCookie(secret:string){const expires=String(Math.floor(Date.now()/1000)+3600),nonce=toB64(crypto.getRandomValues(new Uint8Array(18)));return `${expires}.${nonce}.${toB64(await signCookie(secret,`${expires}.${nonce}`))}`}
function resetResumePath(url:URL):string|null {
 if(url.pathname!=='/reset-password')return null
 const token=url.searchParams.getAll('token'),error=url.searchParams.getAll('error')
 if(token.length===1 && error.length===0 && /^[A-Za-z0-9_-]{16,256}$/.test(token[0]))return `/reset-password?token=${encodeURIComponent(token[0])}`
 if(token.length===0 && error.length===1 && error[0]==='INVALID_TOKEN')return '/reset-password?error=INVALID_TOKEN'
 return '/reset-password'
}
async function unlockPost(request:Request,e:Env,accessCode:string,cookieSecret:string,resumePath='/',selfPost=false) {
 const rate=await enforceRate(request,e.BETA_GUARD,e.GUARD_SECRET,'auth');if(rate){const headers=new Headers(rate.headers);headers.set('Referrer-Policy','no-referrer');return new Response(rate.body,{status:rate.status,statusText:rate.statusText,headers})}
 try {
  if(!request.headers.get('content-type')?.toLowerCase().startsWith('application/x-www-form-urlencoded'))return unlockPage(400,selfPost)
  const form=await request.formData(),submitted=form.get('code')
  if(typeof submitted!=='string' || submitted.length>512)return unlockPage(400,selfPost)
  const expected=await crypto.subtle.digest('SHA-256',encoder.encode(accessCode)),actual=await crypto.subtle.digest('SHA-256',encoder.encode(submitted))
  if(!constantEqual(new Uint8Array(expected),new Uint8Array(actual)))return unlockPage(401,selfPost)
  return new Response(null,{status:303,headers:{Location:resumePath,'Set-Cookie':setCookie(await newStageCookie(cookieSecret)),'Cache-Control':'no-store','Referrer-Policy':'no-referrer'}})
 }catch{return fail('staging_unavailable',503)}
}
/** Override is only for hermetic tests; the exported Worker always uses the configured remote JWKS. */
export function makeHostedHandler(test?:{keys:JWTVerifyGetKey; api?:(r:Request)=>Promise<Response>}) {
 const keySets=new Map<string,ReturnType<typeof createRemoteJWKSet>>()
 return {async fetch(request:Request,e:Env):Promise<Response>{
  let c:ReturnType<typeof configuration>;try{c=configuration(e)}catch{return fail('staging_not_configured',503)}
  if(new URL(request.url).origin!==c.site)return fail('staging_wrong_origin',403)
  const p=new URL(request.url).pathname
  if(c.mode==='code') {
   if(p==='/reset-password' && request.method==='POST') {
    if(request.headers.get('Origin')!==c.site)return fail('bad_origin',403)
    return unlockPost(request,e,c.accessCode,c.cookieSecret,resetResumePath(new URL(request.url)) ?? '/reset-password',true)
   }
   if(p.startsWith('/_staging/')) {
    if(!['GET','HEAD','OPTIONS'].includes(request.method) && request.headers.get('Origin')!==c.site)return fail('bad_origin',403)
    if(p==='/_staging/unlock' && request.method==='GET')return unlockPage()
    if(p==='/_staging/unlock' && request.method==='POST')return unlockPost(request,e,c.accessCode,c.cookieSecret)
    if(p==='/_staging/lock' && request.method==='POST')return new Response(null,{status:303,headers:{Location:'/_staging/unlock','Set-Cookie':setCookie('',0),'Cache-Control':'no-store','Referrer-Policy':'no-referrer'}})
    return fail('not_found',404)
   }
   const apiPath=p==='/api'||p.startsWith('/api/')||p==='/auth'||p.startsWith('/auth/')||p==='/ws'||p.startsWith('/ws/')
   if(!await validStageCookie(request,c.cookieSecret)) {
    return apiPath?fail('staging_unlock_required',401):unlockPage(200,p==='/reset-password')
   }
   if(!['GET','HEAD','OPTIONS'].includes(request.method) && request.headers.get('Origin')!==c.site)return fail('bad_origin',403)
  } else {
   const assertion=request.headers.get('Cf-Access-Jwt-Assertion')
   if(!assertion || assertion.length>16384)return fail('access_required',401)
   try {
    let keys=test?.keys ?? keySets.get(c.team)
    if(!keys){const remote=createRemoteJWKSet(new URL(`${c.team}/cdn-cgi/access/certs`));keySets.clear();keySets.set(c.team,remote);keys=remote}
    const {payload}=await jwtVerify(assertion,keys,{algorithms:['RS256'],issuer:c.team,audience:c.audience,requiredClaims:['sub','exp']})
    if(typeof payload.sub!=='string' || !payload.sub || typeof payload.email!=='string' || !c.emails.includes(payload.email.toLowerCase()))return fail('access_required',401)
   }catch{return fail('access_required',401)}
   if(!['GET','HEAD','OPTIONS'].includes(request.method) && request.headers.get('Origin')!==c.site)return fail('bad_origin',403)
  }
  if(p==='/api' || p.startsWith('/api/') || p==='/auth' || p.startsWith('/auth/') || p==='/ws' || p.startsWith('/ws/')) {
   const rate=await enforceRate(request,e.BETA_GUARD,e.GUARD_SECRET);if(rate)return rate
   try{const res=test?.api ? await test.api(request) : await createHostedApi({siteOrigin:c.site,databaseUrl:c.db,authBaseUrl:c.base,jwksUrl:c.jwks}).fetch(request);const headers=new Headers(res.headers);headers.set('Cache-Control','private, no-store');headers.append('Vary','Cookie');return new Response(res.body,{status:res.status,statusText:res.statusText,headers})}catch{return fail('staging_unavailable',503)}
  }
  try { const res=await e.ASSETS!.fetch(request); const headers=new Headers(res.headers);headers.set('Cache-Control','private, no-store');headers.append('Vary','Cookie');headers.set('X-Content-Type-Options','nosniff');if(p==='/reset-password')headers.set('Referrer-Policy','no-referrer');return new Response(res.body,{status:res.status,statusText:res.statusText,headers}) }catch{return fail('staging_unavailable',503)}
 }}
}
export default makeHostedHandler()
