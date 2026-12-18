// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import initSqlJs from 'sql.js'
import Practice from './Practice'
import { isCorrectNumber } from '../practice/analytics/missions'

const mock = vi.hoisted(() => ({
  practiceSummary: vi.fn(() => new Promise(() => {})),
  recordAttempt: vi.fn(),
  loadSql: vi.fn(),
}))
vi.mock('../lib/api', () => ({ api: mock }))
vi.mock('./target/sqlEngine', () => ({ loadSql: mock.loadSql }))
afterEach(() => { cleanup(); vi.resetAllMocks() })

const loadSql = () => {
  const node = globalThis as typeof globalThis & { process: { cwd(): string } }
  const wasm = `${node.process.cwd()}/node_modules/sql.js/dist/sql-wasm.wasm`
  return initSqlJs({ locateFile: () => wasm })
}
function answer(field: RegExp, number: string, explanation: string) {
  fireEvent.change(screen.getByRole('textbox', { name: field }), { target: { value: number } })
  fireEvent.change(screen.getByRole('combobox', { name: 'What explains it?' }), { target: { value: explanation } })
  fireEvent.click(screen.getByRole('button', { name: 'Check answer' }))
}
it('plays all three missions on actual SQLite, with a retry, optional hints and no reported interview attempt', async () => {
  mock.loadSql.mockImplementation(loadSql)
  render(<Practice />)
  expect(mock.loadSql).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Start missions' }))
  expect(document.activeElement?.textContent).toBe('Join Detective')
  const join = await screen.findByRole('table', { name: 'A sample from the join' })
  expect(within(join).getAllByRole('rowheader').map(node => node.textContent)).toEqual(['Order 1', 'Order 1'])
  const hint = screen.getByText('Show hint')
  expect(hint.parentElement?.hasAttribute('open')).toBe(false)
  fireEvent.click(hint)
  expect(hint.parentElement?.hasAttribute('open')).toBe(true)
  answer(/unique orders/i, '147', 'retry')
  expect(screen.getByRole('status').textContent).toContain('The explanation is right')
  answer(/unique orders/i, '120', 'retry')
  expect(screen.getByText('147 rows − 27 retries = 120 orders')).toBeTruthy()
  expect(document.activeElement?.textContent).toContain('Mission solved')
  fireEvent.click(screen.getByRole('button', { name: 'Next mission' }))
  const funnel = await screen.findByRole('table', { name: 'Signups · purchase rate' })
  expect(within(funnel).getByText('400 · 15%')).toBeTruthy()
  answer(/week 2 paid signup share/i, '75%', 'mix')
  expect(screen.getByText('300 ÷ 400 = 75%')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Next mission' }))
  const revenue = await screen.findByRole('table', { name: 'Orders × average price' })
  expect(within(revenue).getByText('40 × ₹1,360')).toBeTruthy()
  answer(/revenue drop/i, '₹12,000', 'mix')
  expect(screen.getByText('₹12,000 less revenue')).toBeTruthy()
  expect(screen.getByText(/₹6,400 from the shift/)).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Finish missions' }))
  expect(document.activeElement?.textContent).toBe('All three missions solved')
  fireEvent.click(screen.getByRole('button', { name: 'Back to Practice' }))
  expect(document.activeElement?.textContent).toBe('Start missions')
  expect(mock.recordAttempt).not.toHaveBeenCalled()
})

it('recovers from an unavailable local engine and can return to Practice mid-mission', async () => {
  mock.practiceSummary.mockImplementation(() => new Promise(() => {}))
  mock.loadSql.mockRejectedValueOnce(new Error('unavailable')).mockImplementation(loadSql)
  render(<Practice />)
  fireEvent.click(screen.getByRole('button', { name: 'Start missions' }))
  fireEvent.click(await screen.findByRole('button', { name: 'Reload data' }))
  expect(await screen.findByRole('table', { name: 'A sample from the join' })).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'All practice' }))
  expect(screen.getByRole('heading', { name: 'Hands-on practice' })).toBeTruthy()
})

it('accepts whole numbers with the relevant optional unit and rejects ambiguous answers', () => {
  expect(isCorrectNumber(' ₹1,20,000 ', 120000, '₹')).toBe(true)
  expect(isCorrectNumber('75 %', 75, '%')).toBe(true)
  expect(isCorrectNumber('₹75%', 75, '%')).toBe(false)
  expect(isCorrectNumber('salary 120000', 120000)).toBe(false)
  expect(isCorrectNumber('12e3', 12000)).toBe(false)
})
