import { SiteLink } from './router'
import { Button, Container } from './ui'
import { BRAND } from './copy/shared'

export default function Nav() {
  return (
    <header className="ms-public-header">
      <Container>
        <nav aria-label="Main navigation">
          <SiteLink href="/" className="ms-public-brand" aria-label="MIRROR home"><span className="ms-public-brand-mark" aria-hidden="true" />{BRAND}</SiteLink>
          <div className="ms-public-actions">
            <SiteLink className="ms-public-how" href="/#how-it-works">How it works</SiteLink>
            <SiteLink href="/login">Sign in</SiteLink>
            <Button href="/signup" size="sm">Create account</Button>
          </div>
        </nav>
      </Container>
    </header>
  )
}
