import Rehearsal from '../../features/rehearsal/Rehearsal'
import type { RehearsalDraft } from '../../features/rehearsal/rehearsalData'
import SiteLayout from '../SiteLayout'
import { navigateSite, SiteLink } from '../router'
import { Container } from '../ui'
import { HOME } from '../copy/home'
import { RoomScene } from './HomeParts'
import './home.css'

export default function Home({ onSave }: { onSave?: (draft: RehearsalDraft) => Promise<void> }) {
  return (
    <SiteLayout title={HOME.title}>
      <section className="ms-public-hero ms-home-hero" aria-labelledby="public-home-title">
        <Container className="ms-public-hero__grid">
          <div className="ms-public-hero__copy">
            <h1 className="ms-h1" id="public-home-title">{HOME.title}</h1>
            <p>{HOME.description}</p>
            <div className="ms-public-actions">
              <a className="ms-btn ms-btn--primary" href="#try-question">Try a question</a>
              <a className="ms-home-secondary" href="#interview-room">See a sample interview</a>
            </div>
          </div>
          <figure className="ms-home-example">
            <figcaption>Example · SQL interview question</figcaption>
            <p className="ms-home-example__question">How did you check that your SQL query measured conversion correctly?</p>
            <dl>
              <div><dt>First answer</dt><dd><blockquote>I joined sessions to orders.</blockquote></dd></div>
              <div className="ms-home-example__tip"><dt>One suggestion</dt><dd>Name a check you ran before trusting the number.</dd></div>
              <div><dt>Second answer</dt><dd><blockquote>I checked how many distinct sessions were in the data before and after the join.</blockquote></dd></div>
            </dl>
          </figure>
        </Container>
      </section>

      <div id="try-question" className="ms-home-try">
        <Rehearsal embedded onSave={onSave ?? (async () => { navigateSite('/try') })} />
      </div>

      <section className="ms-public-section ms-home-next" id="how-it-works" aria-labelledby="more-practice-heading">
        <Container>
          <h2 className="ms-h2-sm" id="more-practice-heading">More ways to practise</h2>
          <dl className="ms-home-options">
            {HOME.tools.map(tool => <div key={tool.title}><dt>{tool.title}</dt><dd>{tool.detail}</dd></div>)}
          </dl>
          <SiteLink className="ms-home-secondary" href="/practice">Open Practice</SiteLink>
        </Container>
      </section>

      <section className="ms-public-section ms-home-mock" id="interview-room" aria-labelledby="sample-mock-title">
        <Container>
          <h2 className="ms-h2-sm" id="sample-mock-title">Sample mock interview</h2>
          <p>Read a sample answer, the interviewer’s follow-up and the feedback.</p>
          <RoomScene />
        </Container>
      </section>
    </SiteLayout>
  )
}
