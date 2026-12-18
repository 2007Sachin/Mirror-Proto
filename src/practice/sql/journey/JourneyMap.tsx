import { useState } from 'react'
import { ArrowLeft, ArrowRight, ArrowUpRight, BookOpen, Check, Compass, Lightbulb, Trophy } from 'lucide-react'
import type { JourneyNode, JourneyState, JourneyWorld } from './types'
import './journey.css'

const pageSize = 3
export type ChapterBrowse = { worldId: string; page: number }
const icons = { placement: Compass, module: BookOpen, concepts: Lightbulb, boss: Trophy }

function chapterName(world: JourneyWorld) {
  return world.title.replace(/^World\s+\d+\s*·\s*/, '')
}

function learningCount(world: JourneyWorld) {
  const skills = world.nodes.filter(node => node.kind === 'module' || node.kind === 'concepts')
  return { total: skills.length, done: skills.filter(node => node.status === 'done').length }
}

function Topic({ node, onOpen }: { node: JourneyNode; onOpen(): void }) {
  const Icon = node.status === 'done' ? Check : icons[node.kind]
  const meta = node.kind === 'placement'
    ? node.status === 'done' ? 'Level check complete' : 'Optional level check'
    : node.kind === 'boss' ? `Mock test · ${node.minutes} min`
      : `${node.solved}/${node.total} solved`
  return <li>
    <button type="button" className="jrn-topic" onClick={onOpen}>
      <span className="jrn-topic__icon"><Icon size={15} aria-hidden="true" /></span>
      <span className="jrn-topic__main"><strong>{node.title}</strong><small>{meta}</small></span>
      {node.stars > 0 && <span className="jrn-topic__stars" aria-label={`${node.stars} ${node.stars === 1 ? 'star' : 'stars'}`}>★ {node.stars}</span>}
      <ArrowUpRight className="jrn-topic__arrow" size={15} aria-hidden="true" />
    </button>
  </li>
}

