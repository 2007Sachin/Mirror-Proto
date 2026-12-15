/** Opt-in browser seam; the SDK instance is injected, never initialized by default. */
type SessionClient = { getSession(): Promise<{data?: {session?: {token?: unknown} | null} | null; error?: unknown}> }
export function neonBearerFetch(client:SessionClient, origin:string, transport:typeof fetch = fetch) {
  const trusted = new URL(origin)
  if (trusted.origin !== origin || !['https:','http:'].includes(trusted.protocol)) throw Error('invalid_origin')
  return async (path:string, init:RequestInit = {}) => {
    const url = new URL(path,origin)
    if (url.origin !== origin || !url.pathname.startsWith('/api/')) throw Error('invalid_api_destination')
    const result = await client.getSession()
    const token = result.data?.session?.token
    if (result.error || typeof token !== 'string' || token.length > 16384 || !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token)) throw Error('session_unavailable')
    const headers=new Headers(init.headers); headers.set('Authorization',`Bearer ${token}`)
    // Bearer token must not follow redirects to another host.
    return transport(url, {...init,headers,redirect:'error'})
  }
}
