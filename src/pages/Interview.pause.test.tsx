// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { scanHtml } from '../copyScan'
import Interview, { type InterviewProps } from './Interview'

vi.mock('../components/FluidOrb', () => ({ default: () => null }))
window.matchMedia = (q: string) => ({ matches: false, media: q, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false, onchange: null }) as MediaQueryList

const noop = () => {}
const makeVoice = (extra: Record<string, unknown> = {}) => ({
  voiceState: 'listening', orbState: 'idle', partialTranscript: '', finalTranscript: '', questionText: '', error: null, nudgeText: '',
  inputLevel: 0, outputLevel: 0, isMuted: false, active: true,
  start: async () => true, stop: noop, retry: noop, interrupt: vi.fn(), repeatQuestion: vi.fn(), requestHint: vi.fn(), mute: vi.fn(), continueByTyping: noop, commitSpokenAnswer: vi.fn(), ...extra,
}) as unknown as InterviewProps['voice']
const props = (extra: Partial<InterviewProps> = {}): InterviewProps => ({
  question: 'Tell me about a project you are proud of.', questionIndex: 0, totalDots: 4, isLast: false, focusLabel: 'Ownership',
  answers: [], orb: 'idle', voice: makeVoice(), flowText: null, canRetry: false, waiting: false, busy: false, answer: '', setAnswer: noop,
  sessionId: 's1', onSubmit: noop, onRetry: noop, onContinueLater: noop, onEnd: noop, onSwitchToType: noop, onSwitchToSpeak: noop, ...extra,
})
const timer = () => screen.getByLabelText(/Session time/).getAttribute('aria-label')

beforeEach(() => vi.useFakeTimers())
afterEach(() => { cleanup(); vi.useRealTimers() })

describe('Interview room: pause', () => {
  it('stops the session clock while paused and carries on after Resume', () => {
    render(<Interview {...props()} />)
    act(() => { vi.advanceTimersByTime(3000) })
    expect(timer()).toBe('Session time 00:03')
    fireEvent.click(screen.getByRole('button', { name: 'Pause' }))
    expect(screen.getByRole('heading', { name: 'Paused' })).toBeTruthy()
    act(() => { vi.advanceTimersByTime(5000) })
    expect(timer()).toBe('Session time 00:03')
    expect(screen.getByText('Paused for 00:05')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /Resume/ }))
    expect(screen.queryByRole('heading', { name: 'Paused' })).toBeNull()
    act(() => { vi.advanceTimersByTime(2000) })
    expect(timer()).toBe('Session time 00:05')
  })

  it('stops MIRROR talking and mutes the microphone, then restores it on Resume', () => {
    const voice = makeVoice()
    render(<Interview {...props({ orb: 'speaking', voice })} />)
    fireEvent.click(screen.getByRole('button', { name: 'Pause' }))
    expect(voice.interrupt).toHaveBeenCalled()
    expect(voice.mute).toHaveBeenCalledWith(true)
    fireEvent.click(screen.getByRole('button', { name: /Resume/ }))
    expect(voice.mute).toHaveBeenLastCalledWith(false)
  })

  it('leaves a microphone you had muted muted after Resume', () => {
    const voice = makeVoice({ isMuted: true })
    render(<Interview {...props({ voice })} />)
    fireEvent.click(screen.getByRole('button', { name: 'Pause' }))
    fireEvent.click(screen.getByRole('button', { name: /Resume/ }))
    expect(voice.mute).not.toHaveBeenCalled()
  })

  it('calms the orb while paused, whatever the interview is doing', () => {
    const { container } = render(<Interview {...props({ orb: 'speaking' })} />)
    expect(container.querySelector('.iv-orbbox')?.getAttribute('data-state')).toBe('speaking')
    fireEvent.click(screen.getByRole('button', { name: 'Pause' }))
    expect(container.querySelector('.iv-orbbox')?.getAttribute('data-state')).toBe('idle')
  })

  it('K pauses and resumes; other shortcuts wait while paused', () => {
    const voice = makeVoice()
    render(<Interview {...props({ voice })} />)
    fireEvent.keyDown(document.body, { key: 'k' })
    expect(screen.getByRole('heading', { name: 'Paused' })).toBeTruthy()
    vi.mocked(voice.mute).mockClear()
    fireEvent.keyDown(document.body, { key: 'm' })
    expect(voice.mute).not.toHaveBeenCalled()
    fireEvent.keyDown(document.body, { key: 'k' })
    expect(screen.queryByRole('heading', { name: 'Paused' })).toBeNull()
  })

  it('a screening call cannot be paused', () => {
    render(<Interview {...props({ screen: { remainingSeconds: 400, totalSeconds: 480, onEnd: noop } })} />)
    expect(screen.queryByRole('button', { name: 'Pause' })).toBeNull()
    fireEvent.keyDown(document.body, { key: 'k' })
    expect(screen.queryByRole('heading', { name: 'Paused' })).toBeNull()
  })

  it('paused screen has no banned words, counts or scores', () => {
    const { container } = render(<Interview {...props()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Pause' }))
    expect(scanHtml('Interview paused', container.innerHTML)).toEqual([])
  })
})

