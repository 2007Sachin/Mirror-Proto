import { createServer } from 'node:http'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { WebSocket } from 'ws'
import { OPENING_QUESTION } from '../domain/questions.js'
import { createMemoryRepository } from '../repo/memory.js'
import { createMockTts } from '../voice/tts/mockTts.js'
import { testAuth } from '../auth/testAuth.js'
import { createVoiceGateway } from '../voice/gateway.js'
import { PROTOCOL_VERSION } from '../voice/protocol.js'
import { LINES, pickLine, isRepeatRequest } from '../voice/nudgeLines.js'
import type { SttProvider, SttStream } from '../voice/providers/types.js'
import { makeEnv } from './helpers.js'
import type { Env } from '../config.js'

let seq = 0
const envelope = (type: string, payload: unknown, sessionId: string | null = null, turnId: string | null = null) =>
  JSON.stringify({ v: PROTOCOL_VERSION, type, sessionId, turnId, seq: seq++, ts: Date.now(), payload })

type Msg = { type: string; payload?: Record<string, unknown> }
const settle = async () => {
  for (let i = 0; i < 6; i++) await new Promise(r => setImmediate(r))
}
const words = (n: number) => Array.from({ length: n }, (_, i) => `w${i}`).join(' ')

/** STT whose partials and final text the test controls. */
function controllableStt() {
  const ctl = { bytes: 0, streams: 0, finalText: 'a plain answer', emit: ((t: string) => void t) as (t: string) => void }
  const provider: SttProvider = {
    startStream(): SttStream {
      ctl.streams++
      let partial: ((t: string) => void) | null = null
      let closed = false
      ctl.emit = t => partial?.(t)
      return {
        sendAudio() { ctl.bytes += 640 },
        onPartial(cb) { partial = cb },
        onFinal() {},
        onError() {},
        async finalize() { return ctl.finalText },
        abort() { closed = true },
        isClosed: () => closed,
        async whenReady() {},
      }
    },
  }
  return { provider, ctl }
}

