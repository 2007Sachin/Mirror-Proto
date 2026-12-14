import { CLAIMS } from '../../pages/landing/content'
import SiteLayout from '../SiteLayout'
import { Container } from '../ui'
import { SiteLink } from '../router'

const details = [
  { title: 'Practising before sign-up', text: 'The short text rehearsal sends your job requirement and answers to the language-model service for feedback. If you choose to save, a draft is available in this browser for up to 48 hours while you sign in. Your account stores the rehearsal after you choose Save to my account.' },
  { title: 'Voice and transcripts', text: CLAIMS[0] },
  { title: 'Feedback', text: CLAIMS[4] },
  { title: 'Who can see your practice', text: CLAIMS[2] },
  { title: 'Export and deletion', text: CLAIMS[3] },
]

export default function PublicPrivacy() {
  return (
    <SiteLayout title="Privacy">
      <Container size="xs" className="ms-public-privacy">
        <h1 className="ms-h1--md">Privacy at MIRROR</h1>
        {details.map(({ title, text }) => (
          <section key={title}><h2>{title}</h2><p>{text}</p></section>
        ))}
        <SiteLink href="/settings">Open account settings</SiteLink>
      </Container>
    </SiteLayout>
  )
}
