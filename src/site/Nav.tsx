import { SiteLink } from './router'
import { Container } from './ui'
import { BRAND } from './copy/shared'

export default function Nav() {
  return (
    <header className="ms-public-header">
      <Container>
        <nav aria-label="Main navigation">
          <SiteLink href="/" className="ms-public-brand" aria-label="MIRROR home"><span className="ms-public-brand-mark" aria-hidden="true" />{BRAND}</SiteLink>
          <div className="ms-public-actions">
            <SiteLink href="/#try-question">Try a question</SiteLink>
            <SiteLink href="/login">Sign in</SiteLink>
          </div>
        </nav>
      </Container>
    </header>
  )
}
