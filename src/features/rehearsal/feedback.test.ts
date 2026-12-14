import { describe, expect, it } from 'vitest'
import { compareAnswers, feedbackFor, makeQuestion } from './feedback'

describe('job-specific rehearsal', () => {
  it.each([
    ['Use SQL window functions to compare cohorts', 'query'],
    ['Investigate missing or duplicate data', 'check'],
    ['Define conversion metrics for the funnel', 'measure'],
    ['Present findings to non-technical stakeholders', 'recommendation'],
  ])('asks about the method behind %s', (requirement, focus) => {
    expect(makeQuestion(requirement)).toContain(requirement)
    expect(makeQuestion(requirement)).toContain(focus)
  })

  it('uses an open question for an unfamiliar requirement', () => {
    expect(makeQuestion('  Benchmark\t external data feeds  ')).toContain('Benchmark external data feeds')
    expect(makeQuestion('   ')).toContain('data')
  })

  it('keeps the question within the storage limit for a 500-character requirement', () => {
    const requirement = 'Use SQL to analyse sales trends. '.padEnd(500, 'x')
    const question = makeQuestion(requirement)
    expect(question.length).toBeLessThanOrEqual(600)
    expect(question).toContain('Use SQL to analyse sales trends.')
    expect(question).toContain('checked that it answered the right question')
  })

  it('gives one SQL next step and quotes an exact sentence', () => {
    const answer = ' I helped the team.\n  I ran SQL to prepare the numbers. '
    const result = feedbackFor('Use SQL to analyse sales trends', answer)
    expect(result).toMatchObject({ heading: 'Explain one query choice', excerpt: 'I ran SQL to prepare the numbers.' })
    expect(result.detail).toMatch(/why/i)
    expect(answer).toContain(result.excerpt)
  })

  it('moves to verification when a SQL method is already mentioned', () => {
    expect(feedbackFor('Use SQL to analyse sales trends', 'I used a window function to compare cohorts.').heading).toBe('Show how you checked the result')
  })

  it('shows newly added evidence in the user’s own words', () => {
    const first = 'I used a window function to compare cohorts.'
    const next = 'I cross-checked totals against the source table.'
    expect(compareAnswers(first, first + ' ' + next)).toContain(next)
  })

  it('notices a new quantity even when the metric was already named', () => {
    const first = 'I tracked the conversion rate.'
    const next = 'The conversion rate increased by 8 percentage points.'
    expect(compareAnswers(first, first + ' ' + next)).toContain(next)
  })

  it('does not treat a check the learner says they skipped as adding verification', () => {
    const first = 'I used a window function to compare cohorts.'
    const second = first + ' I never checked the row counts.'
    expect(compareAnswers(first, second)).toContain('Look at both takes')
    expect(feedbackFor('Use SQL to compare cohorts', second).heading).toBe('Show how you checked the result')
  })

  it('does not invent changes when detail signals stay the same', () => {
    expect(compareAnswers('I grouped the data.', 'I grouped the rows.')).toContain('Look at both takes')
    expect(compareAnswers('I grouped the data.', '  I   GROUPED the data. ')).toContain('same wording')
    expect(feedbackFor('  ', '  ').excerpt).toBeNull()
  })
})

it('keeps a maximum-length requirement within the saved question limit', () => {
  expect(makeQuestion('SQL ' + 'x'.repeat(496)).length).toBeLessThanOrEqual(600)
})
