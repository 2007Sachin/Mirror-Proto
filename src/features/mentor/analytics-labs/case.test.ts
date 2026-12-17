import { describe, expect, it } from 'vitest'
import { analyticsLabFor, revenueMission } from './case'
import { chooseMission, firstRepMission, firstRepOpening, mentorCoach, mentorCompare } from '../mentor'

describe('mentor lab cases', () => {
  it('keeps analyst setup on the funnel and SQL setup on the existing join', () => {
    expect(analyticsLabFor(chooseMission({ role: 'Product Analyst', history: [] }).mission)).toBe('funnel')
    const sql = chooseMission({ role: 'Data Analyst', focus: 'SQL', history: [] }).mission
    expect(sql.id).toBe('join')
    expect(analyticsLabFor(sql)).toBeUndefined()
  })
  it('restores the exact revenue practice after a reload', () => {
    expect(firstRepMission(firstRepOpening(revenueMission))?.id).toBe(revenueMission.id)
    expect(analyticsLabFor(revenueMission)).toBe('revenue')
  })
  it('compares a revenue retake on the same criterion, not by confidence', () => {
    const first = 'I would look at the dashboard.'
    const cue = mentorCoach(revenueMission, first)
    expect(cue.heading).toBe('Separate orders from price')
    expect(mentorCompare(revenueMission, first, 'I would not compare order volume and price.', cue).matched).toBe(false)
    expect(mentorCompare(revenueMission, first, 'I would compare orders and price per order in each prior period.', cue).matched).toBe(true)
  })
  it('asks for a mix check after a price and volume check', () => {
    expect(mentorCoach(revenueMission, 'Compare order volume and price per order.').heading).toBe('Check what people bought')
  })
})
