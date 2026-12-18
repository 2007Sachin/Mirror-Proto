import { useEffect, useRef } from 'react'
import { ArrowLeft, ArrowRight, ArrowUpRight, BarChart3, Braces, BriefcaseBusiness, Check } from 'lucide-react'
import type { ItemStat, PracticeItem, TrackModule } from './types'
import './sql/journey/journey.css'
import './track-roadmap.css'

export type TrackBrowse = { topic: string; page: number }
const pageSize = 3
const titles: Record<string, string> = {
  'Strings and dicts': 'Strings & dicts',
  'Lists and loops': 'Lists & loops',
  'Power and sample size': 'Power & sample size',
}
const copy = {
  python: { next: 'Start coding', hint: 'Write a function and run it against sample tests.', collection: 'Exercises', icon: Braces },
  stats: { next: 'Start practice', hint: 'Read the numbers, make a choice, then check your reasoning.', collection: 'Exercises', icon: BarChart3 },
  case: { next: 'Open case', hint: 'Use the data to explain what changed and recommend a next step.', collection: 'Cases', icon: BriefcaseBusiness },
} as const

export default function TrackRoadmap({ track, stats, loaded, browse, onBrowse, onOpen, onBack }: {
  track: TrackModule
  stats: ItemStat[]
  loaded: boolean
  browse: TrackBrowse | null
  onBrowse(value: TrackBrowse): void
  onOpen(item: PracticeItem): void
  onBack(): void
}) {
  const head = useRef<HTMLHeadingElement>(null)
  useEffect(() => { head.current?.focus({ preventScroll: true }) }, [track.track])
  if (track.track === 'sql' || !track.items.length) return null
  const ui = copy[track.track]
  const Icon = ui.icon
  const solved = new Set(stats.filter(s => s.solved && s.track === track.track).map(s => s.itemId))
  const attempted = new Set(stats.filter(s => s.attempts && s.track === track.track).map(s => s.itemId))
  const catalog = [...new Set([...track.topics, ...track.items.map(item => item.topic)])]
    .map(topic => ({ topic, items: track.items.filter(item => item.topic === topic) }))
    .filter(group => group.items.length > 0)
  const ordered = [...track.items].sort((a,b) => a.level - b.level)
  const next = ordered.find(item => !solved.has(item.id) && attempted.has(item.id))
    ?? ordered.find(item => !solved.has(item.id)) ?? ordered[0]
  const isCase = track.track === 'case'
  const selected = catalog.find(group => group.topic === browse?.topic) ?? catalog.find(group => group.topic === next.topic) ?? catalog[0]
  const rows = isCase ? track.items : selected.items
  const pageCount = Math.ceil(rows.length / pageSize)
  const defaultPage = isCase ? 0 : Math.floor(Math.max(0, rows.findIndex(item => item.id === next.id)) / pageSize)
  const page = Math.min(pageCount - 1, browse?.topic === selected.topic ? browse.page : defaultPage)
  const offset = page * pageSize
  const slice = rows.slice(offset, offset + pageSize)
  const choosePage = (newPage: number) => onBrowse({ topic: selected.topic, page: newPage })
  const count = track.items.filter(item => solved.has(item.id)).length

  return <section className="jrn ptr" aria-label={`${track.title} roadmap`}>
    <header className="ptr-head">
      <button type="button" className="ml-btn ml-btn--quiet ml-btn--sm" onClick={onBack}><ArrowLeft size={15} aria-hidden="true" /> All tracks</button>
      <div className="jrn-head">
        <h1 ref={head} tabIndex={-1}>{track.title}</h1>
        <span className="ptr-progress">{loaded ? `${count}/${track.items.length} solved` : `${track.items.length} ${ui.collection.toLowerCase()}`}</span>
      </div>
    </header>

    <section className="jrn-next" aria-label="Recommended exercise">
      <div className="jrn-next__text">
        <span>{count === track.items.length ? 'Practise again' : attempted.has(next.id) ? 'Pick up here' : count > 0 ? 'Next up' : 'Start here'}</span>
        <h2>{next.title}</h2>
        <p>{ui.hint} <span className="ptr-meta">{next.minutes} min · Level {next.level}</span></p>
      </div>
      <div className="jrn-next__actions">
        <button type="button" className="ml-btn ml-btn--sm" onClick={() => onOpen(next)}>{ui.next}<ArrowRight size={15} aria-hidden="true" /></button>
      </div>
    </section>

    {!isCase && <div className={`jrn-chapters${catalog.length > 4 ? ' ptr-chapters-wide' : ''}`} role="group" aria-label="Choose a chapter">
      {catalog.map(({ topic, items }, i) => {
        const done = items.filter(item => solved.has(item.id)).length
        const label = titles[topic] ?? topic
        return <button type="button" className="jrn-chapter" key={topic} aria-pressed={selected.topic === topic} aria-controls="ptr-topic-list"
          aria-label={loaded ? `${label}, ${done} solved, ${items.length} exercises total` : label}
          onClick={() => onBrowse({ topic, page: 0 })}>
          <span className="jrn-chapter__number" aria-hidden="true">{String(i + 1).padStart(2, '0')}</span>
          <span className="jrn-chapter__body"><strong>{label}</strong><small>{loaded ? `${done}/${items.length} solved` : `${items.length} exercises`}</small></span>
          <span className="jrn-chapter__meter" aria-hidden="true"><i style={{ width: `${done / items.length * 100}%` }} /></span>
        </button>
      })}
    </div>}

    <section className="jrn-topics" id="ptr-topic-list" aria-labelledby="ptr-topic-title">
      <div className="jrn-topics__head">
        <div><h2 id="ptr-topic-title">{isCase ? 'All cases' : titles[selected.topic] ?? selected.topic}</h2>
          {track.track === 'python' && <p>The browser loads the Python runtime once. No API key needed.</p>}</div>
        {pageCount > 1 && <div className="jrn-pages" role="group" aria-label="Browse chapter exercises">
          <button type="button" aria-label="Previous exercises" disabled={page === 0} onClick={() => choosePage(page - 1)}><ArrowLeft size={16} aria-hidden="true" /></button>
          <span role="status" aria-label={`Exercises ${offset + 1} through ${offset + slice.length}; ${rows.length} total`}>{offset + 1}–{offset + slice.length} / {rows.length}</span>
          <button type="button" aria-label="Next exercises" disabled={page + 1 >= pageCount} onClick={() => choosePage(page + 1)}><ArrowRight size={16} aria-hidden="true" /></button>
        </div>}
      </div>
      <ul aria-label={isCase ? 'Cases' : 'Exercises'}>
        {slice.map(item => <li key={item.id}>
          <button type="button" className="jrn-topic" onClick={() => onOpen(item)}>
            <span className="jrn-topic__icon">{solved.has(item.id) ? <Check size={15} aria-hidden="true" /> : <Icon size={15} aria-hidden="true" />}</span>
            <span className="jrn-topic__main"><strong>{item.title}</strong>
              <small>{isCase ? `${item.topic} · ` : `Level ${item.level} · `}{item.minutes} min{solved.has(item.id) ? ' · Solved' : ''}</small></span>
            <ArrowUpRight size={15} aria-hidden="true" />
          </button>
        </li>)}
      </ul>
    </section>
  </section>
}
