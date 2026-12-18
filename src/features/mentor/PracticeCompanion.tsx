import { useState, type CSSProperties } from 'react'
import { RoomOrb } from '../../components/InterviewRoom'
import type { OrbState } from '../../components/LiveOrb'
import './practice-companion.css'

const poses = {
  ready: '/nudge/ready.webp',
  resting: '/nudge/resting.webp',
  speaking: '/nudge/speaking.webp',
} as const

const motion = {
  ready: '/nudge/ready-motion.webp',
  resting: undefined,
  speaking: '/nudge/speaking-motion.webp',
} as const

type Props = {
  state: OrbState
  resting?: boolean
  calmMotion?: boolean
  outputLevel?: number
}

/** Nudge is presentation only: no microphone access, timers, or turn decisions. */
export default function PracticeCompanion({ state, resting = false, calmMotion = false, outputLevel = 0 }: Props) {
  const [failed, setFailed] = useState(false)
  const level = Number.isFinite(outputLevel) ? Math.max(0, Math.min(1, outputLevel)) : 0
  const feedbackPose = resting || state === 'thinking' ? 'resting' : state === 'speaking' ? 'speaking' : 'ready'
  if (failed) return <RoomOrb state={resting ? 'idle' : state} outputLevel={level} />

  return (
    <div className="practice-companion" aria-hidden="true" data-state={resting ? 'resting' : state}
      data-calm={calmMotion} style={{ '--nudge-lift': `${state === 'speaking' && !resting ? -level * 1.5 : 0}px` } as CSSProperties}>
      <div className="practice-companion__body">
        {(Object.keys(poses) as (keyof typeof poses)[]).map(name => (
          <picture key={name} data-active={feedbackPose === name}>
            {!calmMotion && feedbackPose === name && motion[name] &&
              <source media="(prefers-reduced-motion: no-preference)" srcSet={motion[name]} />}
            <img src={poses[name]} width={384} height={384} alt=""
              draggable={false} data-active={feedbackPose === name} decoding="async"
              onError={() => setFailed(true)} />
          </picture>
        ))}
      </div>
    </div>
  )
}
