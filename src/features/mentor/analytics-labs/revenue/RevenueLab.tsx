import { useEffect, useId, useState } from 'react'
import { bridge, groupQuery, loadRevenueLab, products } from './revenueData'
import type { Driver, Product, RevenueData } from './revenueData'
import './revenue.css'

const rupees = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 })
const cash = (x: number) => rupees.format(x)
const signed = (x: number) => (x === 0 ? '' : x > 0 ? '+' : '−') + cash(Math.abs(x))
const options: Record<Driver, string> = { volume: 'Fewer orders', mix: 'Product mix', price: 'Lower prices' }

export default function RevenueLab() {
  const [data, setData] = useState<RevenueData | null>(null)
  const [loadFailed, setLoadFailed] = useState(false)
  const [loadAttempt, setLoadAttempt] = useState(0)
  const [product, setProduct] = useState<Product | 'all'>('all')
  const [pick, setPick] = useState<Driver | ''>('')
  const [checked, setChecked] = useState(false)
  const id = useId()
  useEffect(() => {
    let active = true
    loadRevenueLab().then(result => { if (active) setData(result) },
      () => { if (active) setLoadFailed(true) })
    return () => { active = false }
  }, [loadAttempt])
  if (loadFailed) return <div><p role="alert">The sample orders could not be loaded.</p>
    <button type="button" onClick={() => { setLoadFailed(false); setLoadAttempt(n => n + 1) }}>Retry sample data</button></div>
  if (!data) return <p role="status">Loading sample orders…</p>
  const b = bridge(data)
  const rows = b.rows.filter(row => product === 'all' || row.product === product)
  const premium = b.rows.find(r => r.product === 'Premium pass')!
  const correct = (Object.keys(options) as Driver[]).reduce((best, driver) => b.drivers[driver] < b.drivers[best] ? driver : best)
  return <section className="revenue-investigation" aria-label="Revenue Drop Investigation">
    <p><strong>A ticket shop took in {cash(b.before - b.after)} less this week.</strong> Did it sell fewer passes, sell a different mix, or charge less?</p>
    <p className="revenue-note">Synthetic orders · two consecutive Monday–Sunday weeks · one paid pass per order · no refunds, fees or tax.</p>
    <label className="revenue-selector">Inspect a product
      <select value={product} onChange={e => setProduct(e.target.value as typeof product)}>
        <option value="all">All products</option>{products.map(p => <option key={p}>{p}</option>)}
      </select>
    </label>
    <table><caption>Product comparison: last week → this week</caption>
      <thead><tr><th scope="col">Product</th><th scope="col">Orders</th><th scope="col">Price per pass</th></tr></thead>
      <tbody>{rows.map(r => <tr key={r.product}><th scope="row">{r.product}</th><td>{r.old.orders} → {r.now.orders}</td><td>{cash(r.oldPrice)} → {cash(r.newPrice)}</td></tr>)}</tbody>
    </table>
    <p aria-live="polite" className="revenue-note">{product === 'all'
      ? `All products: ${b.oldOrders} → ${b.newOrders} orders. Revenue: ${cash(b.before)} → ${cash(b.after)} (−${Math.round(100 * (1-b.after/b.before))}%).`
      : `${product} sales: ${cash(rows[0].old.revenue)} → ${cash(rows[0].now.revenue)} (${signed(rows[0].now.revenue - rows[0].old.revenue)}).`}</p>
    <fieldset><legend>Which change explains most of the drop?</legend>
      {Object.entries(options).map(([k, label]) => <label key={k}><input type="radio" name={id} value={k} checked={pick === k}
        onChange={() => { setPick(k as Driver); setChecked(false) }}/> {label}</label>)}
      <button type="button" disabled={!pick} onClick={() => setChecked(true)}>Check my reasoning</button>
    </fieldset>
    {checked && pick && <p role="status"><strong>{pick === correct ? 'Yes.' : 'Not quite.'}</strong> {options[correct]} accounts for the largest part: {signed(b.drivers[correct])}. Premium passes went from {premium.old.orders} of {b.oldOrders} orders to {premium.now.orders} of {b.newOrders}. This describes what changed, not why. Ask whether premium availability or demand changed next.</p>}
    <table><caption>Revenue bridge</caption>
      <thead><tr><th scope="col">All products</th><th scope="col">Change</th><th scope="col">Running total</th></tr></thead>
      <tbody><tr><th scope="row">Last week</th><td>—</td><td>{cash(b.before)}</td></tr>
        <tr><th scope="row">Order count</th><td>{signed(b.drivers.volume)}</td><td>{cash(b.volumeOnly)}</td></tr>
        <tr><th scope="row">Product mix</th><td>{signed(b.drivers.mix)}</td><td>{cash(b.oldPrices)}</td></tr>
        <tr><th scope="row">Within-product price</th><td>{signed(b.drivers.price)}</td><td>{cash(b.after)}</td></tr></tbody>
      <tfoot><tr><th scope="row">This week</th><td>{signed(b.after-b.before)}</td><td>{cash(b.after)}</td></tr></tfoot>
    </table>
    <details><summary>How the bridge works</summary>
      <ol><li>Change only total orders; keep last week’s product shares and prices.</li>
        <li>Use this week’s actual product counts, still at last week’s prices.</li>
        <li>Apply this week’s price for each product. This reaches actual revenue.</li></ol>
      <p>We change count, then mix, then price. A different order can split their effects differently, but the total change stays the same.</p></details>
    <details><summary>See the SQL</summary><p>Executed in your browser on synthetic order rows.</p><pre>{groupQuery}</pre></details>
  </section>
}
