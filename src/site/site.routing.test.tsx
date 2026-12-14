import { describe, expect, it } from 'vitest'
import { matchSite, retiredSiteDestination } from './router'

describe('public sitemap', () => {
  it.each([
    ['/', 'home'],
    ['/legal/privacy', 'privacy'],
    ['/login', 'login'],
    ['/try', 'try'],
    ['/signup/', 'signup'],
  ])('keeps %s', (path, id) => {
    expect(matchSite(path)?.id).toBe(id)
    expect(retiredSiteDestination(path)).toBeNull()
  })

  it.each([
    ['/kind-words', '/'],
    ['/journeys/sample', '/'],
    ['/pricing', '/'],
    ['/legal/terms', '/'],
    ['/product/voice', '/#how-it-works'],
    ['/get-started', '/signup'],
  ])('retires %s to %s', (path, destination) => {
    expect(matchSite(path)).toBeNull()
    expect(retiredSiteDestination(path)).toBe(destination)
  })

  it.each(['/practice', '/stories', '/targets', '/settings', '/privacy', '/rehearsals'])('leaves %s to the app router', path => {
    expect(matchSite(path)).toBeNull()
    expect(retiredSiteDestination(path)).toBeNull()
  })
})
