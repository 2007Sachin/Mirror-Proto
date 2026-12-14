// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import Rehearsal from './Rehearsal'

afterEach(cleanup)

it('compares both takes before saving them and retries with the same id', async () => {
  const save = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(undefined)
  render(<Rehearsal onSave={save} />)
  fireEvent.click(screen.getByRole('button', { name: 'Use an example' }))
  fireEvent.click(screen.getByRole('button', { name: 'Get my question' }))
  fireEvent.change(screen.getByLabelText('Your first answer'), { target: { value: 'I used SQL to look at conversion changes.' } })
  fireEvent.click(screen.getByRole('button', { name: 'Get feedback' }))
  expect(await screen.findByRole('complementary', { name: 'Feedback on your first answer' })).toBeTruthy()
  fireEvent.change(screen.getByLabelText('Your second answer'), { target: { value: 'I joined orders to visits and compared weekly conversion for mobile visitors.' } })
  fireEvent.click(screen.getByRole('button', { name: 'Compare my answers' }))
  expect(await screen.findByRole('heading', { name: 'First answer' })).toBeTruthy()
  expect(screen.getByRole('heading', { name: 'Second answer' })).toBeTruthy()
  expect(save).not.toHaveBeenCalled()
  fireEvent.change(screen.getByLabelText('Interview date'), { target: { value: '2027-01-08' } })
  fireEvent.click(screen.getByRole('button', { name: /^Save both takes$/ }))
  expect(await screen.findByRole('alert')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: /^Save both takes$/ }))
  expect(save).toHaveBeenCalledTimes(2)
  expect(save.mock.calls[0][0]).toEqual(save.mock.calls[1][0])
  expect(save.mock.calls[0][0]).toMatchObject({ role: 'Data analyst', interviewDate: '2027-01-08' })
})
