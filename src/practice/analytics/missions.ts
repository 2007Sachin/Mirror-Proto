import { loadJoinLab } from '../../features/mentor/join-lab/joinLab'
import { loadFunnel, percent, share } from '../../features/mentor/analytics-labs/funnel/funnelData'
import { bridge, loadRevenueLab } from '../../features/mentor/analytics-labs/revenue/revenueData'

type Cell = { label: string; bar?: number }
type Evidence = { label: string; columns: string[]; rows: { label: string; values: Cell[] }[]; note: string }
export type Challenge = {
  evidence: Evidence
  number: number
  suffix?: '%' | '₹'
  answer: string
  reason: string
  proof: string
  calculation: string
}
type Mission = {
  title: string
  question: string
  hint: string
  numberLabel: string
  placeholder: string
  reasons: { id: string; text: string }[]
  load: () => Promise<Challenge>
}
const cell = (label: string | number, bar?: number): Cell => ({ label: String(label), bar })
const rupees = (n: number) => '₹' + n.toLocaleString('en-IN')

export const missions: Mission[] = [
  {
    title: 'Join Detective',
    question: 'This join could inflate the order count. How many unique orders are there, and why does the join return more rows?',
    hint: 'A retry adds a payment attempt, not a new order. How many joined rows would remain if each order kept only its first attempt?',
    numberLabel: 'Unique orders',
    placeholder: 'Enter a whole number',
    reasons: [
      { id: 'retry', text: 'One order has two attempts' },
      { id: 'new', text: 'A retry creates a new order' },
      { id: 'missing', text: 'Unpaid orders are duplicated' },
    ],
    async load() {
      // Show a sample from the actual joined rows, not invented table markup.
      const { counts, preview, repeats } = (await loadJoinLab()).base.inner
      const order = preview[0].order
      return {
        evidence: {
          label: 'A sample from the join', columns: ['Payment attempt', 'Result'],
          rows: preview.filter(r => r.order === order).map(r => ({ label: 'Order ' + r.order, values: [cell(r.attempt ?? 'None'), cell(r.status ?? '—')] })),
          note: `${counts.rows} joined rows. ${repeats.total} orders had one retry; all other orders had one attempt.`,
        },
        number: counts.orders,
        answer: `${counts.orders} unique orders`,
        reason: 'retry',
        calculation: `${counts.rows} rows − ${repeats.total} retries = ${counts.orders} orders`,
        proof: 'COUNT(DISTINCT order_id) counts the order once even when a retry adds a row.',
      }
    },
  },
  {
    title: 'Funnel Detective',
    question: 'Purchases rose but the overall conversion rate fell. What share of week 2 signups came from paid ads, and why did conversion dip?',
    hint: 'Divide paid signups by all signups for week 2. Then check whether either channel converts a smaller share of its own signups.',
    numberLabel: 'Week 2 paid signup share (%)',
    placeholder: 'e.g. 25',
    reasons: [
      { id: 'organic', text: 'Organic conversion dropped' },
      { id: 'mix', text: 'Paid ads gained signup share' },
      { id: 'paid', text: 'Paid conversion dropped' },
    ],
    async load() {
      const data = await loadFunnel()
      const [a, b] = data.all
      const [pa, pb] = data.paid
      const paidRate = share(pb.signups, b.signups)
      return {
        evidence: {
          label: 'Signups · purchase rate', columns: ['Week 1', 'Week 2'],
          rows: (['organic', 'paid', 'all'] as const).map(key => ({
            label: ({ organic: 'Organic', paid: 'Paid ads', all: 'All signups' })[key],
            values: data[key].map(row => cell(`${row.signups} · ${percent(share(row.purchases, row.signups))}`, row.signups / Math.max(a.signups, b.signups))),
          })),
          note: `Purchases: ${a.purchases} → ${b.purchases}. Bars show signup counts.`,
        },
        number: paidRate,
        suffix: '%',
        answer: `${percent(paidRate)} of week 2 signups came from paid ads`,
        reason: 'mix',
        calculation: `${pb.signups} ÷ ${b.signups} = ${percent(paidRate)}`,
        proof: `Paid ads grew from ${percent(share(pa.signups, a.signups))} of signups to ${percent(paidRate)}. Both channel rates held steady; the bigger share of lower-converting signups pulled the overall rate down.`,
      }
    },
  },
  {
    title: 'Revenue Detective',
    question: 'A ticketing business made less money this period. How many rupees did it lose in revenue, and which change accounted for most of the drop?',
    hint: 'Subtract the new total from the old total. To compare drivers, check what happens as you change order count, then the split between passes, then price.',
    numberLabel: 'Revenue drop (₹, positive)',
    placeholder: 'e.g. 5000',
    reasons: [
      { id: 'volume', text: 'Fewer orders overall' },
      { id: 'price', text: 'Lower prices for the same pass' },
      { id: 'mix', text: 'Shift to the cheaper pass' },
    ],
    async load() {
      const result = bridge(await loadRevenueLab())
      const { before, after, drivers, rows } = result
      const change = before - after
      const scale = Math.max(...rows.flatMap(row => [row.old.revenue, row.now.revenue]))
      const reason = (['volume', 'mix', 'price'] as const).reduce((largest, d) => drivers[d] < drivers[largest] ? d : largest)
      return {
        evidence: {
          label: 'Orders × average price', columns: ['Before', 'After'],
          rows: rows.map(({ product, old, now, oldPrice, newPrice }) => ({
            label: product, values: [cell(`${old.orders} × ${rupees(oldPrice)}`, old.revenue / scale), cell(`${now.orders} × ${rupees(newPrice)}`, now.revenue / scale)],
          })),
          note: `Total revenue: ${rupees(before)} → ${rupees(after)}. Bars show revenue by pass.`,
        },
        number: change,
        suffix: '₹',
        answer: `${rupees(change)} less revenue`,
        reason,
        calculation: `${rupees(before)} − ${rupees(after)} = ${rupees(change)}`,
        proof: `Changing volume, then mix, then price isolates each step: ${rupees(-drivers.volume)} from fewer orders, ${rupees(-drivers.mix)} from the shift to cheaper passes, ${rupees(-drivers.price)} from lower prices.`,
      }
    },
  },
]

export function isCorrectNumber(input: string, expected: number, unit?: Challenge['suffix']) {
  const value = input.trim()
  const clean = (unit === '₹' ? value.replace(/^₹/, '') : unit === '%' ? value.replace(/%$/, '') : value).trim()
  if (!/^(?:\d+|\d{1,3}(?:,\d{2,3})+)\s*$/.test(clean)) return false
  return Number(clean.replace(/,/g, '')) === expected
}
