// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FakeWebSocket, speakQuestion } from './testUtils'

const captureStart = vi.fn<() => Promise<void>>()
const captureStop = vi.fn<() => void>()
const deferred = <T,>() => {
  let resolve!: (value: T) => void
  let reject!: (reason: unknown) => void
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej })
  return { promise, resolve, reject }
}

const playbacks: { turns: string[]; opts: { onComplete?: (t: string) => void } }[] = []

vi.mock('./audioCapture', () => ({
  pcm16ToBytes: (c: unknown) => c,
  AudioCapture: class {
    start() { return captureStart() }
    stop() { captureStop() }
    mute() {}
  },
}))
vi.mock('./audioPlayback', () => ({
  AudioPlayback: class {
    rec: { turns: string[]; opts: { onComplete?: (t: string) => void } }
    constructor(opts: { onComplete?: (t: string) => void }) {
      this.rec = { turns: [], opts }
      playbacks.push(this.rec)
    }
    startTurn(t: string) { this.rec.turns.push(t) }
    enqueue() {}
    cancel() {}
    dispose() {}
  },
}))

import { useVoiceSession } from './useVoiceSession'

const flush = () => act(async () => { await Promise.resolve(); await Promise.resolve() })

describe('useVoiceSession spoken interview loop', () => {
  beforeEach(() => {
    captureStart.mockReset().mockResolvedValue(undefined)
    captureStop.mockClear()
    FakeWebSocket.instances = []
    playbacks.length = 0
    vi.stubGlobal('WebSocket', FakeWebSocket)
  })
  afterEach(() => vi.unstubAllGlobals())

  it.each(['stop', 'continueByTyping'] as const)('%s cancels before permission and a later grant cannot open a socket', async method => {
    const mic = deferred<void>()
    captureStart.mockReturnValueOnce(mic.promise)
    const { result } = renderHook(() => useVoiceSession())
    let pending!: Promise<boolean>
    act(() => { pending = result.current.start('pending-mic') })
    expect(result.current.voiceState).toBe('requesting_permission')
    act(() => result.current[method]())
    expect(await pending).toBe(false)
    mic.resolve()
    await flush()
    expect(captureStop).toHaveBeenCalledTimes(1)
    expect(FakeWebSocket.instances).toHaveLength(0)
    expect(result.current.voiceState).toBe('inactive')
    expect(result.current.error).toBeNull()
  })

  it('denial of an old permission prompt cannot close or update the replacement room', async () => {
    const mic = deferred<void>()
    captureStart.mockReturnValueOnce(mic.promise)
    const { result } = renderHook(() => useVoiceSession())
    let old!: Promise<boolean>
    let current!: Promise<boolean>
    act(() => { old = result.current.start('old-room') })
    act(() => { current = result.current.start('new-room') })
    await flush()
    const ws = FakeWebSocket.instances.at(-1)!
    expect(ws).toBeDefined()
    act(() => ws.serverSend('session_ready', { sessionId: 'new', interviewState: {} }, null, 'new'))
    await flush()
    expect(await current).toBe(true)
    expect(await old).toBe(false)
    mic.reject(new Error('old prompt denied'))
    await flush()
    expect(FakeWebSocket.instances).toHaveLength(1)
    expect(ws.readyState).toBe(FakeWebSocket.OPEN)
    expect(result.current.active).toBe(true)
    expect(result.current.error).toBeNull()
  })

  it('closing while connecting ignores a late ready, speech or completion from that socket', async () => {
    const onCompleted = vi.fn()
    const onQuestion = vi.fn()
    const { result } = renderHook(() => useVoiceSession({ onCompleted, onQuestion }))
    let pending!: Promise<boolean>
    act(() => { pending = result.current.start('pending-socket') })
    await flush()
    const ws = FakeWebSocket.instances[0]
    expect(result.current.voiceState).toBe('connecting')
    act(() => result.current.continueByTyping())
    expect(await pending).toBe(false)
    act(() => {
      ws.serverSend('session_ready', { sessionId: 'stale', interviewState: {} })
      speakQuestion(ws, 'stale:0', 'Old question', 0)
      ws.serverSend('state', { state: 'completed' })
    })
    expect(ws.readyState).toBe(FakeWebSocket.CLOSED)
    expect(result.current.voiceState).toBe('inactive')
    expect(result.current.active).toBe(false)
    expect(onQuestion).not.toHaveBeenCalled()
    expect(onCompleted).not.toHaveBeenCalled()
  })

  it('unmount terminates pending permission before any socket starts', async () => {
    const mic = deferred<void>()
    captureStart.mockReturnValueOnce(mic.promise)
    const hook = renderHook(() => useVoiceSession())
    let pending!: Promise<boolean>
    act(() => { pending = hook.result.current.start('abandoned') })
    hook.unmount()
    expect(await pending).toBe(false)
    mic.resolve()
    await flush()
    expect(FakeWebSocket.instances).toHaveLength(0)
    expect(captureStop).toHaveBeenCalledTimes(1)
  })

  it('keeps a candidate hold applied while the permission prompt is open', async () => {
    const mic = deferred<void>()
    captureStart.mockReturnValueOnce(mic.promise)
    const { result } = renderHook(() => useVoiceSession())
    let pending!: Promise<boolean>
    act(() => { pending = result.current.start('held') })
    act(() => result.current.mute(true))
    mic.resolve()
    await flush()
    const ws = FakeWebSocket.instances[0]
    expect(ws.sentEnvelopes('mute')).toHaveLength(0)
    act(() => ws.serverSend('session_ready', { sessionId: 's1', interviewState: {} }))
    await flush()
    expect(await pending).toBe(true)
    expect(result.current.isMuted).toBe(true)
    expect(ws.sentEnvelopes('mute')).toMatchObject([{ turnId: null, payload: { muted: true } }])
  })

  it('runs several spoken turns, then ends cleanly with no error and no reconnect', async () => {
    const asked: [string, number][] = []
    const answers: string[] = []
    const onCompleted = vi.fn()
    const { result } = renderHook(() =>
      useVoiceSession({
        onQuestion: (t, i) => asked.push([t, i]),
        onFinalTranscript: t => answers.push(t),
        onCompleted,
      }),
    )
    let started = false
    await act(async () => {
      const p = result.current.start('iv1')
      await Promise.resolve()
      await Promise.resolve()
      FakeWebSocket.instances.at(-1)!.serverSend('session_ready', { sessionId: 's1', interviewState: {} })
      started = await p
    })
    expect(started).toBe(true)
    const ws = FakeWebSocket.instances.at(-1)!
    const play = playbacks.at(-1)!

    for (let i = 0; i < 3; i++) {
      const turnId = `s1:${i}`
      act(() => speakQuestion(ws, turnId, `Question ${i}`, i))
      await flush()
      expect(play.turns.at(-1)).toBe(turnId) // the new question's speech is actually played
      act(() => play.opts.onComplete?.(turnId)) // the speaker finishes
      expect(ws.sentEnvelopes('playback_complete').at(-1)?.turnId).toBe(turnId)
      act(() => ws.serverSend('state', { state: 'listening', turnId }, turnId))
      act(() => ws.serverSend('final_transcript', { text: `Answer ${i}` }, turnId))
      act(() => ws.serverSend('turn_accepted', { turnId, questionIndex: i }, turnId))
    }
    expect(asked).toEqual([['Question 0', 0], ['Question 1', 1], ['Question 2', 2]])
    expect(answers).toEqual(['Answer 0', 'Answer 1', 'Answer 2'])
    expect(ws.sentEnvelopes('playback_complete')).toHaveLength(3)

    const count = FakeWebSocket.instances.length
    act(() => {
      ws.serverSend('state', { state: 'completed', turnId: 's1:2' }, 's1:2')
      ws.serverSend('close', { code: 'interview_completed', reason: 'interview is complete' }, 's1:2')
      ws.close()
    })
    await flush()
    expect(onCompleted).toHaveBeenCalledTimes(1)
    expect(result.current.error).toBeNull()
    expect(result.current.active).toBe(false)
    expect(FakeWebSocket.instances).toHaveLength(count)
  })

  it('switches calmly to typing when the server has no speech provider', async () => {
    const { result } = renderHook(() => useVoiceSession())
    let ok = true
    await act(async () => {
      const p = result.current.start('iv1')
      await Promise.resolve()
      await Promise.resolve()
      const ws = FakeWebSocket.instances.at(-1)!
      ws.serverSend('voice_unavailable', { reason: 'stt_not_configured' })
      ws.close()
      ok = await p
    })
    expect(ok).toBe(false)
    expect(result.current.error).toBeNull()
    expect(result.current.failureNotice()).toBe("Voice is not set up here, so let's type this one.")
    expect(FakeWebSocket.instances).toHaveLength(1)
  })

  it('shows a nudge quietly, clears it on the next words, ignores unknown message types', async () => {
    const { result } = renderHook(() => useVoiceSession())
    await act(async () => {
      const p = result.current.start('iv1')
      await Promise.resolve()
      await Promise.resolve()
      FakeWebSocket.instances.at(-1)!.serverSend('session_ready', { sessionId: 's1', interviewState: {} })
      await p
    })
    const ws = FakeWebSocket.instances.at(-1)!
    act(() => ws.serverSend('nudge', { reason: 'silence_first', text: "Take your time, I'm here.", turnId: 's1:0' }, 's1:0'))
    expect(result.current.nudgeText).toBe("Take your time, I'm here.")
    act(() => ws.serverSend('state', { state: 'listening', turnId: 's1:0' }, 's1:0'))
    expect(result.current.nudgeText).toBe("Take your time, I'm here.")
    act(() => ws.serverSend('partial_transcript', { text: 'well' }, 's1:0'))
    expect(result.current.nudgeText).toBe('')
    act(() => ws.serverSend('ramble_hint', { reason: 'ramble', text: 'Shall we move on, or is there one more point?', turnId: 's1:0' }, 's1:0'))
    expect(result.current.nudgeText).toContain('move on')
    act(() => ws.serverSend('state', { state: 'processing_speech', turnId: 's1:0' }, 's1:0'))
    expect(result.current.nudgeText).toBe('')
    act(() => ws.serverSend('nudge', { text: 'x' }, 's1:0'))
    act(() => ws.serverSend('question', { turnId: 's1:0', text: 'Q', questionIndex: 0 }, 's1:0'))
    expect(result.current.nudgeText).toBe('')
    act(() => ws.serverSend('some_future_type', { a: 1 }, 's1:0'))
    expect(result.current.error).toBeNull()
  })
})
