import { useEffect, useState } from 'react'
import { ArrowRight, CalendarDays } from 'lucide-react'
import { compareAnswers, feedbackFor } from './feedback'
import { discardPendingRehearsal, readPendingRehearsal, rehearsalApi, type SavedRehearsal } from './rehearsalData'
import PageSkeleton from '../../ui/PageSkeleton'
import './saved-rehearsals.css'

type InterviewPrep = Pick<SavedRehearsal, 'role' | 'interviewDate'>

function dateLabel(value: string) {
  return new Date(`${value}T12:00:00`).toLocaleDateString(undefined, { dateStyle: 'medium' })
}

function groupsOf(rows: SavedRehearsal[]) {
  const groups = new Map<string, SavedRehearsal[]>()
  for (const row of rows) {
    const key = JSON.stringify([row.role.trim().toLowerCase(), row.interviewDate])
    const group = groups.get(key)
    if (group) group.push(row)
    else groups.set(key, [row])
  }
  const now = new Date()
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
  return [...groups.values()].sort(([a], [b]) => {
    const aIsPast = a.interviewDate < today
    const bIsPast = b.interviewDate < today
    if (aIsPast !== bIsPast) return aIsPast ? 1 : -1
    return aIsPast ? b.interviewDate.localeCompare(a.interviewDate) : a.interviewDate.localeCompare(b.interviewDate)
  })
}

export default function SavedRehearsals({ email, onStart }: {
  email?: string | null
  onStart: (initial?: InterviewPrep) => void
}) {
  const [pending, setPending] = useState(readPendingRehearsal)
  const [rows, setRows] = useState<SavedRehearsal[] | null>(null)
  const [listFailed, setListFailed] = useState(false)
  const [saveFailed, setSaveFailed] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [version, setVersion] = useState(0)

  useEffect(() => {
    let active = true
    rehearsalApi.list().then(
      next => { if (active) setRows(next) },
      () => { if (active) setListFailed(true) },
    )
    return () => { active = false }
  }, [version])

  async function savePending() {
    if (!pending || saving) return
    setSaving(true)
    setSaveFailed(false)
    try {
      await rehearsalApi.save(pending)
      discardPendingRehearsal(pending.id)
      setPending(null)
      setSaved(true)
      setListFailed(false)
      setVersion(current => current + 1)
    } catch {
      setSaveFailed(true)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="workspace-content saved-rehearsals">
      <header className="page-title saved-rehearsals__head">
        <div><h2>Improve one answer</h2><p>Practise a job requirement, get feedback, and compare two takes.</p></div>
        <button className="m-btn" type="button" onClick={() => onStart()}>Practise one answer <ArrowRight size={16} aria-hidden="true" /></button>
      </header>
      {pending && (
        <section className="m-card saved-rehearsals__pending" aria-labelledby="pending-rehearsal-title">
          <h2 id="pending-rehearsal-title">Save your two takes</h2>
          <p>Both answers for {pending.role} on {dateLabel(pending.interviewDate)} are in this browser. Save them to {email || 'this account'} to review them later.</p>
          {saveFailed && <p role="alert">We couldn’t save your rehearsal. Both answers are still in this browser, so you can try again.</p>}
          <div className="saved-rehearsals__actions">
            <button className="m-btn" type="button" disabled={saving} onClick={() => void savePending()}>{saving ? 'Saving…' : 'Save to my account'}</button>
            <button className="m-btn m-btn--quiet" type="button" disabled={saving} onClick={() => {
              discardPendingRehearsal(pending.id)
              setPending(null)
            }}>Discard browser draft</button>
          </div>
        </section>
      )}
      {saved && <p role="status">Both takes are saved.</p>}
      {listFailed ? (
        <div className="m-card saved-rehearsals__pending">
          <p role="alert">We couldn’t load your saved rehearsals.</p>
          <button className="m-btn m-btn--quiet" type="button" onClick={() => { setListFailed(false); setVersion(current => current + 1) }}>Try again</button>
        </div>
      ) : rows === null ? <PageSkeleton label="Loading your rehearsals" /> : rows.length === 0 && !pending ? (
        <p className="m-quiet">Start with one requirement from the job description you want to prepare for.</p>
      ) : groupsOf(rows).map(group => {
        const latest = group[0]
        const next = feedbackFor(latest.requirement, latest.secondAnswer)
        return (
          <section className="m-card saved-rehearsals__plan" key={latest.id} aria-label={`${latest.role} on ${dateLabel(latest.interviewDate)}`}>
            <header>
              <div>
                <p className="saved-rehearsals__date"><CalendarDays size={16} aria-hidden="true" /><time dateTime={latest.interviewDate}>{dateLabel(latest.interviewDate)}</time></p>
                <h2>{latest.role}</h2>
              </div>
              <button className="m-btn m-btn--quiet" type="button" onClick={() => onStart({ role: latest.role, interviewDate: latest.interviewDate })}>Practise another requirement</button>
            </header>
            <div className="saved-rehearsals__next"><h3>Next time you practise</h3><p><strong>{next.heading}</strong> {next.detail}</p></div>
            {group.map(item => (
              <details key={item.id}>
                <summary>{item.requirement}</summary>
                <div className="saved-rehearsals__review">
                  <p>{item.question}</p>
                  <div className="saved-rehearsals__takes">
                    <div><h4>First take</h4><p>{item.firstAnswer}</p></div>
                    <div><h4>Second take</h4><p>{item.secondAnswer}</p></div>
                  </div>
                  <p>{compareAnswers(item.firstAnswer, item.secondAnswer)}</p>
                </div>
              </details>
            ))}
          </section>
        )
      })}
    </div>
  )
}
