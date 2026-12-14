import { z } from 'zod'
import { request } from '../../lib/api'

const draftSchema = z.object({
  id: z.string().uuid(),
  requirement: z.string().min(8).max(500),
  question: z.string().min(8).max(600),
  firstAnswer: z.string().min(1).max(3000),
  secondAnswer: z.string().min(1).max(3000),
  role: z.string().min(1).max(120),
  interviewDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
})

export type RehearsalDraft = z.infer<typeof draftSchema>
export type SavedRehearsal = RehearsalDraft & { createdAt: string; targetId: string | null }

export class RehearsalDraftError extends Error {}

const pendingKey = 'mirror.rehearsal.pending'
const pendingLifetime = 48 * 60 * 60 * 1000
const pendingSchema = z.object({ draft: draftSchema, expires: z.number() })

export function readPendingRehearsal(): RehearsalDraft | null {
  try {
    const raw = localStorage.getItem(pendingKey)
    if (!raw) return null
    const pending = pendingSchema.safeParse(JSON.parse(raw))
    if (pending.success && pending.data.expires > Date.now()) return pending.data.draft
    localStorage.removeItem(pendingKey)
  } catch { /* Unavailable or unreadable browser storage. */ }
  return null
}

export function stageRehearsal(draft: RehearsalDraft) {
  const pending = readPendingRehearsal()
  if (pending && pending.id !== draft.id) {
    throw new RehearsalDraftError('A rehearsal is already waiting in this browser. Sign in and open Interview Prep to save or discard it first.')
  }
  try {
    localStorage.setItem(pendingKey, JSON.stringify({ draft, expires: Date.now() + pendingLifetime }))
  } catch {
    throw new RehearsalDraftError('This browser could not keep your draft. Leave this tab open, allow browser storage, then try again.')
  }
}

export function discardPendingRehearsal(id: string) {
  try {
    if (readPendingRehearsal()?.id === id) localStorage.removeItem(pendingKey)
  } catch { /* A repeated save is idempotent if browser storage cannot be cleared. */ }
}

export const rehearsalApi = {
  async list() {
    return (await request<{ rehearsals: SavedRehearsal[] }>('/prep-rehearsals')).rehearsals
  },
  async link(id: string, targetId: string | null) {
    return (await request<{ rehearsal: SavedRehearsal }>(`/prep-rehearsals/${id}/target`, { method: 'PATCH', body: JSON.stringify({ targetId }) })).rehearsal
  },
  async save(draft: RehearsalDraft) {
    return (await request<{ rehearsal: SavedRehearsal }>('/prep-rehearsals', {
      method: 'POST',
      body: JSON.stringify(draft),
    })).rehearsal
  },
}
