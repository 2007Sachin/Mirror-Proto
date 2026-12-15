// Explicit local-only adapter. The official SDK holds the session in its own cookie/in-memory mechanisms.
// No token is persisted by this module.
import { createAuthClient } from '@neondatabase/auth'
import { SupabaseAuthAdapter } from '@neondatabase/auth/vanilla/adapters'
let client: ReturnType<typeof makeClient> | null = null
function makeClient(url:string) { return createAuthClient(url,{adapter:SupabaseAuthAdapter({fetchOptions:{credentials:'include'}})}) }
export function validStagingLocation(mode:string|undefined, expected:string|undefined, location:{hostname:string;protocol:string;origin:string}):boolean {
  const local=mode==='neon-local-staging' && ['localhost','127.0.0.1','[::1]'].includes(location.hostname)
  const hosted=mode==='neon-hosted-staging' && location.protocol==='https:' && expected===location.origin
  return local || hosted
}
function authClient() {
  if (client) return client
  const base=import.meta.env.VITE_NEON_AUTH_URL as string | undefined
  let url:URL
  try { url=new URL(base ?? '') } catch { throw Error('staging_auth_not_configured') }
  if (url.protocol!=='https:' || url.username || url.password || url.search || url.hash || !validStagingLocation(import.meta.env.VITE_MIRROR_AUTH_PROVIDER,import.meta.env.VITE_STAGING_ORIGIN,window.location)) throw Error('staging_auth_not_configured')
  client=makeClient(url.href.replace(/\/$/,'')); return client
}
export async function neonToken():Promise<string|null> {
  const result=await authClient().getSession({forceFetch:true})
  const token=result.data?.session?.access_token
  if(result.error || !token) return null
  if(token.length>16384 || !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token)) throw Error('staging_auth_invalid_token')
  return token
}
export async function neonLogin(email:string,password:string) { const {error}=await authClient().signInWithPassword({email,password});if(error) throw Error('staging_login_failed') }
export async function neonLogout() { const {error}=await authClient().signOut();if(error) throw Error('staging_logout_failed') }
export async function neonRequestPasswordReset(email:string) {
  const redirectTo = new URL('/reset-password', window.location.origin).href
  const {error}=await authClient().resetPasswordForEmail(email,{redirectTo})
  if(error) throw Error('staging_password_reset_unavailable')
}
export async function neonSetPassword(token:string,password:string) {
  if(!token || token.length>4096 || /[\s\u0000-\u001f]/.test(token)) throw Error('staging_password_reset_invalid')
  const {error}=await authClient().getBetterAuthInstance().resetPassword({token,newPassword:password})
  if(error) {
    const status = Number(error.status)
    throw Error(status===400 || status===401 || status===404 ? 'staging_password_reset_invalid' : 'staging_password_reset_unavailable')
  }
}
