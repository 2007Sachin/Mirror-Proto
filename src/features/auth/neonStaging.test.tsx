// @vitest-environment jsdom
import { afterEach,describe,it,expect,vi } from 'vitest'
import { cleanup,render,screen,fireEvent,waitFor } from '@testing-library/react'

afterEach(()=>{cleanup();vi.unstubAllEnvs();vi.unstubAllGlobals();vi.resetModules()})
describe('Neon staging sign-in through the existing component',()=>{
 it('fails closed if required staging configuration is missing',async()=>{
  vi.stubEnv('VITE_MIRROR_AUTH_PROVIDER','neon-local-staging');vi.stubEnv('VITE_LOCAL_ATOMIC_PROOF','1');vi.stubEnv('VITE_API_BASE','/api');vi.stubEnv('VITE_NEON_AUTH_URL','')
  const fetcher=vi.fn();vi.stubGlobal('fetch',fetcher)
  const {authApi}=await import('../../lib/api');await expect(authApi.getSession()).rejects.toThrow('staging_auth_not_configured');expect(fetcher).not.toHaveBeenCalled()
 })
 it('uses the official SDK request contract, verified API session, expiry and sign-out without local token storage',async()=>{
  vi.stubEnv('VITE_MIRROR_AUTH_PROVIDER','neon-local-staging');vi.stubEnv('VITE_NEON_AUTH_URL','https://auth.example.invalid/neondb/auth');vi.stubEnv('VITE_API_BASE','/api');vi.stubEnv('VITE_LOCAL_ATOMIC_PROOF','1')
  let signed=false;const jwt='aaa.bbb.ccc';const calls:string[]=[]
  const mock=vi.fn(async(input:RequestInfo|URL,init?:RequestInit)=>{
   const url=String(input);calls.push(url)
   if(url.includes('/sign-in/email')) {signed=true;return Response.json({user:{id:'alice',email:'a@example.invalid'},token:'opaque'})}
   if(url.includes('/sign-out')) {signed=false;return Response.json({success:true})}
   if(url.includes('/get-session')) return signed ? new Response(JSON.stringify({session:{id:'session',userId:'alice',token:'opaque',expiresAt:new Date(Date.now()+3600000).toISOString()},user:{id:'alice',email:'a@example.invalid',emailVerified:true,createdAt:new Date().toISOString(),updatedAt:new Date().toISOString()}}),{status:200,headers:{'Content-Type':'application/json','set-auth-jwt':jwt}}) : Response.json(null)
   if(url==='/api/staging/session') {expect(new Headers(init?.headers).get('authorization')).toBe(`Bearer ${jwt}`);return Response.json({user:{id:'alice',email:'a@example.invalid'},providers:{google:false}})}
   return Response.json({error:'unexpected'}, {status:500})
  })
  vi.stubGlobal('fetch',mock);localStorage.clear();sessionStorage.clear()
  const {default:SignIn}=await import('./SignIn');const {authApi}=await import('../../lib/api')
  const done=vi.fn();render(<SignIn onAuthenticated={done}/>)
  fireEvent.change(screen.getByLabelText('Email'),{target:{value:'a@example.invalid'}});fireEvent.change(screen.getByLabelText('Password'),{target:{value:'synthetic-password'}});fireEvent.click(screen.getByRole('button',{name:'Sign in'}))
  await waitFor(()=>expect(done).toHaveBeenCalledTimes(1),{timeout:5000})
  expect((await authApi.getSession()).session).toEqual({user:{id:'alice',email:'a@example.invalid'},providers:{google:false}})
  expect(JSON.stringify(localStorage)).not.toContain(jwt);expect(JSON.stringify(sessionStorage)).not.toContain(jwt)
  await authApi.signOut();expect((await authApi.getSession()).session).toBeNull()
  expect(calls.some(x=>x.includes('/sign-in/email'))).toBe(true);expect(calls.some(x=>x.includes('/get-session'))).toBe(true);expect(calls.some(x=>x.includes('/sign-out'))).toBe(true)
 })
})
