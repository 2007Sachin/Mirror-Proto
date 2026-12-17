import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import '../landing.css'
import './interview.css'
import type { OrbState } from '../components/LiveOrb'
import { RoomOrb } from '../components/InterviewRoom'
import { countWords } from '../lib/analyse'
import type { VoiceCoachMode } from '../voice/protocol'
import type { VoiceSessionApi } from '../voice/useVoiceSession'
import { screenLine, screenMilestone } from '../features/screen/countdown'
import { splitLead } from '../lib/lead'
import { Bookmark, Captions, CircleHelp, Lightbulb, Mic, MicOff, Keyboard, Pause, PhoneOff, Play, RefreshCw, RotateCcw, SendHorizontal, VolumeX } from 'lucide-react'

const MIN = 1
const draftKey = (sessionId: string | null, index: number) => `mirror.draft.${sessionId ?? 'none'}:${index}`

const readDraft = (key: string): string => {
  try { return localStorage.getItem(key) ?? '' } catch { return '' }
}
const writeDraft = (key: string, value: string) => {
  try { if (value) localStorage.setItem(key, value); else localStorage.removeItem(key) } catch { /* storage can be blocked */ }
}

const REDUCED = '(prefers-reduced-motion: reduce)'
const matches = (q: string) => typeof window !== 'undefined' && window.matchMedia(q).matches

