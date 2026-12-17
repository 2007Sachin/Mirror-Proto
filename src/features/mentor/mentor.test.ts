import { describe, expect, it } from 'vitest'
import type { SavedRehearsal } from '../rehearsal/rehearsalData'
import { chooseMission, chooseOrbMission, firstRepMission, firstRepOpening, mentorCoach, mentorCompare, mentorRoomOpening } from './mentor'
import type { MentorMission } from './mentor'

const now = new Date('2026-12-17T12:00:00Z')
const choose = (role = 'Data Analyst', focus = 'Interview answers', history: SavedRehearsal[] = []) =>
  chooseMission({ role, focus, history, now })
const product = choose().mission
const sql = choose('Data Analyst', 'SQL practice').mission
const decision = choose('Designer').mission
function saved(m: MentorMission, overrides: Partial<SavedRehearsal> = {}): SavedRehearsal {
  return { id:'fixture', targetId:null, role:'Data Analyst', interviewDate:null, createdAt:'2026-12-17T06:00:00Z',
    ...{question:m.question,requirement:m.requirement}, firstAnswer:'Maybe run the campaign.', secondAnswer:'Maybe run the campaign.', ...overrides }
}

describe('mentor supervisor and planner', () => {
  it('needs neither documents nor personal information', () => {
    expect(chooseMission({history:[]}).mission.id).toBe('release')
    expect(chooseMission({history:[]}).reason).not.toMatch(/last time/i)
  })
  it('routes analytics to measurement and explicit SQL focus to joins', () => {
    expect(product.id).toBe('activation')
    expect(sql.id).toBe('join')
    expect(decision.id).toBe('release')
  })
  it('does not treat unrelated, other-role, invalid or future records as personal progress', () => {
    for (const bad of [{role:'Business Analyst'}, {question:'Unrelated interview question'}, {createdAt:'invalid'}, {createdAt:'2027-01-01T12:00:00Z'}]) {
      expect(choose('Data Analyst', '', [saved(product,bad)])).toEqual(choose())
    }
  })
  it('reads a profile-free rehearsal stored under the explicit fallback role, including small server skew', () => {
    const recent=saved(decision,{role:'General interview practice',createdAt:'2026-12-17T12:00:30Z'})
    expect(choose('','',[recent]).mission.id).toBe('handoff')
    expect(choose('Designer','',[recent]).mission.id).toBe('release')
    expect(choose('','',[{...recent,createdAt:'2026-12-17T12:05:00Z'}]).mission.id).toBe('release')
  })
  it('returns to an unfinished detail after 24 hours', () => {
    const r = choose('Data Analyst','',[saved(product,{createdAt:'2026-12-16T12:00:00Z'})])
    expect(r.mission.id).toBe('activation')
    expect(r.reason).toContain('from memory')
  })
  it('offers transfer when the requested detail was added, even on the next day', () => {
    const result = choose('Data Analyst', '', [saved(product,{createdAt:'2026-12-15T12:00:00Z',secondAnswer:'I would calculate the conversion rate before making the decision.'})])
    expect(result.mission.id).toBe('reminder')
    expect(result.reason).toContain('added')
  })
  it('selects the most recent recognized mission rather than relying on list order', () => {
    const alt=choose('Data Analyst','',[saved(product)]).mission
    expect(alt.id).toBe('reminder')
    const result=choose(' Data  Analyst ','',[saved(product,{createdAt:'2026-12-14T03:00:00Z'}),saved(alt)])
    expect(result.mission.id).toBe('activation')
    expect(result.reason).toContain(alt.title)
  })
})

