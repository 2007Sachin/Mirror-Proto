import { useEffect, useId, useState } from 'react'
import { funnelQuery, loadFunnel, percent, share, standardisedW2 } from './funnelData'
import type { Channel, FunnelData, Stage } from './funnelData'
import './funnel.css'

const stages: [Stage, string][] = [['signups', 'Signed up'], ['checkouts', 'Started checkout'], ['purchases', 'Purchased']]
const labels = {all: 'All channels', organic: 'Organic search', paid: 'Paid ads'}

export default function FunnelLab() {
  const id = useId()
  const [data, setData] = useState<FunnelData | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [channel, setChannel] = useState<Channel>('all')
  const [unit, setUnit] = useState('count')
  const [showMix, setShowMix] = useState(false)
  useEffect(() => {
    let current = true
    loadFunnel().then(result => { if (current) setData(result) }, () => { if (current) setFailed(true) })
    return () => { current = false }
  }, [attempt])

  if (!data) return <div className="funnel-lab"><p role="status">{failed ? 'The local data engine couldn’t load.' : 'Opening the two signup cohorts…'}</p>{failed && <button type="button" onClick={() => {setFailed(false); setAttempt(a => a + 1)}}>Try loading again</button>}</div>
  const counts = data[channel]
  const [prev, next] = counts
  const rates = counts.map(row => share(row.purchases, row.signups))
  const scale = unit === 'count' ? Math.max(prev.signups, next.signups) : 100
  return <section className="funnel-lab" aria-labelledby={id}>
    <h3 id={id}>More buyers, lower conversion. Why?</h3>
    <p>Purchases rose from {data.all[0].purchases} to {data.all[1].purchases}. Before changing checkout, compare who signed up. Each group had seven days to buy.</p>
    <div className="funnel-lab__controls">
      <label>Acquisition channel<select value={channel} onChange={e => setChannel(e.target.value as Channel)}>{(Object.keys(labels) as Channel[]).map(key => <option key={key} value={key}>{labels[key]}</option>)}</select></label>
      <label>Show stages as<select value={unit} onChange={e => setUnit(e.target.value)}><option value="count">Number of people</option><option value="rate">% of signups</option></select></label>
    </div>
    <table><caption>{labels[channel]} · {unit === 'count' ? 'people' : 'share of signups'}</caption>
      <thead><tr><th scope="col">Stage</th><th scope="col">Week 1</th><th scope="col">Week 2</th></tr></thead>
      <tbody>{stages.map(([key, label]) => <tr key={key}><th scope="row">{label}</th>{counts.map((row, i) => {
        const value = unit === 'count' ? row[key] : share(row[key], row.signups)
        return <td key={i}>{unit === 'count' ? value : percent(value)}<span aria-hidden="true" className="funnel-lab__track"><i style={{width:share(value, scale)+'%'}} /></span></td>
      })}</tr>)}</tbody>
    </table>
    <p role="status" className="funnel-lab__readout"><strong>{labels[channel]}:</strong> {percent(rates[0])} bought in week 1; {percent(rates[1])} in week 2.</p>
    <button aria-expanded={showMix} aria-controls={id+'-mix'} type="button" onClick={() => setShowMix(!showMix)}>{showMix ? 'Hide comparison' : 'What if the channel mix stayed the same?'}</button>
    <div id={id+'-mix'} hidden={!showMix}><p>Paid ads supplied {percent(share(data.paid[0].signups, data.all[0].signups))} of signups in week 1 and {percent(share(data.paid[1].signups, data.all[1].signups))} in week 2. At week 1’s mix and week 2’s channel purchase rates, conversion would be <strong>{percent(standardisedW2(data))}</strong> instead of {percent(share(data.all[1].purchases, data.all[1].signups))}.</p><p><strong>Interview follow-up:</strong> What would you check before cutting paid ads? Consider cost per buyer, not just conversion.</p></div>
    <details><summary>Dataset and SQL</summary><p>600 synthetic signups. Each person counts once per stage, and every purchaser reached checkout. These are practice data, not real customer results.</p><pre>{funnelQuery}</pre></details>
  </section>
}
