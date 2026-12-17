import { useEffect, useRef, useState } from 'react'
import './today.css'
import { buildToday } from '../features/today/buildToday'
import { useTodayData } from '../features/today/useTodayData'
import { ComingUp, Footer, Header, Hero, HeroLoading, ReplaysCard, SectionError, SetupCard, SinceLastWeek, Skeleton, StoriesCard } from '../features/today/sections'
import MentorSession from '../features/mentor/MentorSession'
import { chooseMission, chooseOrbMission, mentorRoomOpening } from '../features/mentor/mentor'
import type { TodayAction, TodayProps } from '../features/today/types'

/** Today. Renders the model buildToday() returns; it decides nothing about what comes next. */
export default function Today(props: TodayProps) {
  // Bumped after letting go of an interview or saving a date, so every section reads fresh data.
  const [version, setVersion] = useState(0)
  return <TodayBody key={version} {...props} refresh={() => setVersion(v => v + 1)} />
}

function TodayBody({ busy, refresh, onSaveMentor, onStartMentorRoom, ...cb }: TodayProps & { refresh: () => void }) {
  const [now] = useState(() => new Date())
  const { input, status } = useTodayData()
  const model = buildToday(input, now)
  const [activeMentor, setActiveMentor] = useState<{ plan: ReturnType<typeof chooseMission>; role?: string } | null>(null)
  const mentorButton = useRef<HTMLButtonElement>(null)
  const returnFocus = useRef(false)
  useEffect(() => {
    if (activeMentor || !returnFocus.current) return
    returnFocus.current = false
    mentorButton.current?.focus()
  }, [activeMentor])

  /** Every button and link carries a TodayAction; this is the one place that maps it to an App callback. */
  const run = (a: TodayAction) => {
    switch (a.type) {
      case 'resumeInterview': return cb.onContinue(a.interviewId)
      case 'letGo': return void Promise.resolve(cb.onLetGo(a.interviewId)).then(refresh)
      case 'startQuestion': return cb.onStart(a.question, a.speak)
      case 'screening': return cb.onScreen(a.targetId)
      case 'openReplays': return cb.onOpenReplays(a.itemId)
      case 'openItem': return cb.onOpenItem(a.itemId)
      case 'firstInterview': return cb.onFirstInterview()
      case 'openTarget': return cb.onOpenTarget(a.targetId)
      case 'addTarget': return cb.onAddTarget()
      case 'addStory': return cb.onOpenStories(a.theme)
      case 'openSession': return cb.onReplay(a.interviewId)
      case 'sayItAgain': return cb.onSayItAgain(a.interviewId, a.questionIndex)
    }
  }

  // The greeting depends on the hero, the week and the replays; hold all of it back until every one has settled, so the copy appears once.
  const settling = status.hero === 'loading' || status.since === 'loading' || status.replays === 'loading'
  const urgent = model.hero.kind === 'resume' || model.hero.kind === 'warmup' || model.hero.kind === 'screening'
  const mentorInput = { role: input.profile?.role, focus: input.profile?.focus, history: input.rehearsalHistory ?? [], now }
  const typedMentor = onSaveMentor && !settling ? chooseMission(mentorInput) : null
  const mentor = onStartMentorRoom && !settling
    ? chooseOrbMission({ ...mentorInput, recentRooms: input.completedSessions ?? [] })
    : typedMentor
  const startTypedMentor = () => {
    if (busy || !typedMentor) return
    setActiveMentor({ plan: typedMentor, role: input.profile?.role })
  }
  const startMentor = () => {
    if (busy || !mentor) return
    if (onStartMentorRoom) return onStartMentorRoom(mentorRoomOpening(mentor.mission), input.profile?.role || 'General interview practice')
    startTypedMentor()
  }
  const stopMentor = () => { returnFocus.current = true; setActiveMentor(null) }
  if (activeMentor && onSaveMentor) return (
    <div className="today"><div className="today-page">
      <MentorSession mission={activeMentor.plan.mission} reason={activeMentor.plan.reason} role={activeMentor.role} onSave={onSaveMentor} onClose={stopMentor} onDone={refresh} />
    </div></div>
  )
  const rowCount = (model.replays || status.replays !== 'ready' ? 1 : 0) + (model.stories || status.stories !== 'ready' ? 1 : 0)
  return (
    <div className="today">
      <div className="today-page">
        <Header model={model} now={now} loading={settling} />
        <div className="today-stack">
          {settling ? <HeroLoading /> : mentor && !urgent ? (
            <section className="m-card today-hero" aria-labelledby="mentor-next-heading">
              <p className="today-kicker"><span className="today-dot" aria-hidden="true" />MIRROR Mentor · {onStartMentorRoom ? 'orb room' : 'about 3 minutes'}</p>
              <h2 id="mentor-next-heading">{mentor.mission.title}</h2>
              <p className="today-why">{mentor.reason}</p>
              <div className="today-go">
                <button type="button" ref={mentorButton} className="m-btn" aria-busy={busy || undefined} onClick={startMentor}>Start mentor practice</button>
                <button type="button" className="today-link" onClick={() => { if (!busy) run(model.hero.primary.action) }}>{model.hero.primary.label}</button>
              </div>
              {onStartMentorRoom && typedMentor && <button type="button" className="today-link" onClick={startTypedMentor}>Practise two typed takes instead</button>}
              {!!model.alternates.length && <div className="today-also"><span>Other practice:</span>{model.alternates.map(({ label, action }, i) => <button key={i} type="button" className="today-link" onClick={() => { if (!busy) run(action) }}>{label}</button>)}</div>}
            </section>
          ) : <Hero model={model} busy={busy} run={run} />}
          {mentor && urgent && <button type="button" className="today-link" ref={mentorButton} onClick={startMentor}>Try a short mentor session instead</button>}
          {!settling && !urgent && cb.onRevenuePractice && <button type="button" className="today-link" disabled={busy} onClick={cb.onRevenuePractice}>Try a revenue investigation</button>}
          {input.profile && <button type="button" className="today-edit-setup" onClick={cb.onEditPractice}>Change practice setup</button>}

          {status.comingUp === 'loading' ? <Skeleton id="today-up-h" title="Coming up" line="Checking your dates…" />
            : status.comingUp === 'error' ? <SectionError id="today-up-h" title="Coming up" what="your dates" />
            : model.comingUp && <ComingUp c={model.comingUp} busy={busy} run={run} onChanged={refresh} />}

          {status.since === 'loading' ? <Skeleton id="today-since-h" title="Since last week" line="Looking at your week…" />
            : status.since === 'error' ? <SectionError id="today-since-h" title="Since last week" what="your week" />
            : model.since && <SinceLastWeek s={model.since} run={run} />}

          {rowCount > 0 && (
            <section className={`today-row${rowCount === 1 ? ' is-one' : ''}`} aria-labelledby="today-row-h">
              <h2 id="today-row-h" className="today-sr">Replays and your stories</h2>
              {status.replays === 'loading' ? <Skeleton nested id="today-rep-h" title="Replays" line="Checking your replays…" />
                : status.replays === 'error' ? <SectionError nested id="today-rep-h" title="Replays" what="your replays" />
                : model.replays && <ReplaysCard r={model.replays} run={run} />}
              {status.stories === 'loading' ? <Skeleton nested id="today-stories-h" title="Your stories" line="Looking at your stories…" />
                : status.stories === 'error' ? <SectionError nested id="today-stories-h" title="Your stories" what="your stories" />
                : model.stories && <StoriesCard s={model.stories} run={run} />}
            </section>
          )}

          {model.setup && !settling && <SetupCard s={model.setup} run={run} />}
        </div>
        <Footer />
      </div>
    </div>
  )
}
