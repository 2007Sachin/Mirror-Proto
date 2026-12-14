import { useState } from 'react'
import Rehearsal from '../../features/rehearsal/Rehearsal'
import type { RehearsalDraft } from '../../features/rehearsal/rehearsalData'
import { navigateSite } from '../router'
import { ArrowRight, AudioLines, BookOpen, Braces, Crosshair, FileText, ListChecks } from 'lucide-react'
import { MeshGradient } from '../MeshGradient'
import SiteLayout from '../SiteLayout'
import { SiteLink } from '../router'
import { Container } from '../ui'
import { HOME } from '../copy/home'
import { EvaluationPanel, RoomScene } from './HomeParts'
import './home.css'

const stepIcons = [Crosshair, AudioLines, ListChecks]
const toolIcons = [FileText, Braces, BookOpen]

const stages = [
  ['Understand the role', 'Bring a job description and see which skills it asks for.'],
  ['Prepare stories', 'Use situation, task, action and result to shape examples from your experience.'],
  ['Practise technical reasoning', 'Clarify, explain your approach, solve, check and communicate the result.'],
  ['Simulate a round', 'Rehearse a screening call or a round based on the job.'],
  ['Review and repeat', 'Use feedback to choose one change and try your answer again.'],
  ['Prepare for interview day', 'Review your stories and the questions you want to ask.'],
]

export default function Home({ onSave }: { onSave?: (draft: RehearsalDraft) => Promise<void> }) {
  const [stage, setStage] = useState(0)
  return (
    <SiteLayout title={HOME.title.join(' ')}>
      <section className="ms-public-hero" aria-labelledby="public-home-title">
        <Container className="ms-public-hero__grid">
          <div className="ms-public-hero__copy">
            <h1 className="ms-h1" id="public-home-title">{HOME.title[0]} <em>{HOME.title[1]}</em> {HOME.title[2]}</h1>
            <p>{HOME.description}</p>
            <div className="ms-public-actions">
              <a className="ms-btn ms-btn--primary" href="#try-question">Try a practice question <ArrowRight size={16} aria-hidden="true" /></a>
              <a href="#interview-room">See the interview room</a>
            </div>
          </div>
          <div className="ms-app" style={{ padding: '2rem' }} aria-label="Typed rehearsal preview">
            <p><strong>Job requirement:</strong> Explain how you use SQL to investigate conversion.</p>
            <p><strong>Question:</strong> How did you design and check your query?</p>
            <p><strong>First answer → one suggestion → second take</strong></p>
            <p>Compare your own words and see what changed.</p>
          </div>
        </Container>
      </section>

      <div id="try-question">
        <Rehearsal embedded onSave={onSave ?? (async () => { navigateSite('/try') })} />
      </div>

      <section className="ms-public-section" id="interview-room" aria-label="Mock interview room preview">
        <Container><h2 className="ms-h2-sm">Mock interview room preview</h2><p>A separate sample of a longer interview.</p><RoomScene /></Container>
      </section>

      <section className="ms-public-section ms-roadmap" aria-labelledby="roadmap-heading">
        <Container>
          <h2 className="ms-h2-sm" id="roadmap-heading">Prepare for the whole interview</h2>
          <div className="ms-roadmap__layout">
            <div className="ms-roadmap__steps" aria-label="Preparation stages">
              {stages.map(([title], index) => (
                <button key={title} type="button" aria-pressed={stage === index} onClick={() => setStage(index)}>{title}</button>
              ))}
            </div>
            <div className="ms-roadmap__detail" aria-live="polite">
              <h3>{stages[stage][0]}</h3><p>{stages[stage][1]}</p>
              <a href="#try-question">Try a question <ArrowRight size={16} aria-hidden="true" /></a>
            </div>
          </div>
        </Container>
      </section>

      <section className="ms-public-section" id="how-it-works"  aria-labelledby="how-heading">
        <Container>
          <h2 className="ms-h2-sm" id="how-heading">How it works</h2>
          <ol className="ms-public-steps">
            {HOME.steps.map((step, index) => {
              const Icon = stepIcons[index]
              return <li key={step.title}><Icon size={25} aria-hidden="true" /><h3>{step.title}</h3><p>{step.detail}</p></li>
            })}
          </ol>
        </Container>
      </section>

      <section className="ms-public-section ms-public-feedback" id="feedback" aria-labelledby="feedback-heading">
        <Container>
          <div className="ms-public-feedback__intro">
            <h2 className="ms-h2-sm" id="feedback-heading">Know what to change next time</h2>
            <p>{HOME.feedback}</p>
          </div>
          <div className="ms-public-feedback__preview">
            <MeshGradient colors={['#d2b5ff', '#fff0d6', '#f3a8c3']} />
            <EvaluationPanel />
          </div>
        </Container>
      </section>

      <section className="ms-public-section" aria-labelledby="tools-heading">
        <Container className="ms-public-tools">
          <h2 className="ms-h2-sm" id="tools-heading">Prepare between interviews</h2>
          <dl>
            {HOME.tools.map((tool, index) => {
              const Icon = toolIcons[index]
              return <div key={tool.title}><dt><Icon size={20} aria-hidden="true" />{tool.title}</dt><dd>{tool.detail}</dd></div>
            })}
          </dl>
        </Container>
      </section>

      <section className="ms-public-section ms-public-close" aria-labelledby="start-heading">
        <Container>
          <h2 className="ms-h2-sm" id="start-heading">Ready to practise?</h2>
          <div className="ms-public-actions">
            <a className="ms-btn ms-btn--primary" href="#try-question">Try a practice question</a>
            <SiteLink href="/login">Sign in</SiteLink>
          </div>
        </Container>
      </section>
    </SiteLayout>
  )
}
