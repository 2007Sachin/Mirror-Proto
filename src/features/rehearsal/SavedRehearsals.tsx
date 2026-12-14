import { useEffect, useState } from 'react'
import { ArrowRight, CalendarDays } from 'lucide-react'
import { compareAnswers, feedbackFor } from './feedback'
import { discardPendingRehearsal, readPendingRehearsal, rehearsalApi, type SavedRehearsal } from './rehearsalData'
import { api, type TargetSummary } from '../../lib/api'
import PageSkeleton from '../../ui/PageSkeleton'
import './saved-rehearsals.css'

type InterviewPrep = Pick<SavedRehearsal, 'role' | 'interviewDate'> & { requirement?: string; targetId?: string }

function dateLabel(value: string) {
  return new Date(`${value}T12:00:00`).toLocaleDateString(undefined, { dateStyle: 'medium' })
}

function groupsOf(rows: SavedRehearsal[]) {
  const groups = new Map<string, SavedRehearsal[]>()
  for (const row of rows) {
    const key = JSON.stringify([row.targetId, row.role.trim().toLowerCase(), row.interviewDate])
    const group = groups.get(key)
    if (group) group.push(row)
    else groups.set(key, [row])
  }
  const now = new Date()
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
  return [...groups.values()].sort(([a], [b]) => {
    if (!a.interviewDate || !b.interviewDate) return a.interviewDate ? -1 : b.interviewDate ? 1 : 0
    const aIsPast = a.interviewDate < today
    const bIsPast = b.interviewDate < today
    if (aIsPast !== bIsPast) return aIsPast ? 1 : -1
    return aIsPast ? b.interviewDate.localeCompare(a.interviewDate) : a.interviewDate.localeCompare(b.interviewDate)
  })
}

export default function SavedRehearsals({ email, onStart, targetId }: {
  email?: string | null
  targetId?: string
  onStart: (initial?: InterviewPrep) => void
}) {
  const [targets, setTargets] = useState<TargetSummary[]>([])
  const [linkError, setLinkError] = useState(false)
  const [pending, setPending] = useState(readPendingRehearsal)
  const [rows, setRows] = useState<SavedRehearsal[] | null>(null)
  const [listFailed, setListFailed] = useState(false)
  const [saveFailed, setSaveFailed] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [version, setVersion] = useState(0)

  useEffect(() => { api.listTargets().then(setTargets).catch(() => setLinkError(true)) }, [])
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

  async function link(id: string, target: string) {
    setLinkError(false)
    try {
      const updated = await rehearsalApi.link(id, target || null)
      setRows(current => current?.map(row => row.id === id ? updated : row) ?? null)
    } catch { setLinkError(true) }
  }
  const selectedTarget = targets.find(target => target.id === targetId)
  const visible = targetId ? (rows ?? []).filter(row => row.targetId === targetId) : rows
  return (
    <div className="workspace-content saved-rehearsals">
      <header className="page-title saved-rehearsals__head">
        <div><h2>Improve one answer</h2><p>Practise a job requirement, get feedback, and compare two takes.</p></div>
        <button className="m-btn" type="button" onClick={() => onStart(selectedTarget ? { role: selectedTarget.role, interviewDate: selectedTarget.interviewDate, targetId: selectedTarget.id } : undefined)}>Practise one answer <ArrowRight size={16} aria-hidden="true" /></button>
      </header>
      {pending && !targetId && (
        <section className="m-card saved-rehearsals__pending" aria-labelledby="pending-rehearsal-title">
          <h2 id="pending-rehearsal-title">Save your two takes</h2>
          <p>Both answers for {pending.role} {pending.interviewDate ? `on ${dateLabel(pending.interviewDate)}` : '(date not set)'} are in this browser. Save them to {email || 'this account'} to review them later.</p>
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
      {linkError && <p role="alert">Could not load jobs or update the link. Try again.</p>}
      {listFailed ? (
        <div className="m-card saved-rehearsals__pending">
          <p role="alert">We couldn’t load your saved rehearsals.</p>
          <button className="m-btn m-btn--quiet" type="button" onClick={() => { setListFailed(false); setVersion(current => current + 1) }}>Try again</button>
        </div>
      ) : rows === null ? <PageSkeleton label="Loading your rehearsals" /> : visible?.length === 0 && (!pending || !!targetId) ? (
        <p className="m-quiet">Start with one requirement from the job description you want to prepare for.</p>
      ) : groupsOf(visible ?? []).map(group => {
        const latest = group[0]
        const next = feedbackFor(latest.requirement, latest.secondAnswer)
        return (
          <section className="m-card saved-rehearsals__plan" key={latest.id} aria-label={latest.interviewDate ? `${latest.role} on ${dateLabel(latest.interviewDate)}` : latest.role}>
            <header>
              <div>
                {latest.interviewDate && <p className="saved-rehearsals__date"><CalendarDays size={16} aria-hidden="true" /><time dateTime={latest.interviewDate}>{dateLabel(latest.interviewDate)}</time></p>}
                <h2>{latest.role}</h2>
              </div>
              <button className="m-btn m-btn--quiet" type="button" onClick={() => onStart({ role: latest.role, interviewDate: latest.interviewDate })}>Practise another requirement</button>
            </header>
            <div className="saved-rehearsals__next"><h3>Next time you practise</h3><p><strong>{next.heading}</strong> {next.detail}</p><button className="m-btn m-btn--quiet" type="button" onClick={() => onStart({ role: latest.role, interviewDate: latest.interviewDate, requirement: latest.requirement, targetId: latest.targetId ?? undefined })}>Practise this requirement again</button></div>
            {group.map(item => (
              <details key={item.id}>
                <summary>{item.requirement}</summary>
                <label>Linked job <select value={item.targetId ?? ''} onChange={event => void link(item.id, event.target.value)}><option value="">No linked job</option>{targets.map(t => <option key={t.id} value={t.id}>{t.role} · {t.company}</option>)}</select></label>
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
