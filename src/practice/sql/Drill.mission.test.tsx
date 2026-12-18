// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { PracticeItem } from '../types'
import { problems } from './problems'
import Drill from './Drill'
import { MissionRunContext } from './missionRun'

const worker = vi.hoisted(() => ({ query: vi.fn() }))
vi.mock("../../pages/target/sqlEngine", () => ({ sameResult: (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b) }))
vi.mock('./worker/sqlRunner', () => ({
  warmSql: async () => {}, runSql: worker.query, cancelSql: vi.fn(), disposeSql: vi.fn(),
  isStopped: (result: { stopped?: boolean }) => Boolean(result.stopped),
}))
vi.mock('./aloud/useSavedExplain', () => ({ useSavedExplain: () => [] }))

const answer = problems.find(p => p.id === 'sql-big-orders')!
const item: PracticeItem = { id: answer.id, title: answer.title, track: 'sql', topic: answer.topic, level: answer.level, minutes: answer.minutes }
const matched = { columns: ['id', 'name', 'amount'], rows: [[1, 'Asha', 140]], total: 1 }
const button = (name: string) => screen.getByRole('button', { name })
const typeQuery = (value: string) => fireEvent.change(screen.getByRole('textbox', { name: 'Write your SQL' }), { target: { value } })

afterEach(() => { cleanup(); worker.query.mockReset(); vi.unstubAllGlobals() })

describe('SQL mission room', () => {
  it('keeps support optional, compares the real result, and advances without losing progress', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }))
    const onAttempt = vi.fn(), onClose = vi.fn(), next = vi.fn()
    worker.query.mockResolvedValueOnce({ columns: matched.columns, rows: [], total: 0 }).mockResolvedValue(matched)
    render(<MissionRunContext.Provider value={{ position: 1, total: 2, last: false, timeLeft: null, next }}>
      <Drill item={item} onAttempt={onAttempt} onClose={onClose} />
    </MissionRunContext.Provider>)
    expect(screen.queryByRole('group', { name: 'Predict first' })).toBeNull()
    expect((button('Run query') as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(button('Get a nudge'))
    fireEvent.click(button('Show a stronger hint'))
    expect(screen.getByText(answer.hint, { exact: false })).toBeTruthy()
    typeQuery('SELECT id, name, amount FROM orders WHERE 1=0')
    await waitFor(() => expect((button('Run query') as HTMLButtonElement).disabled).toBe(false))
    fireEvent.click(button('Run query'))
    expect(await screen.findByText('Not quite yet')).toBeTruthy()
    expect(onAttempt).toHaveBeenLastCalledWith(expect.objectContaining({ correct: false, hintsUsed: 2 }))
    typeQuery(answer.solution)
    fireEvent.click(button('Run query'))
    expect(await screen.findByText('Solved with a hint')).toBeTruthy()
    expect(onAttempt).toHaveBeenLastCalledWith(expect.objectContaining({ correct: true, hintsUsed: 2 }))
    expect((screen.getByRole('textbox', { name: 'Write your SQL' }) as HTMLTextAreaElement).value).toBe(answer.solution)
    fireEvent.click(button('Next problem'))
    expect(next).toHaveBeenCalledTimes(1)
    expect(onClose).not.toHaveBeenCalled()
  })

  it('does not award a solve after reading the reference', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }))
    const onAttempt = vi.fn()
    worker.query.mockResolvedValue(matched)
    render(<Drill item={item} onAttempt={onAttempt} onClose={vi.fn()} />)
    fireEvent.click(button('Get a nudge'))
    fireEvent.click(button('Show a stronger hint'))
    fireEvent.click(button('Need the reference?'))
    screen.getByText('Reference answer', { exact: true }).closest('details')!.open = true
    const solution = button('Show reference SQL')
    await waitFor(() => expect((solution as HTMLButtonElement).disabled).toBe(false))
    fireEvent.click(solution)
    expect(await screen.findByText(answer.solution)).toBeTruthy()
    expect(onAttempt).not.toHaveBeenCalled()
    typeQuery(answer.solution)
    fireEvent.click(button('Run query'))
    expect(await screen.findByText('Matched with reference')).toBeTruthy()
    expect(onAttempt).toHaveBeenLastCalledWith(expect.objectContaining({ correct: false }))
  })
})
