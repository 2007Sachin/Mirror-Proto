import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Database } from 'sql.js'
import { openProfile } from '../worker/profiles'
import { runWithLimit } from '../worker/exec'
const wasm = decodeURIComponent(new URL('../../../../node_modules/sql.js/dist/sql-wasm.wasm', import.meta.url).pathname).replace(/^\/(?=[A-Za-z]:)/, '')
const dbs = new Map<string, Database>()
beforeAll(async () => {
  for (const id of ['join:sample', 'join:check'] as const) dbs.set(id, await openProfile(id, () => wasm))
})
afterAll(() => { for (const db of dbs.values()) db.close() })
const runSql = (id: string, query: string) => runWithLimit(dbs.get(id)!, query, 50)
import { answer, example } from './data'
import { describeJoin } from './trace'

describe('payment-attempt JOIN lesson', () => {
  it('runs the sample exactly like the walkthrough', async () => {
    expect(await runSql('join:sample', example)).toMatchObject({
      columns: ['order_id', 'attempt_id'], total: 5, rows: [[101, 1], [101, 2], [101, 3], [102, 4], [103, null]],
    })
    const inner = example.replace('LEFT', 'INNER')
    expect(await runSql('join:sample', inner)).toMatchObject({ total: 4, rows: [[101, 1], [101, 2], [101, 3], [102, 4]] })
    expect(describeJoin(example)).toEqual({ join: 'LEFT', mode: null })
    expect(describeJoin(inner)).toEqual({ join: 'INNER', mode: null })
  })

  it('checks counts on a second dataset with repeated amounts and one zero', async () => {
    expect(await runSql('join:sample', answer)).toMatchObject({ total: 3, rows: [[101, 500, 3], [102, 300, 1], [103, 200, 0]] })
    expect(await runSql('join:check', answer)).toMatchObject({ total: 3, rows: [[211, 500, 2], [212, 500, 1], [213, 100, 0]] })
    expect(await runSql('join:sample', answer.replace('COUNT(p.attempt_id)', 'COUNT(*)'))).toMatchObject({ rows: [[101, 500, 3], [102, 300, 1], [103, 200, 1]] })
    expect(describeJoin(answer)).toEqual({ join: 'LEFT', mode: 'attempts' })
    expect(describeJoin(answer.replace('COUNT(p.attempt_id)', 'COUNT(*)'))).toEqual({ join: 'LEFT', mode: 'rows' })
  })

  it('does not draw a misleading walkthrough for filters or distinct counts', () => {
    expect(describeJoin(answer.replace('GROUP BY', 'WHERE p.attempt_id > 2 GROUP BY'))).toBeNull()
    expect(describeJoin(answer.replace('COUNT(p.attempt_id)', 'COUNT(DISTINCT p.attempt_id)'))).toBeNull()
  })
})
