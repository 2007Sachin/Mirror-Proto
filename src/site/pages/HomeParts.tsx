import { useState } from 'react'
import { RoomMessage } from '../../components/InterviewRoom'
import { ROOM, SAMPLE_EVALUATION } from '../copy/home'

const nextMove = SAMPLE_EVALUATION.find(item => item.competency === 'result')!

export function RoomScene() {
  const [view, setView] = useState<'transcript' | 'feedback'>('transcript')
  return (
    <figure className="ms-app ms-room-wrap">
      <figcaption className="ms-app__bar"><strong>Data analyst · Sample conversation</strong></figcaption>
      <div className="ms-room__transcript">
        <div className="ms-room__preview-tabs" role="group" aria-label="Interview preview">
          <button type="button" aria-pressed={view === 'transcript'} onClick={() => setView('transcript')}>Transcript</button>
          <button type="button" aria-pressed={view === 'feedback'} onClick={() => setView('feedback')}>Feedback</button>
        </div>
        {view === 'transcript' ? <ol className="ms-room__chat" aria-label={ROOM.label}>
          {ROOM.script.map(({ who, text }) => <RoomMessage key={text} as="li" speaker={who}>{text}</RoomMessage>)}
        </ol> : <div className="ms-room__preview-feedback"><strong>One way to improve</strong><p>{nextMove.fix}</p><span>Sample feedback</span></div>}
      </div>
    </figure>
  )
}
