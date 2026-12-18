import { useEffect, useId, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, Check, CircleHelp, RotateCcw } from 'lucide-react'
import type { DrillProps } from '../types'
import { items, statsBriefs } from './items'
import type { StatsBrief, StatsItem } from './items'
import './drill.css'

const stages = ['Question', 'Decide', 'Review'] as const
type Stage = 0 | 1 | 2

function Numbers({ q, brief }: { q: StatsItem; brief?: StatsBrief }) {
  const table = brief?.table
  const cohort = brief?.cohort
  const intervals = [brief?.interval, brief?.secondInterval].filter(interval => interval != null)
  const min = Math.min(0, ...intervals.map(interval => interval.lower))
  const max = Math.max(0, ...intervals.flatMap(interval => [interval.upper, interval.threshold ?? 0]))
  const x = (number: number) => 18 + 324 * ((number - min) / (max - min || 1))
  const display = (value: number) => value.toFixed(2)
  const dataTable = table && <table className="stt-data-table">
    <caption>{table.caption}</caption>
    <thead><tr>{table.labels.map(label => <th key={label} scope="col">{label}</th>)}</tr></thead>
    <tbody>{table.rows.map(([first, ...cells]) => <tr key={first}><th scope="row">{first}</th>{cells.map((cell, i) => <td key={i}>{cell}</td>)}</tr>)}</tbody>
  </table>
  return <div className="stt-data">
    <p>{brief?.context ?? q.scenario}</p>
    {brief?.values && <figure className="stt-values">
      <figcaption>Today’s order values (USD)</figcaption>
      <ul aria-label="Ten order values">{brief.values.map((v, i) => <li key={i}>{v}</li>)}</ul>
    </figure>}
    {cohort && <figure className="stt-cohort">
      <figcaption>Follow-up since the first failed renewal</figcaption>
      <div className="stt-cohort-track" aria-hidden="true">
        <span style={{ width: `${100 * cohort.complete / (cohort.complete + cohort.open)}%` }}/>
      </div>
      <div className="stt-cohort-key"><span><strong>{cohort.complete.toLocaleString('en-US')}</strong> reached day 7</span><span><strong>{cohort.open.toLocaleString('en-US')}</strong> still open</span></div>
    </figure>}
    {dataTable && (brief?.secondInterval
      ? <details className="stt-extra stt-counts"><summary>Show the outcome counts</summary>{dataTable}</details>
      : dataTable)}
    {intervals.length > 0 && <div className="stt-intervals">
      {intervals.length > 1 && <p className="stt-interval-note">Both plots share a percentage-point scale.</p>}
      {intervals.map((interval, index) => <figure className="stt-interval" key={index}>
        {interval.label && <figcaption>{interval.label}</figcaption>}
        <p className={interval.label ? 'stt-interval-range' : 'stt-interval-caption'}>95% interval: <strong>{display(interval.lower)} to {display(interval.upper)} points</strong></p>
        <svg viewBox="0 0 360 34" preserveAspectRatio="none" aria-hidden="true" focusable="false">
          <path className="stt-axis" d="M0 17H360" />
          <line className="stt-zero" x1={x(0)} x2={x(0)} y1="5" y2="29" />
          {interval.threshold != null && <line className="stt-threshold" x1={x(interval.threshold)} x2={x(interval.threshold)} y1="5" y2="29" />}
          <line className="stt-range" x1={x(interval.lower)} x2={x(interval.upper)} y1="17" y2="17" />
          <circle className="stt-estimate" cx={x(interval.estimate)} cy="17" r="5" />
        </svg>
        <p>● Estimate {display(interval.estimate)} points · Dashed: no change{interval.threshold != null && ` · Dotted: ${display(interval.threshold)}-point ${interval.limit ?? 'target'}`}</p>
      </figure>)}
    </div>}
  </div>
}

