import { useEffect, useId, useState } from 'react'
import { Database, Layers } from 'lucide-react'
import { loadJoinLab, queries } from './joinLab'
import type { JoinKind, JoinLabData, JoinView } from './joinLab'
import './join-lab.css'

function Panel() {
  const [data, setData] = useState<JoinLabData | null>(null)
  const [failed, setFailed] = useState(false)
  const [kind, setKind] = useState<JoinKind>('inner')
  const [view, setView] = useState<JoinView>('rows')
  const [missing, setMissing] = useState(false)
  const inputId = useId()
  useEffect(() => {
    let active = true
    void loadJoinLab().then(result => { if (active) setData(result) }, () => { if (active) setFailed(true) })
    return () => { active = false }
  }, [])

  if (failed) return <p className="join-lab__message" role="status">The sample SQL engine couldn’t load. You can close and reopen this lab to retry.</p>
  if (!data) return <p className="join-lab__message" role="status">Opening the sample database…</p>

  const result = data[missing ? 'missing' : 'base'][kind]
  const sql = queries(kind)
  const meaning = missing
    ? kind === 'inner'
      ? 'Order 120 drops out: an inner join keeps only orders with a match.'
      : 'Order 120 stays, with a NULL payment. COUNT(*) includes that row; COUNT(attempt_id) does not.'
    : 'Every order has a match, but 27 orders have two. The join adds rows, not new orders.'
  return <div className="join-lab__panel">
    <p className="join-lab__caption">Explore what Finance would see in this fictional scenario. The SQL runs in your browser, on sample data only.</p>
    <div className="join-lab__sources" aria-label="Input tables">
      <div><Database aria-hidden="true" size={16}/><span><strong>Orders</strong><small>{result.source.orders} rows · one per order</small></span></div>
      <div><Layers aria-hidden="true" size={16}/><span><strong>Payment attempts</strong><small>{result.source.attempts} rows · one per attempt</small></span></div>
    </div>
    <div className="join-lab__controls">
      <label htmlFor={inputId+'-type'}>Join type
        <select id={inputId+'-type'} value={kind} onChange={e => setKind(e.target.value === 'left' ? 'left' : 'inner')}>
          <option value="inner">INNER JOIN</option><option value="left">LEFT JOIN</option>
        </select>
      </label>
      <label htmlFor={inputId+'-check'}>Check
        <select id={inputId+'-check'} value={view} onChange={e => setView(e.target.value === 'repeats' ? 'repeats' : 'rows')}>
          <option value="rows">Inspect examples</option><option value="repeats">Find repeats</option>
        </select>
      </label>
    </div>
    <label className="join-lab__toggle"><input type="checkbox" checked={missing} onChange={e => setMissing(e.target.checked)} /> Remove order 120’s only payment attempt</label>
    <div role="status" aria-atomic="true" className="join-lab__results">
      <dl>
        <div><dt>Joined rows</dt><dd>{result.counts.rows}</dd></div>
        <div><dt>Unique orders</dt><dd>{result.counts.orders}</dd></div>
        <div><dt>Matched attempts</dt><dd>{result.counts.attempts}</dd></div>
      </dl>
      <p>{meaning}</p>
    </div>
    {view === 'rows'
      ? <table><caption>Joined rows for orders 1, 28 and 120</caption><thead><tr><th scope="col">Order ID</th><th scope="col">Attempt ID</th><th scope="col">Result</th></tr></thead>
        <tbody>{result.preview.map(row => <tr className={row.order === 1 ? 'join-lab__repeat' : undefined} key={`${row.order}-${row.attempt}`}><th scope="row">{row.order}</th><td>{row.attempt ?? 'NULL'}</td><td>{row.status ?? 'No match'}</td></tr>)}</tbody></table>
      : <table><caption>{result.repeats.total} orders have multiple attempts; first {result.repeats.sample.length} shown</caption><thead><tr><th scope="col">Order ID</th><th scope="col">Attempts</th></tr></thead>
        <tbody>{result.repeats.sample.map(group => <tr key={group.order}><th scope="row">{group.order}</th><td>{group.rows}</td></tr>)}</tbody></table>}
    <details className="join-lab__sql">
      <summary>See the SQL used</summary>
      <p>Counts</p><pre><code>{sql.counts}</code></pre>
      <p>{view === 'rows' ? 'Examples' : 'Repeated orders'}</p><pre><code>{sql[view]}</code></pre>
    </details>
  </div>
}

export function JoinLab() {
  const [open, setOpen] = useState(false)
  return <details className="join-lab" onToggle={e => setOpen(e.currentTarget.open)}>
    <summary><Database size={17} aria-hidden="true"/> <span>Open SQL Join Lab</span></summary>
    {open && <Panel />}
  </details>
}
export default JoinLab
