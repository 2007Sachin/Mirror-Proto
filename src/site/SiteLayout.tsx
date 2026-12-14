import { useEffect, type ReactNode } from 'react'
import './site.css'
import './public.css'
import Nav from './Nav'
import Footer from './Footer'
import { SKIP_LINK } from './copy/shared'

export default function SiteLayout({ children, title }: { children: ReactNode; title: string }) {
  useEffect(() => {
    const previous = document.title
    document.title = `${title} | MIRROR`
    const section = window.location.hash.slice(1)
    const frame = requestAnimationFrame(() => document.getElementById(section)?.scrollIntoView?.())
    return () => {
      document.title = previous
      cancelAnimationFrame(frame)
    }
  }, [title])

  return (
    <div className="ms">
      <a className="ms-skip" href="#ms-main" onClick={e => { e.preventDefault(); document.getElementById('ms-main')?.focus() }}>{SKIP_LINK}</a>
      <Nav />
      <main id="ms-main" tabIndex={-1}>{children}</main>
      <Footer />
    </div>
  )
}
