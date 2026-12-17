// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeAll, expect, it, vi } from 'vitest'
import initSqlJs from 'sql.js'
import JoinLab from './JoinLab'
import { loadJoinLab, runLab } from './joinLab'
import type { JoinLabData } from './joinLab'

vi.mock('./joinLab', async importOriginal => {
  const original = await importOriginal<typeof import('./joinLab')>()
  return { ...original, loadJoinLab:vi.fn() }
})

let fixture: JoinLabData
beforeAll(async () => {
  // Keep Node globals local to this JS DOM test; the app tsconfig is browser-only.
  const node = globalThis as typeof globalThis & { process: { cwd(): string } }
  const wasm = `${node.process.cwd()}/node_modules/sql.js/dist/sql-wasm.wasm`
  fixture = runLab(await initSqlJs({ locateFile: () => wasm }))
})
afterEach(() => { cleanup(); vi.resetAllMocks() })

function toggleLab() {
  fireEvent.click(screen.getByText('Open SQL Join Lab'))
}

it('does not load SQLite until the optional disclosure opens', async () => {
  vi.mocked(loadJoinLab).mockResolvedValue(fixture)
  render(<JoinLab/>)
  expect(loadJoinLab).not.toHaveBeenCalled()
  expect(screen.queryByRole('table')).toBeNull()
  toggleLab()
  expect(await screen.findByRole('table', {name:'Joined rows for orders 1, 28 and 120'})).toBeTruthy()
  expect(loadJoinLab).toHaveBeenCalledTimes(1)
  expect(screen.getByRole('status').textContent).toContain('Joined rows147Unique orders120Matched attempts147')
})

it('updates the live result and exact SQL through labeled, native controls', async () => {
  vi.mocked(loadJoinLab).mockResolvedValue(fixture)
  render(<JoinLab/>)
  toggleLab()
  const join = await screen.findByRole('combobox',{name:'Join type'})
  fireEvent.click(screen.getByRole('checkbox',{name:/remove order 120/i}))
  expect(screen.getByRole('status').textContent).toContain('Joined rows146Unique orders119')
  fireEvent.change(join,{target:{value:'left'}})
  expect(screen.getByRole('status').textContent).toContain('Joined rows147Unique orders120Matched attempts146')
  expect(screen.getByText('No match')).toBeTruthy()
  fireEvent.change(screen.getByRole('combobox',{name:'Check'}),{target:{value:'repeats'}})
  expect(screen.getByRole('table',{name:/27 orders have multiple attempts/i})).toBeTruthy()
  fireEvent.click(screen.getByText('See the SQL used'))
  expect(screen.getByText(/COUNT\(DISTINCT o.order_id\)/).textContent).toContain('LEFT JOIN')
  expect(screen.getByText(/HAVING COUNT\(p.attempt_id\) > 1/).textContent).toContain('LEFT JOIN')
})

it('offers usable recovery when WASM load fails', async () => {
  vi.mocked(loadJoinLab).mockRejectedValueOnce(new Error('not available')).mockResolvedValueOnce(fixture)
  render(<JoinLab/>)
  toggleLab()
  expect(await screen.findByText(/couldn’t load/)).toBeTruthy()
  toggleLab()
  await waitFor(() => expect(screen.queryByText(/couldn’t load/)).toBeNull())
  toggleLab()
  expect(await screen.findByRole('table')).toBeTruthy()
})
