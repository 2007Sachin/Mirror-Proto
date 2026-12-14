import { SiteLink } from './router'
import { Container } from './ui'

export default function Footer() {
  return (
    <footer className="ms-public-footer">
      <Container>
        <SiteLink href="/" aria-label="MIRROR home">MIRROR</SiteLink>
        <SiteLink href="/legal/privacy">Privacy</SiteLink>
      </Container>
    </footer>
  )
}
