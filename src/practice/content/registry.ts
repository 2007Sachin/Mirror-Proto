import type { Level, PracticeItem, Track } from '../types'

export const difficultyNames: Record<Level, string> = { 1: 'Beginner', 2: 'Intermediate', 3: 'Advanced' }
export const practiceTrackNames: Record<Track, string> = { sql: 'SQL', python: 'Python', stats: 'Stats & A/B testing', case: 'Case Simulator' }
interface ContentPack {
  id: string
  version: number
  label: string
  title: string
  summary: string
  dataOrigin: string
  itemIds: readonly string[]
  notes: readonly { heading: string; explanation: string }[]
  sources: readonly { label: string; url: string }[]
}

export const recoveryPack: ContentPack = {
  id: 'subscription-recovery-v1',
  version: 2,
  label: 'Pack 01',
  title: 'Subscription retries & recovery',
  summary: 'More retry attempts can look like progress. Work out how many invoices actually recovered.',
  dataOrigin: 'Synthetic practice data',
  itemIds: [
    'sql-subscription-failed-invoices', 'python-subscription-outcomes', 'stats-recovery-denominator', 'case-trial-first-value',
    'sql-subscription-method-recovery', 'python-subscription-replayed-retries', 'stats-recovery-guardrail', 'case-recovery-segments',
    'sql-subscription-matured-cohorts', 'python-subscription-cohort-reconciliation', 'stats-recovery-unit', 'case-subscription-retries',
  ],
  notes: [
    { heading: 'Read the decision before the numbers', explanation: 'Say who needs to decide what to do and what result would change their mind.' },
    { heading: 'Choose the unit first', explanation: 'A delivery is not a payment attempt, and an attempt is not an invoice.' },
    { heading: 'Give groups the same time', explanation: 'A 48-hour rate uses only invoices that have had the full window.' },
    { heading: 'Check tradeoffs before shipping', explanation: 'More recoveries are not a win if complaints cross the launch limit.' },
  ],
  sources: [
    { label: 'IES guidance on examples and explanations', url: 'https://ies.ed.gov/ncee/wwc/PracticeGuide/1' },
    { label: 'Stripe webhook delivery', url: 'https://docs.stripe.com/webhooks#handle-duplicate-events' },
    { label: 'Microsoft experimentation guidance', url: 'https://learn.microsoft.com/en-us/xbox/playfab/live-service-management/game-configuration/experiments/experimentation-keys' },
  ],
}

// Add a reviewed release at the front. Prior IDs stay in the catalog and attempt history.
export const contentPacks: readonly ContentPack[] = [recoveryPack]
export const featuredPack = contentPacks[0]

export type LibraryFilters = { source: 'pack' | 'all'; track: Track | 'all'; level: Level; search: string; page: number }
export const firstLibraryView: LibraryFilters = { source: 'pack', track: 'all', level: 1, search: '', page: 0 }

const packKeys = new Set<string>(featuredPack.itemIds)
export const isPackItem = (id: string) => packKeys.has(id)

export function filterLibrary(items: readonly PracticeItem[], { source, track, level, search }: LibraryFilters) {
  const term = source === 'all' ? search.trim().toLowerCase() : ''
  return items.filter(item =>
    item.level === level &&
    (source === 'all' || isPackItem(item.id)) &&
    (track === 'all' || item.track === track) &&
    (!term || `${item.title} ${item.topic}`.toLowerCase().includes(term))
  )
}
