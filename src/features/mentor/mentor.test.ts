import { describe, expect, it } from 'vitest'
import type { SavedRehearsal } from '../rehearsal/rehearsalData'
import { chooseMission, chooseOrbMission, mentorCoach, mentorCompare, mentorRoomOpening } from './mentor'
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
    expect(mentorCoach(sql,"I don't know.")).toMatchObject({heading:'Start with one sentence',excerpt:null,criterion:'grain'})
    expect(mentorCoach(sql,'   ').excerpt).toBeNull()
  })
  it('routes to a specific missing detail rather than merely returning the question', () => {
    expect(mentorCoach(sql,'One order can have multiple attempts.').criterion).toBe('validation')
    expect(mentorCoach(decision,'I would fix checkout.').criterion).toBe('tradeoff')
    expect(mentorCoach(product,'Conversion rate declined.').criterion).toBe('evidence')
  })
  it('shows a bounded excerpt of the actual first take', () => {
    const source='I would ask Finance '+ 'for clarity '.repeat(30)
    const quote=mentorCoach(sql,source).excerpt!
    expect(quote.length).toBeLessThanOrEqual(150)
    expect(source.startsWith(quote.replace(/…$/,''))).toBe(true)
  })
  it('recognizes a new observable detail but does not score correctness', () => {
    const first='One order can have multiple attempts.'
    const cue=mentorCoach(sql,first)
    const result=mentorCompare(sql,first,first+' I would count distinct order IDs before and after.',cue)
    expect(result.matched).toBe(true)
    expect(result.detail).toContain('distinct order IDs')
    expect(result.detail).toContain('not a score')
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
