// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import RoomPreflight from './RoomPreflight'
import { request } from '../../lib/api'
vi.mock('../../lib/api', () => ({ request: vi.fn() }))
afterEach(() => { cleanup(); vi.resetAllMocks() })
it('allows typing immediately when voice is unavailable', async () => {
  vi.mocked(request).mockResolvedValue({ voice: { provider: 'none' } })
  const choose = vi.fn()
  render(<RoomPreflight screening={false} onChoose={choose} onCancel={() => {}} />)
  expect(await screen.findByText(/Voice is unavailable/)).toBeTruthy()
  expect((screen.getByRole('button', { name: 'Speak my answers' }) as HTMLButtonElement).disabled).toBe(true)
  fireEvent.click(screen.getByRole('button', { name: 'Type my answers' }))
  expect(choose).toHaveBeenCalledWith(false)
})
it('offers speaking only after the server reports voice configured', async () => {
  vi.mocked(request).mockResolvedValue({ voice: { provider: 'sarvam' } })
  const choose = vi.fn()
  render(<RoomPreflight screening onChoose={choose} onCancel={() => {}} />)
  await screen.findByText(/Voice is configured/)
  fireEvent.click(screen.getByRole('button', { name: 'Speak my answers' }))
  expect(choose).toHaveBeenCalledWith(true)
  expect(screen.getByText(/about 8 minutes/)).toBeTruthy()
})
it('keeps keyboard focus inside and returns cancel on Escape', async () => {
  vi.mocked(request).mockRejectedValue(new Error('offline'))
  const cancel = vi.fn()
  render(<RoomPreflight screening={false} onChoose={() => {}} onCancel={cancel} />)
  await screen.findByText(/Voice is unavailable/)
  const dialog = screen.getByRole('dialog')
  const last = screen.getByRole('button', { name: 'Cancel' })
  last.focus()
  fireEvent.keyDown(dialog, { key: 'Tab' })
  expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Type my answers' }))
  fireEvent.keyDown(dialog, { key: 'Escape' })
  expect(cancel).toHaveBeenCalledOnce()
})

it('puts voice first and carries the chosen practice style to the orb room', async () => {
  vi.mocked(request).mockResolvedValue({ voice: { provider: 'sarvam' } })
  const choose = vi.fn()
  render(<RoomPreflight screening={false} onChoose={choose} onCancel={() => {}} />)
  await screen.findByRole('radio', { name: /coached practice/i })
  expect(screen.getAllByRole('button')[0].textContent).toBe('Speak my answers')
  fireEvent.click(screen.getByRole('radio', { name: /mock interview/i }))
  fireEvent.click(screen.getByRole('button', { name: 'Speak my answers' }))
  expect(choose).toHaveBeenCalledWith(true, 'mock')
})
