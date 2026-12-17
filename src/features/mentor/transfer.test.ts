import { describe, expect, it } from 'vitest'
import { chooseMission, type MentorMission } from './mentor'
import { planTransfer, transferReview } from './transfer'

const role = 'Data Analyst'
const join = chooseMission({ role, focus: 'SQL', history: [] }).mission
const answer = 'I would expect 120 distinct orders with 147 joined rows.'
const ticket = planTransfer({ role, mission: join, answer })!.mission

describe('purposeful practice transfer', () => {
  it('uses an authored sibling and a cue, not a mastery claim', () => {
    const plan = planTransfer({ role, mission: join, answer })!
    expect(plan.mission.id).toBe('tickets')
    expect(plan.mission.scenario).toMatch(/80.*137/)
    expect(plan.cue).toContain('different tables')
    expect(plan.cue).not.toMatch(/master|passed|level|improved/i)
  })
  it('keeps measurement and trade-off in their own lanes', () => {
    for (const [role, sibling] of [['Product Analyst', 'reminder'], ['Designer', 'handoff']]) {
      const m = chooseMission({ role, history: [] }).mission
      expect(planTransfer({ role, mission: m, answer })?.mission.id).toBe(sibling)
    }
  })
  it('returns null if there is no real answer or the scenario is not authored', () => {
    expect(planTransfer({ role, mission: join, answer: '   ' })).toBeNull()
    expect(planTransfer({ role, mission: { ...join, id: 'unknown' } satisfies MentorMission, answer })).toBeNull()
  })
})

describe('concrete SQL transfer review', () => {
  it.each([
    'I would expect 80 distinct tickets and 137 joined rows.',
    'I expect eighty unique ticket IDs and one hundred and thirty-seven rows.',
    'The joined row count is 137. I would expect the distinct ticket count to be 80.',
    'Group by ticket ID and look for multiple reply rows.',
    'Group by ticket ID and look for more than one reply.',
    'I expect COUNT(DISTINCT t.ticket_id) to be 80 and COUNT(*) to be 137.',
    'I would group by ticket_id and check HAVING COUNT(*) > 1.',
    'Trace one ID. I would look for several replies for the same ticket.',
  ])('recognizes a checkable result, not dataset verification: %s', text => {
    const review = transferReview(ticket, text)
    expect(review.status).toBe('specific')
    expect(review.heading).not.toMatch(/correct|grade|master/i)
    expect(text).toContain(review.excerpt!)
  })
  it.each([
    'There were 80 tickets and 137 resolutions reported.',
    'I would run COUNT DISTINCT and GROUP BY, then compare.',
    '137 distinct tickets and 80 joined rows.',
    'I expect 80 distinct IDs and 137 joined rows.',
    'Group by ticket ID and check for multiple replies per customer.',
    'I would check distinct tickets and number of rows.',
    'I would not expect 80 distinct tickets and 137 joined rows.',
    'I would verify whether 80 distinct tickets and at least 137 rows are present.',
    'I do not expect multiple replies per ticket.',
    'I would check for no multiple replies per ticket.',
    'I would expect 120 distinct orders across 147 joined rows.',
  ])('does not credit generic, negated, old or reversed results: %s', text => {
    expect(transferReview(ticket, text).status).not.toBe('specific')
  })
  it('gives a starting point without quoting silence', () => {
    expect(transferReview(ticket, 'No idea.')).toMatchObject({ status: 'try-in-own-words', excerpt: null })
  })
})
