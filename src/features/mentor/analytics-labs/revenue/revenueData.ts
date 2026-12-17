import type { SqlJsStatic } from 'sql.js'

export const products = ['Standard pass', 'Premium pass'] as const
export type Product = typeof products[number]
export type Sales = { product: Product; orders: number; revenue: number }
export type RevenueData = { before: Sales[]; after: Sales[] }
export type Driver = 'volume' | 'mix' | 'price'

export const groupQuery = `SELECT period, product, COUNT(*) AS orders,
       SUM(paid_rupees) AS revenue
FROM sales
GROUP BY period, product
ORDER BY period, product;`

/** Each synthetic row is one paid, one-pass order. No customer identifiers. */
export function runRevenueLab(SQL: SqlJsStatic): RevenueData {
  const db = new SQL.Database()
  try {
    db.run(`CREATE TABLE sales (
      order_id INTEGER PRIMARY KEY, period TEXT NOT NULL,
      product TEXT NOT NULL, paid_rupees INTEGER NOT NULL
    );`)
    db.run(`WITH RECURSIVE sequence(n) AS (
      SELECT 1 UNION ALL SELECT n + 1 FROM sequence WHERE n < 56
    ), batches(period, product, quantity, price) AS (VALUES
      ('before', 'Standard pass', 50, 600), ('before', 'Premium pass', 50, 1400),
      ('after', 'Standard pass', 56, 600), ('after', 'Premium pass', 40, 1360)
    )
    INSERT INTO sales(period, product, paid_rupees)
    SELECT period, product, price FROM batches JOIN sequence ON n <= quantity;`)
    const data: RevenueData = { before: [], after: [] }
    for (const [period, name, count, total] of db.exec(groupQuery)[0].values) {
      data[period as keyof RevenueData].push({ product: name as Product, orders: Number(count), revenue: Number(total) })
    }
    return data
  } finally { db.close() }
}

/** Fixed sequential decomposition: volume at old mix/prices, new mix at old prices, actual sales. */
export function bridge(data: RevenueData) {
  const total = (rows: Sales[], field: 'orders' | 'revenue') => rows.reduce((sum, row) => sum + row[field], 0)
  const before = total(data.before, 'revenue'), after = total(data.after, 'revenue')
  const oldOrders = total(data.before, 'orders'), newOrders = total(data.after, 'orders')
  const volumeOnly = before / oldOrders * newOrders
  const rows = products.map(product => {
    const old = data.before.find(row => row.product === product)!
    const now = data.after.find(row => row.product === product)!
    return { product, old, now, oldPrice: old.revenue / old.orders, newPrice: now.revenue / now.orders }
  })
  const oldPrices = rows.reduce((sum, { now, oldPrice }) => sum + now.orders * oldPrice, 0)
  return { before, after, oldOrders, newOrders, volumeOnly, oldPrices, rows,
    drivers: { volume: volumeOnly - before, mix: oldPrices - volumeOnly, price: after - oldPrices },
  }
}

export async function loadRevenueLab() {
  const { loadSql } = await import('../../../../pages/target/sqlEngine')
  return runRevenueLab(await loadSql())
}
