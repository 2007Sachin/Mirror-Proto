// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
vi.mock('./features/auth/useSession', () => ({ useSession: () => ({ status: 'demo', providers: {}, refresh() {}, clear() {} }) }))
vi.mock('./pages/Sessions', () => ({ default: ({ onRetryQuestion, onOpenDrill }: { onRetryQuestion: (s: unknown, q: string) => void; onOpenDrill: (id: string, s: string) => void }) => <><button onClick={() => onRetryQuestion({ id: 's1', role: 'Analyst', targetId: 't1' }, 'How did you join tables?')}>Retry question</button><button onClick={() => onOpenDrill('sql-big-orders', 's1')}>Open drill</button></> }))
vi.mock('./pages/Practice', () => ({ default: ({ onReturnToSession }: { onReturnToSession?: () => void }) => <button onClick={onReturnToSession}>Return review</button> }))
import App from './App'
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
beforeEach(() => {
  window.history.replaceState({ canGoBack: false }, '', '/reports')
  window.matchMedia = (q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false, onchange: null }) as MediaQueryList
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    if (String(url).endsWith('/health')) return json({ voice: { provider: 'none' } })
    if (String(url).endsWith('/profile')) return json({ error: 'not_found' }, 404)
    return json({ error: 'offline' }, 503)
  }))
  vi.stubGlobal('IntersectionObserver', class { observe() {} unobserve() {} disconnect() {} takeRecords() { return [] } })
})
afterEach(() => { cleanup(); vi.unstubAllGlobals() })
it('keeps the report and restores launch focus after a failed create', async () => {
  render(<App />)
  const retry = await screen.findByRole('button', { name: 'Retry question' })
  retry.focus(); fireEvent.click(retry)
  await screen.findByText(/Voice is unavailable/)
  fireEvent.click(screen.getByRole('button', { name: 'Type my answers' }))
  await waitFor(() => expect(screen.getByText(/Could not start the interview/)).toBeTruthy())
  expect(document.activeElement).toBe(retry)
  expect(screen.getByRole('button', { name: 'Retry question' })).toBeTruthy()
})
it('adds a report history entry instead of replacing the session list', async () => {
  render(<App />)
  const push = vi.spyOn(window.history, 'pushState')
  fireEvent.click(await screen.findByRole('button', { name: 'Open drill' }))
  expect(push.mock.calls.some(call => call[2] === '/report')).toBe(true)
  expect(window.location.pathname).toBe('/practice')
  fireEvent.click(screen.getByRole('button', { name: 'Return review' }))
  await waitFor(() => expect(window.location.pathname).toBe('/report'))
  window.history.back()
  await waitFor(() => expect(window.location.pathname).toBe('/reports'))
  push.mockRestore()
})
