import type { MentorMission } from '../mentor'

export type AnalyticsLabId = 'funnel' | 'revenue'

export const revenueMission: MentorMission = {
  id: 'revenue-drop',
  title: 'Revenue fell. What changed?',
  scenario: 'Revenue fell by 12 percent compared with the previous period. The team wants to know what changed.',
  question: 'How would you tell whether it was fewer orders, lower prices, or a change in what people bought?',
  requirement: 'Separate order volume, prices within each group, and the mix of orders.',
}

export function analyticsLabFor(mission: MentorMission): AnalyticsLabId | undefined {
  if (mission.id === 'activation') return 'funnel'
  if (mission.id === revenueMission.id) return 'revenue'
}
