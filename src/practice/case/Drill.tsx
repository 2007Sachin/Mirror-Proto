import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import type { QueryResult } from '../../pages/target/sqlEngine'
import { cancelSql, disposeSql, runSql, warmSql } from '../sql/worker/sqlRunner'
import type { DrillProps } from '../types'
import { cases, type Pick } from './data'
import './drill.css'

// a wrapper, so the render-purity lint sees the clock read in a handler as such
const nowMs = () => Date.now()

function ResultTable({ result }: { result: QueryResult }) {
  if ('error' in result) return <p className="csd-error">{result.error}</p>
  if (!result.rows.length) return <p className="csd-note">The query ran and returned no rows.</p>
  return <>
    <div className="csd-table-wrap" tabIndex={0} role="region" aria-label="Query result">
      <table><thead><tr>{result.columns.map(c => <th key={c}>{c}</th>)}</tr></thead>
        <tbody>{result.rows.map((r, i) => <tr key={i}>{r.map((v, j) => <td key={j}>{v === null ? <i>NULL</i> : String(v)}</td>)}</tr>)}</tbody></table>
    </div>
    {result.truncated
      ? <p className="csd-note">Showing the first {result.rows.length} rows.</p>
      : result.total > result.rows.length && <p className="csd-note">Showing the first {result.rows.length} of {result.total} rows.</p>}
  </>
}

function Choices({ name, legend, opts, value, onPick }: {
  name: string; legend: string; opts: Pick[]; value: string | null; onPick(id: string): void
}) {
  return <fieldset className="csd-opts">
    <legend>{legend}</legend>
    {opts.map(o => <label key={o.id} className={`csd-opt ${value === o.id ? 'is-pick' : ''}`}>
      <input type="radio" name={name} checked={value === o.id} onChange={() => onPick(o.id)} />
      <span>{o.text}</span>
    </label>)}
  </fieldset>
}

const steps = ['Inspect data', 'Decide', 'Debrief'] as const
type Step = 0 | 1 | 2

