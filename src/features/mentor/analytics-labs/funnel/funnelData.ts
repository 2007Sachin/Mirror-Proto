import type { SqlJsStatic } from 'sql.js'

export type Channel = 'all' | 'organic' | 'paid'
export type Stage = 'signups' | 'checkouts' | 'purchases'
export type Counts = Record<Stage, number>
export type FunnelData = Record<Channel, [Counts, Counts]>

export const funnelQuery = `WITH slices AS (
  SELECT week, channel, checkout, purchase FROM signups
  UNION ALL
  SELECT week, 'all', checkout, purchase FROM signups
)
SELECT week, channel, COUNT(*) AS signups,
       SUM(checkout) AS checkouts, SUM(purchase) AS purchases
FROM slices
GROUP BY week, channel
ORDER BY week, channel;`

export function runFunnel(SQL: SqlJsStatic): FunnelData {
  const db = new SQL.Database()
  try {
    // One fictitious person per row. Each signup has the same seven-day observation window.
    db.run(`CREATE TABLE signups (
        week INTEGER NOT NULL, channel TEXT NOT NULL, person INTEGER NOT NULL,
        checkout INTEGER NOT NULL, purchase INTEGER NOT NULL,
        PRIMARY KEY (week, channel, person), CHECK (purchase <= checkout)
      );
      WITH RECURSIVE seq(n) AS (
        VALUES (1) UNION ALL SELECT n + 1 FROM seq WHERE n < 300
      ), cohorts(week, channel, size, checkouts, purchases) AS (
        VALUES (1, 'organic', 100, 50, 30), (1, 'paid', 100, 25, 10),
               (2, 'organic', 100, 50, 30), (2, 'paid', 300, 75, 30)
      )
      INSERT INTO signups
      SELECT week, channel, n, n <= checkouts, n <= purchases
      FROM cohorts JOIN seq ON n <= size;`)
    const groups = new Map<string, Counts>()
    for (const [week, channel, signups, checkouts, purchases] of db.exec(funnelQuery)[0].values) {
      groups.set(`${week}:${channel}`, {signups:Number(signups), checkouts:Number(checkouts), purchases:Number(purchases)})
    }
    function pair(channel: Channel): [Counts, Counts] {
      const first = groups.get(`1:${channel}`)
      const second = groups.get(`2:${channel}`)
      if (!first || !second) throw new Error('A practice cohort is missing')
      return [first, second]
    }
    return { all:pair('all'), organic:pair('organic'), paid:pair('paid') }
  } finally { db.close() }
}

export async function loadFunnel(): Promise<FunnelData> {
  const { loadSql } = await import('../../../../pages/target/sqlEngine')
  return runFunnel(await loadSql())
}

export const share = (n: number, total: number) => total > 0 ? 100 * n / total : 0
export const percent = (n: number) => Number(n.toFixed(1)) + '%'

export function standardisedW2(data: FunnelData) {
  return (['organic', 'paid'] as const).reduce((total, key) =>
    total + data[key][0].signups / data.all[0].signups * share(data[key][1].purchases, data[key][1].signups), 0)
}