function Exercise({ q, item, onAttempt, onClose }: DrillProps & { q: StatsItem }) {
  const [stage, setStage] = useState<Stage>(0)
  const [pick, setPick] = useState<number | null>(null)
  const [hintUsed, setHintUsed] = useState(false)
  const [hintShown, setHintShown] = useState(false)
  const [dataShown, setDataShown] = useState(false)
  const [reason, setReason] = useState('')
  const [attempt, setAttempt] = useState(1)
  const [start, setStart] = useState(Date.now)
  const submitted = useRef(false)
  const heading = useRef<HTMLHeadingElement>(null)
  const titleId = useId()
  const hintId = useId()
  const dataId = useId()
  const reasonId = useId()
  const intro = statsBriefs[q.id]
  const lesson = intro?.lesson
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
    setDataShown(false)
    setReason('')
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
            <p className="stt-kicker">{attempt > 1 ? `Practice retry ${attempt - 1}` : lesson?.chapter ?? `About ${q.minutes} min`}</p>
            <h2 ref={heading} tabIndex={-1} id={titleId}>{q.question}</h2>
          </div>
          {lesson && <div className="stt-stakeholder">
            <p className="stt-kicker">{lesson.stakeholder}</p>
            <blockquote>{lesson.request}</blockquote>
          </div>}
          <Numbers q={q} brief={intro}/>
          <div className="stt-actions"><button type="button" className="ml-btn" onClick={() => setStage(1)}>Decide <ArrowRight size={16} aria-hidden="true"/></button></div>
        </>}
        {stage === 1 && <>
          <h2 ref={heading} tabIndex={-1} id={titleId}>{q.question}</h2>
          {lesson && intro ? <>
            <div className="stt-decision-tools">
              <button type="button" className="stt-text-btn" aria-expanded={dataShown} aria-controls={dataId} onClick={() => { setDataShown(shown => !shown); setHintShown(false) }}>
                {dataShown ? 'Hide data' : 'View data'}
              </button>
              <button type="button" className="stt-text-btn" aria-expanded={hintShown} aria-controls={hintId} onClick={() => { setHintUsed(true); setHintShown(shown => !shown); setDataShown(false) }}>
                <CircleHelp size={16} aria-hidden="true"/> {hintShown ? 'Hide guidance' : lesson.helpLabel}
              </button>
            </div>
            <div className="stt-decision-data" id={dataId} hidden={!dataShown}>{dataShown && <Numbers q={q} brief={intro}/>}</div>
            <div className="stt-scaffold" id={hintId} hidden={!hintShown}>
              <p>{intro.hint}</p>
              {lesson.helpSteps && <ol>{lesson.helpSteps.map(step => <li key={step}>{step}</li>)}</ol>}
            </div>
          </> : <>
            <details className="stt-extra"><summary>View scenario and data</summary><Numbers q={q} brief={intro}/></details>
            {intro && <div className="stt-help">
              <button type="button" className="stt-text-btn" aria-expanded={hintShown} aria-controls={hintId} onClick={() => { setHintUsed(true); setHintShown(shown => !shown) }}>
                <CircleHelp size={16} aria-hidden="true"/> {hintShown ? 'Hide hint' : 'Show a hint'}
              </button>
              <p id={hintId} hidden={!hintShown}>{intro.hint}</p>
            </div>}
          </>}
          <form onSubmit={e => { e.preventDefault(); check() }}>
            <fieldset className="stt-opts">
              <legend>Choose one answer</legend>
              {q.options.map((o, i) => <label key={i} className={pick === i ? 'stt-opt is-pick' : 'stt-opt'}>
                <input type="radio" name={titleId+'-answer'} checked={pick === i} onChange={() => setPick(i)}/>
                <span>{o.text}</span>
              </label>)}
            </fieldset>
            {lesson && pick !== null && <div className="stt-reason">
              <label htmlFor={reasonId}>{lesson.reasoning} <span>(Optional)</span></label>
              <input type="text" id={reasonId} value={reason} onChange={event => setReason(event.target.value)} maxLength={240} placeholder="One sentence"/>
              <small>Your note stays here and isn’t graded.</small>
            </div>}
            <div className="stt-actions">
              <button type="submit" className="ml-btn" disabled={pick === null}>Check answer <ArrowRight size={16} aria-hidden="true"/></button>
              <button type="button" className="stt-text-btn" onClick={() => setStage(0)}><ArrowLeft size={15} aria-hidden="true"/> Question</button>
            </div>
          </form>
        </>}
        {stage === 2 && pick !== null && <>
          <p className="stt-kicker">{right ? (hintUsed ? 'Solved with a hint' : 'Solved') : 'Attempt complete'}</p>
          <h2 ref={heading} tabIndex={-1} id={titleId}>{right ? 'That’s right' : 'Not quite'}</h2>
          {!lesson && <p className="stt-summary">{q.summary}</p>}
          <div className="stt-review">
            {!right && <div><p className="stt-kicker">Your answer</p><h3>{q.options[pick].text}</h3><p>{q.options[pick].why}</p></div>}
            <div className="stt-best"><p className="stt-kicker">Best answer</p><h3>{q.options[q.best].text}</h3>{right && !lesson && <p>{q.options[q.best].why}</p>}</div>
          </div>
          {lesson && <dl className="stt-takeaway">
            <div><dt>What the numbers support</dt><dd>{lesson.supported}</dd></div>
            <div><dt>What they don’t tell us</dt><dd>{lesson.uncertain}</dd></div>
            <div><dt>Next action</dt><dd>{lesson.next}</dd></div>
            {reason.trim() && <div><dt>Your note (not graded)</dt><dd>{reason.trim()}</dd></div>}
          </dl>}
          {q.working && <details className="stt-extra"><summary>Show the working</summary><ul>{q.working.map(line => <li key={line}>{line}</li>)}</ul></details>}
          {q.options.some((_, i) => i !== pick && i !== q.best) && <details className="stt-extra">
            <summary>Why the answers differ</summary>
            <ul>{!right && !lesson && <li><strong>Why the best answer works</strong><br/>{q.options[q.best].why}</li>}{q.options.map((option, i) => i === pick || i === q.best ? null : <li key={i}><strong>{option.text}</strong><br/>{option.why}</li>)}</ul>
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
