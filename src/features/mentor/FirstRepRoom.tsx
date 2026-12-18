import { useEffect, useRef, useState } from 'react'
import { Mic, Keyboard, ArrowLeft, RotateCcw, ArrowRight } from 'lucide-react'
import PracticeCompanion from './PracticeCompanion'
import JoinLab from './join-lab/JoinLab'
import AnalyticsLab from './analytics-labs/AnalyticsLab'
import type { AnalyticsLabId } from './analytics-labs/case'
import { api } from '../../lib/api'
import type { MentorCue } from './mentor'
import './first-rep-room.css'

export type FirstRepReview = {
  cue: MentorCue
  first: string
  source: 'text' | 'voice'
  second?: string
  secondSource?: 'text' | 'voice'
  comparison: { detail: string; matched: boolean } | null
}

export default function FirstRepRoom({ role, question, review, busy, error, onStart, onExit, onBack, onCorrect, transferCue, onTransfer, showJoinLab, analyticsLab, onRevenueCase }: {
  role: string
  question: string
  review?: FirstRepReview
  busy: boolean
  error: string
  onStart: (voice: boolean) => void
  onExit: () => void
  onBack?: () => void
  onCorrect?: (answer: string, take: 'first' | 'second') => void
  transferCue?: string
  onTransfer?: () => void
  showJoinLab?: boolean
  analyticsLab?: AnalyticsLabId
  onRevenueCase?: () => void
}) {
  const [voice, setVoice] = useState<'checking' | 'available' | 'unavailable'>('checking')
  const [editing, setEditing] = useState<'first' | 'second' | null>(null)
  const [draft, setDraft] = useState('')
  const title = useRef<HTMLHeadingElement>(null)
  const editBox = useRef<HTMLTextAreaElement>(null)
  const correct = useRef<HTMLButtonElement>(null)
  const retry = Boolean(review && !review.comparison && !transferCue)
  const done = Boolean(review?.comparison || (transferCue && review))
  useEffect(() => {
    let active = true
    void api.health().then(
      h => { if (active) setVoice(h.voice?.provider === 'sarvam' ? 'available' : 'unavailable') },
      () => { if (active) setVoice('unavailable') },
    )
    return () => { active = false }
  }, [])
  useEffect(() => { title.current?.focus() }, [retry, review?.comparison])
  useEffect(() => { if (editing) editBox.current?.focus() }, [editing])
  const stopEditing = () => { setEditing(null); requestAnimationFrame(() => (correct.current ?? title.current)?.focus()) }

  const heading = <>
    <p className="first-rep__kicker">{transferCue ? 'Fresh case' : review?.comparison ? 'Second take' : retry ? 'First feedback' : 'First practice'} <span aria-hidden="true">·</span> {role}</p>
    <h1 id="first-rep-title" ref={title} tabIndex={-1}>{review?.comparison ? (review.comparison.matched ? 'Your second take added the missing detail' : 'Compare your two takes') : review?.cue.heading ?? (transferCue ? 'Try the same skill in a new case' : 'Your first practice question')}</h1>
  </>

  return <div className="mirror-landing first-rep">
    <div className="first-rep__frame">
      <header className="first-rep__header">
        <span className="first-rep__brand">MIRROR</span>
        {onBack && !review && <button type="button" onClick={onBack} disabled={busy}><ArrowLeft size={16} aria-hidden="true" /> Edit setup</button>}
      </header>
      <main className="first-rep__main" aria-labelledby="first-rep-title">
        {review ? heading : <>
          <div className="room-stage first-rep__prompt-stage">
            {heading}
            <p className="first-rep__question">{question}</p>
            <PracticeCompanion state={busy ? 'thinking' : 'idle'} />
          </div>
          <p className="first-rep__note">{transferCue ?? 'Answer once, get one thing to improve, then try the same question again.'}</p>
        </>}
        {review && !review.comparison && <>
          {review.cue.excerpt && <blockquote>“{review.cue.excerpt}”<cite>From your first take</cite></blockquote>}
          <p className="first-rep__question">{review.cue.detail}</p>
        </>}
        {review?.comparison && <>
          <p className="first-rep__question">{review.comparison.detail}</p>
          <details className="first-rep__takes"><summary>Read both takes</summary>
            <div><strong>First take</strong><p>{review.first}</p></div>
            <div><strong>Second take</strong><p>{review.second}</p></div>
          </details>
        </>}
        {review && onCorrect && !editing && (review.source === 'voice' || review.secondSource === 'voice') && <div className="first-rep__actions">
          {review.source === 'voice' && <button type="button" ref={correct} className="first-rep__link" onClick={() => { setDraft(review.first); setEditing('first') }}>{review.second ? 'Correct first transcript' : 'Correct what MIRROR heard'}</button>}
          {review.secondSource === 'voice' && <button type="button" className="first-rep__link" onClick={() => { setDraft(review.second ?? ''); setEditing('second') }}>Correct second transcript</button>}
        </div>}
        {review && editing && <form className="first-rep__edit" onSubmit={e => { e.preventDefault(); if (draft.trim()) { onCorrect?.(draft.trim(), editing); stopEditing() } }}>
          <label htmlFor="first-rep-transcript">What you said</label>
          <textarea ref={editBox} id="first-rep-transcript" rows={3} maxLength={10000} value={draft} onChange={e => setDraft(e.target.value)} />
          <small>This updates the coaching here, not the original saved transcript.</small>
          <div><button type="submit" className="ml-btn ml-btn--sm" disabled={!draft.trim()}>Update feedback</button><button type="button" className="ml-btn ml-btn--quiet ml-btn--sm" onClick={stopEditing}>Cancel</button></div>
        </form>}
        {analyticsLab && review && !editing && <AnalyticsLab key={analyticsLab} kind={analyticsLab} />}
        {showJoinLab && review?.comparison && !editing && <JoinLab />}
        {error && <p className="first-rep__error" role="alert">{error}</p>}
        {!editing && <div className="first-rep__actions">
          {done ? <>
            {onTransfer && <button className="ml-btn" type="button" onClick={onTransfer}>Try a fresh case <ArrowRight size={17} aria-hidden="true" /></button>}
            <button className={onTransfer ? 'ml-btn ml-btn--quiet' : 'ml-btn'} type="button" onClick={onExit}>Go to Today</button>
          </> : <>
            {voice === 'available' && <button className="ml-btn" type="button" disabled={busy} onClick={() => onStart(true)}><Mic size={18} aria-hidden="true" />{busy ? 'Opening…' : retry ? 'Try again by voice' : 'Answer by voice'}</button>}
            <button className={voice === 'available' ? 'ml-btn ml-btn--quiet' : 'ml-btn'} type="button" disabled={busy} onClick={() => onStart(false)}>{retry ? <RotateCcw size={17} aria-hidden="true" /> : <Keyboard size={17} aria-hidden="true" />}{busy ? 'Opening…' : retry ? 'Try again by typing' : 'Type instead'}</button>
          </>}
        </div>}
        {done && onRevenueCase && !editing && <button type="button" className="first-rep__link" onClick={onRevenueCase}>Try a revenue investigation</button>}
        {!done && !editing && <>
          <p className="first-rep__note" role="status">{voice === 'available' ? 'Your browser may ask for microphone access.' : voice === 'unavailable' ? 'Voice is unavailable here. You can still practise by typing.' : 'Checking whether voice is available…'}</p>
          <button className="first-rep__link" type="button" disabled={busy} onClick={onExit}>{retry ? 'Finish for now' : 'Go to Today instead'}</button>
        </>}
      </main>
    </div>
  </div>
}
