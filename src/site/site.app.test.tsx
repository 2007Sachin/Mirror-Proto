// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const session = vi.hoisted(() => ({ current: {} as Record<string, unknown> }))
vi.mock('../features/auth/useSession', () => ({ useSession: () => session.current }))

import App from '../App'

const base = { providers: { google: false }, refresh: () => {}, clear: () => {} }

beforeEach(() => {
  session.current = { ...base, status: 'signedOut' }
  window.matchMedia = (q: string) => ({ matches: false, media: q, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false, onchange: null }) as MediaQueryList
  vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 404, headers: { 'content-type': 'application/json' } })))
  vi.stubGlobal('IntersectionObserver', class { observe() {} unobserve() {} disconnect() {} takeRecords() { return [] } })
})
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

describe('marketing site inside the app', () => {
  it('keeps the privacy page public and supports back navigation', async () => {
    window.history.replaceState(null, '', '/')
    render(<App />)
    await screen.findByRole('heading', { level: 1, name: /practise interviews for data and analytics/i })
    fireEvent.click(screen.getByRole('link', { name: 'Privacy' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Privacy at MIRROR' })).toBeTruthy()
    expect(window.location.pathname).toBe('/legal/privacy')
    window.history.back()
    expect(await screen.findByRole('heading', { level: 1, name: /practise interviews for data and analytics/i })).toBeTruthy()
  })

  it('redirects old marketing bookmarks without showing the sign-in gate', async () => {
    window.history.replaceState(null, '', '/kind-words')
    render(<App />)
    expect(await screen.findByRole('heading', { level: 1, name: /practise interviews for data and analytics/i })).toBeTruthy()
    expect(window.location.pathname).toBe('/')
  })

  it.each([
    ['Create account', '/signup', 'Create your MIRROR account'],
    ['Sign in', '/login', 'Sign in to MIRROR'],
  ])('opens the %s flow from the homepage', async (label, path, heading) => {
    window.history.replaceState(null, '', '/')
    render(<App />)
    const nav = await screen.findByRole('navigation', { name: 'Main navigation' })
    const link = [...nav.querySelectorAll('a')].find(a => a.textContent === label)!
    fireEvent.click(link)
    expect(await screen.findByRole('heading', { level: 1, name: heading })).toBeTruthy()
    expect(window.location.pathname).toBe(path)
  })
})
