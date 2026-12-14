import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { request } from '../../lib/api'
import './room-preflight.css'

/** A failed capability check never blocks a typed session. */
export default function RoomPreflight({ screening, onChoose, onCancel }: {
  screening: boolean
  onChoose: (speak: boolean) => void
  onCancel: () => void
}) {
  const [voice, setVoice] = useState<'checking' | 'available' | 'unavailable'>('checking')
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
    const buttons = [...(dialog.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? [])]
    const first = buttons[0], last = buttons[buttons.length - 1]
    if (event.shiftKey && (document.activeElement === first || document.activeElement === title.current)) { event.preventDefault(); last?.focus() }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus() }
  }
  return <div className="room-preflight-backdrop" onKeyDown={onKey}>
    <section ref={dialog} className="room-preflight m-card" role="dialog" aria-modal="true" aria-labelledby="room-preflight-title">
      <h2 id="room-preflight-title" ref={title} tabIndex={-1}>How would you like to answer?</h2>
      <p>{screening ? 'A timed screening call, about 8 minutes.' : 'A practice interview of about 10 minutes with several questions. You can pause and continue later.'}</p>
      <p role="status">{voice === 'checking' ? 'Checking voice availability…' : voice === 'available' ? 'Voice is configured. Your browser may ask for microphone access.' : 'Voice is unavailable right now. You can type your answers.'}</p>
      <div className="room-preflight-actions">
        <button type="button" className="m-btn" onClick={() => onChoose(false)}>Type my answers</button>
        <button type="button" className="m-btn m-btn--quiet" disabled={voice !== 'available'} onClick={() => onChoose(true)}>Speak my answers</button>
        <button type="button" className="m-btn m-btn--quiet" onClick={onCancel}>Cancel</button>
      </div>
    </section>
  </div>
}
