import { useEffect, useId, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, Check, CircleHelp, RotateCcw } from 'lucide-react'
import type { DrillProps } from '../types'
import { items, statsBriefs } from './items'
import type { StatsBrief, StatsItem } from './items'
import './drill.css'

const stages = ['Question', 'Decide', 'Review'] as const
type Stage = 0 | 1 | 2

function Numbers({ q, brief }: { q: StatsItem; brief?: StatsBrief }) {
  const interval = brief?.interval
  const table = brief?.table
  const display = (value: number) => value.toFixed(2)
  return <div className="stt-data">
    <p>{brief?.context ?? q.scenario}</p>
    {brief?.values && <figure className="stt-values">
      <figcaption>Today’s order values (USD)</figcaption>
      <ul aria-label="Ten order values">{brief.values.map((v, i) => <li key={i}>{v}</li>)}</ul>
    </figure>}
    {table && <table className="stt-data-table">
      <caption>{table.caption}</caption>
      <thead><tr>{table.labels.map(label => <th key={label} scope="col">{label}</th>)}</tr></thead>
      <tbody>{table.rows.map(([first, ...cells]) => <tr key={first}><th scope="row">{first}</th>{cells.map((cell, i) => <td key={i}>{cell}</td>)}</tr>)}</tbody>
    </table>}
    {interval && (() => {
      const min = Math.min(0, interval.lower), max = Math.max(interval.upper, interval.threshold ?? 0)
      const x = (number: number) => 5 + 90 * ((number - min) / (max - min || 1))
      return <figure className="stt-interval">
        <figcaption>95% interval: <strong>{display(interval.lower)} to {display(interval.upper)} points</strong></figcaption>
        <svg viewBox="0 0 360 34" preserveAspectRatio="none" aria-hidden="true" focusable="false">
          <path className="stt-axis" d="M0 17H360" />
          <line className="stt-zero" x1={x(0) * 3.6} x2={x(0) * 3.6} y1="5" y2="29" />
          {interval.threshold != null && <line className="stt-threshold" x1={x(interval.threshold) * 3.6} x2={x(interval.threshold) * 3.6} y1="5" y2="29" />}
          <line className="stt-range" x1={x(interval.lower) * 3.6} x2={x(interval.upper) * 3.6} y1="17" y2="17" />
          <circle className="stt-estimate" cx={x(interval.estimate) * 3.6} cy="17" r="5" />
        </svg>
        <p>● Estimate {display(interval.estimate)} points · Dashed line: no lift{interval.threshold != null && ` · Dotted line: ${display(interval.threshold)}-point target`}</p>
      </figure>
    })()}
  </div>
}

