// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeAll, expect, it, vi } from 'vitest'
import initSqlJs from 'sql.js'
import RevenueLab from './RevenueLab'
import { bridge, loadRevenueLab, runRevenueLab } from './revenueData'
import type { RevenueData } from './revenueData'

vi.mock('./revenueData', async original => ({ ...await original<typeof import('./revenueData')>(), loadRevenueLab: vi.fn() }))
let data: RevenueData
beforeAll(async () => {
  const node = globalThis as typeof globalThis & { process: { cwd(): string } }
  data = runRevenueLab(await initSqlJs({ locateFile: () => node.process.cwd() + '/node_modules/sql.js/dist/sql-wasm.wasm' }))
})
afterEach(() => { cleanup(); vi.resetAllMocks() })

it('groups 196 distinct one-pass orders in SQLite and reconciles every rupee of the 12% drop', () => {
  const b = bridge(data)
  expect([b.oldOrders, b.newOrders, b.before, b.after]).toEqual([100, 96, 100000, 88000])
  expect(b.drivers).toEqual({ volume:-4000, mix:-6400, price:-1600 })
  expect(b.before + Object.values(b.drivers).reduce((a,c) => a+c, 0)).toBe(b.after)
  expect(b.rows.map(r => r.now.revenue - r.old.revenue)).toEqual([3600, -15600])
})

it('isolates count, mix and price when just one changes', () => {
  const before = data.before
  const changed = (rev: number[], qty: number[]) => before.map((r,i) => ({...r, revenue:rev[i], orders:qty[i]}))
  const order = [...before].map(r => r.product === 'Standard pass' ? 0 : 1)
  const cases = [
    { revenue:[24000,56000], qty:[40,40], expected:{volume:-20000,mix:0,price:0} },
    { revenue:[36000,56000], qty:[60,40], expected:{volume:0,mix:-8000,price:0} },
    { revenue:[30000,68000], qty:[50,50], expected:{volume:0,mix:0,price:-2000} },
  ]
  for (const c of cases) expect(bridge({before,after:changed(order.map(i=>c.revenue[i]),order.map(i=>c.qty[i]))}).drivers).toEqual(c.expected)
})

it('supports a product drill-down, labels the company-wide bridge and gives retryable feedback', async () => {
  vi.mocked(loadRevenueLab).mockResolvedValue(data)
  render(<RevenueLab/>)
  const selector = await screen.findByRole('combobox', {name:'Inspect a product'})
  fireEvent.change(selector, {target:{value:'Premium pass'}})
  expect(screen.getByText(/Premium pass sales:/).textContent).toContain('−₹15,600')
  const table = screen.getByRole('table',{name:'Revenue bridge'})
  expect(within(table).getAllByText('₹88,000').length).toBe(2)
  const check = screen.getByRole('button',{name:'Check my reasoning'}) as HTMLButtonElement
  expect(check.disabled).toBe(true)
  fireEvent.click(screen.getByLabelText('Lower prices'))
  fireEvent.click(check)
  expect(screen.getByRole('status').textContent).toContain('Not quite.')
  fireEvent.click(screen.getByLabelText('Product mix'))
  fireEvent.click(check)
  expect(screen.getByRole('status').textContent).toContain('Yes.')
})

it('retries a failed local engine load', async () => {
  vi.mocked(loadRevenueLab).mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(data)
  render(<RevenueLab/>)
  fireEvent.click(await screen.findByRole('button', {name:'Retry sample data'}))
  expect(await screen.findByRole('table', {name:'Revenue bridge'})).toBeTruthy()
})