describe('domain coach and comparison reviewer', () => {
  it('scaffolds a stuck candidate without fabricating an excerpt', () => {
    expect(mentorCoach(sql,"I don't know.")).toMatchObject({heading:'Say what result would confirm it',excerpt:null,criterion:'join_expected_result'})
    expect(mentorCoach(sql,'   ').excerpt).toBeNull()
  })
  it('routes to a specific missing detail rather than merely returning the question', () => {
    expect(mentorCoach(sql,'One order can have multiple attempts.').criterion).toBe('join_expected_result')
    expect(mentorCoach(decision,'I would fix checkout.').criterion).toBe('tradeoff')
    expect(mentorCoach(product,'Conversion rate declined.').criterion).toBe('evidence')
  })
  it('shows a bounded excerpt of the actual first take', () => {
    const source='I would count distinct order IDs and then '+ 'explain it to Finance '.repeat(30)
    const quote=mentorCoach(sql,source).excerpt!
    expect(quote.length).toBeLessThanOrEqual(150)
    expect(source.startsWith(quote.replace(/…$/,''))).toBe(true)
  })
  it('recognizes a new observable detail but does not score correctness', () => {
    const first='I would count distinct order IDs after the join.'
    const cue=mentorCoach(sql,first)
    expect(cue.excerpt).toBe('I would count distinct order IDs after the join')
    expect(cue.detail).toContain('What should both counts show')
    expect(mentorCompare(sql, first, first + ' I would also count total rows.', cue).matched).toBe(false)
    const result = mentorCompare(sql, first, 'I would expect 120 unique order IDs and 147 joined rows.', cue)
    expect(result.matched).toBe(true)
    expect(result.detail).toContain('result Finance could check')
    expect(result.detail).toContain('120 unique orders across 147 joined rows')
    expect(result.detail).toContain('not a finding from the data')
  })
  it('does not credit unchanged wording or a negated requested check', () => {
    const first='One order can have multiple attempts.', cue=mentorCoach(sql,first)
    expect(mentorCompare(sql,first,first.toUpperCase()+' ',cue).matched).toBe(false)
    expect(mentorCompare(sql,first,first+' I would not trace one order.',cue).matched).toBe(false)
  })
  it('challenges an already explicit answer without manufacturing an improvement', () => {
    const first='I would examine the conversion rate and split by channel.'
    const cue=mentorCoach(product,first)
    expect(cue.criterion).toBe('counterexample')
    expect(mentorCompare(product,first,first+' I would change my mind if tracking failed.',cue).matched).toBe(true)
    expect(mentorCompare(product,first,first+' Thank you.',cue).matched).toBe(false)
  })
})

it('offers a new scenario after a completed orb rep without claiming a retake improved', () => {
 const first = mentorRoomOpening(sql)
 const base = { role: 'Data Analyst', focus: 'SQL practice', now, history: [] }
 const recentRooms = [{ role: 'Data Analyst', status: 'completed', turns: [{ question: 'Welcome. ' + first, answer: 'I checked distinct IDs.' }] }]
 const next = chooseOrbMission({ ...base, recentRooms })
 expect(next.mission.id).not.toBe(sql.id)
 expect(next.reason).toContain('same skill')
 expect(next.reason).not.toContain('improved')
 expect(chooseOrbMission({ ...base, recentRooms: [{...recentRooms[0], status:'in_progress'}] }).mission.id).toBe(sql.id)
})

describe('SQL voice rep', () => {
  const first = 'I would count distinct order IDs after joining payments.'
  const cue = mentorCoach(sql, first)
  it.each([
    'I expect 120 unique orders and 147 total rows.',
    'I expect one hundred and twenty unique orders and one hundred forty-seven total rows.',
    'There are 147 rows in the joined result. I would expect the distinct order count to be 120.',
    'I would group by order ID and look for IDs with more than one payment attempt.',
    'I would count payment attempts per order. Finding multiple rows per order would confirm repeated matches.',
  ])('recognizes a concrete expected result: %s', second => {
    expect(mentorCompare(sql, first, second, cue).matched).toBe(true)
  })
  it.each([
    'It went from 120 orders to 147 orders. I would count distinct IDs.',
    'I would count distinct IDs, group by order ID, and inspect multiple rows.',
    'I would not expect 120 unique orders and 147 rows.',
    'I would check the join. Multiple payment attempts are possible.',
    'The data shows 147 unique orders and 120 rows.',
  ])('does not mistake restatement, method or negation for a confirming result: %s', second => {
    expect(mentorCompare(sql, first, second, cue).matched).toBe(false)
  })
  it('does not claim improvement if the first take already supplied the same criterion', () => {
    const checked = 'I expect 120 unique orders and 147 joined rows.'
    expect(mentorCompare(sql, checked, checked + ' I would use a grouped query.', mentorCoach(sql, checked))).toMatchObject({
      detail: expect.stringContaining('Both takes'),
      matched: false,
    })
  })
  it('only quotes actual wording and acknowledges a distinct-order check even after an irrelevant clause', () => {
    const answer = 'I got stuck for a moment. My first check is to count distinct order IDs after the join.'
    const coached = mentorCoach(sql, answer)
    expect(coached.excerpt).toBe('My first check is to count distinct order IDs after the join')
    expect(coached.detail).toContain('You named a count of distinct orders')
  })
  it('recognizes a persisted short opening without assuming a retake', () => {
    const question = 'Welcome. ' + firstRepOpening(sql)
    expect(firstRepOpening(sql)).toBe('You had 120 orders. After joining payment attempts, the report shows 147. What would you check first?')
    expect(firstRepMission(question)?.id).toBe('join')
    expect(firstRepMission('What would you check first?')).toBeUndefined()
    const next = chooseOrbMission({ role: 'Data Analyst', focus: 'SQL practice', now, history: [],
      recentRooms: [{ role: 'Data Analyst', status: 'completed', turns: [{ question, answer: first }] }] })
    expect(next.mission.id).toBe('tickets')
    expect(next.reason).not.toContain('improved')
  })
})
