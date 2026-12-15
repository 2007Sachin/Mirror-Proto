import { describe,it,expect,vi } from 'vitest'
import { generateKeyPair, exportJWK, createLocalJWKSet, SignJWT } from 'jose'
import { Hono } from 'hono'
import { neonJwtAuth, configuredNeonJwks } from '../../experiments/neon-portable/jwt-auth.js'
import { neonBearerFetch } from '../../experiments/neon-portable/browser-token.js'

describe('Neon JWT boundary with offline keys',()=>{
  it('verifies signed claims and rejects invalid issuer, audience, time, signature and subject',async()=>{
    const {publicKey,privateKey}=await generateKeyPair('EdDSA',{extractable:true})
    const key={...await exportJWK(publicKey),kid:'one',alg:'EdDSA'}
    const issuer='https://auth.example.invalid', keys=createLocalJWKSet({keys:[key]})
    const auth=neonJwtAuth({issuer,keys}); const app=new Hono()
    app.get('/',async c=>{const u=await auth.fromContext(c);return u?c.json({id:u.id}):c.json({error:'unauthorized'},401)})
    const token=(opts:{iss?:string;aud?:string;exp?:string;sub?:string;kid?:string;missingExp?:boolean}={})=>{
      let j=new SignJWT({}).setProtectedHeader({alg:'EdDSA',kid:opts.kid??'one'}).setIssuer(opts.iss??issuer).setAudience(opts.aud??issuer).setIssuedAt().setSubject(opts.sub??'alice')
      if(!opts.missingExp) j=j.setExpirationTime(opts.exp??'10m')
      return j.sign(privateKey)
    }
    const request=async(t:string)=>app.request('/',{headers:{authorization:`Bearer ${t}`}})
    expect(await (await request(await token())).json()).toEqual({id:'alice'})
    for (const t of [await token({iss:'https://wrong.invalid'}),await token({aud:'https://wrong.invalid'}),await token({exp:'-1s'}),await token({sub:''}),await token({kid:'unknown'}),await token({missingExp:true}), 'a.b.c']) expect((await request(t)).status).toBe(401)
    expect((await app.request('/')).status).toBe(401)
    expect(()=>configuredNeonJwks('https://auth.example.invalid/path','https://other.invalid/jwks')).toThrow('invalid_neon_auth_configuration')
  })
  it('forwards only SDK JWTs to same-origin API requests and refuses redirects',async()=>{
    const transport=vi.fn(async()=>new Response('ok')) as unknown as typeof fetch
    const client={getSession:async()=>({data:{session:{token:'aaa.bbb.ccc'}}})}
    const send=neonBearerFetch(client,'https://app.example.invalid',transport)
    await send('/api/interviews'); const [url,init]=vi.mocked(transport).mock.calls[0]
    expect(String(url)).toBe('https://app.example.invalid/api/interviews');expect(new Headers(init?.headers).get('authorization')).toBe('Bearer aaa.bbb.ccc');expect(init?.redirect).toBe('error')
    await expect(send('https://evil.invalid/api/interviews')).rejects.toThrow('invalid_api_destination')
    await expect(neonBearerFetch({getSession:async()=>({data:{session:{token:'opaque'}}})},'https://app.example.invalid',transport)('/api/interviews')).rejects.toThrow('session_unavailable')
  })
})
