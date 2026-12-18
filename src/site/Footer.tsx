import { SiteLink } from './router'
import { Container } from './ui'

export default function Footer() {
  return (
    <footer className="ms-public-footer">
      <Container>
        <SiteLink href="/" aria-label="MIRROR home">MIRROR</SiteLink>
        <div className="ms-public-actions"><SiteLink href="/signup">Create account</SiteLink><SiteLink href="/legal/privacy">Privacy</SiteLink></div>
      </Container>
    </footer>
  )
}
