import { Component, Suspense, useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import PageSkeleton from '../ui/PageSkeleton'
import '../landing.css'
import './practice.css'
import { api } from '../lib/api'
import { catalog, findItem, moduleFor, tracks } from '../practice/tracks'
import Path from '../practice/sql/Path'
import YourRecord from '../practice/YourRecord'
import { ArrowUpRight, BarChart3, Braces, BriefcaseBusiness, Database } from 'lucide-react'
import Missions from '../practice/analytics/Missions'
import TrackRoadmap, { type TrackBrowse } from '../practice/TrackRoadmap'
import PracticeLibrary from '../practice/content/PracticeLibrary'
import CoachedDrill from '../practice/content/CoachedDrill'
import { firstLibraryView, type LibraryFilters } from '../practice/content/registry'
import type { AttemptReport, ItemStat, PracticeItem, PracticeSummary, Track } from '../practice/types'

const tracksUI = {
  sql: { icon: Database, detail: 'Write real queries, from joins to funnels.' },
  python: { icon: Braces, detail: 'Write small functions and run sample tests.' },
  stats: { icon: BarChart3, detail: 'Read experiment results and decide what to do.' },
  case: { icon: BriefcaseBusiness, detail: 'Investigate data and advise a stakeholder.' },
} as const
const RETRY_MS = 5000

/** Catches a failed Drill chunk (offline, deploy in between) so the hub never goes blank. */
class DrillBoundary extends Component<{ children: ReactNode; onBack: () => void }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  render() {
    if (!this.state.failed) return this.props.children
    return (
      <div className="pr-note" role="alert">
        <p>This exercise could not load. Check your connection and try again.</p>
        <button type="button" className="ml-btn ml-btn--quiet ml-btn--sm" onClick={this.props.onBack}>Back</button>
      </div>
    )
  }
}

const solvedIn = (stats: ItemStat[], id: string) => stats.some(s => s.itemId === id && s.solved)

