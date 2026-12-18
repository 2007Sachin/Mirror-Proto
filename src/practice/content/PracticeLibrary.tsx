import { useEffect, useRef } from 'react'
import { ArrowLeft, ArrowRight, ArrowUpRight, Check } from 'lucide-react'
import type { ItemStat, Level, PracticeItem, Track } from '../types'
import { difficultyNames, filterLibrary, practiceTrackNames, featuredPack, type LibraryFilters } from './registry'
import './library.css'

export default function PracticeLibrary({ items, stats, filters, onFilter, onOpen, onBack }: {
  items: readonly PracticeItem[]
  stats: ItemStat[]
  filters: LibraryFilters
  onFilter(filters: LibraryFilters): void
  onOpen(item: PracticeItem): void
  onBack(): void
}) {
  const title = useRef<HTMLHeadingElement>(null)
  useEffect(() => { title.current?.focus({ preventScroll: true }) }, [])
  const size = 3
  const list = filterLibrary(items, filters)
  const page = Math.max(0, Math.min(Math.ceil(list.length / size) - 1, filters.page))
  const shown = list.slice(page * size, (page + 1) * size)
  const patch = (patch: Partial<LibraryFilters>) => onFilter({ ...filters, page: 0, ...patch })
  const solved = new Set(stats.filter(item => item.solved).map(item => item.itemId))
  const levels: Level[] = [1, 2, 3]

  return <section className="jrn pkl" aria-label="Practice library">
    <header className="pkl-head">
      <button type="button" className="ml-btn ml-btn--quiet ml-btn--sm" onClick={onBack}><ArrowLeft size={15} aria-hidden="true" /> All practice</button>
      <h1 ref={title} tabIndex={-1}>Practice library</h1>
      <p>Pick a skill and a difficulty. Learn from a real type of problem, then practise on sample data.</p>
    </header>
    <section className="pkl-filters" aria-label="Filter exercises">
      <div className="pkl-pills" role="group" aria-label="Collection">
        <button type="button" aria-pressed={filters.source === 'pack'} onClick={() => patch({ source: 'pack' })}>Latest pack</button>
        <button type="button" aria-pressed={filters.source === 'all'} onClick={() => patch({ source: 'all' })}>All exercises</button>
      </div>
      <div className="pkl-pills pkl-levels" role="group" aria-label="Difficulty">
        {levels.map(level => <button key={level} type="button" aria-pressed={filters.level === level} onClick={() => patch({ level })}>{difficultyNames[level]}</button>)}
      </div>
      <div className="pkl-fields">
        <label>Track<select aria-label="Track" value={filters.track} onChange={e => patch({ track: e.target.value as Track | 'all' })}>
          <option value="all">All tracks</option>
          {Object.entries(practiceTrackNames).map(([track,name]) => <option key={track} value={track}>{name}</option>)}
        </select></label>
        {filters.source === 'all' && <label>Find a topic<input type="search" value={filters.search} placeholder="e.g. joins, cohorts" onChange={e => patch({ search: e.target.value })} /></label>}
      </div>
    </section>
    {filters.source === 'pack' && <section className="pkl-pack" aria-label="Latest content pack">
      <div><p className="pkl-tag">{featuredPack.label} · {featuredPack.dataOrigin}</p><h2>{featuredPack.title}</h2><p>{featuredPack.summary}</p></div>
      <details>
        <summary>Read the field notes</summary>
        <ul>{featuredPack.notes.map(note => <li key={note.heading}><strong>{note.heading}:</strong> {note.explanation}</li>)}</ul>
        <p>Sources: {featuredPack.sources.map((source, index) => <span key={source.url}>{index ? ' · ' : ''}<a href={source.url} target="_blank" rel="noreferrer">{source.label}</a></span>)}</p>
      </details>
    </section>}
    <section className="jrn-topics" aria-labelledby="pkl-results">
      <div className="jrn-topics__head">
        <div><h2 id="pkl-results">{difficultyNames[filters.level]} exercises</h2><p role="status">{list.length} {list.length === 1 ? 'match' : 'matches'}</p></div>
        {list.length > size && <div className="jrn-pages" role="group" aria-label="Browse exercises">
          <button type="button" aria-label="Previous exercises" disabled={page === 0} onClick={() => patch({ page: page - 1 })}><ArrowLeft size={16} aria-hidden="true" /></button>
          <span aria-label={`Exercises ${page * size + 1} through ${page * size + shown.length}; ${list.length} total`}>{page * size + 1}–{page * size + shown.length} / {list.length}</span>
          <button type="button" aria-label="Next exercises" disabled={(page + 1) * size >= list.length} onClick={() => patch({ page: page + 1 })}><ArrowRight size={16} aria-hidden="true" /></button>
        </div>}
      </div>
      {shown.length ? <ul aria-label="Matching exercises">
        {shown.map(item => <li key={item.id}><button type="button" className="jrn-topic" onClick={() => onOpen(item)}>
          <span className="jrn-topic__main"><strong>{item.title}</strong><small>{practiceTrackNames[item.track]} · {item.minutes} min{solved.has(item.id) ? ' · Solved' : ''}</small></span>
          {solved.has(item.id) ? <Check size={15} aria-hidden="true" /> : <ArrowUpRight size={15} aria-hidden="true" />}
        </button></li>)}
      </ul> : <p className="pkl-empty">No exercises at this difficulty for the selected track. Try another difficulty, track, or collection.</p>}
    </section>
  </section>
}
