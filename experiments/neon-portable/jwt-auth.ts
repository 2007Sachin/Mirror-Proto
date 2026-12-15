import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose'
import type { AuthProvider } from '../../server/auth/types.js'

/** A server-configured JWKS only. Never use token-provided jku/x5u or a client URL. */
export function configuredNeonJwks(authBaseUrl: string, jwksUrl: string) {
  const base = new URL(authBaseUrl), jwks = new URL(jwksUrl)
  if (base.protocol !== 'https:' || base.username || base.password || base.search || base.hash || jwks.protocol !== 'https:' || jwks.username || jwks.password || jwks.search || jwks.hash || jwks.origin !== base.origin) throw Error('invalid_neon_auth_configuration')
  return {issuer:base.origin, keys:createRemoteJWKSet(jwks)}
}
/** Tests may inject an offline local key set; production callers must use configuredNeonJwks. */
export function neonJwtAuth(config: {issuer:string; keys:JWTVerifyGetKey}): AuthProvider {
  const origin = new URL(config.issuer)
  if (origin.protocol !== 'https:' || origin.origin !== config.issuer) throw Error('invalid_neon_issuer')
  return {
    async fromContext(c) {
      const header=c.req.header('authorization')
      if (!header || header.length > 16384 || !/^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/i.test(header)) return null
      try {
        const {payload}=await jwtVerify(header.slice(7),config.keys,{algorithms:['EdDSA'],issuer:config.issuer,audience:config.issuer,requiredClaims:['sub','iat','exp'],maxTokenAge:'15m'})
        if (typeof payload.sub !== 'string' || !payload.sub.trim() || payload.sub.length > 256 || payload.banned === true) return null
        return {id:payload.sub,email:typeof payload.email === 'string' ? payload.email : null,accessToken:null}
      } catch { return null }
    },
    async fromUpgrade() { return null },
  }
}
