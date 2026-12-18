import { useEffect, useRef, useState } from 'react'
import { sameResult, type QueryResult } from '../../../pages/target/sqlEngine'
import type { DrillProps } from '../../types'
import { disposeSql, isStopped, runSql } from '../worker/sqlRunner'
import { checkSql } from '../worker/sqlGuard'
import { answer, example, sample } from './data'
import { describeJoin } from './trace'
import './join.css'

type Joined = [number, number | null]
type Trace = NonNullable<ReturnType<typeof describeJoin>> & { rows: Joined[] }
function Table({ label, columns, rows, animate = false }: {
  label: string; columns: readonly string[]; rows: readonly (readonly unknown[])[]; animate?: boolean
}) {
  return <div className="mr-join-table" tabIndex={0} role="region" aria-label={label}>
    <table className={animate ? 'mr-join-animate' : undefined}>
      <caption>{label}</caption>
      <thead><tr>{columns.map((c, i) => <th scope="col" key={i}>{c}</th>)}</tr></thead>
      <tbody>{rows.map((r, i) => <tr key={i}>{r.map((v, j) => <td key={j}>{v === null ? <code>NULL</code> : String(v).slice(0, 400)}</td>)}</tr>)}</tbody>
    </table>
  </div>
}
function Walkthrough({ trace, anchor }: { trace: Trace; anchor: React.RefObject<HTMLHeadingElement | null> }) {
  const [step, setStep] = useState(0)
  const recap = step === sample.orders.length
  const spec = trace.join === 'LEFT' ? 'LEFT JOIN' : 'INNER JOIN'
  const current = sample.orders[step]
  const rows = current ? trace.rows.filter(([order]) => order === current[0]) : trace.rows
  const matches = rows.filter(([, attempt]) => attempt !== null)
  const count = trace.mode === 'rows' ? 'COUNT(*)' : 'COUNT(attempt_id)'
  const grouped = recap && trace.mode ? sample.orders.flatMap(([key]) => {
    const group = rows.filter(([id]) => id === key)
    return group.length ? [[key, trace.mode === 'rows' ? group.length : group.filter(([, id]) => id !== null).length]] : []
  }) : null
  const sentence = !current
    ? grouped
      ? trace.mode === 'rows' ? 'GROUP BY makes one row per order in the join. COUNT(*) even counts the row with a NULL attempt.' : 'GROUP BY makes one row per order in the join. COUNT(attempt_id) ignores NULL.'
      : spec + ' produced ' + rows.length + ' rows. One order can appear more than once when it matches several attempts.'
    : matches.length > 1 ? 'Order ' + current[0] + ' matches ' + matches.length + ' payment attempts, so it adds ' + rows.length + ' rows.'
      : matches.length === 1 ? 'Order ' + current[0] + ' matches one payment attempt, so it adds one row.'
        : rows.length ? 'Order ' + current[0] + ' has no match. LEFT JOIN keeps the order and puts NULL in the attempt column.'
          : 'Order ' + current[0] + ' has no match. INNER JOIN leaves it out.'
  return <section className="mr-join-panel mr-join-walk">
    <div className="mr-join-head"><h2 ref={anchor} tabIndex={-1}>How the {spec} matches rows</h2><span>{recap ? 'Recap' : 'Order ' + (step + 1) + ' of ' + sample.orders.length}</span></div>
    <p role="status">{sentence}</p>
    {current && <div className="mr-join-pair">
      <div><small>Current order</small><strong>Order {current[0]} · ₹{current[1]}</strong></div>
      <div><small>Matching payment attempts</small><div className="mr-join-chips">{matches.length ? matches.map(([, attempt]) => <span key={attempt}>Attempt {attempt}</span>) : <span>No matches</span>}</div></div>
    </div>}
    {rows.length ? <Table key={step} label={current ? 'Rows added for order ' + current[0] : grouped ? 'Counts after GROUP BY' : 'All joined rows'}
      columns={grouped ? ['Order ID', count] : ['Order ID', 'Attempt ID']} rows={grouped ?? rows} animate />
      : <p>No rows are added for order {current?.[0]}.</p>}
    <div className="mr-join-actions">
      <button type="button" className="ml-btn ml-btn--primary" onClick={() => setStep(recap ? 0 : step + 1)}>{recap ? 'Start again' : step + 1 === sample.orders.length ? 'See recap' : 'Next order'}</button>
      <button type="button" className="ml-btn ml-btn--quiet" disabled={step === 0} onClick={() => setStep(step - 1)}>Previous</button>
    </div>
  </section>
}
export default function JoinDrill({ item, onAttempt, onClose }: DrillProps) {
  const [query, setQuery] = useState('')
  const [result, setResult] = useState<QueryResult | null>(null)
  const [trace, setTrace] = useState<Trace | null>(null)
  const [busy, setBusy] = useState(false)
  const [showHint, setShowHint] = useState(false)
  const [message, setMessage] = useState('Run your query to see the result.')
  const [focusWalk, setFocusWalk] = useState(false)
  const heading = useRef<HTMLHeadingElement>(null)
  const editor = useRef<HTMLTextAreaElement>(null)
  const running = useRef(false)
  const active = useRef(true)
  const [started] = useState(Date.now)
  useEffect(() => { active.current = true; return () => { active.current = false; disposeSql() } }, [])
  useEffect(() => {
    if (focusWalk && trace) { heading.current?.focus(); setFocusWalk(false) }
  }, [focusWalk, trace])
  function edit(value: string) {
    setQuery(value); setResult(null); setTrace(null); setMessage('Run your query to see the result.')
  }
  async function run(sql: string, demo = false) {
    if (running.current) return
    if (!sql.trim()) { editor.current?.focus(); setMessage('Write a SELECT query first.'); return }
    running.current = true; setBusy(true); setTrace(null); setResult(null); setMessage('Running SQLite…')
    try {
      const output = await runSql('join:sample', sql)
      if (!active.current || isStopped(output)) return
      setResult(output)
      if ('error' in output) {
        setMessage(output.error)
        return
      }
      const checked = checkSql(sql)
      const pattern = 'sql' in checked ? describeJoin(checked.sql) : null
      if (pattern) {
        // Replay the actual intermediate rows for the recognised equijoin, not a fabricated engine timeline.
        const joined = await runSql('join:sample', 'SELECT o.order_id, p.attempt_id FROM orders o ' + pattern.join + ' JOIN payment_attempts p ON p.order_id = o.order_id ORDER BY o.order_id, p.attempt_id')
        if (!active.current || isStopped(joined)) return
        if (!('error' in joined)) {
          setTrace({ ...pattern, rows: joined.rows as Joined[] })
          if (demo) setFocusWalk(true)
        }
      }
      if (demo) { setMessage('Example only. Edit the query to count the attempts per order.'); return }
      const expected = await runSql('join:sample', answer)
      if (!active.current || isStopped(expected)) return
      if ('error' in expected) { setMessage('The answer checker did not load. Run the query again.'); return }
      const primaryMatch = sameResult(output, expected, false)
      let passed = false
      if (primaryMatch) {
        const expectedEdge = await runSql('join:check', answer)
        const actualEdge = await runSql('join:check', sql)
        if (!active.current || isStopped(expectedEdge) || isStopped(actualEdge)) return
        if ('error' in expectedEdge) { setMessage('The answer checker did not load. Run the query again.'); return }
        passed = sameResult(actualEdge, expectedEdge, false)
      }
      const repeated = new Set(output.rows.map(row => row[0])).size < output.rows.length
      const missing = !output.rows.some(row => row[0] === 103)
      setMessage(passed ? 'Passed on both datasets. One row per order, including zero attempts.'
        : primaryMatch ? 'Passed the sample but not a second dataset. Check that your query doesn’t rely on specific order IDs or amounts.'
        : output.columns.length !== 3 ? 'Return three columns: order_id, amount, and attempt_count.'
        : repeated ? 'One order appears more than once. Group the joined rows so each order appears once.'
        : missing ? 'Order 103 is missing. Keep orders with no payment attempts.'
        : output.rows.some(row => row[0] === 103 && row[2] === 1) ? 'Order 103 should have zero attempts. COUNT(*) counts the NULL row; COUNT(attempt_id) skips it.'
        : 'Check your amounts and counts against the source tables.')
      onAttempt({ itemId: item.id, track: 'sql', topic: item.topic, level: item.level, correct: passed, seconds: Math.min(3600, Math.round((Date.now() - started) / 1000)), hintsUsed: showHint ? 1 : 0 })
    } finally {
      running.current = false
      if (active.current) setBusy(false)
    }
  }
  return <article className="mr-join">
    <header className="mr-join-head"><div><p className="ml-eyebrow">SQL · JOIN</p><h1>{item.title}</h1></div><button type="button" className="ml-btn ml-btn--quiet" onClick={onClose}>Back to SQL</button></header>
    <p>Payment retries are inflating reported sales. Return one row per order with <code>order_id</code>, <code>amount</code> and <code>attempt_count</code>. Include orders with no attempts.</p>
    <div className="mr-join-grid">
      <section className="mr-join-panel"><h2>Inspect the data</h2>
        <div className="mr-join-tables">
          <Table label="orders" columns={['order_id', 'amount']} rows={sample.orders} />
          <Table label="payment_attempts" columns={['attempt_id', 'order_id']} rows={sample.attempts} />
        </div>
        <details onToggle={e => { if (e.currentTarget.open) setShowHint(true) }}><summary>Hint</summary><p>Keep all orders. Count the payment attempt ID, not every output row.</p></details>
      </section>
      <section className="mr-join-panel"><h2>Write your query</h2>
        <label htmlFor="mr-join-query" className="sr-only">SQLite query</label>
        <textarea id="mr-join-query" ref={editor} value={query} disabled={busy} placeholder="SELECT …" spellCheck={false} maxLength={5000}
          onChange={e => edit(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); void run(query) } }} />
        <div className="mr-join-actions">
          <button type="button" className="ml-btn ml-btn--primary" onClick={() => void run(query)} disabled={busy}>Run query</button>
          {!query.trim() && <button type="button" className="ml-btn ml-btn--quiet" disabled={busy} onClick={() => { setQuery(example); void run(example, true) }}>Walk through a LEFT JOIN</button>}
          {trace && <button type="button" className="ml-btn ml-btn--quiet" onClick={() => heading.current?.focus()}>Show how the rows match</button>}
        </div>
        <p role="status">{message}</p>
        {result && !('error' in result) && (result.rows.length
          ? <Table label="Your query results" columns={result.columns} rows={result.rows} />
          : <p>No rows returned.</p>)}
        {result && !('error' in result) && result.total > result.rows.length && <p>Showing the first {result.rows.length} rows.</p>}
        {result && !('error' in result) && !trace && !busy && <p>The result is real SQLite output. The row walkthrough is available for simple LEFT and INNER joins in this exercise.</p>}
      </section>
    </div>
    {trace && <Walkthrough trace={trace} anchor={heading} />}
  </article>
}
