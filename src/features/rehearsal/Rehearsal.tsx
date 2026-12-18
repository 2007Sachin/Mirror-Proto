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
const STEPS = ['Requirement', 'First answer', 'Second take', 'Save your practice'] as const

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
  return (
    <section className="rehearsal" aria-labelledby="rehearsal-title">
      <div className="rehearsal__inner">
        <ol className="rehearsal__steps" aria-label="Rehearsal progress">
          {STEPS.map((name, index) => <li key={name} aria-current={step === index ? 'step' : undefined}>
            <span aria-hidden="true">{index < step ? <Check size={14} /> : index + 1}</span>{name}
          </li>)}
        </ol>
        <div className="rehearsal__card">
          <Heading id="rehearsal-title" ref={heading} tabIndex={-1}>{['Practise a question for your interview', 'Give your first answer', 'Try your answer again', 'Save both takes'][step]}</Heading>
          {step === 0 && (
            <form onSubmit={advance}>
              <p>Paste one requirement from the job description. You’ll get a question based on it.</p>
              <label htmlFor="rehearsal-requirement">Job requirement</label>
              <textarea id="rehearsal-requirement" required maxLength={500} rows={3} value={requirement} onChange={e => { setRequirement(e.target.value); setError('') }} placeholder="Example: Explain technical results to non-technical stakeholders." aria-invalid={Boolean(error)} aria-describedby={error ? 'rehearsal-error' : undefined} />
              {error && <p id="rehearsal-error" role="alert">{error}</p>}
              {actions('Get my question', <button type="button" className="rehearsal__quiet" onClick={() => { setRequirement(EXAMPLE); setError('') }}>Use an example</button>)}
            </form>
          )}
          {(step === 1 || step === 2) && (
            <form onSubmit={advance}>
              <div className="rehearsal__question"><span>Based on this requirement</span><p>{requirement.trim()}</p><h2>{question}</h2></div>
              {feedback && <aside className="rehearsal__feedback" aria-label="Feedback on your first answer">
                <h2>{feedback.heading}</h2>
                {feedback.excerpt && <blockquote><q>{feedback.excerpt}</q></blockquote>}
                <p>{feedback.detail}</p>
                {feedbackUnavailable && <p role="status">Demo guidance based on words in your answer; it may miss context.</p>}
              </aside>}
              <p>Your answer is sent to MIRROR's language-model service for feedback.</p>
              <label htmlFor="rehearsal-answer">{step === 1 ? 'Your first answer' : 'Your second answer'}</label>
              <textarea key={step} id="rehearsal-answer" required maxLength={3000} rows={5} value={step === 1 ? firstAnswer : secondAnswer} onChange={e => { (step === 1 ? setFirstAnswer : setSecondAnswer)(e.target.value); setError('') }} aria-invalid={Boolean(error)} aria-describedby={error ? 'rehearsal-error' : undefined} />
              {error && <p id="rehearsal-error" role="alert">{error}</p>}
              {actions(step === 1 ? 'Get feedback' : 'Compare my answers')}
            </form>
          )}
          {step === 3 && (
            <form onSubmit={save}>
              <p className="rehearsal__comparison">{comparison ?? 'Tailored comparison is unavailable. Read both answers and check what changed.'}</p>
              <div className="rehearsal__takes">
                <div><h2>First answer</h2><p>{firstAnswer.trim()}</p></div>
                <div><h2>Second answer</h2><p>{secondAnswer.trim()}</p></div>
              </div>
              <div className="rehearsal__fields">
                <div><label htmlFor="rehearsal-role">What are you preparing for?</label><input placeholder="Role or job, if known" id="rehearsal-role" required maxLength={120} value={role} onChange={e => setRole(e.target.value)} disabled={saving} /><button type="button" className="rehearsal__quiet" onClick={() => setRole("Not sure yet")}>Not sure yet</button></div>
                <div><label htmlFor="rehearsal-date">Interview date (optional)</label><input type="date" id="rehearsal-date" min="1900-01-01" max="9999-12-31" value={interviewDate} onChange={e => setInterviewDate(e.target.value)} disabled={saving} /></div>
              </div>
              {error && <p id="rehearsal-error" role="alert">{error}</p>}
              <p>When you choose Save both takes, this browser keeps your draft until it is saved to your account.</p>
              {actions(saving ? 'Saving…' : 'Save both takes')}
            </form>
          )}
        </div>
      </div>
    </section>
  )
}
