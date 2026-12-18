import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { mountOrb } from '@yogesharc/thinking-orbs/vanilla'
import type { OrbState } from './LiveOrb'
import './thinking-room-orb.css'

type Look = 'rest' | 'listening' | 'thinking' | 'speaking'
const REDUCED = '(prefers-reduced-motion: reduce)'
const level = (n: number) => Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : 0
const opts = { size: 242, density: 1.15, dotSize: .83 } as const

/** The voice hook supplies meter samples, never raw samples or transcripts. This view owns no mic. */
export function ThinkingRoomOrb({ state, inputLevel = 0, outputLevel = 0, calmMotion = false }: {
  state: OrbState; inputLevel?: number; outputLevel?: number; calmMotion?: boolean
}) {
  const rest = useRef<SVGSVGElement>(null)
  const thinkingOrb = useRef<SVGSVGElement>(null)
  const speakingOrb = useRef<SVGSVGElement>(null)
  const orbs = useRef<ReturnType<typeof mountOrb>[] | null>(null)
  const [systemCalm, setSystemCalm] = useState(() => typeof window !== 'undefined' && (window.matchMedia?.(REDUCED).matches ?? false))
  const [showThinking, setShowThinking] = useState(false)
  const calm = calmMotion || systemCalm
  const look: Look = state === 'idle' || (state === 'thinking' && !showThinking) ? 'rest' : state
  const amplitude = calm ? 0 : look === 'speaking' ? level(outputLevel) : look === 'listening' ? level(inputLevel) : 0

  useEffect(() => {
    const media = window.matchMedia?.(REDUCED)
    if (!media) return
    const change = () => setSystemCalm(media.matches)
    change()
    media.addEventListener('change', change)
    return () => media.removeEventListener('change', change)
  }, [])

  useEffect(() => {
    if (state !== 'thinking') { setShowThinking(false); return }
    // Skip a one-frame flash on fast replies; the room's live status stays immediate.
    const timer = window.setTimeout(() => setShowThinking(true), 200)
    return () => window.clearTimeout(timer)
  }, [state])

  useEffect(() => {
    if (!rest.current || !thinkingOrb.current || !speakingOrb.current || !window.matchMedia || !window.IntersectionObserver) return
    const mounted = [
      mountOrb(rest.current, { ...opts, state: 'idle', speed: .24 }),
      mountOrb(thinkingOrb.current, { ...opts, state: 'reasoning', speed: .66 }),
      mountOrb(speakingOrb.current, { ...opts, state: 'idle', speed: .33 }),
    ]
    mounted.forEach(orb => orb.pause())
    orbs.current = mounted
    return () => { orbs.current = null; mounted.forEach(orb => orb.destroy()) }
  }, [systemCalm])

  useEffect(() => {
    // Only one SVG updates. The outgoing layer keeps its last frame during the crossfade.
    const active = calm || look === 'rest' ? -1 : look === 'listening' ? 0 : look === 'thinking' ? 1 : 2
    orbs.current?.forEach((orb, i) => i === active ? orb.play() : orb.pause())
  }, [look, calm, systemCalm])

  return <div className="iv-orbbox thinking-room-orb" data-look={look} data-calm={calm}
    style={{ '--orb-level': amplitude } as CSSProperties} aria-hidden="true">
    <div className="thinking-room-orb__light" />
    <div className="thinking-room-orb__layer thinking-room-orb__rest"><svg ref={rest} /></div>
    <div className="thinking-room-orb__layer thinking-room-orb__thinking"><svg ref={thinkingOrb} /></div>
    <div className="thinking-room-orb__layer thinking-room-orb__speaking"><svg ref={speakingOrb} /></div>
  </div>
}
