import { afterEach, describe, expect, it, vi } from 'vitest'
import { AudioPlayback } from './audioPlayback'

function graph() {
  const frames = new Map<number, FrameRequestCallback>()
  const sources: { onended: (() => void) | null; stop: ReturnType<typeof vi.fn> }[] = []
  let id = 0
  let amplitude = 0
  vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => { frames.set(++id, f); return id })
  vi.stubGlobal('cancelAnimationFrame', (key: number) => frames.delete(key))
  class AudioContext {
    currentTime = 0
    destination = {}
    constructor() { clock = this }
    createGain() { return { connect: vi.fn() } }
    createAnalyser() { return { fftSize: 0, getFloatTimeDomainData: (data: Float32Array) => data.fill(amplitude) } }
    createBuffer(_channels: number, samples: number, hz: number) { return { duration: samples / hz, copyToChannel: vi.fn() } }
    createBufferSource() {
      const node = { onended: null, connect: vi.fn(), start: vi.fn(), stop: vi.fn() }
      sources.push(node)
      return node
    }
    close() { return Promise.resolve() }
  }
  let clock: AudioContext
  vi.stubGlobal('AudioContext', AudioContext)
  return {
    frames, sources,
    step(now: number, next: number) {
      amplitude = next
      const pending = [...frames.values()]
      frames.clear()
      pending.forEach(f => f(now))
    },
    advanceAudio() { clock.currentTime = 5 },
  }
}
afterEach(() => vi.unstubAllGlobals())

describe('audio playback meter', () => {
  it('measures played audio, stays quiet for silence, and leaves completion independent', () => {
    const g = graph()
    const onLevel = vi.fn(), onComplete = vi.fn()
    const player = new AudioPlayback({ onLevel, onComplete })
    player.startTurn('original')
    player.enqueue(new Int16Array(320))
    player.enqueue(new Int16Array(320))
    g.step(34, 0)
    expect(onLevel.mock.calls.flat()).toEqual([0])
    g.step(68, .13)
    expect(onLevel.mock.lastCall?.[0]).toBeCloseTo(.427)
    g.step(102, 0)
    expect(onLevel.mock.lastCall?.[0]).toBe(0)
    g.sources[0].onended?.()
    expect(onComplete).not.toHaveBeenCalled()
    g.advanceAudio()
    g.sources[1].onended?.()
    expect(onComplete.mock.calls).toEqual([['original']])
    expect(g.frames.size).toBe(0)
    player.dispose()
  })
  it('stops every scheduled chunk on interruption and clears the meter', () => {
    const g = graph()
    const onLevel = vi.fn(), onComplete = vi.fn()
    const player = new AudioPlayback({ onLevel, onComplete })
    player.startTurn('cut')
    player.enqueue(new Int16Array(320))
    player.enqueue(new Int16Array(320))
    g.step(34, .2)
    player.cancel()
    expect(g.sources.every(source => source.stop.mock.calls.length === 1 && source.onended === null)).toBe(true)
    expect(g.frames.size).toBe(0)
    expect(onLevel.mock.lastCall?.[0]).toBe(0)
    expect(onComplete).not.toHaveBeenCalled()
    player.dispose()
  })
})