export default function Practice({ initialItemId = null, onInitialConsumed, onChange, onReturnToSession }: {
  initialItemId?: string | null
  onInitialConsumed?: () => void
  onChange?: () => void
  onReturnToSession?: () => void
}) {
  const [summary, setSummary] = useState<PracticeSummary | null>(null)
  const [summaryFailed, setSummaryFailed] = useState(false)
  const [track, setTrack] = useState<Track | null>(() => (initialItemId ? findItem(initialItemId)?.track ?? null : null))
  const [item, setItem] = useState<PracticeItem | null>(() => (initialItemId ? findItem(initialItemId) ?? null : null))
  const [libraryOpen, setLibraryOpen] = useState(false)
  const [libraryFilters, setLibraryFilters] = useState<LibraryFilters>(firstLibraryView)
  const libraryButton = useRef<HTMLButtonElement>(null)
  const restoreLibraryFocus = useRef(false)
  const [browse, setBrowse] = useState<TrackBrowse | null>(null)
  const [missionsOpen, setMissionsOpen] = useState(false)
  const trackLinks = useRef(new Map<Track, HTMLButtonElement>())
  const restoreTrackFocus = useRef<Track | null>(null)
  const missionsButton = useRef<HTMLButtonElement>(null)
  const restoreMissionFocus = useRef(false)
  const [saveFailed, setSaveFailed] = useState(false)
  const alive = useRef(true)

  const loadSummary = useCallback(() => {
    api.practiceSummary()
      .then(s => { if (alive.current) { setSummary(s); setSummaryFailed(false) } })
      .catch(() => { if (alive.current) setSummaryFailed(true) })
  }, [])

  useEffect(() => {
    alive.current = true
    loadSummary()
    return () => { alive.current = false }
  }, [loadSummary])

  useEffect(() => {
    if (!missionsOpen && restoreMissionFocus.current) {
      missionsButton.current?.focus()
      restoreMissionFocus.current = false
    }
  }, [missionsOpen])

  useEffect(() => {
    if (!track && restoreTrackFocus.current) {
      const button = trackLinks.current.get(restoreTrackFocus.current)
      if (button) { button.focus({ preventScroll: true }); restoreTrackFocus.current = null }
    }
  }, [track, summary, summaryFailed])

  useEffect(() => {
    if (!libraryOpen && restoreLibraryFocus.current) {
      libraryButton.current?.focus({ preventScroll: true })
      restoreLibraryFocus.current = false
    }
  }, [libraryOpen])

  // Open the item Today pointed at, once.
  useEffect(() => {
    if (!initialItemId) return
    onInitialConsumed?.() // the item was picked up by the initial state above (Practice mounts when Today opens it)
  }, [initialItemId, onInitialConsumed])

  // Fire and forget. One quiet retry; the UI never waits on it.
  const record = useCallback((report: AttemptReport) => {
    const send = (retry: boolean) => {
      api.recordAttempt(report)
        .then(() => { if (alive.current) { setSaveFailed(false); loadSummary(); onChange?.() } })
        .catch(() => {
          if (retry) setTimeout(() => send(false), RETRY_MS)
          else if (alive.current) setSaveFailed(true)
        })
    }
    send(true)
  }, [loadSummary, onChange])

  const stats = summary?.items ?? []
  const mod = track ? moduleFor(track) : null
  const toTop = () => { if (typeof window.scrollTo === 'function') window.scrollTo({ top: 0, behavior: 'instant' }) }
  const openDrill = (next: PracticeItem) => { setItem(next); toTop() }
  const closeDrill = () => { setItem(null); if (libraryOpen) setTrack(null); toTop() }
  const closeTrack = () => { restoreTrackFocus.current = track; setTrack(null); toTop() }

  if (missionsOpen) return (
    <div className="mirror-landing practice"><div className="pr-wrap">
      <Missions onBack={() => { restoreMissionFocus.current = true; setMissionsOpen(false) }} />
    </div></div>
  )

  if (item && mod) {
    const Drill = mod.Drill
    return (
      <div className="mirror-landing practice">
        <div className="pr-wrap">
          {onReturnToSession && <button type="button" className="m-btn m-btn--quiet" onClick={onReturnToSession}>Back to interview review</button>}
          {saveFailed && <p className="pr-note" role="status">Your last answer could not be saved. It will not count toward Today yet.</p>}
          <DrillBoundary onBack={closeDrill}>
            <Suspense fallback={<PageSkeleton label={item.track === 'python' ? 'Getting the Python runtime ready…' : 'Opening the exercise…'} />}>
              <CoachedDrill key={item.id} Drill={Drill} item={item} onAttempt={record} onClose={closeDrill} />
            </Suspense>
          </DrillBoundary>
        </div>
      </div>
    )
  }

  if (libraryOpen) return <div className="mirror-landing practice"><div className="pr-wrap">
    <PracticeLibrary items={catalog} stats={stats} filters={libraryFilters} onFilter={setLibraryFilters}
      onOpen={next => { setTrack(next.track); openDrill(next) }}
      onBack={() => { setTrack(null); restoreLibraryFocus.current = true; setLibraryOpen(false); toTop() }} />
  </div></div>

  return (
    <div className="mirror-landing practice">
      <div className="pr-wrap">
        {onReturnToSession && <button type="button" className="m-btn m-btn--quiet" onClick={onReturnToSession}>Back to interview review</button>}
        <header className="pr-top">
          <p className="ml-eyebrow">Practice</p>
          <h1>{mod ? mod.title : 'Hands-on practice'}</h1>
          <p className="pr-lede">{mod ? mod.blurb : 'Try a short analytics case or build a coding skill. Your exercise progress is saved to your Briefing.'}</p>
        </header>

        {!mod && <section className="pkl-entry" aria-labelledby="pkl-entry-title">
          <div><h2 id="pkl-entry-title">Practice library</h2><p>Find exercises by track and difficulty, or try the latest pack.</p></div>
          <button type="button" ref={libraryButton} className="ml-btn ml-btn--quiet ml-btn--sm" onClick={() => { setLibraryOpen(true); toTop() }}>Browse library</button>
        </section>}

        {!mod && <section className="ml-glass pam-entry" aria-labelledby="pam-entry-title">
          <div><h2 id="pam-entry-title">Analytics Missions</h2><p>Three short investigations. Read the data, make the call and check your reasoning.</p></div>
          <button type="button" className="ml-btn" ref={missionsButton} onClick={() => setMissionsOpen(true)}>Start missions</button>
        </section>}

        {summaryFailed && (
          <p className="pr-note" role="status">
            We could not load your progress, so solved marks may be missing. You can still practise.{' '}
            <button type="button" className="pr-link" onClick={loadSummary}>Try again</button>
          </p>
        )}

        {!mod && !summary && !summaryFailed && <PageSkeleton label="Loading your practice" />}
        {!mod && (summary || summaryFailed) && (
          <ul className="pr-tracks pr-tracks--compact" aria-label="Practice tracks">
            {tracks.map(t => {
              const solved = t.items.filter(i => solvedIn(stats, i.id)).length
              const { icon: Icon, detail } = tracksUI[t.track]
              return <li key={t.track}>
                <button type="button" className="jrn-topic pr-track-link"
                  onClick={() => { setBrowse(null); setTrack(t.track); toTop() }}
                  ref={el => { if (el) trackLinks.current.set(t.track, el); else trackLinks.current.delete(t.track) }}>
                  <span className="jrn-topic__icon"><Icon size={18} aria-hidden="true" /></span>
                  <span className="jrn-topic__main"><strong>{t.title}</strong><small>{detail}</small></span>
                  <span className="pr-track-count">{summary ? `${solved}/${t.items.length} solved` : `${t.items.length} exercises`}</span>
                  <ArrowUpRight size={15} aria-hidden="true" />
                </button>
              </li>
            })}
          </ul>
        )}

        {mod?.track === 'sql' && (
          <Path
            mod={mod} stats={stats} days={summary?.days} loaded={!!summary} onAttempt={record} onBack={closeTrack}
            renderDrill={(it, onAttempt, onClose) => {
              const Drill = mod.Drill
              return (
                <DrillBoundary onBack={onClose}>
                  <Suspense fallback={<PageSkeleton label="Opening the exercise…" />}>
                    <CoachedDrill key={it.id} Drill={Drill} item={it} onAttempt={onAttempt} onClose={onClose} />
                  </Suspense>
                </DrillBoundary>
              )
            }}
          />
        )}

        {mod && mod.track !== 'sql' && (
          <TrackRoadmap track={mod} stats={stats} loaded={!!summary} browse={browse} onBrowse={setBrowse}
            onOpen={openDrill} onBack={closeTrack} />
        )}

        {!mod && summary && <details className="pr-history"><summary>Practice history</summary><YourRecord summary={summary} tracks={tracks} /></details>}
      </div>
    </div>
  )
}
