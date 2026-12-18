import { createContext } from 'react'

export interface SqlMissionRun {
  position: number
  total: number
  timeLeft: number | null
  last: boolean
  next: () => void
}

export const MissionRunContext = createContext<SqlMissionRun | null>(null)
