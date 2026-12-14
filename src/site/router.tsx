/* eslint-disable react-refresh/only-export-components */
import { lazy, type AnchorHTMLAttributes, type MouseEvent } from 'react'

const siteRoutes = {
  '/': { id: 'home', Component: lazy(() => import('./pages/Home')) },
  '/legal/privacy': { id: 'privacy', Component: lazy(() => import('./pages/PublicPrivacy')) },
  '/try': { id: 'try', Component: null },
  '/login': { id: 'login', Component: null },
  '/signup': { id: 'signup', Component: null },
} as const

const normalize = (path: string) => path.replace(/\/+$/, '').toLowerCase() || '/'

export function matchSite(pathname: string) {
  const path = normalize(pathname)
  return Object.hasOwn(siteRoutes, path) ? siteRoutes[path as keyof typeof siteRoutes] : null
}

/** Keep old public bookmarks out of the signed-in workspace router. */
export function retiredSiteDestination(pathname: string): string | null {
  const path = normalize(pathname)
  if (matchSite(path)) return null
  if (path === '/get-started') return '/signup'
  if (/^\/(product|for|why-mirror)(?:\/|$)/.test(path)) return '/#how-it-works'
  if (/^\/(pricing|journeys|add-your-work|notes|about|careers|glossary|resources|kind-words|legal)(?:\/|$)/.test(path)) return '/'
  return null
}

/** Client-side navigation that the app's popstate flow picks up. Same-page hashes just scroll. */
export function navigateSite(href: string, replace = false): void {
  const url = new URL(href, window.location.href)
  const samePage = url.pathname === window.location.pathname && url.search === window.location.search
  window.history[replace ? 'replaceState' : 'pushState']({}, '', url.pathname + url.search + url.hash)
  if (samePage && url.hash) {
    document.getElementById(url.hash.slice(1))?.scrollIntoView?.()
    return
  }
  window.dispatchEvent(new PopStateEvent('popstate', { state: null }))
  if (!url.hash) window.scrollTo({ top: 0 })
}

/** An ordinary anchor (so middle-click, copy-link and open-in-new-tab work) that navigates without a reload. */
export function SiteLink({ href, onClick, target, children, ...rest }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) {
  const handle = (e: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(e)
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    if ((target && target !== '_self') || !href.startsWith('/') || href.startsWith('//')) return
    e.preventDefault()
    navigateSite(href)
  }
  return <a href={href} target={target} onClick={handle} {...rest}>{children}</a>
}
