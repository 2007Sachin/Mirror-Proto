import { useEffect, useId, useRef, useState, type ComponentType } from 'react'
import { BookOpen, ArrowRight, X } from 'lucide-react'
import type { AttemptReport, DrillProps } from '../types'
import type { TeachingLesson } from './teachingTypes'
import { decisionLessons } from './decisionLessons'
import { codingLessons } from './codingLessons'
import './teaching.css'

export default function CoachedDrill(props: DrillProps & { Drill: ComponentType<DrillProps> }) {
  const { Drill, ...drillProps } = props
  const coding = codingLessons[props.item.id]
  const lesson = coding ?? decisionLessons[props.item.id]
  return lesson
    ? <WithCoach key={props.item.id} {...props} lesson={lesson} showMethod={!!coding} />
    : <Drill {...drillProps} />
}

function WithCoach({ Drill, lesson, showMethod, item, onAttempt, onClose }: DrillProps & {
  Drill: ComponentType<DrillProps>
  lesson: TeachingLesson
  showMethod: boolean
}) {
  const [attempted, setAttempted] = useState(false)
  const [mode, setMode] = useState<'method' | 'transfer' | null>(null)
  const [pick, setPick] = useState<number | null>(null)
  const [checked, setChecked] = useState(false)
  const [reasoning, setReasoning] = useState('')
  const id = useId()
  const dialog = useRef<HTMLDialogElement>(null)
  const opener = useRef<HTMLButtonElement | null>(null)
  useEffect(() => {
    if (mode && !dialog.current?.open) dialog.current?.showModal()
  }, [mode])
  const open = (next: 'method' | 'transfer', source: HTMLButtonElement) => { opener.current = source; setMode(next) }
  const record = (report: AttemptReport) => { setAttempted(true); onAttempt(report) }
  return <>
    {(showMethod || attempted) && <aside className="pct-bar" aria-label="Learning coach">
      {!attempted && showMethod && <span>Learn the method, then try it yourself.</span>}
      {attempted && <span role="status">{checked ? 'Fresh check reviewed' : 'Ready for a different problem?'}</span>}
      <div>
        {showMethod && <button type="button" className="ml-btn ml-btn--quiet ml-btn--sm"
          onClick={event => open('method', event.currentTarget)}><BookOpen size={15} aria-hidden="true" />{item.level === 1 ? 'Learn the method' : 'Get a strategy'}</button>}
        {attempted && <button type="button" className="ml-btn ml-btn--quiet ml-btn--sm"
          onClick={event => open('transfer', event.currentTarget)}>{checked ? 'Review fresh check' : 'Try a fresh situation'} <ArrowRight size={15} aria-hidden="true" /></button>}
      </div>
    </aside>}
    <Drill item={item} onAttempt={record} onClose={onClose} />
    {mode && <dialog ref={dialog} className="pct-dialog" aria-labelledby={id+'-title'} onClose={() => {
      setMode(null)
      opener.current?.focus({ preventScroll: true })
    }}>
      <header>
        <div><p>{mode === 'method' ? 'Understand the method' : 'Apply it somewhere new'}</p>
          <h2 id={id+'-title'}>{lesson.goal}</h2></div>
        <button type="button" aria-label="Close coach" className="pct-close" autoFocus onClick={() => dialog.current?.close()}><X size={18} aria-hidden="true" /></button>
      </header>
      {mode === 'method' ? <div className="pct-body">
        {lesson.example && <section className="pct-example"><h3>{item.level === 1 ? 'A worked example' : 'Start this example'}</h3><p>{lesson.example.prompt}</p><p>{lesson.example.walkthrough}</p></section>}
        <h3>{item.level === 3 ? 'One thing to check' : 'Before you write code'}</h3>
        <ol>{lesson.strategy.slice(0, item.level === 3 ? 1 : 3).map(step => <li key={step}>{step}</li>)}</ol>
        <button type="button" className="ml-btn" onClick={() => dialog.current?.close()}>Back to the exercise</button>
      </div> : <form className="pct-body" onSubmit={event => { event.preventDefault(); if (pick !== null) setChecked(true) }}>
        <p>{lesson.transfer.scenario}</p>
        <fieldset disabled={checked} className="pct-choices">
          <legend>{lesson.transfer.question}</legend>
          {lesson.transfer.choices.map((choice, index) => <label key={choice} className="pct-choice"><input type="radio" checked={pick === index}
            name={id+'-choice'} onChange={() => setPick(index)} />{choice}</label>)}
        </fieldset>
        {!checked && <details><summary>Explain your choice (optional)</summary>
          <label htmlFor={id+'-why'}>What makes your choice more defensible than the alternatives?</label>
          <textarea id={id+'-why'} rows={2} value={reasoning} maxLength={350} placeholder="I chose this because…" onChange={event => setReasoning(event.currentTarget.value)} /></details>}
        {!checked && <button type="submit" className="ml-btn" disabled={pick === null}>Check my choice</button>}
        {checked && <div role="status" className="pct-feedback">
          <strong>{pick === lesson.transfer.correct ? 'That’s right' : 'Here’s what changes the answer'}</strong>
          {pick !== lesson.transfer.correct && <p>Best answer: {lesson.transfer.choices[lesson.transfer.correct]}</p>}
          <p>{lesson.transfer.reason}</p>
          <p><strong>Take it back to your exercise:</strong> {lesson.selfExplain}</p>
          {reasoning.trim() && <p><strong>Your reasoning:</strong> {reasoning}</p>}
        </div>}
        <p className="pct-note">This check and your note are not saved or graded as part of the exercise.</p>
      </form>}
    </dialog>}
  </>
}
