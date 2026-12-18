// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import Drill from './Drill'
import { trackModule } from './index'

const item = trackModule.items.find(question => question.id === 'stats-interval-zero')!
const option = (name: RegExp) => screen.getByRole('radio', { name })
const go = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
afterEach(cleanup)

it('starts with the scenario and actual comparison data, then offers a distinct decision stage', () => {
  const onAttempt = vi.fn()
  render(<Drill item={item} onAttempt={onAttempt} onClose={vi.fn()} />)
  const steps = screen.getByRole('list', { name:'Exercise steps' })
  expect(within(steps).getByText('Question').getAttribute('aria-current')).toBe('step')
  expect(screen.getByRole('table',{ name:'Purchases by group' }).textContent).toContain('1,080')
  expect(screen.getByText('95% interval:').textContent).toMatch(/-0\.0\d to 0\.8\d points/)
  expect(screen.queryByRole('radio')).toBeNull()
  expect(screen.queryByText('Best answer')).toBeNull()
  go('Decide')
  expect(within(steps).getByText('Decide').getAttribute('aria-current')).toBe('step')
  expect(document.activeElement?.textContent).toBe('What do you tell the manager?')
  expect(screen.getByRole<HTMLButtonElement>('button', { name:'Check answer' }).disabled).toBe(true)
  expect(onAttempt).not.toHaveBeenCalled()
})

it('uses one optional hint max, keeps a selected radio after looking back, and submits once', () => {
  const onAttempt = vi.fn()
  render(<Drill item={item} onAttempt={onAttempt} onClose={vi.fn()} />)
  go('Decide')
  fireEvent.click(option(/cannot separate/))
  go('Show a hint')
  expect(screen.getByText(/what does zero represent/i).hidden).toBe(false)
  go('Hide hint')
  go('Show a hint')
  go('Question')
  go('Decide')
  expect((option(/cannot separate/) as HTMLInputElement).checked).toBe(true)
  go('Check answer')
  expect(screen.getByText('Solved with a hint')).toBeTruthy()
  expect(screen.getByRole('heading', { name:'That’s right' })).toBe(document.activeElement)
  expect(onAttempt).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ itemId:item.id, track:'stats', topic:item.topic, level:item.level, correct:true, hintsUsed:1 }))
  expect(screen.queryByRole('button',{name:'Check answer'})).toBeNull()
  expect(screen.getByText('Show the working').parentElement?.hasAttribute('open')).toBe(false)
})

it('explains the chosen mistake before a retry and records each passed/failed take truthfully', () => {
  const onAttempt = vi.fn()
  const onClose = vi.fn()
  render(<Drill item={item} onAttempt={onAttempt} onClose={onClose} />)
  go('Decide')
  fireEvent.click(option(/Ship it/))
  go('Check answer')
  expect(screen.getByRole('heading', { name:'Not quite' })).toBeTruthy()
  expect(screen.getByText('Your answer')).toBeTruthy()
  expect(screen.getByText('Best answer')).toBeTruthy()
  expect(screen.getByText(/random wobble/i)).toBeTruthy()
  go('Retry question')
  expect(screen.queryByText('Best answer')).toBeNull()
  go('Decide')
  expect(screen.getByRole<HTMLButtonElement>('button', { name:'Check answer' }).disabled).toBe(true)
  fireEvent.click(option(/cannot separate/))
  go('Check answer')
  expect(onAttempt.mock.calls.map(([report]) => [report.correct, report.hintsUsed])).toEqual([[false,0],[true,0]])
  go('Back to practice')
  expect(onClose).toHaveBeenCalledTimes(1)
})

const recovery = (name: string) => trackModule.items.find(question => question.id === 'stats-recovery-' + name)!

it('offers a different worked example before the beginner answer, then separates the result from the claim', () => {
  const onAttempt = vi.fn()
  render(<Drill item={recovery('denominator')} onAttempt={onAttempt} onClose={vi.fn()}/>)
  expect(screen.getByText('Finance lead · Monday')).toBeTruthy()
  expect(screen.getByText('2,400',{selector:'strong'})).toBeTruthy()
  go('Decide')
  go('See a worked example')
  expect(screen.getByText(/14 ÷ 50 = 28%/)).toBeTruthy()
  expect(screen.queryByText(/subscriptions recovered within seven days/)).toBeNull()
  fireEvent.click(option(/37.5%/))
  const note = screen.getByLabelText(/Which count belongs below/)
  fireEvent.change(note,{target:{value:'Use 2400 subscriptions after a complete window.'}})
  go('Check answer')
  expect(screen.getByText('What the numbers support')).toBeTruthy()
  expect(screen.getByText('What they don’t tell us')).toBeTruthy()
  expect(screen.getByText(/cannot tell whether retries caused payment/)).toBeTruthy()
  expect(screen.getByText('Your note (not graded)')).toBeTruthy()
  expect(screen.getByText('Use 2400 subscriptions after a complete window.')).toBeTruthy()
  expect(onAttempt).toHaveBeenCalledExactlyOnceWith({
    itemId:'stats-recovery-denominator', track:'stats', topic:'Descriptive stats', level:1,
    correct:true, hintsUsed:1, seconds:expect.any(Number),
  })
})

it('contrasts two launch bounds visually and fades guidance to a single advanced nudge', () => {
  const {unmount} = render(<Drill item={recovery('guardrail')} onAttempt={vi.fn()} onClose={vi.fn()}/>)
  expect(screen.getByText('Recovery lift')).toBeTruthy()
  expect(screen.getByText('Complaint increase')).toBeTruthy()
  expect(screen.getByText(/Dotted: 1\.00-point minimum/)).toBeTruthy()
  expect(screen.getByText(/Dotted: 0\.50-point maximum/)).toBeTruthy()
  go('Decide')
  go('Open the decision checklist')
  expect(screen.getByText(/lower end of the recovery range/)).toBeTruthy()
  expect(screen.getByText(/upper end of the complaint range/)).toBeTruthy()
  unmount()

  render(<Drill item={recovery('unit')} onAttempt={vi.fn()} onClose={vi.fn()}/>)
  go('Decide')
  go('Get one nudge')
  expect(screen.getByText(/Which column could the schedule change/)).toBeTruthy()
  expect(screen.queryByText(/upper end of the complaint range/)).toBeNull()
  fireEvent.click(option(/Report recovery per assigned subscription/))
  go('Check answer')
  expect(screen.getByText(/attempt rate is not the randomized comparison/)).toBeTruthy()
  expect(screen.queryByText('Your note (not graded)')).toBeNull()
})
