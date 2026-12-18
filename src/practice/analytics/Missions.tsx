import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, Check } from 'lucide-react'
import { isCorrectNumber, missions, type Challenge } from './missions'
import './missions.css'

type Feedback = { number: boolean; reason: boolean }

function Round({ index, onNext }: { index: number; onNext: () => void }) {
  const mission = missions[index]
  const heading = useRef<HTMLHeadingElement>(null)
  const proof = useRef<HTMLDivElement>(null)
  const [attempt, setAttempt] = useState(0)
  const [load, setLoad] = useState<{ challenge: Challenge } | 'failed' | null>(null)
  const [number, setNumber] = useState('')
  const [reason, setReason] = useState('')
  const [feedback, setFeedback] = useState<Feedback | null>(null)
  const solved = !!feedback?.number && !!feedback.reason
  useEffect(() => {
    heading.current?.focus()
  }, [])
  useEffect(() => {
    let active = true
    mission.load().then(challenge => { if (active) setLoad({ challenge }) }, () => { if (active) setLoad('failed') })
    return () => { active = false }
  }, [mission, attempt])
  useEffect(() => {
    if (solved) proof.current?.focus()
  }, [solved])
  const challenge = load && load !== 'failed' ? load.challenge : null
  return <section className="pam-round" aria-labelledby="pam-mission-title">
    <header><h1 id="pam-mission-title" ref={heading} tabIndex={-1}>{mission.title}</h1><p className="pam-question">{mission.question}</p></header>
    {load === null && <p role="status">Opening the practice data…</p>}
    {load === 'failed' && <div role="status"><p>The local data couldn’t load. Nothing was submitted.</p><button type="button" className="ml-btn ml-btn--quiet" onClick={() => { setLoad(null); setAttempt(count => count + 1) }}>Reload data</button></div>}
    {challenge && <div className="pam-layout">
      <figure className="pam-evidence">
        <table>
          <caption>{challenge.evidence.label}</caption>
          <thead><tr><th scope="col">Group</th>{challenge.evidence.columns.map(col => <th scope="col" key={col}>{col}</th>)}</tr></thead>
          <tbody>{challenge.evidence.rows.map((row, i) => <tr key={i}><th scope="row">{row.label}</th>{row.values.map(({ label, bar }, j) => <td key={j}>{label}{bar !== undefined && <span aria-hidden="true" className="pam-bar"><i style={{ width: `${bar * 100}%` }} /></span>}</td>)}</tr>)}</tbody>
        </table>
        <figcaption>{challenge.evidence.note}</figcaption>
        {!solved && <details className="pam-hint"><summary>Show hint</summary><p>{mission.hint}</p></details>}
      </figure>
      {!solved ? <form className="pam-answer" onSubmit={event => {
        event.preventDefault()
        setFeedback({ number: isCorrectNumber(number, challenge.number, challenge.suffix), reason: reason === challenge.reason })
      }}>
        <h2>Make the call</h2>
        <label htmlFor="pam-number">{mission.numberLabel}</label>
        <input id="pam-number" placeholder={mission.placeholder} inputMode="numeric" required value={number} onChange={event => { setNumber(event.target.value); setFeedback(null) }} />
        <label htmlFor="pam-reason">What explains it?</label>
        <select id="pam-reason" required value={reason} onChange={event => { setReason(event.target.value); setFeedback(null) }}>
          <option value="" disabled>Choose the best explanation</option>
          {mission.reasons.map(option => <option key={option.id} value={option.id}>{option.text}</option>)}
        </select>
        <button className="ml-btn" type="submit">Check answer</button>
        <p className="pam-feedback" role="status">{feedback && (!feedback.number && !feedback.reason ? 'Recheck both the number and your explanation. Try the hint if you’re stuck.' : feedback.number ? 'The number is right. Recheck what caused it.' : 'The explanation is right. Recheck the calculation.')}</p>
      </form> : <div className="pam-answer pam-proof" ref={proof} tabIndex={-1}>
        <p className="pam-proof-label"><Check size={16} aria-hidden="true" /> Mission solved</p>
        <h2>{challenge.answer}</h2>
        <p className="pam-calculation">{challenge.calculation}</p>
        <p>{challenge.proof}</p>
        <button type="button" className="ml-btn" onClick={onNext}>{index + 1 < missions.length ? 'Next mission' : 'Finish missions'}</button>
      </div>}
    </div>}
  </section>
}

function Finish({ onReplay, onBack }: { onReplay: () => void; onBack: () => void }) {
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => { heading.current?.focus() }, [])
  return <section className="pam-finish" aria-labelledby="pam-finish-title">
    <h1 id="pam-finish-title" ref={heading} tabIndex={-1}>All three missions solved</h1>
    <p>You checked for duplicate rows, separated channel mix from conversion and broke a revenue drop into three drivers.</p>
    <div><button type="button" className="ml-btn ml-btn--quiet" onClick={onReplay}>Play again</button><button type="button" className="ml-btn" onClick={onBack}>Back to Practice</button></div>
  </section>
}

export default function Missions({ onBack }: { onBack: () => void }) {
  const [index, setIndex] = useState(0)
  const done = index >= missions.length
  return <div className="pam">
    <div className="pam-top">
      <button type="button" className="ml-btn ml-btn--quiet" onClick={onBack}><ArrowLeft size={16} aria-hidden="true"/> All practice</button>
      <p>{done ? '3 of 3 solved' : `Analytics Missions · ${index + 1} of ${missions.length}`}</p>
    </div>
    <div className="pam-steps" aria-hidden="true">{missions.map((m, i) => <i key={m.title} data-state={i < index ? 'done' : i === index ? 'current' : 'next'} />)}</div>
    {done ? <Finish onReplay={() => setIndex(0)} onBack={onBack} /> : <Round key={index} index={index} onNext={() => setIndex(i => i + 1)} />}
    <p className="pam-note">Synthetic data. Progress resets when you leave.</p>
  </div>
}
