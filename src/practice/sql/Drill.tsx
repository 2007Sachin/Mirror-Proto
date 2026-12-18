import PageSkeleton from '../../ui/PageSkeleton'
import { Suspense, lazy, useContext, useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { modules } from './curriculum'
import { isConceptId } from './concepts/logic'
import { scenes } from './scenes'
import './path.css'
import { sameResult, type QueryResult } from '../../pages/target/sqlEngine'
import { cancelSql, disposeSql, isStopped, runSql, warmSql } from './worker/sqlRunner'
import type { DrillProps } from '../types'
import { practiceTables } from './db'
import { problems } from './problems'
import { QueryExplainer, TablePeek } from './explain'
import { compareText, diffRows, diffText, sameSql, surprised, tablesIn, type Confidence, type Expect } from './lesson/logic'
import ExplainAloud from './aloud/ExplainAloud'
import { useSavedExplain } from './aloud/useSavedExplain'
import { MissionRunContext } from './missionRun'
import './drill.css'

function ResultTable({ result }: { result: QueryResult }) {
  if ('error' in result) return <p className="sqd-error">{result.error}</p>
  if (!result.rows.length) return <p className="sqd-note">The query ran and returned no rows.</p>
  return <>
    <div className="sqd-table-wrap" tabIndex={0} role="region" aria-label="Query result">
      <table><thead><tr>{result.columns.map(c => <th key={c}>{c}</th>)}</tr></thead>
        <tbody>{result.rows.map((r, i) => <tr key={i}>{r.map((v, j) => <td key={j}>{v === null ? <i>NULL</i> : String(v)}</td>)}</tr>)}</tbody></table>
    </div>
    {result.truncated
      ? <p className="sqd-note">Showing the first {result.rows.length} rows.</p>
      : result.total > result.rows.length && <p className="sqd-note">Showing the first {result.rows.length} of {result.total} rows.</p>}
  </>
}

const Skeleton = ({ label }: { label: string }) => <p className="sqd-skel" role="status">{label}</p>

const EXPECTS: { key: 'zero' | 'one' | 'few' | 'many'; label: string }[] = [
  { key: 'zero', label: 'None' }, { key: 'one', label: 'One' }, { key: 'few', label: 'A few' }, { key: 'many', label: 'Many' },
]
const CONF: { key: Confidence; label: string }[] = [
  { key: 'guess', label: 'Guess' }, { key: 'fairly', label: 'Fairly sure' }, { key: 'certain', label: 'Certain' },
]
type Tab = 'result' | 'watch' | 'notes'
const TABS: { key: Tab; label: string }[] = [{ key: 'result', label: 'Result' }, { key: 'watch', label: 'Visualize' }, { key: 'notes', label: 'Notes' }]

function SqlDrill({ item, onAttempt, onClose }: DrillProps) {
  const mission = useContext(MissionRunContext)
  const editor = useRef<HTMLTextAreaElement>(null)
  const brief = useRef<HTMLHeadingElement>(null)
  const review = useRef<HTMLHeadingElement>(null)
  const visualOpener = useRef<HTMLButtonElement>(null)
  const sceneDialog = useRef<HTMLDialogElement>(null)
  const [runs, setRuns] = useState(0)
  const problem = problems.find(p => p.id === item.id)
  const [ready, setReady] = useState(false)
  const [running, setRunning] = useState(false)
  const [loadFailed, setLoadFailed] = useState(false)
  const [loadTry, setLoadTry] = useState(0)
  const [query, setQuery] = useState('')
  const [result, setResult] = useState<QueryResult | null>(null)
  const [want, setWant] = useState<QueryResult | null>(null)
  const [ranSql, setRanSql] = useState('')
  const [verdict, setVerdict] = useState<'solved' | 'not-yet' | null>(null)
  const [hintStage, setHintStage] = useState(0) // 0 none, 1 nudge, 2 hint
  const [idea, setIdea] = useState(false)
  const [solution, setSolution] = useState<QueryResult | null>(null)
  const [start] = useState(Date.now)
  const busy = useRef(false)
  // lesson state: all in memory, per problem, never sent anywhere
  const [dataOpen, setDataOpen] = useState(false)
  const [skipPredict, setSkipPredict] = useState(true)
  const [expect, setExpect] = useState<Expect | null>(null)
  const [num, setNum] = useState('')
  const [conf, setConf] = useState<Confidence | null>(null)
  const [firstTotal, setFirstTotal] = useState<number | null>(null)
  const [watching, setWatching] = useState<'yours' | 'model'>('yours')
  const [thought, setThought] = useState('')
  const [tab, setTab] = useState<Tab>('result')
  const [mob, setMob] = useState<'q' | 'a' | 'r'>('q')
  const [aloud, setAloud] = useState(false) // the spoken round is open (it reports no attempt)
  const savedAloud = useSavedExplain(item.id)

  useEffect(() => {
    let live = true
    warmSql('practice').then(() => { if (live) setReady(true) }, () => { if (live) setLoadFailed(true) })
    return () => { live = false }
  }, [loadTry])
  useEffect(() => disposeSql, []) // end the SQL worker when this screen closes
  useEffect(() => {
    if (idea && !sceneDialog.current?.open) sceneDialog.current?.showModal()
  }, [idea])

  const openPane = (pane: 'q' | 'a' | 'r', focus = false) => {
    setMob(pane)
    if (focus) requestAnimationFrame(() => {
      if (pane === 'a') editor.current?.focus()
      if (pane === 'q') brief.current?.focus()
      if (pane === 'r') review.current?.focus()
    })
  }

  if (!problem) return <div className="mirror-landing sqd sqd--gone"><p className="sqd-error" role="alert">This problem is not available.</p><button className="ml-btn" onClick={onClose}>Back</button></div>

  const run = async () => {
    if (!ready || busy.current || !query.trim()) return
    busy.current = true
    setRunning(true)
    try {
      const got = await runSql('practice', query)
      if (isStopped(got)) return // cancelled: not an attempt or a replacement for prior feedback
      const expected = await runSql('practice', problem.solution)
      if (isStopped(expected)) return
      const ok = sameResult(got, expected, problem.ordered)
      setResult(got)
      setWant(expected)
      setRanSql(query)
      setVerdict(ok ? 'solved' : 'not-yet')
      setTab('result')
      setRuns(n => n + 1)
      openPane('r', !window.matchMedia('(min-width: 1000px)').matches)
      if (firstTotal === null && !('error' in got)) setFirstTotal(got.total)
      if (ok) setWatching('yours')
      onAttempt({
        itemId: item.id, track: 'sql', topic: item.topic, level: item.level,
        correct: ok && solution === null, // solution viewed: never solved
        seconds: Math.min(3600, Math.round((Date.now() - start) / 1000)),
        hintsUsed: hintStage,
      })
    } finally {
      busy.current = false
      setRunning(false)
    }
  }

  const showHint = () => setHintStage(s => Math.min(2, s + 1))
  // ponytail: `explain` is an optional problems.ts field; read through a cast so this compiles with or without it
  const explain = (problem as { explain?: string }).explain
  const ownerMod = modules.find(m => m.problemIds.includes(problem.id))
  const Scene = ownerMod?.sceneId ? scenes[ownerMod.sceneId] : undefined
  const showSolution = async () => {
    if (!ready || busy.current) return
    busy.current = true
    setRunning(true)
    try {
      const r = await runSql('practice', problem.solution)
      if (isStopped(r)) return
      setSolution(r)
      setTab('notes')
      openPane('r', true)
    } finally {
      busy.current = false
      setRunning(false)
    }
  }
  const tables = tablesIn(problem.solution, practiceTables.map(t => t.name))
  const tableNames = problem.tables?.length ? problem.tables : tables

  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); void run() }
  }
  const onTabKey = (e: KeyboardEvent<HTMLButtonElement>) => {
    const i = TABS.findIndex(t => t.key === tab)
    const n = e.key === 'ArrowRight' ? (i + 1) % TABS.length : e.key === 'ArrowLeft' ? (i + TABS.length - 1) % TABS.length : -1
    if (n < 0) return
    e.preventDefault()
    setTab(TABS[n].key)
    document.getElementById(`sqd-tab-${TABS[n].key}`)?.focus()
  }

  const pickNum = (v: string) => {
    setNum(v)
    const n = Number(v)
    setExpect(v.trim() !== '' && Number.isInteger(n) && n >= 0 && n < 100000 ? { kind: 'number', n } : null)
  }

  const solved = verdict === 'solved'
  const modelVisible = solved || solution !== null
  const ranOk = result !== null && !('error' in result)
  const compare = expect && firstTotal !== null ? compareText(expect, firstTotal) : null
  const surprise = expect && conf && firstTotal !== null && surprised(expect, conf, firstTotal)
  const diff = verdict === 'not-yet' && result && want ? diffRows(result, want) : null
  const colsDiffer = !!(result && want && !('error' in result) && !('error' in want) && result.columns.join() !== want.columns.join())
  const delta = diff && result && want && !('error' in result) && !('error' in want)
    ? result.truncated
      ? ['This result is too large to compare. Narrow it to the requested rows.']
      : result.columns.length !== want.columns.length
        ? [`Your query selected ${result.columns.length} columns; the task needs ${want.columns.length}. Check the Return field.`]
        : problem.ordered && diff.gotCount === diff.wantCount && !diff.missingN && !diff.extraN
          ? ['The rows match, but their order does not. Check the sort direction and tie-breakers in the question.']
          : diffText(diff, colsDiffer)
    : []
  const nudge = tableNames.length > 1
    ? 'Find which input table holds each column you need in the result.'
    : 'Name which rows to keep and which columns to return before writing SQL.'
  const differs = !sameSql(ranSql, problem.solution)
  const watchSql = watching === 'model' ? problem.solution : ranSql
  const predictOpen = verdict === null && !skipPredict
  const currentStep = mob
  const mark = solution ? 'Matched with reference' : hintStage ? 'Solved with a hint' : runs === 1 ? 'Solved on the first try' : 'Solved'
  const placeholder = 'SELECT …\nFROM …\n-- Add the conditions the task asks for'

  return <div className="mirror-landing sqd" data-mob={mob}>
    <header className="sqd-top">
      <div className="sqd-head">
        <span className="sqd-crumb">SQL mission · Level {problem.level}{mission && mission.total > 1 ? ` · ${mission.position} of ${mission.total}` : ''}</span>
        <h1>{problem.title}</h1>
        <span className="sqd-meta"><span className="sqd-tag">{mission?.timeLeft != null ? `${mission.timeLeft} min left` : `About ${problem.minutes} min`}</span></span>
      </div>
      <button className="sqd-btn sqd-exit" onClick={onClose}>Exit drill</button>
    </header>
    <div className="sqd-progress" role="group" aria-label="Mission steps">
      {([{ id: 'q', name: 'Question' }, { id: 'a', name: 'Write SQL' }, { id: 'r', name: 'Review' }] as const).map((step, i) =>
        <button key={step.id} type="button" className="sqd-step" aria-current={currentStep === step.id ? 'step' : undefined}
          aria-pressed={mob === step.id} disabled={step.id === 'r' && !result && !solution && hintStage < 2} onClick={() => openPane(step.id, true)}>
          <span aria-hidden="true">{i + 1}</span>{step.name}
        </button>
      )}
    </div>
    {idea && Scene && <dialog ref={sceneDialog} className="sqd-drawer-panel" aria-label={ownerMod?.title ?? 'Visual example'} onClose={() => { setIdea(false); visualOpener.current?.focus() }}>
      <button className="sqd-btn" autoFocus onClick={() => sceneDialog.current?.close()}>Close visual</button>
      <Suspense fallback={<Skeleton label="Opening the visual example…" />}><Scene /></Suspense>
    </dialog>}
    <div className="sqd-body">
      <aside className="sqd-brief" aria-label="The question">
        <div className="sqd-card-head"><h2 ref={brief} tabIndex={-1}>Your task</h2><span>{problem.topic}</span></div>
        <p className="sqd-task">{problem.prompt}</p>
        {problem.scenario && <p className="sqd-scenario">{problem.scenario}</p>}
        {(tableNames.length > 0 || problem.output) && <div className="sqd-map" aria-label="Inputs and expected output">
          {tableNames.length > 0 && <div><h3>Input tables</h3><ul>{tableNames.map(t => <li key={t}><code>{t}</code></li>)}</ul></div>}
          {problem.output && <div><h3>Return</h3><code>{problem.output}</code></div>}
        </div>}
        {!!problem.edgeCases?.length && <details className="sqd-follow sqd-rules"><summary>Rules to keep in mind</summary>
          <ul className="sqd-bullets">{problem.edgeCases.map(rule => <li key={rule}>{rule}</li>)}</ul>
        </details>}
        <div className="sqd-brief-actions">
          {tableNames.length > 0 && <button type="button" className="sqd-btn" aria-expanded={dataOpen} aria-controls="sqd-sample" onClick={() => setDataOpen(x => !x)}>{dataOpen ? 'Hide sample rows' : 'See sample rows'}</button>}
          {Scene && <button type="button" ref={visualOpener} className="sqd-btn" onClick={() => setIdea(true)}>Visual example</button>}
          {hintStage < 2 && <button type="button" className="sqd-btn" aria-controls="sqd-coaching" onClick={showHint}>{hintStage === 0 ? 'Get a nudge' : 'Show a stronger hint'}</button>}
          {hintStage === 2 && !solution && <button type="button" className="sqd-link" onClick={() => { setTab('notes'); openPane('r', true) }}>Need the reference?</button>}
        </div>
        <div id="sqd-coaching" aria-live="polite">
          {hintStage >= 1 && <p className="sqd-hint"><b>{hintStage === 1 ? 'Nudge.' : 'Hint.'}</b> {hintStage === 1 ? nudge : problem.hint}</p>}
        </div>
        <div id="sqd-sample" hidden={!dataOpen}>
          {dataOpen && <Suspense fallback={<Skeleton label="Loading sample rows…" />}><TablePeek tables={tableNames} maxRows={3} /></Suspense>}
        </div>
        <button type="button" className="sqd-run sqd-write-mobile" onClick={() => openPane('a', true)}>Write my query</button>
      </aside>

      <section className="sqd-work" aria-label="Your query">
        <div className="sqd-editor-block">
        <div className="sqd-card-head"><label htmlFor="sqd-query">Write your SQL</label><button type="button" className="sqd-link sqd-brief-mobile" onClick={() => openPane('q', true)}>Question &amp; hints</button></div>
        {predictOpen && <div className="sqd-predict" role="group" aria-label="Predict first">
          <span className="sqd-lbl">Rows back?</span>
          <div className="sqd-chips" role="group" aria-label="Expected number of rows">
            {EXPECTS.map(o => <button key={o.key} className="sqd-chip" aria-pressed={expect?.kind === o.key} onClick={() => { setNum(''); setExpect({ kind: o.key }) }}>{o.label}</button>)}
            <input className="sqd-num" inputMode="numeric" placeholder="or a number" value={num} onChange={e => pickNum(e.target.value.replace(/\D/g, ''))} aria-label="Expected number of rows" />
          </div>
          <span className="sqd-lbl">How sure?</span>
          <div className="sqd-chips" role="group" aria-label="How sure you are">
            {CONF.map(o => <button key={o.key} className="sqd-chip" aria-pressed={conf === o.key} onClick={() => setConf(o.key)}>{o.label}</button>)}
          </div>
          <button className="sqd-link" onClick={() => setSkipPredict(true)}>Skip</button>
        </div>}

        <textarea ref={editor} id="sqd-query" className="sqd-editor" spellCheck={false} autoCapitalize="off" autoCorrect="off" value={query}
          placeholder={placeholder} onChange={e => setQuery(e.target.value)} onKeyDown={onKey} />

        <div className="sqd-actions">
          <button className="sqd-run" disabled={!ready || running || !query.trim()} onClick={() => void run()}>Run query</button>
          {running && <button className="sqd-btn" onClick={cancelSql}>Cancel</button>}
          <button className="sqd-chip" aria-pressed={!skipPredict} hidden={verdict !== null} onClick={() => setSkipPredict(v => !v)}>Predict rows</button>
          <span className="sqd-note" role="status">{loadFailed ? '' : running ? 'Running…' : ready ? 'Ctrl / ⌘ + Enter to run' : 'Setting up your practice database…'}</span>
          {loadFailed && <span className="sqd-error" role="alert">The practice database did not load. <button className="sqd-link" onClick={() => { setLoadFailed(false); setLoadTry(n => n + 1) }}>Retry</button></span>}
        </div>
        </div>

        <div className="sqd-out" aria-label="Review query">
          <div className="sqd-card-head sqd-review-head"><h2 ref={review} tabIndex={-1}>Review</h2>
            <button type="button" className="sqd-link sqd-brief-mobile" onClick={() => openPane('a', true)}>Edit query</button>
            {solved && <button className="sqd-btn sqd-continue" onClick={mission?.next ?? onClose}>{mission && !mission.last ? 'Next problem' : 'Finish'}</button>}
          </div>
          <div className="sqd-tabs" role="tablist" aria-label="Output">
            {TABS.map(t => <button key={t.key} id={`sqd-tab-${t.key}`} role="tab" className="sqd-tab" aria-selected={tab === t.key} aria-controls="sqd-panel"
              tabIndex={tab === t.key ? 0 : -1} onClick={() => setTab(t.key)} onKeyDown={onTabKey}>
              {t.label}{t.key === 'watch' && result && tab !== 'watch' && <span className="sqd-dot" aria-label="ready" />}
            </button>)}
          </div>
          <div id="sqd-panel" className="sqd-panel" role="tabpanel" aria-labelledby={`sqd-tab-${tab}`}>
            <div aria-live="polite" className="sqd-live">
              {verdict && <p className={`sqd-verdict is-${verdict}`}>{solved ? mark : 'Not quite yet'}</p>}
            </div>
            {tab === 'result' && <>
              {solved && solution !== null && <p className="sqd-note">You looked at the solution first, so this one counts as attempted.</p>}
              {compare && <p className="sqd-hint">{compare}{surprise && <> That surprised you. Open Visualize to see where the rows changed.</>}</p>}
              {result ? <ResultTable result={result} /> : <p className="sqd-note">Run your query to check the output.</p>}
              {result && !('error' in result) && <small className="sqd-row-total">{result.total} {result.total === 1 ? 'row' : 'rows'} returned</small>}
              {delta.length > 0 && <div className="sqd-hint"><b>Where it went differently.</b><span className="sqd-line">{delta[0]}</span>
                {delta.length > 1 && <details className="sqd-follow"><summary>See what to check</summary>{delta.slice(1).map(t => <span key={t} className="sqd-line">{t}</span>)}</details>}
              </div>}
            </>}
            {tab === 'watch' && (!result
              ? <p className="sqd-note">Run your query first, then watch it step by step.</p>
              : <>
                  {modelVisible && differs && <div className="sqd-chips" role="group" aria-label="Which query to watch">
                    <button className="sqd-chip" aria-pressed={watching === 'yours'} onClick={() => setWatching('yours')}>Yours</button>
                    <button className="sqd-chip" aria-pressed={watching === 'model'} onClick={() => setWatching('model')}>Model</button>
                  </div>}
                  {modelVisible && !differs && <p className="sqd-note">Your query matches the model solution.</p>}
                  {watching === 'yours' && !ranOk
                    ? <p className="sqd-error">Your query did not run, so there is nothing to watch yet. Fix the error and run it again.</p>
                    : <Suspense fallback={<Skeleton label="Getting the picture ready…" />}>
                      <QueryExplainer key={watchSql} sql={watchSql} compact autoPlay={false} title={watching === 'model' ? 'Model solution' : 'Your query'} />
                    </Suspense>}
                </>)}
            {tab === 'notes' && <>
              {(solved || !!savedAloud?.length) && !aloud && <button className="sqd-btn" onClick={() => setAloud(true)}>Explain it out loud</button>}
              {solved && problem.followUp && <details className="sqd-follow"><summary>Interview follow-up</summary><p>{problem.followUp}</p></details>}
              {!solution && <details className="sqd-follow"><summary>Reference answer</summary><p>Opening the reference makes this an assisted attempt. It won’t count as solved.</p><button className="sqd-btn" disabled={!ready || running} onClick={() => void showSolution()}>Show reference SQL</button></details>}
              {mission && !mission.last && !solved && <button className="sqd-btn" onClick={mission.next}>Skip this problem</button>}
              {aloud && <ExplainAloud problem={problem} sql={ranSql || query} onClose={() => setAloud(false)} />}
              {solved && explain && <p className="sqd-hint"><b>Why this works.</b> {explain}</p>}
              <label htmlFor="sqd-think" className="sqd-lbl">Think out loud</label>
              <p className="sqd-note">Say why you wrote it that way. Private to this screen: it is not saved or sent anywhere.</p>
              <textarea id="sqd-think" className="sqd-think" value={thought} onChange={e => setThought(e.target.value)} />
              {solved && thought.trim() && <div className="sqd-compare">
                <p><b>You said</b>{thought}</p>
                {explain && <p><b>The model&rsquo;s reasoning</b>{explain}</p>}
              </div>}
              {solution && <>
                <span className="sqd-lbl">Reference solution</span>
                <pre className="sqd-code">{problem.solution}</pre>
                <ResultTable result={solution} />
              </>}
            </>}
          </div>
        </div>
      </section>
    </div>
  </div>
}

// Concept questions never need sql.js, so they get their own lazy component; hooks stay unconditional in each.
const ConceptDrill = lazy(() => import('./concepts/ConceptDrill'))
export default function Drill(props: DrillProps) {
  return isConceptId(props.item.id)
    ? <Suspense fallback={<PageSkeleton label="Loading the concept drill" />}><ConceptDrill {...props} /></Suspense>
    : <SqlDrill {...props} />
}
