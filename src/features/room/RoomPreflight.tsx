import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import type { VoiceCoachMode } from '../../voice/protocol'
import { request } from '../../lib/api'
import './room-preflight.css'

/** A failed capability check never blocks a typed session. */
export default function RoomPreflight({ screening, onChoose, onCancel }: {
  screening: boolean
  onChoose: (speak: boolean, mode?: VoiceCoachMode) => void
  onCancel: () => void
}) {
  const [voice, setVoice] = useState<'checking' | 'available' | 'unavailable'>('checking')
  const [mode, setMode] = useState<VoiceCoachMode>('coached')
  const title = useRef<HTMLHeadingElement>(null)
  const dialog = useRef<HTMLElement>(null)
  useEffect(() => {
    title.current?.focus()
    let live = true
    request<{ voice: { provider: string } }>('/health').then(
      health => { if (live) setVoice(health.voice?.provider === 'sarvam' ? 'available' : 'unavailable') },
      () => { if (live) setVoice('unavailable') },
    )
    return () => { live = false }
  }, [])
  const onKey = (event: KeyboardEvent) => {
    if (event.key === 'Escape') { event.preventDefault(); onCancel(); return }
    if (event.key !== 'Tab') return
    const buttons = [...(dialog.current?.querySelectorAll<HTMLElement>('button:not(:disabled), input:checked:not(:disabled)') ?? [])]
    const first = buttons[0], last = buttons[buttons.length - 1]
    if (event.shiftKey && (document.activeElement === first || document.activeElement === title.current)) { event.preventDefault(); last?.focus() }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus() }
  }
  return <div className="room-preflight-backdrop" onKeyDown={onKey}>
    <section ref={dialog} className="room-preflight m-card" role="dialog" aria-modal="true" aria-labelledby="room-preflight-title">
      <h2 id="room-preflight-title" ref={title} tabIndex={-1}>How would you like to answer?</h2>
      <p>{screening ? 'A timed screening call, about 8 minutes.' : 'A practice interview of about 10 minutes with several questions. You can pause and continue later.'}</p>
      <p role="status">{voice === 'checking' ? 'Checking voice availability…' : voice === 'available' ? 'Voice is configured. Your browser may ask for microphone access.' : 'Voice is unavailable right now. You can type your answers.'}</p>
      {!screening && voice === 'available' && (
        <fieldset className="room-preflight-modes">
          <legend>How MIRROR responds</legend>
          <label><input type="radio" name="orb-mode" checked={mode === 'coached'} onChange={() => setMode('coached')} />
            <span><strong>Coached practice</strong><small>Ask for a hint when you want one.</small></span>
          </label>
          <label><input type="radio" name="orb-mode" checked={mode === 'mock'} onChange={() => setMode('mock')} />
            <span><strong>Mock interview</strong><small>Save feedback for the end.</small></span>
          </label>
        </fieldset>
      )}
      <div className="room-preflight-actions">
        {voice === 'available' && <button type="button" className="m-btn" onClick={() => screening ? onChoose(true) : onChoose(true, mode)}>Speak my answers</button>}
        <button type="button" className={voice === 'available' ? 'm-btn m-btn--quiet' : 'm-btn'} onClick={() => onChoose(false)}>Type my answers</button>
        {voice !== 'available' && <button type="button" className="m-btn m-btn--quiet" disabled>Speak my answers</button>}
        <button type="button" className="m-btn m-btn--quiet" onClick={onCancel}>Cancel</button>
      </div>
    </section>
  </div>
}