export default function JourneyMap({ state, onOpenNode, onContinue, quick, browserState, onBrowse }: {
  state: JourneyState
  onOpenNode(node: JourneyNode): void
  onContinue(): void
  browserState?: ChapterBrowse | null
  onBrowse?(browse: ChapterBrowse): void
  quick?: { title: string; minutes: number; onStart(): void }
}) {
  const [localBrowse, setLocalBrowse] = useState<ChapterBrowse | null>(null)
  const browse = browserState === undefined ? localBrowse : browserState
  const setBrowse = onBrowse ?? setLocalBrowse
  const recommended = state.current
  const currentWorld = state.worlds.find(world => world.nodes.some(node => node.id === recommended?.id))
  const world = state.worlds.find(entry => entry.id === browse?.worldId) ?? currentWorld ?? state.worlds[0]
  const { level, xp, quest } = state
  if (!world) return <p role="status">No SQL chapters available yet.</p>
  // The level check is already the primary action for a new learner; don't repeat it below.
  const list = world.nodes.filter(node => !(node.kind === 'placement' && node.id === recommended?.id))
  const pageCount = Math.max(1, Math.ceil(list.length / pageSize))
  const suggestedIndex = list.findIndex(node => node.id === recommended?.id)
  const page = Math.min(pageCount - 1, browse?.worldId === world.id ? browse.page : Math.floor(Math.max(0, suggestedIndex) / pageSize))
  const start = page * pageSize
  const topics = list.slice(start, start + pageSize)
  const setPage = (value: number) => setBrowse({ worldId: world.id, page: value })
  const isPlacement = recommended?.kind === 'placement'
  const earned = state.badges.filter(badge => badge.earned)
  const finalMock = !recommended ? state.worlds.flatMap(w => w.nodes).find(node => node.mockPreset === 'senior') : undefined
  const nextNode = recommended ?? finalMock
  const action = isPlacement ? 'Find my level' : nextNode?.kind === 'boss' ? 'Start mock' : 'Continue'

  return <section className="jrn" aria-label="SQL roadmap">
    <header className="jrn-head">
      <h1 id="sql-roadmap-heading" tabIndex={-1}>SQL roadmap</h1>
      <details className="jrn-progress">
        <summary>Level {level.n} <span>· {xp} XP</span></summary>
        <div className="jrn-progress__body">
          <p><strong>{level.title}</strong> · {level.xpForNext ? `${Math.max(0, level.xpForNext - level.xpIntoLevel)} XP until the next level` : 'Highest level reached'}</p>
          {!!level.xpForNext && <progress max={level.xpForNext} value={level.xpIntoLevel} aria-label="Progress to next level" />}
          <p>{quest.text}: {quest.progress}</p>
          {earned.length > 0 && <p>Badges: {earned.map(badge => badge.title).join(', ')}</p>}
        </div>
      </details>
    </header>

    {(nextNode || quick) && <section className="jrn-next" aria-label="Next practice">
      <div className="jrn-next__text">
        <span>{isPlacement ? 'Start here' : nextNode ? 'Next up' : 'Keep practising'}</span>
        <h2>{nextNode?.title ?? quick?.title}</h2>
        <p>{isPlacement ? 'Take the optional level check, or jump straight into a drill.' : nextNode?.blurb ?? `A ${quick?.minutes}-minute SQL drill.`}</p>
      </div>
      <div className="jrn-next__actions">
        {nextNode && <button type="button" className="ml-btn ml-btn--sm" onClick={() => recommended ? onContinue() : onOpenNode(nextNode)}>{action} <ArrowRight size={14} aria-hidden="true" /></button>}
        {quick && <button type="button" className={`ml-btn ml-btn--sm${nextNode ? ' ml-btn--quiet' : ''}`} onClick={quick.onStart} title={quick.title}>Quick drill · {quick.minutes} min</button>}
      </div>
    </section>}

    <div className="jrn-chapters" role="group" aria-label="Choose a chapter">
      {state.worlds.map((entry, index) => {
        const { total, done } = learningCount(entry)
        const label = chapterName(entry)
        return <button key={entry.id} type="button" className="jrn-chapter" aria-pressed={world.id === entry.id}
          aria-label={`${index + 1}. ${label}, ${done} complete, ${total} skills total`} aria-controls="jrn-chapter-topics"
          onClick={() => setBrowse({ worldId: entry.id, page: 0 })}>
          <span className="jrn-chapter__number" aria-hidden="true">{String(index + 1).padStart(2, '0')}</span>
          <span className="jrn-chapter__body"><strong>{label}</strong><small>{done}/{total} skills</small></span>
          <span className="jrn-chapter__meter" aria-hidden="true"><i style={{ width: `${total ? done / total * 100 : 0}%` }} /></span>
        </button>
      })}
    </div>

    <section className="jrn-topics" id="jrn-chapter-topics" aria-labelledby="jrn-chapter-title">
      <div className="jrn-topics__head">
        <div><h2 id="jrn-chapter-title">{chapterName(world)}</h2><p>{world.subtitle}</p></div>
        {pageCount > 1 && <div className="jrn-pages" role="group" aria-label="Browse chapter topics">
          <button type="button" aria-label="Previous topics" disabled={page === 0} onClick={() => setPage(page - 1)}><ArrowLeft size={16} aria-hidden="true" /></button>
          <span role="status" aria-label={`Topics ${start + 1} through ${start + topics.length}; ${list.length} total`}>{start + 1}–{start + topics.length} / {list.length}</span>
          <button type="button" aria-label="Next topics" disabled={page + 1 >= pageCount} onClick={() => setPage(page + 1)}><ArrowRight size={16} aria-hidden="true" /></button>
        </div>}
      </div>
      <ul aria-label={`${chapterName(world)} topics`}>
        {topics.map(node => <Topic key={node.id} node={node} onOpen={() => onOpenNode(node)} />)}
      </ul>
    </section>
  </section>
}
