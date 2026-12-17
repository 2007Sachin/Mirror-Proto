import { afterEach, describe, expect, it, vi } from 'vitest'
import { AudioCapture } from './audioCapture'

describe('AudioCapture cancellation', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('releases tracks granted after stop without starting an audio graph', async () => {
    let grant!: (stream: MediaStream) => void
    const getUserMedia = vi.fn(() => new Promise<MediaStream>(resolve => { grant = resolve }))
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } })
    const context = vi.fn()
    vi.stubGlobal('AudioContext', context)
    const capture = new AudioCapture({ onChunk: vi.fn() })
    const pending = capture.start()
    expect(getUserMedia).toHaveBeenCalledOnce()
    capture.stop()
    const first = { stop: vi.fn() }
    const second = { stop: vi.fn() }
    grant({ getTracks: () => [first, second] } as unknown as MediaStream)
    await pending
    expect(first.stop).toHaveBeenCalledOnce()
    expect(second.stop).toHaveBeenCalledOnce()
    expect(context).not.toHaveBeenCalled()
    expect(capture.isActive).toBe(false)
  })

  it('does not report mic denial after the candidate has stopped', async () => {
    let deny!: (err: Error) => void
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: () => new Promise((_, reject) => { deny = reject }) } })
    const onError = vi.fn()
    const capture = new AudioCapture({ onChunk: vi.fn(), onError })
    const pending = capture.start()
    capture.stop()
    deny(new Error('denied'))
    await pending
    expect(onError).not.toHaveBeenCalled()
  })
})
