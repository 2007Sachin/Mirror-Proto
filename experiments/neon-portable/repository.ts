// Local proof only: auth must verify issuer+subject before constructing this identity.
export type VerifiedIdentity = { issuer: string; subject: string }
type Result<T> = { rows: T[] }
export interface Sql { query<T>(statement: string, params?: unknown[]): Promise<Result<T>> }
export function portableInterviews(db: Sql, identity: VerifiedIdentity) {
  async function userId() {
    const { rows } = await db.query<{user_id: string}>('select user_id from portable_identities where issuer=$1 and subject=$2', [identity.issuer, identity.subject])
    if (!rows[0]) throw new Error('identity_not_found')
    return rows[0].user_id
  }
  return {
    async create(key: string, role: string, question: string) {
      const user = await userId()
      const { rows } = await db.query<{result: unknown}>('select portable_create_interview($1::uuid,$2,$3,$4) as result', [user,key,role,question])
      return rows[0].result
    },
    async load(id: string) {
      const user = await userId()
      const { rows } = await db.query('select id, role, opening_question, status, created_at from portable_interviews where id=$1::uuid and user_id=$2::uuid', [id,user])
      return rows[0] ?? null
    },
  }
}