describe('voice room: candidate-owned turns', () => {
  const closers: (() => void)[] = []
  afterEach(() => {
    vi.useRealTimers()
    while (closers.length) closers.pop()?.()
  })

  async function boot(envOver: Partial<Env> = {}, coachMode?: 'mock' | 'coached') {
    const repo = createMemoryRepository()
    await repo.ensureWorkspace('dev')
    const interview = await repo.createInterview('dev', { role: 'Product Analyst', industry: 'Technology / SaaS', openingQuestion: OPENING_QUESTION })
    const logs: string[] = []
    const { provider, ctl } = controllableStt()
    const http = createServer()
    const gateway = createVoiceGateway({
      env: makeEnv({ voiceNudge: 'on', ...envOver }),
      auth: testAuth(),
      repoFor: () => repo,
      stt: provider,
      tts: createMockTts({ chunkCount: 1 }),
      provider: {
        async generateFollowUp() { return 'What decision did you make?' },
        async generateReflection() { throw new Error('unused') },
      },
      log: m => logs.push(m),
    })
    gateway.attach(http)
    await new Promise<void>(r => http.listen(0, '127.0.0.1', r))
    const port = (http.address() as { port: number }).port
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws/voice`, { headers: { 'x-test-user': 'dev', origin: 'http://localhost:3000' } })
    const msgs: Msg[] = []
    ws.on('message', (d, bin) => {
      if (bin) msgs.push({ type: 'tts_audio' })
      else msgs.push(JSON.parse(String(d)) as Msg)
    })
    closers.push(() => { ws.close(); gateway.close(); http.close() })
    await new Promise<void>((res, rej) => { ws.on('open', () => res()); ws.on('error', rej) })
    ws.send(envelope('hello', { interviewId: interview.id, token: 'dev', coachMode }))
    const until = async (fn: () => boolean) => { for (let i = 0; i < 2000 && !fn(); i++) await new Promise(r => setImmediate(r)) }
    await until(() => msgs.some(m => m.type === 'tts_end'))
    const sessionId = (msgs.find(m => m.type === 'session_ready')!.payload as { sessionId: string }).sessionId
    const session = () => gateway.sessionManager.get(sessionId)!
    const count = (t: string) => msgs.filter(m => m.type === t).length
    const lastState = () => [...msgs].reverse().find(m => m.type === 'state')?.payload?.state
    /** Client finished playing the current turn's speech. */
    const playbackDone = async () => {
      ws.send(envelope('playback_complete', { turnId: session().currentTurnId }, sessionId, session().currentTurnId))
      await settle()
    }
    const tick = async (ms: number) => { await vi.advanceTimersByTimeAsync(ms); await settle() }
    return { repo, interview, ws, msgs, logs, ctl, session, count, lastState, playbackDone, tick, until, sessionId, gateway }
  }

  /** Go fake-timer after connect so only the nudge clock is faked; then the question ends. */
  async function listening(b: Awaited<ReturnType<typeof boot>>) {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
    await b.playbackDone()
    expect(b.lastState()).toBe('listening')
  }

  it.each(['mock', 'coached'] as const)('%s: neither long pauses nor long answers trigger help or submission', async mode => {
    const b = await boot({}, mode)
    await listening(b)
    b.ctl.emit('I would start by')
    await b.tick(26_000)
    b.ctl.emit(words(260))
    await b.tick(96_000)
    expect(b.lastState()).toBe('listening')
    expect(b.count('tts_start')).toBe(1)
    expect(b.count('final_transcript') + b.count('nudge') + b.count('ramble_hint')).toBe(0)
    expect(await b.repo.getTurns('dev', b.interview.id)).toHaveLength(0)
    b.ctl.finalText = 'I would start by checking the bookings, then compare daily conversion.'
    b.ws.send(envelope('finalize_turn', { turnId: b.session().currentTurnId }))
    await b.until(() => b.count('turn_accepted') === 1)
    expect((await b.repo.getTurns('dev', b.interview.id))[0].answer).toBe(b.ctl.finalText)
  })

  it('ignores background frames while speaking; an intentional interruption opens capture', async () => {
    const b = await boot()
    b.ws.send(Buffer.alloc(640, 19))
    await settle()
    expect(b.ctl.bytes).toBe(0)
    expect(b.lastState()).toBe('speaking')
    b.ws.send(envelope('interrupt', { turnId: b.session().currentTurnId }))
    await settle()
    expect(b.lastState()).toBe('listening')
    b.ws.send(Buffer.alloc(640, 5))
    await settle()
    expect(b.ctl.bytes).toBe(640)
  })

  it('speaks an explicitly requested hint without changing questions or discarding the current capture', async () => {
    const b = await boot({}, 'coached')
    await b.playbackDone()
    const turnId = b.session().currentTurnId
    b.ws.send(Buffer.alloc(640))
    b.ws.send(envelope('request_hint', { turnId }))
    await b.until(() => b.count('tts_end') === 2)
    expect(b.msgs.find(m => m.type === 'nudge')?.payload).toMatchObject({ reason: 'requested_hint', turnId })
    expect(b.count('question')).toBe(1)
    expect(await b.repo.getTurns('dev', b.interview.id)).toHaveLength(0)
    await b.playbackDone()
    b.ws.send(Buffer.alloc(640))
    expect(b.ctl.streams).toBe(1)
    b.ws.send(envelope('repeat_question', { turnId }))
    await b.until(() => b.count('tts_end') === 3)
    expect(b.msgs.filter(m => m.type === 'question')[1].payload).toMatchObject({ text: OPENING_QUESTION, repeated: true, turnId })
    expect(b.ctl.streams).toBe(1)
    expect(b.ctl.bytes).toBe(1280)
    await b.playbackDone()
    b.ctl.finalText = 'I compared both cohorts and checked the missing events.'
    b.ws.send(envelope('finalize_turn', { turnId }))
    await b.until(() => b.count('turn_accepted') === 1)
    expect((await b.repo.getTurns('dev', b.interview.id))[0].answer).toBe(b.ctl.finalText)
  })

  it('defaults old clients to mock: explicit hint is unavailable; replay remains available', async () => {
    const b = await boot()
    await b.playbackDone()
    const turnId = b.session().currentTurnId
    b.ws.send(envelope('request_hint', { turnId }))
    await settle()
    expect(b.msgs.find(m => m.type === 'error')?.payload?.code).toBe('hint_unavailable')
    b.ws.send(envelope('repeat_question', { turnId }))
    await b.until(() => b.count('tts_end') === 2)
    expect(b.count('question')).toBe(2)
    expect(b.count('nudge')).toBe(0)
    expect(await b.repo.getTurns('dev', b.interview.id)).toHaveLength(0)
  })

  it('a spoken hint command is not assessed as an answer; stale requests do nothing', async () => {
    const b = await boot({}, 'coached')
    await b.playbackDone()
    b.ws.send(envelope('request_hint', { turnId: 'old-turn' }))
    await settle()
    expect(b.count('tts_start')).toBe(1)
    b.ctl.finalText = 'Can I have a hint?'
    b.ws.send(envelope('finalize_turn', { turnId: b.session().currentTurnId }))
    await b.until(() => b.count('tts_end') === 2)
    expect(b.count('nudge')).toBe(1)
    expect(b.count('turn_accepted')).toBe(0)
    expect(await b.repo.getTurns('dev', b.interview.id)).toHaveLength(0)
  })
  it('"repeat that" re-speaks the question, saves no turn and keeps the index', async () => {
    const b = await boot()
    await b.playbackDone()
    b.ctl.finalText = 'Can you repeat that?'
    b.ws.send(Buffer.alloc(640))
    b.ws.send(envelope('finalize_turn', { turnId: b.session().currentTurnId }, b.sessionId, b.session().currentTurnId))
    await b.until(() => b.count('question') === 2 && b.count('tts_end') === 2)
    expect(b.count('final_transcript')).toBe(0)
    expect(b.session().questionIndex).toBe(0)
    expect((await b.repo.getTurns('dev', b.interview.id)).length).toBe(0)
    expect(b.msgs.filter(m => m.type === 'question')[1].payload!.text).toBe(OPENING_QUESTION)
  })

  it('a real answer that contains "repeat" is saved as an answer', async () => {
    const b = await boot()
    await b.playbackDone()
    b.ctl.finalText = 'I would repeat the experiment several times to confirm that the result held up in production'
    b.ws.send(Buffer.alloc(640))
    b.ws.send(envelope('finalize_turn', { turnId: b.session().currentTurnId }, b.sessionId, b.session().currentTurnId))
    await b.until(() => b.count('turn_accepted') === 1)
    expect((await b.repo.getTurns('dev', b.interview.id)).length).toBe(1)
    expect(isRepeatRequest('I would repeat the experiment several times to confirm that the result held up')).toBe(false)
    expect(isRepeatRequest('I tried it one more time')).toBe(false)
    expect(isRepeatRequest('pardon?')).toBe(true)
    expect(isRepeatRequest('Say that again please')).toBe(true)
  })
})

describe('scripted lines', () => {
  it('never repeat a variant back to back', () => {
    const used = new Set<string>()
    for (const kind of Object.keys(LINES) as (keyof typeof LINES)[]) {
      let prev = ''
      for (let i = 0; i < 12; i++) {
        const l = pickLine(kind, used)
        expect(l).not.toBe(prev)
        prev = l
      }
    }
  })
})
