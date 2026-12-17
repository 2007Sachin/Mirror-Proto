// Explicitly injected local experiment, not registered by any server or Worker runtime.
import { FALLBACK_QUESTIONS } from '../../server/domain/questions.js'
import { bridge, greet, warmUp, PRACTICE_QUESTIONS } from '../../server/domain/frame.js'
import { AppError } from '../../server/middleware/errors.js'
import type { AppDeps } from '../../server/app.js'
import type { Sql } from './repository.js'
export function atomicRoutes(db: Sql, issuer: string): NonNullable<AppDeps['atomicInterview']> {
  async function user(subject:string) { const r=await db.query<{user_id:string}>('select user_id from portable_identities where issuer=$1 and subject=$2',[issuer,subject]); if(!r.rows[0]) throw new AppError(401,'unauthenticated'); return r.rows[0].user_id }
  function key(k:string|undefined) { if(!k || !/^[A-Za-z0-9_-]{16,128}$/.test(k)) throw new AppError(400,'idempotency_key_required'); return k }
  async function run(sql:string, values:unknown[]) { try { const r=await db.query<{result:unknown}>(sql,values); return r.rows[0].result } catch(e) { const m=e instanceof Error ? e.message : ''; if(m.includes('idempotency_conflict')||m.includes('stale_turn')) throw new AppError(409,m.includes('stale_turn')?'stale_turn':'idempotency_conflict'); if(m.includes('target_not_found')) throw new AppError(404,'target_not_found'); if(m.includes('interview_not_found')) throw new AppError(404,'interview_not_found'); throw new AppError(503,'atomic_write_unavailable') } }
  return {
    async create(subject,k,body) {
      if((body.kind && !(body.firstRep && body.kind==='practice')) || body.questions || body.questionCount || body.timeCapMinutes) throw new AppError(400,'unsupported_local_atomic_request')
      const uid=await user(subject), requestKey=key(k), main=body.openingQuestion ?? FALLBACK_QUESTIONS[0], warm=body.warmUp===true
      const q=body.firstRep ? main : greet(body.role,warm ? warmUp(body.role) : main)
      const questions=warm ? [q,bridge(main,1,PRACTICE_QUESTIONS)] : [q]
      const payload={role:body.role,industry:body.industry ?? null,openingQuestion:body.openingQuestion ?? null,warmUp:warm,targetId:body.targetId ?? null,...(body.firstRep ? {firstRep:true} : {})}
      return run('select portable_route_create($1::uuid,$2,$3,$4,$5::jsonb,$6::jsonb,$7,$8::uuid,$9::jsonb) result',[uid,subject,requestKey,body.role,JSON.stringify(payload),JSON.stringify(questions),body.firstRep ? 1 : warm ? PRACTICE_QUESTIONS : null,body.targetId ?? null,JSON.stringify(FALLBACK_QUESTIONS)])
    },
    async turn(subject,id,k,body) {
      if((body.questionIndex<0 || body.questionIndex>4) || body.transcriptSource!=='text' || !body.answer.trim()) throw new AppError(400,'unsupported_local_atomic_request')
      const uid=await user(subject), requestKey=key(k), index=body.questionIndex+1, base=FALLBACK_QUESTIONS[Math.min(index,FALLBACK_QUESTIONS.length-1)], next4=bridge(base,index,4), next5=bridge(base,index,5)
      return run('select portable_route_turn($1::uuid,$2,$3::uuid,$4,$5,$6,$7) result',[uid,requestKey,id,body.questionIndex,body.answer.trim(),next4,next5])
    },
  }
}
