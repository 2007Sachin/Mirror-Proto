import type { SqlJsStatic } from 'sql.js'

export type JoinKind = 'inner' | 'left'
export type JoinView = 'rows' | 'repeats'
export type JoinLabResult = {
  source: { orders: number; attempts: number }
  counts: { rows: number; orders: number; attempts: number }
  preview: { order: number; attempt: number | null; status: string | null }[]
  repeats: { sample: { order: number; rows: number }[]; total: number }
}
export type JoinLabData = Record<'base' | 'missing', Record<JoinKind, JoinLabResult>>
const examples = '(1, 28, 120)'

export function queries(kind: JoinKind) {
  const join = `FROM orders AS o
${kind === 'left' ? 'LEFT JOIN' : 'INNER JOIN'} payment_attempts AS p
  ON o.order_id = p.order_id`
  return {
    counts: `SELECT COUNT(*) AS joined_rows,
       COUNT(DISTINCT o.order_id) AS unique_orders,
       COUNT(p.attempt_id) AS matched_attempts
${join};`,
    rows: `SELECT o.order_id, p.attempt_id, p.status
${join}
WHERE o.order_id IN ${examples}
ORDER BY o.order_id, p.attempt_id;`,
    repeats: `SELECT o.order_id, COUNT(p.attempt_id) AS attempts
${join}
GROUP BY o.order_id
HAVING COUNT(p.attempt_id) > 1
ORDER BY o.order_id;`,
  }
}

export function runLab(SQL: SqlJsStatic): JoinLabData {
  // Isolated, in-memory SQLite, same existing WASM engine as MIRROR SQL
  // practice. Only fixed SELECTs run; typed answers never reach the engine.
  const db = new SQL.Database()
  try {
    db.run(`
      CREATE TABLE orders (order_id INTEGER PRIMARY KEY);
      CREATE TABLE payment_attempts (
        attempt_id INTEGER PRIMARY KEY, order_id INTEGER NOT NULL, status TEXT NOT NULL
      );
      WITH RECURSIVE seq(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM seq WHERE i<120)
      INSERT INTO orders SELECT i FROM seq;
      INSERT INTO payment_attempts
        SELECT order_id*10+1, order_id, CASE WHEN order_id <= 27 THEN 'Declined' ELSE 'Approved' END
        FROM orders;
      INSERT INTO payment_attempts
        SELECT order_id*10+2, order_id, 'Approved' FROM orders WHERE order_id <= 27;
    `)
    function read(kind: JoinKind): JoinLabResult {
      const q = queries(kind)
      const vals = (sql: string) => db.exec(sql)[0]?.values ?? []
      const [[sourceOrders, sourceAttempts]] = vals(`SELECT
        (SELECT COUNT(*) FROM orders), (SELECT COUNT(*) FROM payment_attempts);`)
      const [[rowCount, orderCount, attemptCount]] = vals(q.counts)
      const sampleRows = vals(q.rows).map(([id, attempt, status]) => ({
        order: Number(id),
        attempt: attempt === null ? null : Number(attempt),
        status: status === null ? null : String(status),
      }))
      const repeats = vals(q.repeats)
      return {
        source: { orders: Number(sourceOrders), attempts: Number(sourceAttempts) },
        counts: { rows: Number(rowCount), orders: Number(orderCount), attempts: Number(attemptCount) },
        preview: sampleRows,
        repeats: { total: repeats.length, sample: repeats.slice(0, 3).map(([order, rows]) => ({ order:Number(order), rows:Number(rows) })) },
      }
    }
    const base = { inner: read('inner'), left: read('left') }
    db.run('DELETE FROM payment_attempts WHERE order_id = 120;')
    return { base, missing: { inner: read('inner'), left: read('left') } }
  } finally {
    db.close()
  }
}

export async function loadJoinLab(): Promise<JoinLabData> {
  const { loadSql } = await import('../../../pages/target/sqlEngine')
  return runLab(await loadSql())
}
