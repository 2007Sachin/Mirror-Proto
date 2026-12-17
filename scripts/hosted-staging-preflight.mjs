#!/usr/bin/env node
/** Offline-only check of the opt-in staging config and supplied environment names.
 * Secret values are only checked for shape/presence and are never printed.
 */
import { readFile } from 'node:fs/promises'

const REQUIRED_VARS = ['STAGING_ORIGIN', 'NEON_AUTH_BASE_URL', 'NEON_AUTH_JWKS_URL']
const COMMON_SECRETS = ['STAGING_DATABASE_URL', 'GUARD_SECRET']
const REQUIRED_BINDINGS = ['ASSETS', 'BETA_GUARD']
const fail = (errors) => ({ ok: false, errors })

export function validateHostedStaging(config, env) {
  const errors = []
  const asset = config?.assets
  if (gateModeExpected(config) === 'code' ? config?.workers_dev !== true : config?.workers_dev !== false) errors.push(gateModeExpected(config) === 'code' ? 'card-free workers_dev must be true for the single workers.dev hostname' : 'workers_dev must be false')
  if (config?.preview_urls !== false) errors.push('preview_urls must be false')
  if (config?.routes?.length || config?.route || config?.zone_id) errors.push('routes and zone bindings must be absent')
  if (config?.vars?.MIRROR_HOSTED_STAGING !== undefined) errors.push('checked-in hosted staging must remain disabled; omit MIRROR_HOSTED_STAGING so deploys do not overwrite the dashboard opt-in')
  if (config?.keep_vars !== true) errors.push('card-free deploys must preserve dashboard variables (keep_vars)')
  if (config?.vars?.MIRROR_VOICE !== 'disabled') errors.push('voice must remain disabled')
  if (config?.vars?.STAGING_GATE_MODE !== 'code') errors.push('card-free staging gate mode must be code')
  if (asset?.run_worker_first !== true) errors.push('assets.run_worker_first must be true')
  if (!asset?.directory || !asset?.binding) errors.push('assets directory and binding are required')
  const workerBindings = new Set((config?.durable_objects?.bindings ?? []).map((item) => item.name))
  for (const binding of REQUIRED_BINDINGS) {
    if (binding === 'ASSETS' && asset?.binding === binding) continue
    if (!workerBindings.has(binding)) errors.push(`required binding missing: ${binding}`)
  }
  const gateMode = config?.vars?.STAGING_GATE_MODE
  const modeSettings = gateMode === 'code' ? [] : ['ACCESS_TEAM_ORIGIN', 'ACCESS_AUD']
  const modeSecrets = gateMode === 'code' ? ['STAGING_ACCESS_CODE', 'STAGING_COOKIE_SECRET'] : ['ACCESS_ALLOWED_EMAILS']
  const requiredVars = [...REQUIRED_VARS, ...modeSettings]
  const requiredSecrets = [...COMMON_SECRETS, ...modeSecrets]
  const values = Object.fromEntries([...requiredVars, ...requiredSecrets].map((key) => [key, env[key]]))
  for (const key of requiredVars) if (typeof values[key] !== 'string' || !values[key].trim()) errors.push(`required setting missing: ${key}`)
  for (const key of requiredSecrets) if (typeof values[key] !== 'string' || !values[key].trim()) errors.push(`required secret missing: ${key}`)
  if (values.GUARD_SECRET && new TextEncoder().encode(values.GUARD_SECRET).length < 32) errors.push('GUARD_SECRET must be at least 32 bytes')
  for (const key of ['STAGING_ACCESS_CODE', 'STAGING_COOKIE_SECRET']) if (values[key] && !/^[A-Za-z0-9_-]{43,}$/.test(values[key])) errors.push(`${key} must be at least 43 base64url characters from a secure random generator`)
  if (values.ACCESS_AUD && !/^[a-f0-9]{64}$/.test(values.ACCESS_AUD)) errors.push('ACCESS_AUD must be 64 lowercase hexadecimal characters')

  const httpsOrigin = (value, label) => {
    try {
      const url = new URL(value)
      if (url.protocol !== 'https:' || url.origin !== value || url.username || url.password || ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) throw Error()
      return url
    } catch {
      errors.push(`${label} must be one exact HTTPS origin`)
      return null
    }
  }
  const site = values.STAGING_ORIGIN ? httpsOrigin(values.STAGING_ORIGIN, 'STAGING_ORIGIN') : null
  const team = values.ACCESS_TEAM_ORIGIN ? httpsOrigin(values.ACCESS_TEAM_ORIGIN, 'ACCESS_TEAM_ORIGIN') : null
  if (team && !/^[a-z0-9-]+\.cloudflareaccess\.com$/.test(team.hostname)) errors.push('ACCESS_TEAM_ORIGIN must use the Cloudflare Access team hostname')
  const base = values.NEON_AUTH_BASE_URL ? httpsOrigin(values.NEON_AUTH_BASE_URL.replace(/\/$/, ''), 'NEON_AUTH_BASE_URL') : null
  if (values.NEON_AUTH_JWKS_URL) {
    try {
      const jwks = new URL(values.NEON_AUTH_JWKS_URL)
      if (!base || jwks.protocol !== 'https:' || jwks.origin !== base.origin || jwks.username || jwks.password || jwks.search || jwks.hash) throw Error()
    } catch {
      errors.push('NEON_AUTH_JWKS_URL must be HTTPS on the Neon Auth base origin without query or fragment')
    }
  }
  if (values.STAGING_DATABASE_URL) {
    try {
      const db = new URL(values.STAGING_DATABASE_URL)
      if (!['postgres:', 'postgresql:'].includes(db.protocol) || !db.username || !db.password || !db.hostname || !db.pathname.slice(1) || db.searchParams.get('sslmode') !== 'require') throw Error()
    } catch {
      errors.push('STAGING_DATABASE_URL must be a TLS-required PostgreSQL URL with database and credentials')
    }
  }
  if (values.ACCESS_ALLOWED_EMAILS) {
    const emails = values.ACCESS_ALLOWED_EMAILS.split(',').map((email) => email.trim()).filter(Boolean)
    if (!emails.length || emails.length > 50 || emails.some((email) => !/^[^\s@,]+@[^\s@,]+\.[^\s@,@]+$/.test(email))) errors.push('ACCESS_ALLOWED_EMAILS must be a comma-separated list of up to 50 email addresses')
  }
  if (site && config?.name !== (gateMode === 'code' ? 'mirror-cardfree-staging' : 'mirror-private-staging')) errors.push('unexpected Worker name')
  return errors.length ? fail(errors) : { ok: true, hostname: site.hostname, accessTeam: team?.hostname, checkedSettings: requiredVars.length + requiredSecrets.length, checkedBindings: REQUIRED_BINDINGS.length }
}

function gateModeExpected(config) { return config?.vars?.STAGING_GATE_MODE }

async function main() {
  const configPath = process.argv[2] ?? 'wrangler.cardfree-staging.jsonc'
  let config
  try {
    // This config deliberately uses JSONC comments; strip full-line comments for this simple checked-in file.
    config = JSON.parse((await readFile(configPath, 'utf8')).replace(/^\s*\/\/.*$/gm, ''))
  } catch {
    console.error('Preflight failed: unable to read/parse hosted staging config')
    process.exitCode = 1
    return
  }
  const result = validateHostedStaging(config, process.env)
  if (!result.ok) {
    console.error(`Offline card-free staging preflight failed (${result.errors.length} checks):`)
    for (const error of result.errors) console.error(`- ${error}`)
    process.exitCode = 1
    return
  }
  console.log(`Offline card-free preflight passed for ${result.hostname}; ${result.checkedSettings} setting names and ${result.checkedBindings} bindings checked. Secret values were not printed.`)
}

if (process.argv[1] && new URL(import.meta.url).pathname === process.argv[1]) await main()
