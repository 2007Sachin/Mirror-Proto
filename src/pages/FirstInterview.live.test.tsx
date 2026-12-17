// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocked = vi.hoisted(() => ({ saveProfile: vi.fn() }))
vi.mock('../lib/api', () => ({ api: { saveProfile: mocked.saveProfile } }))
const saveProfile = mocked.saveProfile
import FirstInterview from './FirstInterview'

describe('first practice setup', () => {
  beforeEach(() => { saveProfile.mockReset(); sessionStorage.clear() })
  afterEach(() => cleanup())

  it('saves role and focus as profile preferences without inventing transcript text', async () => {
    saveProfile.mockResolvedValue(undefined)
    const onDone = vi.fn()
    render(<FirstInterview onDone={onDone} onBack={() => {}} />)
    expect(screen.getByRole('heading', { name: 'Set up your practice' })).toBeTruthy()
    fireEvent.click(screen.getByLabelText('Data Analyst'))
    fireEvent.click(screen.getByLabelText('SQL'))
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'See my first question' })) })
    expect(saveProfile).toHaveBeenCalledWith(expect.objectContaining({ role: 'Data Analyst', focus: 'SQL', story: '', pressureQuestion: '', pressureAnswer: '', mode: 'text' }))
    expect(onDone).toHaveBeenCalledWith(expect.objectContaining({ role: 'Data Analyst', focus: 'SQL' }), true)
  })

  it('queues a role-specific question when interview answers are the focus', async () => {
    saveProfile.mockResolvedValue(undefined)
    render(<FirstInterview onDone={() => {}} onBack={() => {}} />)
    fireEvent.click(screen.getByLabelText('Product Analyst'))
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'See my first question' })) })
    expect(saveProfile).toHaveBeenCalledWith(expect.objectContaining({ role: 'Product Analyst', firstQuestion: expect.stringContaining('product metric') }))
  })

  it('allows custom role names', async () => {
    saveProfile.mockResolvedValue(undefined)
    const onDone = vi.fn()
    render(<FirstInterview onDone={onDone} onBack={() => {}} />)
    fireEvent.click(screen.getByLabelText('Other'))
    fireEvent.change(screen.getByLabelText('Role name'), { target: { value: 'Operations Analyst' } })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'See my first question' })) })
    expect(saveProfile).toHaveBeenCalledWith(expect.objectContaining({ role: 'Operations Analyst', firstQuestion: expect.stringContaining('project') }))
  })

  it('offers a no-role option for people still exploring', async () => {
    saveProfile.mockResolvedValue(undefined)
    render(<FirstInterview onDone={() => {}} onBack={() => {}} />)
    fireEvent.click(screen.getByLabelText('Just exploring'))
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'See my first question' })) })
    expect(saveProfile).toHaveBeenCalledWith(expect.objectContaining({ role: 'Interview practice' }))
  })

  it('saves general setup on Try a general question without a fake introduction', async () => {
    saveProfile.mockResolvedValue(undefined)
    const onDone = vi.fn()
    render(<FirstInterview onDone={onDone} onBack={() => {}} />)
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Try a general question' })) })
    expect(saveProfile).toHaveBeenCalledWith(expect.objectContaining({ role: 'Interview practice', focus: 'Getting started', story: '', pressureAnswer: '' }))
    expect(onDone).toHaveBeenCalled()
  })

  it('keeps choices after save failure and restores the non-sensitive draft after remount', async () => {
    saveProfile.mockRejectedValueOnce(new Error('offline'))
    const first = render(<FirstInterview onDone={() => {}} onBack={() => {}} />)
    fireEvent.click(screen.getByLabelText('Business Analyst'))
    fireEvent.click(screen.getByLabelText('SQL'))
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'See my first question' })) })
    expect(screen.getByRole('alert').textContent).toContain('Your choices are still here')
    first.unmount()
    render(<FirstInterview onDone={() => {}} onBack={() => {}} />)
    expect((screen.getByLabelText('Business Analyst') as HTMLInputElement).checked).toBe(true)
    expect((screen.getByLabelText('SQL') as HTMLInputElement).checked).toBe(true)
  })

  it('prepopulates saved selections for editing and preserves existing candidate data', async () => {
    saveProfile.mockResolvedValue(undefined)
    const existing = { role: 'Data Analyst', focus: 'Interview answers', story: 'Existing story', pressureQuestion: 'Question', pressureAnswer: 'Answer', summary: 'Existing summary', firstQuestion: 'Tell me about yourself?', resumeText: 'Existing CV', resumeName: 'cv.pdf', mode: 'text' as const }
    render(<FirstInterview initialProfile={existing} onDone={() => {}} onBack={() => {}} />)
    expect((screen.getByLabelText('Data Analyst') as HTMLInputElement).checked).toBe(true)
    fireEvent.click(screen.getByLabelText('Product Analyst'))
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Save preferences' })) })
    expect(saveProfile).toHaveBeenCalledWith(expect.objectContaining({ role: 'Product Analyst', story: 'Existing story', pressureAnswer: 'Answer', summary: 'Existing summary', firstQuestion: 'Tell me about yourself?', resumeText: 'Existing CV' }))
  })
})
