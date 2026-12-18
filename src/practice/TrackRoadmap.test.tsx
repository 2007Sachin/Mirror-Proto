// @vitest-environment jsdom
import { render, screen, fireEvent, cleanup, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import TrackRoadmap from './TrackRoadmap'
import { trackModule as python } from './python'
import { trackModule as stats } from './stats/index'
import { trackModule as cases } from './case'

afterEach(cleanup)
describe('Practice track roadmaps', () => {
  it('shows one Python chapter, recommends the first beginner exercise, and opens it directly', () => {
    const open = vi.fn(), browse = vi.fn()
    render(<TrackRoadmap track={python} stats={[]} loaded browse={null} onBrowse={browse} onOpen={open} onBack={vi.fn()} />)
    expect(within(screen.getByRole('group', { name: 'Choose a chapter' })).getAllByRole('button')).toHaveLength(4)
    const exercises = screen.getByRole('list', { name: 'Exercises' })
    expect(within(exercises).getAllByRole('listitem')).toHaveLength(3)
    fireEvent.click(screen.getByRole('button', { name: 'Start coding' }))
    expect(open).toHaveBeenCalledWith(expect.objectContaining({ id: 'python-word-count' }))
    fireEvent.click(screen.getByRole('button', { name: /Data cleaning/ }))
    expect(browse).toHaveBeenCalledWith({ topic: 'Data cleaning', page: 0 })
  })
  it('pages through a long Stats chapter without appending rows', () => {
    const browse = vi.fn(), common = { track: stats, stats: [], loaded: true, onBrowse: browse, onOpen: vi.fn(), onBack: vi.fn() }
    const { rerender } = render(<TrackRoadmap {...common} browse={{ topic: 'A/B test pitfalls', page: 0 }} />)
    expect(within(screen.getByRole('group', { name: 'Choose a chapter' })).getAllByRole('button')).toHaveLength(5)
    const exerciseList = screen.getByRole('list', { name: 'Exercises' })
    expect(within(exerciseList).getAllByRole('listitem')).toHaveLength(3)
    fireEvent.click(screen.getByRole('button', { name: 'Next exercises' }))
    expect(browse).toHaveBeenCalledWith({ topic: 'A/B test pitfalls', page: 1 })
    rerender(<TrackRoadmap {...common} browse={{ topic: 'A/B test pitfalls', page: 1 }} />)
    expect(within(exerciseList).getAllByRole('listitem').length).toBeLessThan(3)
    expect((screen.getByRole('button', { name: 'Next exercises' }) as HTMLButtonElement).disabled).toBe(true)
  })
  it('does not make candidates pick a chapter just to open one of the three cases', () => {
    const open = vi.fn()
    render(<TrackRoadmap track={cases} stats={[]} loaded browse={null} onBrowse={vi.fn()} onOpen={open} onBack={vi.fn()} />)
    expect(screen.queryByRole('group', { name: 'Choose a chapter' })).toBeNull()
    const caseList = screen.getByRole('list', { name: 'Cases' })
    expect(within(caseList).getAllByRole('listitem')).toHaveLength(3)
    fireEvent.click(within(caseList).getByRole('button', { name: /Checkout conversion fell/ }))
    expect(open).toHaveBeenCalledWith(expect.objectContaining({ id: 'case-checkout-funnel' }))
  })
})
