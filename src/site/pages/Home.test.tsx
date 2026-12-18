// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import Home from './Home'
import { ROOM, SAMPLE_EVALUATION } from '../copy/home'

afterEach(cleanup)
describe('MIRROR website', () => {
  it('has one clear heading and makes the first question easy to find', () => {
    const { container } = render(<Home />)
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    expect(screen.getByRole('heading', { name: 'Practise for your data analyst interview', level: 1 })).toBeTruthy()
    const levels = [...container.querySelectorAll('main h1, main h2, main h3')].map(h => Number(h.tagName[1]))
    levels.forEach((level, i) => { if (i) expect(level - levels[i - 1]).toBeLessThanOrEqual(1) })
    const main = screen.getByRole('main')
    expect(within(main).getByRole('link', { name: 'Try a question' }).getAttribute('href')).toBe('#try-question')
    expect(screen.getByLabelText('Line from the job description')).toBeTruthy()
    expect(container.textContent).not.toMatch(/job requirement|targeted prep|second take/i)
  })

  it('shows the actual before-and-after mechanic and links to the practice library', () => {
    render(<Home />)
    expect(screen.getByText('I joined sessions to orders.')).toBeTruthy()
    expect(screen.getByText('Name a check you ran before trusting the number.')).toBeTruthy()
    expect(screen.getByText(/I checked how many distinct sessions/)).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Open Practice' }).getAttribute('href')).toBe('/practice')
    expect(screen.getByText('SQL and Python')).toBeTruthy()
    expect(screen.getByText('Stats and experiments')).toBeTruthy()
    expect(screen.getByText('Case studies')).toBeTruthy()
  })

  it('offers a clearly labelled mock sample with only working controls', () => {
    render(<Home />)
    expect(screen.getByRole('heading', { name: 'Sample mock interview' })).toBeTruthy()
    expect(screen.getByRole('link', { name: 'See a sample interview' }).getAttribute('href')).toBe('#interview-room')
    const controls = screen.getByRole('group', { name: 'Interview preview' })
    expect(within(controls).getAllByRole('button')).toHaveLength(2)
    expect(screen.getByRole('list', { name: ROOM.label })).toBeTruthy()
    fireEvent.click(within(controls).getByRole('button', { name: 'Feedback', pressed: false }))
    expect(screen.getByText('One way to improve')).toBeTruthy()
    fireEvent.click(within(controls).getByRole('button', { name: 'Transcript', pressed: false }))
    expect(screen.getByRole('list', { name: ROOM.label })).toBeTruthy()
    const answers = ROOM.script.filter(s => s.who === 'you').map(s => s.text).join('\n')
    for (const e of SAMPLE_EVALUATION) expect(answers).toContain(e.quote)
  })
})
