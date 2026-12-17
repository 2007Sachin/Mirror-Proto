import { beforeAll, expect, it } from 'vitest'
import initSqlJs from 'sql.js'
import { queries, runLab } from './joinLab'
import type { JoinLabData } from './joinLab'

let data: JoinLabData
beforeAll(async () => {
  const wasm = decodeURIComponent(new URL('../../../../node_modules/sql.js/dist/sql-wasm.wasm', import.meta.url).pathname).replace(/^\/(?=[A-Za-z]:)/, '')
  data = runLab(await initSqlJs({ locateFile: () => wasm }))
})

it('reproduces 120 orders, 147 joined rows and 27 repeated order IDs in SQLite', () => {
  expect(data.base.inner.source).toEqual({ orders: 120, attempts: 147 })
  expect(data.base.inner.counts).toEqual({ rows: 147, orders: 120, attempts: 147 })
  expect(data.base.left).toEqual(data.base.inner)
  expect(data.base.inner.repeats).toEqual({ total: 27, sample: [{ order: 1, rows: 2 }, { order: 2, rows: 2 }, { order: 3, rows: 2 }] })
  expect(data.base.inner.preview.filter(row => row.order === 1)).toEqual([
    { order: 1, attempt: 11, status: 'Declined' },
    { order: 1, attempt: 12, status: 'Approved' },
  ])
})

it('shows why LEFT JOIN preserves the unmatched order and COUNT(*) sees a NULL row', () => {
  expect(data.missing.inner.counts).toEqual({ rows: 146, orders: 119, attempts: 146 })
  expect(data.missing.left.counts).toEqual({ rows: 147, orders: 120, attempts: 146 })
  expect(data.missing.inner.preview.some(row => row.order === 120)).toBe(false)
  expect(data.missing.left.preview.at(-1)).toEqual({ order: 120, attempt: null, status: null })
})

it('keeps only read queries in the displayed SQL and groups repeats by the left-side key', () => {
  for (const kind of ['inner', 'left'] as const) {
    const q = queries(kind)
    for (const statement of Object.values(q)) {
      expect(statement).toMatch(/^SELECT\b/)
      expect(statement.match(/;/g)).toHaveLength(1)
      expect(statement).toContain(kind === 'inner' ? 'INNER JOIN payment_attempts' : 'LEFT JOIN payment_attempts')
    }
    expect(q.repeats).toContain('GROUP BY o.order_id')
    expect(q.repeats).toContain('HAVING COUNT(p.attempt_id) > 1')
  }
})
