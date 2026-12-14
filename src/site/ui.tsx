import { type ButtonHTMLAttributes, type ReactNode } from 'react'
import { SiteLink } from './router'

const cx = (...classes: (string | false | null | undefined)[]) => classes.filter(Boolean).join(' ')

const WIDTHS = { wide: '83rem', md: '69rem', narrow: '55rem', xs: '41rem' } as const

/** Centred max-width wrapper. `size`: wide 83rem (default), md 69rem, narrow 55rem, xs 41rem. */
export function Container({ size = 'wide', className, children }: { size?: keyof typeof WIDTHS; className?: string; children: ReactNode }) {
  return <div className={cx('ms-container', className)} style={{ maxWidth: WIDTHS[size] }}>{children}</div>
}

/** Button or link. With `href` it renders an anchor (internal paths use SiteLink); otherwise a `<button type="button">`. */
export function Button({ variant = 'primary', size, href, className, children, ...rest }: {
  variant?: 'primary' | 'secondary' | 'light'; size?: 'md' | 'sm'; href?: string; className?: string; children: ReactNode
} & Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'className' | 'children'>) {
  const cls = cx('ms-btn', `ms-btn--${variant}`, size && `ms-btn--${size}`, className)
  if (href) {
    if (href.startsWith('/')) return <SiteLink href={href} className={cls}>{children}</SiteLink>
    return <a href={href} className={cls} rel="noopener noreferrer">{children}</a>
  }
  return <button type="button" className={cls} {...rest}>{children}</button>
}
