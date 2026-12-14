import type { ReactNode } from 'react'
import { LiveOrb, type OrbState } from './LiveOrb'

export function RoomOrb({ state, inputLevel, outputLevel }: {
  state: OrbState; inputLevel?: number; outputLevel?: number
}) {
  return (
    <div className="iv-orbbox room-orb" data-state={state} aria-hidden="true">
      <div className="iv-ring" />
      <div className="iv-ripples"><i /><i /><i /></div>
      <div className="iv-orb"><LiveOrb state={state} inputLevel={inputLevel} outputLevel={outputLevel} /></div>
    </div>
  )
}

export function RoomMessage({ speaker, as: Tag = 'div', detail, children }: {
  speaker: 'mirror' | 'you'; as?: 'div' | 'li'; detail?: ReactNode; children: ReactNode
}) {
  return (
    <Tag className="room-message" data-speaker={speaker}>
      <span className="room-message__speaker">{speaker === 'mirror' ? 'MIRROR' : 'You'}{detail}</span>
      <p>{children}</p>
    </Tag>
  )
}
