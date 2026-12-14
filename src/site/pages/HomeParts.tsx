import { useState } from 'react'
import { ArrowUpRight, Captions, Mic, MessageSquare, PhoneOff } from 'lucide-react'
import { RoomMessage, RoomOrb } from '../../components/InterviewRoom'
import { DIMENSION, LEVEL } from '../../features/sessions/evaluation'
import { ROOM, SAMPLE_EVALUATION } from '../copy/home'

const nextMove = SAMPLE_EVALUATION.find(item => item.competency === 'result')!

export function RoomScene() {
  const [view, setView] = useState<'transcript' | 'feedback'>('transcript')
  return (
    <figure className="ms-app ms-room-wrap">
      <figcaption className="ms-app__bar">
        <strong>Interview room</strong>
        <span className="ms-room__role">Data analyst preview</span>
      </figcaption>
      <div className="ms-room">
        <div className="ms-room__stage room-stage">
          <RoomOrb state="thinking" />
          <span className="room-state">Question 2</span>
          <p className="ms-room__question">{ROOM.script[2].text}</p>
          <div className="ms-room__controls" aria-hidden="true">
            <span><Mic size={17} />Speak</span>
            <span><Captions size={17} />Captions</span>
            <span><MessageSquare size={17} />Chat</span>
            <span className="ms-room__end"><PhoneOff size={17} />End</span>
          </div>
        </div>
        <div className="ms-room__transcript">
          <div className="ms-room__preview-tabs" aria-label="Interview preview">
            <button type="button" aria-pressed={view === 'transcript'} onClick={() => setView('transcript')}>Transcript</button>
            <button type="button" aria-pressed={view === 'feedback'} onClick={() => setView('feedback')}>Feedback</button>
          </div>
          {view === 'transcript' ? <ol className="ms-room__chat" aria-label={ROOM.label}>
            {ROOM.script.map(({ who, text }) => <RoomMessage key={text} as="li" speaker={who}>{text}</RoomMessage>)}
          </ol> : <div className="ms-room__preview-feedback"><strong>One way to improve</strong><p>{nextMove.fix}</p><span>Sample feedback</span></div>}
        </div>
      </div>
    </figure>
  )
}

export function EvaluationPanel() {
  return (
    <div className="ms-app ms-feedback-example">
      <div className="ms-app__bar"><strong>Sample feedback</strong><span>Data analyst interview</span></div>
      <div className="ms-feedback-example__body">
        <div className="ms-feedback-example__quote">
          <h3>What you said</h3>
          <blockquote>{nextMove.quote}</blockquote>
          <p>{nextMove.observation}</p>
        </div>
        <div className="ms-feedback-example__next">
          <h3><ArrowUpRight size={18} aria-hidden="true" /> Try this next</h3>
          <p>{nextMove.fix}</p>
        </div>
      </div>
      <dl className="ms-feedback-example__levels" aria-label="Your evaluation">
        {SAMPLE_EVALUATION.map(item => (
          <div key={item.competency}><dt>{DIMENSION[item.competency].label}</dt><dd>{LEVEL[item.level].word}</dd></div>
        ))}
      </dl>
    </div>
  )
}