const clock = (s: number) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`

/** Reveals `text` word by word while `active` (about 3.2 words a second, at most 12 seconds). Returns how many words to show and a replay trigger. */
function useReveal(text: string, active: boolean, calmMotion: boolean) {
  const total = countWords(text)
  const [run, setRun] = useState(0)
  const [forced, setForced] = useState(false)
  const key = `${text}|${run}`
  const [st, setSt] = useState({ key, n: 0 })
  if (st.key !== key) setSt({ key, n: 0 })
  const live = (active || forced) && !calmMotion && !matches(REDUCED)
  useEffect(() => {
    if (!live || total === 0) return
    const id = window.setInterval(() => {
      setSt(s => {
        if (s.n + 1 >= total) { window.clearInterval(id); setForced(false) }
        return s.key === key ? { key, n: s.n + 1 } : s
      })
    }, Math.min(1000 / 3.2, 12000 / total))
    return () => window.clearInterval(id)
  }, [live, key, total])
  const shown = live ? (st.key === key ? st.n : 0) : total
  return { shown, replay: () => { setForced(true); setRun(r => r + 1) } }
}

export type InterviewProps = {
  question: string
  questionIndex: number
  /** Number of calm progress dots. */
  totalDots: number
  isLast: boolean
  /** What this practice stays on, when known. */
  focusLabel?: string
  answers: { question: string; answer: string }[]
  orb: OrbState
  voice: VoiceSessionApi
  /** Calm status line from the interview flow, if any. */
  flowText: string | null
  /** The last request failed in a way "Try again" can fix. */
  canRetry: boolean
  /** The server no longer has this interview; offers a way to begin a new one. */
  onStartNew?: () => void
  /** The interview was started in typing mode, so the answer box is what the person needs first. */
  startsTyping?: boolean
  coachMode?: VoiceCoachMode
  calmMotion?: boolean
  /** The next question is still being made. */
  waiting: boolean
  busy: boolean
  answer: string
  setAnswer: (value: string) => void
  sessionId: string | null
  onSubmit: () => void
  onRetry: () => void
  onContinueLater: () => void
  onEnd: () => void
  onSwitchToType: () => void
  onSwitchToSpeak: () => void
  /** Adds a Replay tab: a calm look at the latest answer and a way to say it again. */
  replay?: boolean
  /** Realistic screening call: no hints, no tips, no counts, a calm time line, and a plain way to end. */
  screen?: { remainingSeconds: number | null; totalSeconds: number | null; onEnd: () => void }
}

const SHORTCUTS: [string, string][] = [['M', 'Mute or unmute'], ['K', 'Pause or resume'], ['C', 'Captions on or off'], ['T', 'Switch between speaking and typing'], ['R', 'Repeat the question'], ['Esc', 'Close a dialog']]

export default function Interview(p: InterviewProps) {
  const { voice, answer, setAnswer } = p
  const sc = p.screen
  const [confirming, setConfirming] = useState(false)
  const [captions, setCaptions] = useState(false)
  const [help, setHelp] = useState(false)
  const [sec, setSec] = useState(0)
  // A pause stops the session clock and the microphone; a screening call cannot be paused (its clock is the server's).
  const [paused, setPaused] = useState(false)
  const [pauseSec, setPauseSec] = useState(0)
  const wasMuted = useRef(false)
  const resumeBtn = useRef<HTMLButtonElement>(null)
  const area = useRef<HTMLTextAreaElement>(null)
  const endBtn = useRef<HTMLButtonElement>(null)
  const keepBtn = useRef<HTMLButtonElement>(null)
  const lastMode = useRef<boolean | null>(null)
  const questionTitle = useRef<HTMLHeadingElement>(null)

  const speaking = voice.active || ['requesting_permission', 'connecting', 'reconnecting'].includes(voice.voiceState)
  const typing = !speaking && (p.startsTyping !== false || voice.error !== null)
  const coached = !sc && p.coachMode === 'coached'
  const listening = voice.active && voice.voiceState === 'listening'
  const key = draftKey(p.sessionId, p.questionIndex)

  useEffect(() => {
    if (paused) return
    const id = window.setInterval(() => setSec(s => s + 1), 1000)
    return () => window.clearInterval(id)
  }, [paused])
  useEffect(() => {
    if (!paused) return
    const id = window.setInterval(() => setPauseSec(s => s + 1), 1000)
    return () => window.clearInterval(id)
  }, [paused])
  useEffect(() => { if (paused) resumeBtn.current?.focus() }, [paused])

  // Restore a saved draft when you land on (or return to) a question.
  useEffect(() => {
    const saved = readDraft(key)
    if (saved) setAnswer(saved)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the question changes
  }, [key])

  // Drafts for questions already answered are not needed any more.
  useEffect(() => {
    for (let i = 0; i < p.questionIndex; i += 1) writeDraft(draftKey(p.sessionId, i), '')
  }, [p.sessionId, p.questionIndex])

  // Grow with the text.
  useEffect(() => {
    const el = area.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight}px`
  }, [answer, typing])

  // Open and focus the plain composer when entering or switching to typing.
  useEffect(() => {
    if (typing && lastMode.current !== true) area.current?.focus()
    lastMode.current = typing
  }, [typing, p.waiting])

  const change = (value: string) => { setAnswer(value); writeDraft(key, value) }

  const spoken = [voice.finalTranscript, voice.partialTranscript].filter(Boolean).join(' ')
  const hasSpoken = Boolean(spoken)

  const ready = answer.trim().length >= MIN
  const canSend = ready && !p.busy && !p.waiting
  const canSpeakSend = listening && !voice.isMuted && !p.busy && !p.waiting
  const sendOk = !paused && (speaking ? canSpeakSend : canSend)

  const mic = speaking && voice.active
  const muted = mic && voice.isMuted
  const thinking = p.busy || p.orb === 'thinking'
  const chip = paused ? 'Paused' : thinking ? 'Thinking about it' : muted ? 'Muted' : p.orb === 'speaking' && speaking ? 'MIRROR is speaking' : speaking && p.orb === 'listening' ? 'Listening to you' : 'Your turn'
  // While paused the orb is calm, whatever the interview underneath is doing.
  const orbShown: OrbState = paused ? 'idle' : p.orb
  const level = paused || muted ? 0 : Math.min(1, p.orb === 'speaking' ? voice.outputLevel : speaking ? voice.inputLevel : 0)
  const hint = p.orb === 'speaking' && speaking ? 'Use Take my turn if you want to speak now.' : listening ? 'Take your time. When you’re ready, press I’m done.' : null

  const { shown, replay } = useReveal(p.question, p.orb === 'speaking', Boolean(p.calmMotion))
  // The greeting or bridge is read in full, but shown small; the heading is only the question.
  const [lead, ask] = splitLead(p.question)
  const leadWords = lead.split(/\s+/).filter(Boolean)
  const qWords = ask.split(/\s+/).filter(Boolean)

  const openConfirm = () => setConfirming(true)
  const closeConfirm = () => { setConfirming(false); window.setTimeout(() => endBtn.current?.focus(), 0) }
  useEffect(() => { if (confirming) keepBtn.current?.focus() }, [confirming])

  const micPress = () => { if (mic) voice.mute(!voice.isMuted); else if (!speaking) p.onSwitchToSpeak() }
  const toggleMode = () => { if (speaking) p.onSwitchToType(); else p.onSwitchToSpeak() }
  const repeatQuestion = () => {
    if (listening) voice.repeatQuestion()
    else if (typing) { replay(); questionTitle.current?.focus() }
  }
  const send = () => { if (speaking) voice.commitSpokenAnswer(); else p.onSubmit() }

  // Pause: MIRROR stops talking, the microphone goes quiet and the clock stops. Resume puts the question back on screen.
  const pause = () => {
    if (sc || paused) return
    wasMuted.current = voice.isMuted
    if (p.orb === 'speaking' && voice.active) voice.interrupt()
    if (mic && !voice.isMuted) voice.mute(true)
    setPauseSec(0)
    setPaused(true)
  }
  const resume = () => {
    if (!paused) return
    if (mic && !wasMuted.current) voice.mute(false)
    setPaused(false)
    replay()
  }
  const togglePause = () => { if (paused) resume(); else pause() }

  // Keyboard shortcuts (not while typing) and Esc.
  const handlers = useRef({ micPress, toggleMode, repeatQuestion, closeConfirm, togglePause })
  useEffect(() => { handlers.current = { micPress, toggleMode, repeatQuestion, closeConfirm, togglePause } })
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      const h = handlers.current
      if (e.key === 'Escape') {
        if (confirming) { e.stopPropagation(); h.closeConfirm() } else if (help) { setHelp(false) }
        return
      }
      const t = e.target as HTMLElement | null
      if (e.ctrlKey || e.metaKey || e.altKey || confirming || t?.closest('textarea, input, select, [contenteditable="true"]')) return
      const k = e.key.toLowerCase()
      if (paused && k !== 'k' && e.key !== '?') return // while paused only Resume and the shortcut list work
      if (k === 'k' && !sc) h.togglePause()
      else if (k === 'm') h.micPress()
      else if (k === 'c' && !sc) setCaptions(c => !c)
      else if (k === 't') h.toggleMode()
      else if (k === 'r') h.repeatQuestion()
      else if (e.key === '?') setHelp(v => !v)
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [confirming, help, sc, paused])

  const onTextKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault()
      if (canSend) p.onSubmit()
    }
  }
  const errorText = voice.error?.message ?? null
  const micBlocked = Boolean(errorText && /permission|microphone|denied|not allowed/i.test(errorText))
  const statusText = p.onStartNew ? p.flowText : (micBlocked ? null : errorText) ?? p.flowText
  const turnError = voice.error?.code === 'empty_transcript' || voice.error?.code === 'turn_too_long'
  const link = voice.error && !turnError ? (voice.error.recoverable ? 'Reconnecting' : 'Connection lost') : voice.active ? 'Connected' : speaking ? 'Connecting' : 'Typing'

  const showCaptions = captions && speaking && hasSpoken && !muted && !paused

  const sendButton = (
    <button type="button" className="ml-btn" onClick={send} disabled={!sendOk} aria-describedby={speaking ? undefined : 'iv-need'}>
      {p.busy ? 'Saving…' : speaking ? 'I’m done' : p.isLast && !sc ? 'Finish' : 'Send answer'}{!p.busy && !speaking && <SendHorizontal size={16} aria-hidden="true" />}
    </button>
  )

  return (
    <div className={`mirror-landing iv iv--orb-first ${typing ? 'iv--type' : 'iv--voice'} ${p.calmMotion ? 'reduce-motion' : ''}`}>
      <div className={`iv-stage${paused ? ' is-paused' : ''}`} style={{ ['--level' as string]: level }}>
        <header className="iv-top">
          <div className="iv-top-l">
            <span className="iv-timer" aria-label={`Session time ${clock(sec)}`}>{clock(sec)}</span>
            <span className="iv-link" data-ok={link === 'Connected' || link === 'Typing'}><i aria-hidden="true" />{link}</span>
            <span className="iv-brand">{sc ? 'Screening call' : coached ? 'Coached practice' : 'Mock interview'}</span>
          </div>
          <div className="iv-top-r">
            {sc ? (
              sc.remainingSeconds !== null && (
                <p className="iv-screen-time" role="timer" aria-live="off">
                  {screenLine(sc.remainingSeconds * 1000)}{(() => { const m = screenMilestone(sc.remainingSeconds * 1000, (sc.totalSeconds ?? 0) * 1000); return m ? <> <b>{m}</b></> : null })()}
                </p>
              )
            ) : (
              <>
                <ol className="iv-dots" aria-hidden="true">
                  {Array.from({ length: p.totalDots }, (_, i) => <li key={i} className={i <= p.questionIndex ? 'is-on' : ''} />)}
                </ol>
                <p className="iv-qn">Question {p.questionIndex + 1}{p.focusLabel ? ` · ${p.focusLabel}` : ''}</p>
              </>
            )}
            <div className="iv-help">
              <button type="button" className="iv-ico" aria-label="Keyboard shortcuts" aria-expanded={help} aria-controls="iv-keys" onClick={() => setHelp(v => !v)}><CircleHelp size={20} aria-hidden="true" /></button>
              {help && (
                <div id="iv-keys" className="ml-glass iv-pop">
                  <p className="iv-pop-t">Keyboard shortcuts</p>
                  <dl>{SHORTCUTS.filter(([k]) => !(sc && k === 'C')).map(([k, d]) => <div key={k}><dt><kbd>{k}</kbd></dt><dd>{d}</dd></div>)}</dl>
                </div>
              )}
            </div>
          </div>
        </header>

        {confirming && (
          <section className="ml-glass iv-confirm" role="alertdialog" aria-labelledby="iv-confirm-t" aria-describedby="iv-confirm-d">
            <h2 id="iv-confirm-t">{sc ? 'End the call?' : 'End this practice?'}</h2>
            <p id="iv-confirm-d">{sc ? 'Your answers so far are kept, and you will see your debrief.' : 'Your answers so far stay in Sessions, but you will not get notes for this one.'}</p>
            <div className="iv-row">
              <button type="button" className="ml-btn ml-btn--sm" onClick={sc ? sc.onEnd : p.onEnd}>{sc ? 'End the call' : 'End session'}</button>
              <button ref={keepBtn} type="button" className="ml-btn ml-btn--quiet ml-btn--sm" onClick={closeConfirm}>Keep going</button>
            </div>
          </section>
        )}

        {paused && (
          <section className="iv-pause" role="region" aria-labelledby="iv-pause-t">
            <div className="ml-glass iv-pause-card">
              <div className="iv-breathe" aria-hidden="true"><i /><span><b>Breathe in</b><b>Breathe out</b></span></div>
              <h2 id="iv-pause-t">Paused</h2>
              <p>Your place is saved. The clock and the microphone are stopped until you resume.</p>
              <p className="iv-pause-time" role="timer" aria-live="off">Paused for {clock(pauseSec)}</p>
              <div className="iv-row">
                <button ref={resumeBtn} type="button" className="ml-btn" onClick={resume}><Play size={16} aria-hidden="true" />Resume</button>
                <button type="button" className="ml-btn ml-btn--quiet ml-btn--sm" onClick={p.onContinueLater}>Continue later</button>
                <button type="button" className="ml-btn ml-btn--quiet ml-btn--sm iv-end" onClick={openConfirm}><PhoneOff size={16} aria-hidden="true" />End session</button>
              </div>
            </div>
          </section>
        )}

        <main className="iv-center room-stage">
          <RoomOrb state={orbShown} inputLevel={voice.active ? voice.inputLevel : undefined} outputLevel={voice.active ? voice.outputLevel : undefined} />
          <div className="iv-wave" data-state={muted ? 'idle' : orbShown} aria-hidden="true"><i /><i /><i /><i /><i /><i /><i /></div>
          <p className="iv-chip" data-state={thinking ? 'thinking' : muted ? 'muted' : p.orb}><i aria-hidden="true" />{chip}</p>

          {lead && <p className="iv-lead">{leadWords.map((w, i) => <span key={i} className={i < shown ? 'is-in' : ''}>{w} </span>)}</p>}
          <h1 className="iv-question" ref={questionTitle} tabIndex={-1} aria-label={ask}>
            <span aria-hidden="true">{qWords.map((w, i) => <span key={i} className={leadWords.length + i < shown ? 'is-in' : ''}>{w} </span>)}</span>
          </h1>
          {hint && <p className="iv-hint">{hint}</p>}

          {micBlocked && (
            <div className="ml-glass iv-card" role="alert">
              <p>MIRROR cannot hear you. Allow the microphone in your browser, or type instead.</p>
              <button type="button" className="ml-btn ml-btn--sm" onClick={p.onSwitchToType}>Type instead</button>
            </div>
          )}

          <div className={`iv-cap ${showCaptions ? 'is-on' : ''}`} aria-live="polite" aria-label="Live captions">
            {showCaptions && <p><b>You </b>{voice.finalTranscript}{voice.finalTranscript && voice.partialTranscript ? ' ' : ''}<span className="iv-partial">{voice.partialTranscript}</span></p>}
          </div>

          <div className="iv-status" role="status">
            {statusText && !p.onStartNew && <p>{statusText}</p>}
            {coached && voice.nudgeText && <p className="iv-nudge" aria-live="polite">{voice.nudgeText}</p>}
            {p.onStartNew && <><p role="alert">{p.flowText}</p><button type="button" className="ml-btn ml-btn--sm" onClick={p.onStartNew}>Start a new interview</button></>}
            {p.canRetry && <button type="button" className="ml-btn ml-btn--sm" onClick={p.onRetry} disabled={p.busy}>Try again</button>}
          </div>
          {typing && !p.onStartNew && (
            <div className="iv-comp iv-plain-answer">
              <label htmlFor="iv-text">Your answer</label>
              <textarea id="iv-text" ref={area} rows={3} value={answer}
                onChange={e => change(e.target.value)} onKeyDown={onTextKey}
                placeholder="Type your answer…"
                disabled={p.busy || p.waiting || paused} />
              <p id="iv-need" className="iv-count">{ready ? 'Ctrl or Cmd + Enter sends.' : 'Type an answer to continue.'}</p>
            </div>
          )}
        </main>

        <div className="iv-bar" role="toolbar" aria-label="Call controls">
          <div className="iv-bar-g">
            <div className="iv-cbw">
              <button type="button" className={`iv-cb iv-cb--mic ${muted ? 'is-off' : ''}`} data-live={mic && !muted} style={{ ['--lvl' as string]: muted ? 0 : level }} onClick={micPress} aria-pressed={mic ? muted : undefined} aria-label={mic ? (muted ? 'Unmute microphone' : 'Mute microphone') : 'Speak'} title={mic ? 'Mute (M)' : 'Speak (M)'}>
                {muted ? <MicOff size={19} aria-hidden="true" /> : <Mic size={19} aria-hidden="true" />}
                <span>{mic ? (muted ? 'Unmute' : 'Mute') : 'Speak'}</span>
              </button>
            </div>
            {speaking && !sc && (
              <div className="iv-cbw"><button type="button" className="iv-cb" onClick={() => setCaptions(c => !c)} aria-pressed={captions} aria-label="Captions" title="Captions (C)"><Captions size={19} aria-hidden="true" /><span>Captions</span></button></div>
            )}
            {speaking && (
              <div className="iv-cbw"><button type="button" className="iv-cb" onClick={p.onSwitchToType} aria-label="Type instead" title="Type instead (T)"><Keyboard size={19} aria-hidden="true" /><span>Type</span></button></div>
            )}
            <div className="iv-cbw">
              <button type="button" className="iv-cb" onClick={repeatQuestion} disabled={speaking && !listening} aria-label={speaking ? 'Repeat question aloud' : 'Read the question again'} title="Repeat question (R)"><RotateCcw size={19} aria-hidden="true" /><span>{speaking ? 'Repeat' : 'Question'}</span></button>
            </div>
            {coached && speaking && <div className="iv-cbw"><button type="button" className="iv-cb" onClick={() => voice.requestHint()} disabled={!listening} aria-label="Ask for a hint"><Lightbulb size={19} aria-hidden="true" /><span>Hint</span></button></div>}
            {!sc && (
              <div className="iv-cbw">
                <button type="button" className="iv-cb" onClick={togglePause} aria-label="Pause" title="Pause (K)"><Pause size={19} aria-hidden="true" /><span>Pause</span></button>
              </div>
            )}
            {p.orb === 'speaking' && voice.active && (
              <div className="iv-cbw">
                <button type="button" className="iv-cb" onClick={() => voice.interrupt()} aria-label="Take my turn"><VolumeX size={19} aria-hidden="true" /><span>Take turn</span></button>
              </div>
            )}
            {voice.error?.recoverable && !turnError && (
              <div className="iv-cbw">
                <button type="button" className="iv-cb" onClick={() => voice.retry()} aria-label="Reconnect"><RefreshCw size={19} aria-hidden="true" /><span>Reconnect</span></button>
              </div>
            )}
          </div>
          <div className="iv-bar-g iv-bar-g--end">
            {sendButton}
            {!sc && <button type="button" className="ml-btn ml-btn--quiet ml-btn--sm" onClick={p.onContinueLater}><Bookmark size={16} aria-hidden="true" />Continue later</button>}
            <button ref={endBtn} type="button" className="ml-btn ml-btn--quiet ml-btn--sm iv-end" onClick={openConfirm} aria-expanded={confirming}><PhoneOff size={16} aria-hidden="true" />{sc ? 'End the call' : 'End session'}</button>
          </div>
        </div>
      </div>

    </div>
  )
}
