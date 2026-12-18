// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import JourneyMap from './JourneyMap'
import { sampleState } from './sampleState'

afterEach(cleanup)
const setup = (state = sampleState) => {
  const open = vi.fn(), cont = vi.fn(), quick = vi.fn()
  render(<JourneyMap state={state} onOpenNode={open} onContinue={cont}
    quick={{ title: 'Big completed orders', minutes: 4, onStart: quick }} />)
  return { open, cont, quick }
}

describe('Compact SQL roadmap', () => {
  it('shows every chapter but only one short topic page, and defaults to the learner’s current chapter', () => {
    const { cont, quick } = setup()
    expect(within(screen.getByRole('group', { name: 'Choose a chapter' })).getAllByRole('button')).toHaveLength(4)
    expect(screen.getByRole('button', { name: /2\. Core, 0 complete, 3 skills total/ }).getAttribute('aria-pressed')).toBe('true')
    const list = screen.getByRole('list', { name: 'Core topics' })
    expect(within(list).getAllByRole('listitem')).toHaveLength(3)
    expect(screen.queryByRole('button', { name: /Advanced.*Mock test/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
    expect(cont).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: 'Quick drill · 4 min' }))
    expect(quick).toHaveBeenCalledTimes(1)
  })

  it('switches chapters and opens a topic directly without an extra modal', () => {
    const { open } = setup()
    fireEvent.click(screen.getByRole('button', { name: /4\. Advanced/ }))
    expect(screen.queryByRole('list', { name: 'Core topics' })).toBeNull()
    fireEvent.click(within(screen.getByRole('list', { name: 'Advanced topics' })).getByRole('button', { name: /Performance ideas/ }))
    expect(open).toHaveBeenCalledWith(expect.objectContaining({ id: 'c:perf' }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('makes later topics and mock tests reachable without appending rows', () => {
    const { open } = setup()
    fireEvent.click(screen.getByRole('button', { name: 'Next topics' }))
    const list = screen.getByRole('list', { name: 'Core topics' })
    expect(within(list).getAllByRole('listitem')).toHaveLength(1)
    fireEvent.click(within(list).getByRole('button', { name: /Onsite mock/ }))
    expect(open).toHaveBeenCalledWith(expect.objectContaining({ id: 'boss:onsite' }))
    expect((screen.getByRole('button', { name: 'Next topics' }) as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Previous topics' }))
    expect(within(screen.getByRole('list', { name: 'Core topics' })).getAllByRole('listitem')).toHaveLength(3)
  })

  it('does not duplicate the placement action in the first chapter', () => {
    const placement = sampleState.worlds[0].nodes[0]
    const { cont } = setup({ ...sampleState, current: placement })
    fireEvent.click(screen.getByRole('button', { name: 'Find my level' }))
    expect(cont).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('button', { name: /Find your level/ })).toBeNull()
    expect(within(screen.getByRole('list', { name: 'Foundations topics' })).getAllByRole('listitem')).toHaveLength(3)
  })
})
