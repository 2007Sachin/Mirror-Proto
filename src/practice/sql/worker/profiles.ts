import type { Database } from 'sql.js'

/** Which database a query runs against. Seeded from the existing seed strings, in whichever thread runs it. */
export type Profile = 'practice' | 'target' | 'join:sample' | 'join:check' | `case:${string}`

export async function openProfile(p: Profile, locate?: () => string): Promise<Database> {
  if (p === 'practice') return (await import('../db')).createPracticeDb()
  if (p === 'target') return (await import('../../../pages/target/sqlEngine')).createDatabase()
  if (p === 'join:sample' || p === 'join:check') {
    const [{ loadSql }, { sample, edge, seed }] = await Promise.all([
      import('../../../pages/target/sqlEngine'), import('../join/data'),
    ])
    const SQL = await loadSql(locate)
    const db = new SQL.Database()
    try {
      db.run(seed(p === 'join:sample' ? sample : edge))
      db.run('PRAGMA query_only = ON')
      return db
    } catch (err) { db.close(); throw err }
  }
  return (await import('../../case/data')).createCaseDb(p.slice(5))
}
