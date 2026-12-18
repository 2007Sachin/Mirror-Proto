import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { ArrowRight, Bookmark, Check } from 'lucide-react'
import { compareAnswers, feedbackFor, makeQuestion } from './feedback'
import { RehearsalDraftError, type RehearsalDraft } from './rehearsalData'
import './rehearsal.css'

type Props = {
  initial?: { requirement?: string; role?: string; interviewDate?: string | null }
  onSave: (draft: RehearsalDraft) => Promise<void>
  embedded?: boolean
}

const EXAMPLE = 'Explain how you use SQL to investigate changes in customer conversion.'
const STEPS = ['Question', 'First answer', 'Try again', 'Save'] as const

export default function Rehearsal({ initial, onSave, embedded = false }: Props) {
  const [step, setStep] = useState(0)
  const [requirement, setRequirement] = useState(initial?.requirement ?? '')
  const [firstAnswer, setFirstAnswer] = useState('')
  const [secondAnswer, setSecondAnswer] = useState('')
  const [role, setRole] = useState(initial?.role ?? '')
  const [interviewDate, setInterviewDate] = useState(initial?.interviewDate ?? '')
  const [error, setError] = useState('')
  const [aiFeedback, setAiFeedback] = useState<{ heading: string; detail: string; excerpt: string | null } | null>(null)
  const [comparison, setComparison] = useState<string | null>(null)
  const [feedbackUnavailable, setFeedbackUnavailable] = useState(false)
  const [saving, setSaving] = useState(false)
  const saveLock = useRef(false)
  const feedbackLock = useRef(false)
  const snapshot = useRef<RehearsalDraft | null>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const focusHeading = useRef(false)
  useEffect(() => {
    if (!focusHeading.current) return
    focusHeading.current = false
    heading.current?.focus()
  }, [step])
  const question = step > 0 ? makeQuestion(requirement.trim()) : ''
  const feedback = step >= 2 ? aiFeedback ?? {
    heading: 'Try a related example',
    detail: 'Think of a project or course that relates to the question. Describe what you did, or explain how you would approach it.',
    excerpt: null,
  } : null

  const go = (next: number) => {
    setError('')
    focusHeading.current = true
    setStep(next)
  }

  const advance = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const value = [requirement, firstAnswer, secondAnswer][step].trim()
    const min = step === 0 ? 8 : 1
    if (value.length < min) {
      setError(step === 0 ? 'Enter at least 8 characters from the job description.' : 'Enter an answer to continue.')
      return
    }
    if (step > 0) {
      if (feedbackLock.current) return
      feedbackLock.current = true
      setSaving(true)
      setFeedbackUnavailable(false)
      try {
        const response = await fetch('/api/rehearsal-feedback', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ requirement: requirement.trim(), question, answer: value, ...(step === 2 ? { firstAnswer: firstAnswer.trim() } : {}) }),
        })
        if (!response.ok) throw new Error('unavailable')
        const result = await response.json()
        if (step === 1) setAiFeedback(result)
        else setComparison(result.detail)
      } catch {
        setFeedbackUnavailable(true)
        if (step === 1) setAiFeedback(feedbackFor(requirement, value))
        else setComparison(compareAnswers(firstAnswer, value))
      } finally { feedbackLock.current = false; setSaving(false) }
    }
    go(step + 1)
  }

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (saveLock.current) return
    const readyRole = role.trim()
    if (!readyRole || (interviewDate && !/^\d{4}-\d{2}-\d{2}$/.test(interviewDate))) {
      setError('Enter a role and, if known, a valid interview date.')
      return
    }
    const fields = { requirement: requirement.trim(), question, firstAnswer: firstAnswer.trim(), secondAnswer: secondAnswer.trim(), role: readyRole, interviewDate: interviewDate || null }
    const previous = snapshot.current
    const id = previous && (Object.keys(fields) as (keyof typeof fields)[]).every(key => previous[key] === fields[key])
      ? previous.id
      : crypto.randomUUID()
    snapshot.current = { id, ...fields }
    saveLock.current = true
    setSaving(true)
    setError('')
    try {
      await onSave(snapshot.current)
    } catch (err) {
      setError(err instanceof RehearsalDraftError ? err.message : 'We could not save your practice. Your answers are still here. Try again.')
    } finally {
      saveLock.current = false
      setSaving(false)
    }
  }

  const actions = (label: string, extra?: ReactNode) => (
    <div className="rehearsal__actions">
      {step > 0 && <button type="button" className="rehearsal__quiet" disabled={saving} onClick={() => go(step - 1)}>Back</button>}
      {extra}
      <button type="submit" className="rehearsal__primary" disabled={saving}>{label}{step === 3 ? <Bookmark size={17} aria-hidden="true" /> : <ArrowRight size={17} aria-hidden="true" />}</button>
    </div>
  )

  const Heading = embedded ? 'h2' : 'h1'
  const Subheading = embedded ? 'h3' : 'h2'
  return (
    <section className="rehearsal" aria-labelledby="rehearsal-title">
      <div className="rehearsal__inner">
        <ol className="rehearsal__steps" aria-label="Rehearsal progress">
          {STEPS.map((name, index) => <li key={name} aria-current={step === index ? 'step' : undefined}>
            <span aria-hidden="true">{index < step ? <Check size={14} /> : index + 1}</span>{name}
          </li>)}
        </ol>
        <div className="rehearsal__card">
          <Heading id="rehearsal-title" ref={heading} tabIndex={-1}>{['Try a question', 'Give your first answer', 'Try again with the feedback', 'Compare your answers'][step]}</Heading>
          {step === 0 && (
            <form onSubmit={advance}>
              <p>Paste one line about what the role asks you to do, or use the example.</p>
              <label htmlFor="rehearsal-requirement">Line from the job description</label>
              <textarea id="rehearsal-requirement" required maxLength={500} rows={3} value={requirement} onChange={e => { setRequirement(e.target.value); setError('') }} placeholder="Example: Explain technical results to non-technical stakeholders." aria-invalid={Boolean(error)} aria-describedby={error ? 'rehearsal-error' : undefined} />
              {error && <p id="rehearsal-error" role="alert">{error}</p>}
              {actions('Get a question', <button type="button" className="rehearsal__quiet" onClick={() => { setRequirement(EXAMPLE); setError('') }}>Use an example</button>)}
            </form>
          )}
          {(step === 1 || step === 2) && (
            <form onSubmit={advance}>
              <div className="rehearsal__question"><Subheading>{question}</Subheading><details><summary>Line you chose</summary><p>{requirement.trim()}</p></details></div>
              {feedback && <aside className="rehearsal__feedback" aria-label="Feedback on your first answer">
                <Subheading>{feedback.heading}</Subheading>
                {feedback.excerpt && <blockquote>{feedback.excerpt}</blockquote>}
                <p>{feedback.detail}</p>
                {feedbackUnavailable && <p role="status">AI feedback is unavailable. This suggestion is based on keywords in your answer.</p>}
              </aside>}
              <p>MIRROR sends your answer for feedback. Leave out private details.</p>
              <label htmlFor="rehearsal-answer">{step === 1 ? 'Your first answer' : 'Your second answer'}</label>
              <textarea key={step} id="rehearsal-answer" required maxLength={3000} rows={5} value={step === 1 ? firstAnswer : secondAnswer} onChange={e => { (step === 1 ? setFirstAnswer : setSecondAnswer)(e.target.value); setError('') }} aria-invalid={Boolean(error)} aria-describedby={error ? 'rehearsal-error' : undefined} />
              {error && <p id="rehearsal-error" role="alert">{error}</p>}
              {actions(step === 1 ? 'Get feedback' : 'Compare answers')}
            </form>
          )}
          {step === 3 && (
            <form onSubmit={save}>
              <p className="rehearsal__comparison">{comparison ?? 'Tailored comparison is unavailable. Read both answers and check what changed.'}</p>
              <div className="rehearsal__takes">
                <div><Subheading>First answer</Subheading><p>{firstAnswer.trim()}</p></div>
                <div><Subheading>Second answer</Subheading><p>{secondAnswer.trim()}</p></div>
              </div>
              <div className="rehearsal__fields">
                <div><label htmlFor="rehearsal-role">Role you’re preparing for</label><input placeholder="For example, Data Analyst" id="rehearsal-role" required maxLength={120} value={role} onChange={e => setRole(e.target.value)} disabled={saving} /><button type="button" className="rehearsal__quiet" onClick={() => setRole("Not sure yet")}>Not sure yet</button></div>
                <div><label htmlFor="rehearsal-date">Interview date (optional)</label><input type="date" id="rehearsal-date" min="1900-01-01" max="9999-12-31" value={interviewDate} onChange={e => setInterviewDate(e.target.value)} disabled={saving} /></div>
              </div>
              {error && <p id="rehearsal-error" role="alert">{error}</p>}
              <p>If you’re signed out, this browser keeps a draft until you sign in and save it.</p>
              {actions(saving ? 'Saving…' : 'Save both answers')}
            </form>
          )}
        </div>
      </div>
    </section>
  )
}
