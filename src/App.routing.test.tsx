// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const session = vi.hoisted(() => ({ current: {} as Record<string, unknown> }))
vi.mock('./features/auth/useSession', () => ({ useSession: () => session.current }))

vi.mock('./pages/FirstInterview', () => ({
  default: ({ onDone }: { onDone: (p: unknown, saved: boolean) => void }) => (
    <>
      <button onClick={() => onDone(profile, true)}>finish saved</button>
      <button onClick={() => onDone(profile, false)}>finish unsaved</button>
    </>
  ),
}))

import App from './App'

const base = { providers: { google: false }, refresh: () => {}, clear: () => {} }
const signedIn = { ...base, status: 'signedIn', user: { id: 'u1', email: 'sam@example.com' } }
const demo = { ...base, status: 'demo' }
const signedOut = { ...base, status: 'signedOut' }
const profile = { role: 'Data Analyst', story: 's', pressureQuestion: 'q', pressureAnswer: 'a', summary: 's', focus: 'f', firstQuestion: 'q?', resumeText: null, resumeName: null, mode: 'text' }
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

let profileReply: () => Promise<Response>
const calls = { profile: 0 }

beforeEach(() => {
  window.history.replaceState(null, '', '/')
  sessionStorage.clear()
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  calls.profile = 0
  profileReply = async () => json(profile)
  window.matchMedia = (q: string) => ({ matches: false, media: q, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false, onchange: null }) as MediaQueryList
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    if (String(url).endsWith('/profile')) { calls.profile++; return profileReply() }
    if (String(url).endsWith('/interviews/open-1')) return json({ id: 'open-1', status: 'in_progress', kind: 'interview', role: 'Data Analyst', turns: [], currentQuestion: 'Tell me.', nextQuestionIndex: 0, pendingFollowUp: false })
    return json({ error: 'not found' }, 404)
  }))
  vi.stubGlobal('IntersectionObserver', class { observe() {} unobserve() {} disconnect() {} takeRecords() { return [] } })
})
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals() })

const active = (c: HTMLElement) => c.querySelector('.sidebar nav button.active')?.textContent

