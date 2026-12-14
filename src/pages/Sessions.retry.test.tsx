// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import Sessions from './Sessions'
const data = vi.hoisted(() => {
  const session = { id: 's1', workspace: 'demo', role: 'Analyst', industry: null, status: 'completed', questions: [], currentQuestion: null, pendingFollowUp: false, nextQuestionIndex: null, createdAt: '2026-11-01T00:00:00Z', targetId: 'target-1', reflection: null, turns: [{ id: 't1', questionIndex: 0, question: 'How did you join sessions to orders?', answer: 'I joined sessions to orders.', transcriptSource: 'text' }] }
  return { session }
})
vi.mock('../lib/api', () => ({ api: { listInterviews: vi.fn(async () => [data.session]), getInterview: vi.fn(async () => data.session) } }))
afterEach(cleanup)
it('leads with an actual quote and routes retry and related practice', async () => {
  const retry = vi.fn(), drill = vi.fn(), saveStory = vi.fn()
  render(<Sessions openId="s1" onPractise={() => {}} onRetryQuestion={retry} onOpenDrill={drill} onSaveStory={saveStory} />)
  const card = await screen.findByRole('region', { name: 'Try this answer again' })
  expect(within(card).getByText('I joined sessions to orders.')).toBeTruthy()
  expect(within(card).getByText(/One suggestion/)).toBeTruthy()
  fireEvent.click(within(card).getByRole('button', { name: 'Retry this question' }))
  expect(retry).toHaveBeenCalledWith(data.session, data.session.turns[0].question)
  fireEvent.click(within(card).getByRole('button', { name: 'Practise a related SQL join' }))
  expect(drill).toHaveBeenCalledWith('sql-big-orders', 's1')
  fireEvent.click(screen.getByRole('button', { name: 'Save as a story' }))
  expect(saveStory).toHaveBeenCalledWith(expect.objectContaining({ interviewId: 's1', id: 't1' }))
})
