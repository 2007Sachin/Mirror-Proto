import { readFile } from 'node:fs/promises'
import { describe, expect, it } from 'vitest'
import { validateHostedStaging } from '../../scripts/hosted-staging-preflight.mjs'

const config = JSON.parse((await readFile(new URL('../../wrangler.cardfree-staging.jsonc', import.meta.url), 'utf8')).replace(/^\s*\/\/.*$/gm, ''))
const synthetic = {
  STAGING_ORIGIN: 'https://mirror-staging.example.workers.dev',
  NEON_AUTH_BASE_URL: 'https://auth.example.neon.tech',
  NEON_AUTH_JWKS_URL: 'https://auth.example.neon.tech/.well-known/jwks.json',
  STAGING_DATABASE_URL: 'postgresql://synthetic:offline-only@db.example.neon.tech/mirror?sslmode=require',
  GUARD_SECRET: 'synthetic-only-secret-value-'.padEnd(32, 'x'),
  STAGING_ACCESS_CODE: 'A'.repeat(43),
  STAGING_COOKIE_SECRET: 'B'.repeat(43),
}
const errors = (result: ReturnType<typeof validateHostedStaging>) => {
  if (result.ok) throw new Error('expected preflight failure')
  return result.errors
}

describe('offline hosted staging preflight', () => {
  it('accepts a complete synthetic config without returning secret values', () => {
    const result = validateHostedStaging(config, synthetic)
    expect(result).toMatchObject({ ok: true, hostname: 'mirror-staging.example.workers.dev', checkedSettings: 7, checkedBindings: 2 })
    expect(JSON.stringify(result)).not.toContain('offline-only')
    expect(JSON.stringify(result)).not.toContain(synthetic.GUARD_SECRET)
  })

  it('lists missing settings and secret names only', () => {
    const result = validateHostedStaging(config, {})
    expect(result.ok).toBe(false)
    expect(errors(result)).toContain('required setting missing: STAGING_ORIGIN')
    expect(errors(result)).toContain('required secret missing: STAGING_DATABASE_URL')
    expect(JSON.stringify(result)).not.toContain('synthetic')
  })

  it('rejects a workers.dev route, preview aliases, or an enabled checked-in gate', () => {
    const result = validateHostedStaging({ ...config, workers_dev: false, preview_urls: true, routes: ['*.example.test/*'], vars: { ...config.vars, MIRROR_HOSTED_STAGING: '1' } }, synthetic)
    expect(result.ok).toBe(false)
    expect(errors(result)).toEqual(expect.arrayContaining(['card-free workers_dev must be true for the single workers.dev hostname', 'preview_urls must be false', 'routes and zone bindings must be absent', expect.stringContaining('checked-in hosted staging must remain disabled')]))
  })

  it('keeps live staging settings on deploy while leaving new Workers disabled by default', () => {
    expect(config.keep_vars).toBe(true)
    expect(config.vars).not.toHaveProperty('MIRROR_HOSTED_STAGING')
    expect(errors(validateHostedStaging({ ...config, keep_vars: false }, synthetic))).toContain('card-free deploys must preserve dashboard variables (keep_vars)')
    expect(errors(validateHostedStaging({ ...config, vars: { ...config.vars, MIRROR_HOSTED_STAGING: '0' } }, synthetic))).toContainEqual(expect.stringContaining('omit MIRROR_HOSTED_STAGING'))
  })

  it('rejects non-TLS database settings and auth/JWKS origin mismatch', () => {
    const result = validateHostedStaging(config, { ...synthetic, STAGING_DATABASE_URL: 'postgres://synthetic:offline-only@db.example.neon.tech/mirror', NEON_AUTH_JWKS_URL: 'https://other.example.test/jwks' })
    expect(result.ok).toBe(false)
    expect(errors(result)).toContain('STAGING_DATABASE_URL must be a TLS-required PostgreSQL URL with database and credentials')
    expect(errors(result)).toContain('NEON_AUTH_JWKS_URL must be HTTPS on the Neon Auth base origin without query or fragment')
  })

  it('requires generated high-entropy code and cookie secrets for the card-free mode', () => {
    const result = validateHostedStaging(config, { ...synthetic, STAGING_ACCESS_CODE: 'a-short-human-password', STAGING_COOKIE_SECRET: 'also-short' })
    expect(result.ok).toBe(false)
    expect(errors(result)).toContain('STAGING_ACCESS_CODE must be at least 43 base64url characters from a secure random generator')
    expect(errors(result)).toContain('STAGING_COOKIE_SECRET must be at least 43 base64url characters from a secure random generator')
  })
})