describe('URL routing', () => {
  it('shows the website at / in the local demo, which is not an account', async () => {
    session.current = demo
    window.history.replaceState(null, '', '/')
    render(<App />)
    await waitFor(() => expect(screen.getAllByRole('heading', { level: 1 }).length).toBe(1))
    expect(window.location.pathname).toBe('/')
    expect(document.querySelector('.sidebar')).toBeNull()
  })

  it('opens the page named in the path', async () => {
    session.current = signedIn
    window.history.replaceState(null, '', '/targets')
    const { container } = render(<App />)
    await waitFor(() => expect(active(container)).toBe('My Interviews'))
    expect(window.location.pathname).toBe('/targets')
  })

  it('writes the path when a page is opened, and back/forward restore the pages', async () => {
    session.current = signedIn
    window.history.replaceState(null, '', '/workspace')
    const { container } = render(<App />)
    await waitFor(() => expect(active(container)).toBe('Today'))
    fireEvent.click(screen.getByRole('button', { name: 'Practice' }))
    await waitFor(() => expect(active(container)).toBe('Practice'))
    expect(window.location.pathname).toBe('/practice')
    fireEvent.click(screen.getByRole('button', { name: 'Stories' }))
    await waitFor(() => expect(active(container)).toBe('Stories'))
    expect(window.location.pathname).toBe('/stories')
    act(() => { window.history.back() })
    await waitFor(() => expect(active(container)).toBe('Practice'))
    act(() => { window.history.back() })
    await waitFor(() => expect(active(container)).toBe('Today'))
    act(() => { window.history.forward() })
    await waitFor(() => expect(active(container)).toBe('Practice'))
  })

  it('returns to the previous workspace page using the visible back button', async () => {
    session.current = signedIn
    window.history.replaceState(null, '', '/workspace')
    const { container } = render(<App />)
    await waitFor(() => expect(active(container)).toBe('Today'))
    fireEvent.click(screen.getByRole('button', { name: 'Practice' }))
    await waitFor(() => expect(active(container)).toBe('Practice'))
    fireEvent.click(screen.getByRole('button', { name: 'Back' }))
    await waitFor(() => expect(active(container)).toBe('Today'))
  })

  it('keeps saved answer practice inside Interview Prep, including old links', async () => {
    session.current = signedIn
    window.history.replaceState(null, '', '/rehearsals')
    const { container } = render(<App />)
    await waitFor(() => expect(active(container)).toBe('My Interviews'))
    expect(screen.getByRole('heading', { name: 'Improve one answer' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Practise one answer' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Interview rehearsal' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Practise one answer' }))
    await waitFor(() => expect(window.location.pathname).toBe('/try'))
    expect(screen.getByRole('button', { name: 'Back to interview prep' })).toBeTruthy()
  })

  it('keeps the website at / for a signed-in user too', async () => {
    session.current = signedIn
    render(<App />)
    expect((await screen.findByRole('heading', { level: 1 })).textContent).toContain('Practise interviews for data and analytics roles')
    expect(window.location.pathname).toBe('/')
  })

  it('shows the new marketing home at / to a signed-out visitor', async () => {
    session.current = signedOut
    render(<App />)
    expect((await screen.findByRole('heading', { level: 1 })).textContent).toContain('Practise interviews for data and analytics roles')
    expect(window.location.pathname).toBe('/')
  })

  it('returns to the same URL after sign-in', async () => {
    session.current = signedOut
    window.history.replaceState(null, '', '/targets')
    const view = render(<App />)
    expect(view.container.querySelector('.sidebar')).toBeNull() // signed out: the sign-in gate, not the page
    expect(window.location.pathname).toBe('/targets')
    session.current = signedIn
    view.rerender(<App />)
    await waitFor(() => expect(active(view.container)).toBe('My Interviews'))
    expect(window.location.pathname).toBe('/targets')
  })
})

describe('profile states', () => {
  it('shows a skeleton, not onboarding, while a slow getProfile is pending, then the dashboard', async () => {
    session.current = signedIn
    let release!: () => void
    profileReply = () => new Promise<Response>(resolve => { release = () => resolve(json(profile)) })
    window.history.replaceState(null, '', '/workspace')
    const { container } = render(<App />)
    await waitFor(() => expect(container.querySelector('.workspace-skeleton')).not.toBeNull())
    expect(screen.getByRole('status', { name: 'Loading your practice' })).toBeTruthy()
    expect(window.location.pathname).toBe('/workspace')
    expect(screen.queryByRole('alert')).toBeNull()
    await act(async () => { release() })
    await waitFor(() => expect(container.querySelector('.workspace-skeleton')).toBeNull())
    expect(window.location.pathname).toBe('/workspace')
  })

  it('opens first practice setup when the profile is 404', async () => {
    session.current = signedIn
    profileReply = async () => json({ error: 'not_found' }, 404)
    window.history.replaceState(null, '', '/workspace')
    render(<App />)
    expect(await screen.findByRole('button', { name: 'finish saved' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Today' })).toBeNull()
    expect(window.location.pathname).toBe('/firstInterview')
  })

  it.each(['finish saved', 'finish unsaved'])('after onboarding (%s) the question preview opens without the Briefing', async label => {
    session.current = signedIn
    profileReply = async () => json({ error: 'not_found' }, 404)
    window.history.replaceState(null, '', '/firstInterview')
    const { container } = render(<App />)
    fireEvent.click(await screen.findByRole('button', { name: label }))
    expect(await screen.findByRole('heading', { name: 'Your first practice question' })).toBeTruthy()
    expect(window.location.pathname).toBe('/firstPractice')
    expect(active(container)).toBeUndefined()
    fireEvent.click(screen.getByRole('button', { name: 'Go to Today instead' }))
    await waitFor(() => expect(active(container)).toBe('Today'))
    expect(window.location.pathname).toBe('/workspace')
  })

  it.each([500, 503, 403])('a %i shows retry, never onboarding', async status => {
    session.current = signedIn
    profileReply = async () => json({ error: 'boom' }, status)
    window.history.replaceState(null, '', '/workspace')
    render(<App />)
    expect(await screen.findByRole('alert')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy()
    expect(window.location.pathname).toBe('/workspace')
  })

  it('a network failure shows retry, and retry recovers', async () => {
    session.current = signedIn
    profileReply = async () => { throw new TypeError('network down') }
    window.history.replaceState(null, '', '/workspace')
    const { container } = render(<App />)
    const retry = await screen.findByRole('button', { name: 'Try again' })
    profileReply = async () => json(profile)
    fireEvent.click(retry)
    await waitFor(() => expect(calls.profile).toBe(2))
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull())
    expect(container.querySelector('.workspace-skeleton')).toBeNull()
  })
})

describe('smooth loading', () => {
  it('keeps the page the URL names when an unfinished interview is restored', async () => {
    session.current = signedIn
    sessionStorage.setItem('mirror.phase1.sessionId', 'open-1')
    window.history.replaceState(null, '', '/reports')
    const { container } = render(<App />)
    await waitFor(() => expect(active(container)).toBe('Sessions'))
    await act(async () => { await new Promise(r => setTimeout(r, 50)) })
    expect(active(container)).toBe('Sessions')
    expect(window.location.pathname).toBe('/reports')
    sessionStorage.clear()
  })

  it('shows a skeleton frame, not "One moment", while the session is checked', () => {
    session.current = { ...base, status: 'loading' }
    window.history.replaceState(null, '', '/workspace')
    const { container } = render(<App />)
    expect(screen.queryByText(/One moment/)).toBeNull()
    expect(container.querySelector('.workspace-app .workspace-skeleton')).not.toBeNull()
    expect(screen.getByRole('status', { name: 'Loading' }).getAttribute('aria-busy')).toBe('true')
  })
})
