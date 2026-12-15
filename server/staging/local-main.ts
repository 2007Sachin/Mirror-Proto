/** Explicit local operator entry. Never selected by the default server or Worker. */
import { serve } from '@hono/node-server'
import { createNeonStagingApp } from './bootstrap.js'

function required(name:string):string { const value=process.env[name]?.trim(); if (!value) throw Error(`missing_${name}`); return value }
if (process.env.MIRROR_LOCAL_STAGING !== '1') throw Error('local_staging_not_enabled')
const port=Number(process.env.MIRROR_LOCAL_STAGING_PORT ?? '8795')
if (!Number.isInteger(port) || port < 1024 || port > 65535) throw Error('invalid_local_staging_port')
const app=createNeonStagingApp({mode:'neon-local-staging',voice:'disabled',siteOrigin:required('MIRROR_LOCAL_SITE_ORIGIN'),databaseUrl:required('MIRROR_STAGING_DATABASE_URL'),authBaseUrl:required('MIRROR_STAGING_AUTH_BASE_URL'),jwksUrl:required('MIRROR_STAGING_JWKS_URL')})
serve({fetch:app.fetch,hostname:'127.0.0.1',port})
console.log(`Local staging API listening on 127.0.0.1:${port}`)