function Exercise({ q, item, onAttempt, onClose }: DrillProps & { q: StatsItem }) {
  const [stage, setStage] = useState<Stage>(0)
  const [pick, setPick] = useState<number | null>(null)
  const [hintUsed, setHintUsed] = useState(false)
  const [hintShown, setHintShown] = useState(false)
  const [attempt, setAttempt] = useState(1)
  const [start, setStart] = useState(Date.now)
  const submitted = useRef(false)
  const heading = useRef<HTMLHeadingElement>(null)
  const titleId = useId()
  const hintId = useId()
  const intro = statsBriefs[q.id]
  const right = pick === q.best

  useEffect(() => { heading.current?.focus() }, [stage, attempt])

  const check = () => {
    if (pick === null || submitted.current) return
    submitted.current = true
    setStage(2)
    onAttempt({
      itemId: item.id, track: 'stats', topic: item.topic, level: item.level, correct: right,
      seconds: Math.min(3600, Math.max(0, Math.round((Date.now() - start) / 1000))),
      hintsUsed: hintUsed ? 1 : 0,
    })
  }
  const retry = () => {
    setPick(null)
    setHintUsed(false)
    setHintShown(false)
    setStart(Date.now())
    setAttempt(value => value + 1)
    submitted.current = false
    setStage(0)
  }

  return <div className="mirror-landing stt">
    <header className="stt-top">
      <div>
        <p className="ml-eyebrow">Stats and A/B testing · {q.topic} · Level {q.level}</p>
        <h1>{q.title}</h1>
      </div>
      {stage !== 2 && <button type="button" className="ml-btn ml-btn--quiet" onClick={onClose}><ArrowLeft size={16} aria-hidden="true"/> Back to practice</button>}
    </header>
    <main className="stt-main">
      <ol className="stt-steps" aria-label="Exercise steps">
        {stages.map((label, i) => <li key={label} aria-current={i === stage ? 'step' : undefined} data-complete={i < stage}>
          <span aria-hidden="true">{i < stage ? <Check size={13} /> : i + 1}</span>{label}
        </li>)}
      </ol>
      <section className="stt-card ml-glass" aria-labelledby={titleId}>
        {stage === 0 && <>
          <div className="stt-task">
            <p className="stt-kicker">{attempt > 1 ? `Practice retry ${attempt - 1}` : `About ${q.minutes} min`}</p>
            <h2 ref={heading} tabIndex={-1} id={titleId}>{q.question}</h2>
          </div>
          <Numbers q={q} brief={intro}/>
          <div className="stt-actions"><button type="button" className="ml-btn" onClick={() => setStage(1)}>Decide <ArrowRight size={16} aria-hidden="true"/></button></div>
        </>}
        {stage === 1 && <>
          <h2 ref={heading} tabIndex={-1} id={titleId}>{q.question}</h2>
          <details className="stt-extra"><summary>View scenario and data</summary><Numbers q={q} brief={intro}/></details>
          {intro && <div className="stt-help">
            <button type="button" className="stt-text-btn" aria-expanded={hintShown} aria-controls={hintId} onClick={() => { setHintUsed(true); setHintShown(shown => !shown) }}>
              <CircleHelp size={16} aria-hidden="true"/> {hintShown ? 'Hide hint' : 'Show a hint'}
            </button>
            <p id={hintId} hidden={!hintShown}>{intro.hint}</p>
          </div>}
          <form onSubmit={e => { e.preventDefault(); check() }}>
            <fieldset className="stt-opts">
              <legend>Choose one answer</legend>
              {q.options.map((o, i) => <label key={i} className={pick === i ? 'stt-opt is-pick' : 'stt-opt'}>
                <input type="radio" name={titleId+'-answer'} checked={pick === i} onChange={() => setPick(i)}/>
                <span>{o.text}</span>
              </label>)}
            </fieldset>
            <div className="stt-actions">
              <button type="submit" className="ml-btn" disabled={pick === null}>Check answer <ArrowRight size={16} aria-hidden="true"/></button>
              <button type="button" className="stt-text-btn" onClick={() => setStage(0)}><ArrowLeft size={15} aria-hidden="true"/> Question</button>
            </div>
          </form>
        </>}
        {stage === 2 && pick !== null && <>
          <p className="stt-kicker">{right ? (hintUsed ? 'Solved with a hint' : 'Solved') : 'Attempt complete'}</p>
          <h2 ref={heading} tabIndex={-1} id={titleId}>{right ? 'That’s right' : 'Not quite'}</h2>
          <p className="stt-summary">{q.summary}</p>
          <div className="stt-review">
            {!right && <div><p className="stt-kicker">Your answer</p><h3>{q.options[pick].text}</h3><p>{q.options[pick].why}</p></div>}
            <div className="stt-best"><p className="stt-kicker">Best answer</p><h3>{q.options[q.best].text}</h3>{right && <p>{q.options[q.best].why}</p>}</div>
          </div>
          {q.working && <details className="stt-extra"><summary>Show the working</summary><ul>{q.working.map(line => <li key={line}>{line}</li>)}</ul></details>}
          {q.options.some((_, i) => i !== pick && i !== q.best) && <details className="stt-extra">
            <summary>Why the answers differ</summary>
            <ul>{!right && <li><strong>Why the best answer works</strong><br/>{q.options[q.best].why}</li>}{q.options.map((option, i) => i === pick || i === q.best ? null : <li key={i}><strong>{option.text}</strong><br/>{option.why}</li>)}</ul>
          </details>}
          <div className="stt-actions">
            <button type="button" className="ml-btn" onClick={onClose}>Back to practice <ArrowRight size={16} aria-hidden="true"/></button>
            {!right && <button type="button" className="stt-text-btn" onClick={retry}><RotateCcw size={16} aria-hidden="true"/> Retry question</button>}
          </div>
        </>}
      </section>
    </main>
  </div>
}

export default function Drill(props: DrillProps) {
  const q = items.find(i => i.id === props.item.id)
  if (!q) return <div className="mirror-landing stt"><p role="alert">This question is not available.</p><button type="button" className="ml-btn" onClick={props.onClose}>Back to practice</button></div>
  return <Exercise key={q.id} q={q} {...props}/>
}
