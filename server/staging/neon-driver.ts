import { neon } from '@neondatabase/serverless'
import type { Sql } from '../../experiments/neon-portable/repository.js'

/** Each query is a single transaction with identity context local to that transaction. */
export function createNeonDriver(databaseUrl: string) {
  let u: URL
  try { u = new URL(databaseUrl) } catch { throw Error('invalid_staging_database_configuration') }
  if (!['postgres:', 'postgresql:'].includes(u.protocol) || !u.hostname || !u.username || !u.password || !u.pathname.slice(1) || u.searchParams.get('sslmode') !== 'require') throw Error('invalid_staging_database_configuration')
  const sql = neon(databaseUrl)
  return {
    forIdentity(issuer:string, subject:string):Sql {
      if (!issuer || !subject || issuer.length > 512 || subject.length > 256) throw Error('invalid_staging_identity')
      return { async query<T>(query:string,params:unknown[] = []) {
        try {
          const result=await sql.transaction([
            sql.query("select set_config('search_path','mirror_staging,pg_catalog',true), set_config('mirror.issuer',$1,true), set_config('mirror.subject',$2,true)",[issuer,subject]),
            sql.query(query,params),
          ])
          return {rows:result[1] as T[]}
        } catch (e) {
          const message=e instanceof Error ? e.message : ''
          const known=['idempotency_conflict','stale_turn','target_not_found','interview_not_found','request_incomplete','identity_unavailable']
          throw Error(known.find(code=>message.includes(code)) ?? 'staging_database_unavailable')
        }
      } }
    },
  }
}
