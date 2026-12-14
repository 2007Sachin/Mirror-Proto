// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { discardPendingRehearsal, readPendingRehearsal, stageRehearsal } from './rehearsalData'

const draft = {
  id: '20b3a47c-4151-4f3d-9083-8061f66dadae',
  role: 'Data analyst',
  interviewDate: '2027-01-05',
  requirement: 'Explain results to stakeholders.',
  question: 'Tell me how you communicated a finding.',
  firstAnswer: 'I presented the report at our team meeting.',
  secondAnswer: 'I presented a change in conversion and recommended a simpler form.',
}

afterEach(() => {
  localStorage.clear()
  vi.useRealTimers()
})

describe('pending rehearsal handoff', () => {
  it('retains both takes, protects another draft and only discards the matching ID', () => {
    stageRehearsal(draft)
    const other = { ...draft, id: '479fbe3c-d398-4b18-9fe8-8327bf498ea9' }
    expect(() => stageRehearsal(other)).toThrow(/already waiting/)
    discardPendingRehearsal(other.id)
    expect(readPendingRehearsal()).toEqual(draft)
    discardPendingRehearsal(draft.id)
    expect(readPendingRehearsal()).toBeNull()
  })

  it('expires the browser draft after 48 hours', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-13T10:00:00Z'))
    stageRehearsal(draft)
    vi.setSystemTime(new Date('2026-12-15T10:00:00Z'))
    expect(readPendingRehearsal()).toBeNull()
  })
})