describe('Interview room: typing and a lost session', () => {
  it('opens the panel with the answer box when you switch to typing on a narrow screen', () => {
    const { rerender } = render(<Interview {...props()} />)
    expect(screen.queryByLabelText('Your answer')).toBeNull()
    rerender(<Interview {...props({ voice: makeVoice({ active: false, voiceState: 'idle' }) })} />)
    expect(screen.getByLabelText('Your answer')).toBeTruthy()
  })
  it('offers a way to start a new interview when the session is gone', () => {
    const onStartNew = vi.fn()
    render(<Interview {...props({ flowText: 'This interview could not be found.', onStartNew })} />)
    // Status line when no sheet covers it; the sheet carries its own copy on a phone.
    expect(screen.getAllByRole('button', { name: 'Start a new interview' })).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: 'Start a new interview' }))
    expect(onStartNew).toHaveBeenCalled()
  })
})

describe('Interview room: starting in typing mode', () => {
  const typing = () => props({ startsTyping: true, voice: makeVoice({ active: false, voiceState: 'idle' }) })
  it('opens the panel and focuses the answer box on first render', () => {
    render(<Interview {...typing()} />)
    act(() => { vi.advanceTimersByTime(10) })
    const box = screen.getByLabelText('Your answer')
    expect(document.activeElement).toBe(box)
  })
  it('does not open the panel for an interview that starts by voice', () => {
    render(<Interview {...props()} />)
    expect(screen.queryByLabelText('Your answer')).toBeNull()
  })
  it('shows the session-lost message next to the button inside the panel and keeps it', () => {
    render(<Interview {...props({ ...typing(), flowText: 'This interview could not be found.', onStartNew: vi.fn() })} />)
    act(() => { vi.advanceTimersByTime(10000) })
    expect(screen.getAllByRole('alert').some(a => /could not be found/.test(a.textContent ?? ''))).toBe(true)
  })
})

describe('voice-first orb room', () => {
  it('has no chat, makes captions opt-in, and supports explicit repeat and help', () => {
    const voice = makeVoice({ partialTranscript: 'I checked the totals' })
    render(<Interview {...props({ voice, coachMode: 'coached' })} />)
    expect(screen.queryByRole('log')).toBeNull()
    expect(screen.queryByRole('textbox')).toBeNull()
    expect(screen.queryByText('I checked the totals')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Captions' }))
    expect(screen.getByText('I checked the totals')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Repeat question aloud' }))
    fireEvent.click(screen.getByRole('button', { name: 'Ask for a hint' }))
    expect(voice.repeatQuestion).toHaveBeenCalledOnce()
    expect(voice.requestHint).toHaveBeenCalledOnce()
  })
  it('keeps Mock quiet and lets final-only speech recognition submit explicitly', () => {
    const voice = makeVoice()
    render(<Interview {...props({ voice, coachMode: 'mock' })} />)
    expect(screen.queryByRole('button', { name: 'Ask for a hint' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'I’m done' }))
    expect(voice.commitSpokenAnswer).toHaveBeenCalledOnce()
  })
  it('offers an explicit interruption without turning background audio into intent', () => {
    const voice = makeVoice({ voiceState: 'speaking' })
    render(<Interview {...props({ voice, orb: 'speaking' })} />)
    fireEvent.click(screen.getByRole('button', { name: 'Take my turn' }))
    expect(voice.interrupt).toHaveBeenCalledOnce()
    expect(voice.commitSpokenAnswer).not.toHaveBeenCalled()
  })
})
