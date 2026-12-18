// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import CoachedDrill from './CoachedDrill'
import type { DrillProps, PracticeItem } from '../types'
import { codingLessons } from './codingLessons'
import { decisionLessons } from './decisionLessons'
import { recoveryPack } from './registry'

const item: PracticeItem = { id:'sql-subscription-failed-invoices', title:'Which invoices failed this week?', track:'sql', topic:'SQL', level:1, minutes:4 }
const answer = { itemId:item.id, track:item.track, topic:item.topic, level:item.level, correct:false, seconds:30, hintsUsed:0 }
const Stub = ({ onAttempt }: DrillProps) => <button type="button" onClick={() => onAttempt(answer)}>Submit exercise</button>
beforeEach(() => {
  Object.defineProperties(HTMLDialogElement.prototype, {
    showModal: { configurable: true, value(this: HTMLDialogElement) { this.open = true } },
    close: { configurable: true, value(this: HTMLDialogElement) { this.open = false; this.dispatchEvent(new Event('close')) } },
  })
})
afterEach(() => {
  cleanup()
  Reflect.deleteProperty(HTMLDialogElement.prototype, 'showModal')
  Reflect.deleteProperty(HTMLDialogElement.prototype, 'close')
})

it('uses coach material for every featured exercise and makes all transfer answers structurally valid', () => {
  const lessons = { ...codingLessons, ...decisionLessons }
  expect(Object.keys(lessons).sort()).toEqual([...recoveryPack.itemIds].sort())
  for (const lesson of Object.values(lessons)) {
    expect(new Set(lesson.transfer.choices).size).toBe(3)
    expect(lesson.transfer.choices[lesson.transfer.correct]).toBeTruthy()
    expect(lesson.selfExplain).toMatch(/\?$/)
  }
})

it('offers an analogy before the code and a fresh check only after a real attempt', () => {
  const send = vi.fn()
  render(<CoachedDrill item={item} Drill={Stub} onClose={vi.fn()} onAttempt={send} />)
  expect(screen.queryByRole('button', { name: 'Try a fresh situation' })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Learn the method' }))
  expect(within(screen.getByRole('dialog')).getByText('A worked example')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Close coach' }))
  fireEvent.click(screen.getByRole('button', { name: 'Submit exercise' }))
  expect(send).toHaveBeenCalledWith(answer)
  fireEvent.click(screen.getByRole('button', { name: 'Try a fresh situation' }))
  const check = within(screen.getByRole('dialog'))
  expect((check.getByRole('button', { name:'Check my choice' }) as HTMLButtonElement).disabled).toBe(true)
  fireEvent.click(check.getAllByRole('radio')[codingLessons[item.id].transfer.correct])
  fireEvent.click(check.getByRole('button', { name:'Check my choice' }))
  expect(check.getByText('That’s right')).toBeTruthy()
  expect(send).toHaveBeenCalledTimes(1)
})