export default function Drill({ item, onAttempt, onClose }: DrillProps) {
  const c = cases.find(x => x.id === item.id)
  const [ready, setReady] = useState(false)
  const [running, setRunning] = useState(false)
  const [loadFailed, setLoadFailed] = useState(false)
  const [loadTry, setLoadTry] = useState(0)
  const [query, setQuery] = useState('')
  const [showSql, setShowSql] = useState(() => !c?.teaching?.exhibit)
  const [result, setResult] = useState<QueryResult | null>(null)
  const [cause, setCause] = useState<string | null>(null)
  const [rec, setRec] = useState<string | null>(null)
  const [note, setNote] = useState('') // ponytail: kept in this component only, never sent or graded
  const [done, setDone] = useState(false)
  const [step, setStep] = useState<Step>(0)
  const [hintSeen, setHintSeen] = useState(false)
  const stepHeading = useRef<HTMLHeadingElement>(null)
  const [start] = useState(Date.now)
  const sent = useRef(false)
  const busy = useRef(false)

  useEffect(() => {
    let live = true
    if (c) warmSql(`case:${c.id}`).then(() => { if (live) setReady(true) }, () => { if (live) setLoadFailed(true) })
    return () => { live = false }
  }, [c, loadTry])
  useEffect(() => disposeSql, []) // end the SQL worker when this screen closes

  if (!c) return <div className="mirror-landing csd"><p className="csd-error" role="alert">This case is not available.</p><button className="ml-btn" onClick={onClose}>Back</button></div>

  const move = (next: Step) => {
    setStep(next)
    if (next !== step) requestAnimationFrame(() => stepHeading.current?.focus())
  }
  const run = async (sql = query) => {
    if (!ready || busy.current || !sql.trim()) return
    busy.current = true
    setRunning(true)
    try { setResult(await runSql(`case:${c.id}`, sql)) } finally { busy.current = false; setRunning(false) }
  }
  const finish = () => {
    if (!cause || !rec || sent.current) return
    sent.current = true
    setDone(true)
    move(2)
    onAttempt({
      itemId: item.id, track: 'case', topic: item.topic, level: item.level,
      correct: cause === c.cause && c.recs.find(r => r.id === rec)?.kind === 'best',
      seconds: Math.min(3600, Math.round((nowMs() - start) / 1000)),
      hintsUsed: hintSeen ? 1 : 0,
    })
  }
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); void run() }
  }
  const gotCause = cause === c.cause
  const gotRec = c.recs.find(r => r.id === rec)?.kind === 'best'

  const teaching = c.teaching
  const exhibit = teaching?.exhibit
  const bestCause = c.causes.find(o => o.id === c.cause)
  const bestRec = c.recs.find(o => o.kind === 'best')
  const chosenCause = c.causes.find(o => o.id === cause)
  const chosenRec = c.recs.find(o => o.id === rec)

  return <div className="mirror-landing csd">
    <header className="csd-top">
      <div><p className="ml-eyebrow">Case simulator · {c.topic} · Level {c.level}</p><h1>{c.title}</h1></div>
      <button className="ml-btn ml-btn--quiet" onClick={onClose}>Back</button>
    </header>
    <main className="csd-main">
      <nav className="csd-progress" aria-label="Case steps">
        {steps.map((label, index) => <button key={label} type="button" aria-current={step === index ? 'step' : undefined}
          disabled={index === 2 && !done} onClick={() => move(index as Step)}><span>{index + 1}</span>{label}</button>)}
      </nav>
      {step === 0 && <section className="csd-stage ml-glass" aria-labelledby="csd-step-heading">
        <h2 id="csd-step-heading" ref={stepHeading} tabIndex={-1}>Inspect data</h2>
        <div className="csd-inspect">
          <aside className="csd-side">
            <p className="csd-from">Message from the {c.from}</p>
            <p className="csd-brief">“{c.brief}”</p>
            <details className="csd-schema">
              <summary>Tables and columns ({c.tables.length})</summary>
              {c.tables.map(t => <div className="csd-schema-table" key={t.name}><b>{t.name}</b><p>{t.columns.join(' · ')}</p></div>)}
            </details>
            {teaching && <details className="csd-schema">
              <summary>Frame → Inspect → Compare → Recommend</summary>
              <dl className="csd-method">
                <div><dt>Frame</dt><dd>{teaching.frame}</dd></div>
                <div><dt>Inspect</dt><dd>{teaching.inspect}</dd></div>
                <div><dt>Compare</dt><dd>{teaching.compare}</dd></div>
                <div><dt>Recommend</dt><dd>{teaching.recommend}</dd></div>
              </dl>
            </details>}
            <details className="csd-schema" onToggle={e => { if (e.currentTarget.open) setHintSeen(true) }}>
              <summary>{teaching?.analogy ? 'Worked example and a nudge' : 'Need a nudge?'}</summary>
              {teaching?.analogy && <p className="csd-text">{teaching.analogy}</p>}
              <p className="csd-note">{teaching?.hint ?? 'Pick one breakdown to check whether the headline number is hiding a change in a specific group. Compare that group with the rest before deciding.'}</p>
            </details>
          </aside>
          <div className="csd-work">
            {exhibit && <>
              <table className="csd-exhibit">
                <caption>Trial activity · people, not attempts</caption>
                <thead><tr><th scope="col">Step</th><th scope="col">Earlier</th><th scope="col">Recent</th></tr></thead>
                <tbody>{exhibit.map(row => <tr key={row.label}>
                  <th scope="row">{row.label}</th>
                  <td>{row.current}<span className="csd-meter" aria-hidden="true"><span style={{ width: `${row.current}%` }} /></span></td>
                  <td>{row.recent}<span className="csd-meter" aria-hidden="true"><span style={{ width: `${row.recent}%` }} /></span></td>
                </tr>)}</tbody>
              </table>
              <button type="button" className="csd-link" aria-expanded={showSql} onClick={() => setShowSql(n => !n)}>
                {showSql ? 'Hide SQL editor' : 'Open SQL editor (optional)'}
              </button>
            </>}
            {showSql && <div>
            <label className="csd-q" htmlFor="csd-query">SQL query</label>
            <textarea className="csd-editor" id="csd-query" spellCheck={false} autoCapitalize="off" autoCorrect="off" value={query}
              placeholder="SELECT ..." onChange={e => setQuery(e.target.value)} onKeyDown={onKey} />
            <div className="csd-row">
              <button className="ml-btn" disabled={!ready || running || !query.trim()} onClick={() => void run()}>Run</button>
              {running && <button className="ml-btn ml-btn--quiet" onClick={cancelSql}>Cancel</button>}
              <span className="csd-note" role="status">{loadFailed ? '' : running ? 'Running…' : ready ? 'Ctrl or Cmd + Enter to run' : 'Setting up the case data…'}</span>
            </div>
            {loadFailed && <p className="csd-error" role="alert">The case data did not load. <button className="csd-link" onClick={() => { setLoadFailed(false); setLoadTry(n => n + 1) }}>Retry</button></p>}
            <div className="csd-results" aria-live="polite">
              <h3>Results</h3>
              {result ? <ResultTable result={result} /> : <p className="csd-note">Run a query to see results here.</p>}
            </div>
            </div>}
          </div>
        </div>
        <div className="csd-footer"><span className="csd-note">{exhibit && !showSql ? 'Use the exhibit or SQL. Both lead to the same decision.' : 'Your query and results stay here when you move ahead.'}</span><button className="ml-btn csd-primary" onClick={() => move(done ? 2 : 1)}>{done ? 'Return to debrief' : 'Continue to decide'}</button></div>
      </section>}

      {step === 1 && <section className="csd-stage ml-glass" aria-labelledby="csd-step-heading">
        <h2 id="csd-step-heading" ref={stepHeading} tabIndex={-1}>Decide</h2>
        {done ? <>
          <p className="csd-text">You’ve already submitted this case. Your choices and feedback are in the debrief.</p>
          <div className="csd-footer"><button className="ml-btn ml-btn--quiet" onClick={() => move(0)}>Revisit SQL</button><button className="ml-btn csd-primary" onClick={() => move(2)}>Open debrief</button></div>
        </> : <>
          <div className="csd-decisions">
            <Choices name="csd-cause" legend="What’s the most likely cause?" opts={c.causes} value={cause} onPick={setCause} />
            <Choices name="csd-rec" legend="What should the team do next?" opts={c.recs} value={rec} onPick={setRec} />
          </div>
          <details className="csd-schema">
            <summary>Add a one-line conclusion (optional)</summary>
            <label className="csd-note" htmlFor="csd-note">Private practice note. Not graded by AI or included in your score.</label>
            <textarea id="csd-note" className="csd-note-box" rows={2} maxLength={240} value={note} onChange={e => setNote(e.target.value)} placeholder={teaching?.starter ?? "The data points to… I recommend…"} />
          </details>
          <div className="csd-footer"><button className="ml-btn ml-btn--quiet" onClick={() => move(0)}>Back to data</button><button className="ml-btn csd-primary" disabled={!cause || !rec} onClick={finish}>Finish the case</button></div>
        </>}
      </section>}

      {step === 2 && <section className="csd-stage ml-glass" aria-labelledby="csd-step-heading">
        <h2 id="csd-step-heading" ref={stepHeading} tabIndex={-1}>Debrief</h2>
        <div className="csd-finding"><p className="csd-from">Key finding</p><p className="csd-text">{c.debrief.cause}</p></div>
        <div className="csd-decisions csd-feedback">
          <div><h3>Diagnosis · {gotCause ? 'Right' : 'Not quite'}</h3>
            {!gotCause && <p className="csd-text"><b>Your pick:</b> {chosenCause?.why}</p>}
            <p className="csd-text"><b>What to look for:</b> {bestCause?.text} {bestCause?.why}</p></div>
          <div><h3>Recommendation · {gotRec ? 'Right' : 'Not quite'}</h3>
            {!gotRec && <p className="csd-text"><b>Your pick:</b> {chosenRec?.why}</p>}
            <p className="csd-text"><b>Next action:</b> {bestRec?.text} {bestRec?.why}</p></div>
        </div>
        {teaching && <div className="csd-finding csd-memo"><p className="csd-from">Model memo</p><p className="csd-text">{teaching.memo}</p></div>}
        <details className="csd-schema">
          <summary>{teaching ? 'See the checks in SQL' : 'See the evidence queries and a strong answer'}</summary>
          {c.debrief.queries.map(q => <div key={q.label} className="csd-example">
            <h3>{q.label}</h3><pre className="csd-code" tabIndex={0}>{q.sql}</pre>
            <button className="ml-btn ml-btn--quiet" onClick={() => { setQuery(q.sql); setShowSql(true); move(0); if (ready) void run(q.sql) }}>{ready ? 'Run this query' : 'Open query in editor'}</button>
          </div>)}
          {!teaching && <><h3>What a strong answer says</h3><p className="csd-text">{c.debrief.strong}</p></>}
          {note.trim() && <><h3>Your conclusion</h3><p className="csd-text">{note}</p></>}
        </details>
        <div className="csd-footer"><button className="ml-btn ml-btn--quiet" onClick={() => move(0)}>Revisit SQL</button><button className="ml-btn csd-primary" onClick={onClose}>Back to cases</button></div>
      </section>}
    </main>
  </div>
}
