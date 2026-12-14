// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import Home from './Home'
import * as copy from '../copy/home'

beforeEach(() => {
  window.matchMedia = (q: string) => ({ matches: true, media: q, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false, onchange: null }) as MediaQueryList
})
afterEach(cleanup)

describe('Home', () => {
  it('renders one h1 and never skips a heading level', () => {
    const { container } = render(<Home />)
    expect(container.querySelectorAll('h1')).toHaveLength(1)
    const levels = [...container.querySelectorAll('main h1,main h2,main h3,main h4')].map(h => Number(h.tagName[1]))
    expect(levels[0]).toBe(1)
    levels.forEach((l, i) => { if (i) expect(l - levels[i - 1], `heading ${i}`).toBeLessThanOrEqual(1) })
  })

  it('labels every placeholder as a sample', () => {
    const { container } = render(<Home />)
    expect(container.textContent).toContain('Sample feedback')
  })

  it('shows the interview and feedback samples alongside the actual practice tools', () => {
    render(<Home />)
    expect(screen.getByRole('list', { name: copy.ROOM.label })).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'What you said' })).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Try this next' })).toBeTruthy()
    expect(screen.getByRole('link', { name: 'See the interview room' }).getAttribute('href')).toBe('#interview-room')
    expect(screen.getByLabelText('Typed rehearsal preview').textContent).toContain('First answer')
    expect(screen.getByLabelText('Mock interview room preview')).toBeTruthy()
    expect(screen.getByText('SQL and Python')).toBeTruthy()
    expect(screen.getByText('Story bank')).toBeTruthy()
    expect(screen.queryByText(/kind words|warm introduction|request access/i)).toBeNull()
  })

  it('lets visitors explore the roadmap and interview feedback', () => {
    render(<Home />)
    fireEvent.click(screen.getByRole('button', { name: 'Prepare stories' }))
    expect(screen.getByText(/Use situation, task, action and result/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Feedback', pressed: false }))
    expect(screen.getByText('One way to improve')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Transcript', pressed: false }))
    expect(screen.getByRole('list', { name: copy.ROOM.label })).toBeTruthy()
  })

  it('quotes in the sample evaluation are exact pieces of the sample answers, as the real check requires', () => {
    const answers = copy.ROOM.script.filter(s => s.who === 'you').map(s => s.text).join('\n')
    for (const e of copy.SAMPLE_EVALUATION) expect(answers).toContain(e.quote)
  })

})
