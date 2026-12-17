import { Component, lazy, Suspense, useState, type ReactNode } from 'react'
import { BarChart3, TrendingDown } from 'lucide-react'
import type { AnalyticsLabId } from './case'
import './analytics-lab.css'

const FunnelLab = lazy(() => import('./funnel/FunnelLab'))
const RevenueLab = lazy(() => import('./revenue/RevenueLab'))

class LabBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  render() {
    return this.state.failed
      ? <p role="status">This lab couldn’t open. You can still try your answer again, or refresh to retry the lab.</p>
      : this.props.children
  }
}

/** Closed by default. Neither the panel nor its data engine loads before opt-in. */
export default function AnalyticsLab({ kind }: { kind: AnalyticsLabId }) {
  const [open, setOpen] = useState(false)
  const funnel = kind === 'funnel'
  const Icon = funnel ? BarChart3 : TrendingDown
  return <details className="analytics-lab" onToggle={event => setOpen(event.currentTarget.open)}>
    <summary><Icon size={17} aria-hidden="true" /> <span>Open {funnel ? 'Funnel Detective' : 'Revenue Drop Lab'}</span></summary>
    {open && <div className="analytics-lab__body">
      <LabBoundary><Suspense fallback={<p role="status">Opening the sample data…</p>}>
        {funnel ? <FunnelLab /> : <RevenueLab />}
      </Suspense></LabBoundary>
    </div>}
  </details>
}
