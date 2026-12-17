import { useEffect, useRef, useState, type FormEvent } from 'react'
import type { RehearsalDraft } from '../rehearsal/rehearsalData'
import { mentorCoach, mentorCompare, type MentorMission } from './mentor'
import './mentor.css'

type Props = {
  mission: MentorMission
  reason: string
  role?: string
  onSave: (draft: RehearsalDraft) => Promise<unknown>
  onClose: () => void
  onDone: () => void
}

const STEPS = ['Try it', 'Add one detail', 'Compare', 'Saved']
const normal = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase()

export default function MentorSession({ mission, reason, role, onSave, onClose, onDone }: Props) {
  const [step, setStep] = useState(0)
  const [first, setFirst] = useState('')
  const [second, setSecond] = useState('')
  const [saving, setSaving] = useState(false)
  const [saveStarted, setSaveStarted] = useState(false)
  const [error, setError] = useState('')
  const [leave, setLeave] = useState(false)
  const heading = useRef<HTMLHeadingElement>(null)
  const confirmLeave = useRef<HTMLButtonElement>(null)
  const locked = useRef(false)
  const pending = useRef<RehearsalDraft | null>(null)
  useEffect(() => { heading.current?.focus() }, [step])
  useEffect(() => { if (leave) confirmLeave.current?.focus() }, [leave])
  const cue = step > 0 ? mentorCoach(mission, first.trim()) : null
  const comparison = step > 1 && cue ? mentorCompare(mission, first.trim(), second.trim(), cue) : null
  const advance = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const answer = step === 0 ? first : second
    if (!answer.trim()) {
      setError('Type a short answer to continue. You can say what you would try if you don’t have an example.')
      return
    }
    if (step === 1 && normal(first) === normal(second)) {
      setError('These takes are the same. Add a detail, or go back if you want a different starting answer.')
      return
    }
    setError('')
    setStep(step + 1)
  }
  const save = async () => {
    if (locked.current) return
    const who = role?.trim().slice(0, 120) || 'General interview practice'
    // Reuse the exact id and payload if a write succeeded but the response was lost.
    pending.current ??= { id: crypto.randomUUID(), role: who, requirement: mission.requirement, question: mission.question, interviewDate: null, firstAnswer: first.trim(), secondAnswer: second.trim() }
    locked.current = true
    setSaveStarted(true)
    setSaving(true)
    setError('')
    try { await onSave(pending.current); setStep(3) }
    catch { setError('Couldn’t confirm the save. Both takes are still here. Try saving again.') }
    finally { locked.current = false; setSaving(false) }
  }

  return <section className="m-card mentor-session" aria-labelledby="mentor-heading">
    <div className="mentor-top">
      <p className="today-kicker">MIRROR Mentor · {role || 'General practice'}</p>
      <button type="button" className="today-link" disabled={saving} onClick={() => step === 3 ? onDone() : first || second ? setLeave(true) : onClose()}>Back to Briefing</button>
    </div>
    <ol className="mentor-steps" aria-label="Session progress">{STEPS.map((label, i) => <li key={label} aria-current={i === step ? 'step' : undefined} data-complete={i < step}>{label}</li>)}</ol>
    <h2 id="mentor-heading" tabIndex={-1} ref={heading}>{step === 0 ? mission.title : step === 1 ? 'Try it with one more detail' : step === 2 ? 'See what changed' : 'Both takes are saved'}</h2>
    {leave && <div className="mentor-coach" role="group" aria-label="Leave without saving">
      <p>Leave this session? Unsaved answers won’t be kept.</p>
      <div className="today-go"><button type="button" ref={confirmLeave} className="m-btn m-btn--quiet" onClick={onClose}>Leave session</button><button type="button" className="today-link" onClick={() => { setLeave(false); heading.current?.focus() }}>Keep practising</button></div>
    </div>}
    {step === 0 && <><p className="today-why">{reason}</p><p>{mission.scenario}</p></>}
    {step < 2 && <form onSubmit={advance} noValidate>
      <p className="mentor-question">{mission.question}</p>
      {cue && <aside className="mentor-coach" aria-label="Your coach’s one suggestion">
        <h3>{cue.heading}</h3>{cue.excerpt && <blockquote>{cue.excerpt}</blockquote>}<p>{cue.detail}</p>
        <p className="today-muted">This checks for details in your wording, not whether an answer is correct.</p>
      </aside>}
      <label htmlFor="mentor-answer">{step === 0 ? 'Your first take' : 'Your second take'}</label>
      <textarea key={step} id="mentor-answer" rows={5} maxLength={3000} value={step === 0 ? first : second} onChange={e => { (step === 0 ? setFirst : setSecond)(e.target.value); setError('') }} aria-invalid={!!error} aria-describedby={error ? 'mentor-error' : undefined} />
      {error && <p id="mentor-error" role="alert">{error}</p>}
      <div className="today-go">
        {step === 1 && <button className="today-link" type="button" onClick={() => { setStep(0); setError('') }}>Edit first take</button>}
        <button className="m-btn" type="submit">{step === 0 ? 'Get one coaching tip' : 'Compare my takes'}</button>
      </div>
    </form>}
    {step === 2 && <div className="mentor-review">
      <div className="mentor-coach"><h3>{comparison?.matched ? 'The second take addresses the cue' : 'One thing still worth practising'}</h3><p>{comparison?.detail}</p></div>
      <div className="mentor-takes"><div><h3>First take</h3><p>{first.trim()}</p></div><div><h3>Second take</h3><p>{second.trim()}</p></div></div>
      {error && <p role="alert">{error}</p>}
      <div className="today-go">
        {!saveStarted && <button className="today-link" type="button" onClick={() => { setError(''); setStep(1) }}>Revise my second take</button>}
        <button className="m-btn" type="button" disabled={saving} onClick={() => void save()}>{saving ? 'Saving…' : 'Save this practice'}</button>
      </div>
    </div>}
    {step === 3 && <><p role="status">Your mentor can use this practice to pick a new scenario. You can stop here for today.</p><div className="today-go"><button className="m-btn" type="button" onClick={onDone}>See my next step</button></div></>}
  </section>
}
