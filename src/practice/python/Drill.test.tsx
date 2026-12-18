// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import Drill from './Drill'
import { trackModule } from './index'
import { problems } from './problems'

const engine = vi.hoisted(() => ({ run: vi.fn(), ready: vi.fn() }))
vi.mock('./runner', () => ({
  PythonRunner: class {
    state = 'idle'
    notify?: (state: string) => void
    onState(cb: (state: string) => void) { this.notify = cb; return () => { this.notify = undefined } }
    async ensureReady() {
      try { await engine.ready(); this.state = 'ready' }
      catch { this.state = 'failed'; this.notify?.(this.state); throw new Error('offline') }
      this.notify?.(this.state)
    }
    run = engine.run
    dispose = vi.fn()
  },
}))

describe('Python workroom', () => {
  it('keeps the starter, reports checks and hint use, and does not trap Tab', async () => {
    engine.ready.mockResolvedValue(undefined)
    engine.run.mockResolvedValueOnce({ ok: false, stdout: 'debug', results: [{ name: 'Repeated word', passed: false, detail: 'Got None' }] })
    const onAttempt = vi.fn()
    const { unmount } = render(<Drill item={trackModule.items[0]} onAttempt={onAttempt} onClose={vi.fn()} />)
    expect(screen.getByLabelText('Example').textContent).toContain(problems[0].tests[0].call)
    const results = screen.getByRole('button', { name: 'Test results' }) as HTMLButtonElement
    expect(results.disabled).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Show hint' }))
    fireEvent.click(screen.getByRole('button', { name: 'Start coding' }))
    const code = screen.getByRole('textbox', { name: 'Your Python code' }) as HTMLTextAreaElement
    expect(code.value).toBe(problems[0].starter)
    expect(fireEvent.keyDown(code, { key: 'Tab' })).toBe(true)
    const run = screen.getByRole('button', { name: 'Run tests' }) as HTMLButtonElement
    await waitFor(() => expect(run.disabled).toBe(false))
    fireEvent.click(run)
    expect(await screen.findByText('0/1 tests passed.')).toBeTruthy()
    expect(screen.getByText('Got None')).toBeTruthy()
    expect(screen.getByText('Printed output')).toBeTruthy()
    expect(onAttempt).toHaveBeenCalledWith(expect.objectContaining({ track: 'python', correct: false, hintsUsed: 1 }))
    expect(results.getAttribute('aria-current')).toBe('step')
    unmount()
  })

  it('keeps code during a runtime retry and treats viewed references as assisted', async () => {
    engine.ready.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(undefined)
    engine.run.mockResolvedValueOnce({ ok: true, stdout: '', results: [{ name: 'Repeated word', passed: true }] })
    const onAttempt = vi.fn()
    const onClose = vi.fn()
    const { unmount } = render(<Drill item={trackModule.items[0]} onAttempt={onAttempt} onClose={onClose} />)
    const code = screen.getByRole('textbox', { name: 'Your Python code' }) as HTMLTextAreaElement
    fireEvent.change(code, { target: { value: problems[0].solution } })
    const retry = await screen.findByRole('button', { name: 'Retry Python' })
    await act(async () => fireEvent.click(retry))
    expect(code.value).toBe(problems[0].solution)
    fireEvent.click(screen.getByText('Reference answer', { exact: true }))
    fireEvent.click(screen.getByRole('button', { name: 'Reveal answer' }))
    fireEvent.click(screen.getByRole('button', { name: 'Run tests' }))
    expect(await screen.findByText('All tests passed.')).toBeTruthy()
    expect(screen.getByText(/isn’t counted as solved/)).toBeTruthy()
    expect(onAttempt).toHaveBeenCalledWith(expect.objectContaining({ correct: false, hintsUsed: 0 }))
    fireEvent.click(screen.getByRole('button', { name: 'Back to Python roadmap' }))
    expect(onClose).toHaveBeenCalledOnce()
    unmount()
  })
})
