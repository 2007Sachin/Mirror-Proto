import type { Sql } from '../../experiments/neon-portable/repository.js'
import type { PracticeAttemptInput } from '../repo/types.js'
import { AppError } from '../middleware/errors.js'
export function atomicAttempt(db:Sql,issuer:string) {
 return async (subject:string,key:string|undefined,input:PracticeAttemptInput) => {
  if(!key || !/^[A-Za-z0-9_-]{16,128}$/.test(key)) throw new AppError(400,'idempotency_key_required')
  const user=await db.query<{user_id:string}>('select user_id from portable_identities where issuer=$1 and subject=$2',[issuer,subject])
  if(!user.rows[0]) throw new AppError(401,'unauthenticated')
  try {const r=await db.query<{result:{id:string}}>('select portable_route_attempt($1::uuid,$2,$3::jsonb) result',[user.rows[0].user_id,key,JSON.stringify(input)]);return r.rows[0].result}
  catch(e) {if(e instanceof Error && e.message.includes('idempotency_conflict')) throw new AppError(409,'idempotency_conflict');throw new AppError(503,'atomic_write_unavailable')}
 }
}
