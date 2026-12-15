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
 it('requests a setup link and consumes a one-time reset token without retaining it or exposing SDK errors',async()=>{
  vi.stubEnv('VITE_MIRROR_AUTH_PROVIDER','neon-local-staging');vi.stubEnv('VITE_NEON_AUTH_URL','https://auth.example.invalid/neondb/auth');vi.stubEnv('VITE_API_BASE','/api');vi.stubEnv('VITE_LOCAL_ATOMIC_PROOF','1')
  const resetToken='synthetic-reset-token-abcdef';const calls:Array<{url:string;body:any}> = []
  const mock=vi.fn(async(input:RequestInfo|URL,init?:RequestInit)=>{
   const url=String(input);let body:any={};try{body=JSON.parse(String(init?.body??'{}'))}catch{};calls.push({url,body})
   if(url.includes('/request-password-reset')) return Response.json({status:true})
   if(url.includes('/reset-password')) return Response.json({status:true})
   return Response.json({error:'unexpected'}, {status:500})
  })
  vi.stubGlobal('fetch',mock);history.replaceState({},'',`/reset-password?token=${resetToken}`);localStorage.clear();sessionStorage.clear()
  const {default:SignIn}=await import('./SignIn')
  const done=vi.fn();const {unmount}=render(<SignIn mode="recover" onAuthenticated={done}/>);
  fireEvent.change(screen.getByLabelText('Email'),{target:{value:'invited@example.invalid'}});fireEvent.click(screen.getByRole('button',{name:'Send setup link'}))
  expect(await screen.findByRole('heading',{name:'Check your email'})).toBeTruthy()
  expect(calls.some(c=>c.url.includes('/request-password-reset')&&c.body.email==='invited@example.invalid'&&c.body.redirectTo===`${window.location.origin}/reset-password`),JSON.stringify(calls)).toBe(true)
  unmount();render(<SignIn mode="reset" onAuthenticated={done}/>);
  expect(window.location.search).toBe('');expect(screen.queryByRole('alert')).toBeNull();fireEvent.change(screen.getByLabelText('Password'),{target:{value:'synthetic-new-password'}});fireEvent.click(screen.getByRole('button',{name:'Save password'}))
  expect(await screen.findByRole('heading',{name:'Password saved'})).toBeTruthy()
  expect(calls.some(c=>c.url.includes('/reset-password')&&c.body.token===resetToken&&c.body.newPassword==='synthetic-new-password')).toBe(true)
  expect(document.body.textContent).not.toContain(resetToken);expect(document.documentElement.innerHTML).not.toContain(resetToken)
  expect(JSON.stringify(localStorage)).not.toContain(resetToken);expect(JSON.stringify(sessionStorage)).not.toContain(resetToken)
  expect(done).not.toHaveBeenCalled()
 })
 it('clears and rejects an invalid reset callback without sending a token',async()=>{
  vi.stubEnv('VITE_MIRROR_AUTH_PROVIDER','neon-local-staging');vi.stubEnv('VITE_NEON_AUTH_URL','https://auth.example.invalid/neondb/auth');vi.stubEnv('VITE_API_BASE','/api');vi.stubEnv('VITE_LOCAL_ATOMIC_PROOF','1')
  const fetcher=vi.fn();vi.stubGlobal('fetch',fetcher);const invalid='synthetic-invalid-link-token';history.replaceState({},'',`/reset-password?error=INVALID_TOKEN&token=${invalid}`)
  const {default:SignIn}=await import('./SignIn');render(<SignIn mode="reset" onAuthenticated={()=>undefined}/>);
  expect((await screen.findByRole('alert')).textContent).toMatch(/invalid or expired/i)
  expect(window.location.search).toBe('');expect((screen.getByRole('button',{name:'Save password'}) as HTMLButtonElement).disabled).toBe(true);expect(fetcher).not.toHaveBeenCalled()
  expect(document.body.textContent).not.toContain(invalid);expect(JSON.stringify(localStorage)).not.toContain(invalid)
 })
})
