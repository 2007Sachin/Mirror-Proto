// PCM16 16 kHz mono playback queue for MIRROR TTS audio.
// Chunks are scheduled onto an AudioContext buffer chain; when the queue
// drains, onComplete fires (exactly once per turn) so the caller can send
// playback_complete. cancel() implements barge-in: playback stops and queued
// chunks are discarded.

import { PCM_SAMPLE_RATE } from './protocol'

export interface AudioPlaybackOptions {
  onComplete?: (turnId: string) => void
  onLevel?: (level: number) => void
  onError?: (error: Error) => void
}

interface QueuedChunk {
  pcm: Float32Array
}

export class AudioPlayback {
  private context: AudioContext | null = null
  private gain: GainNode | null = null
  private queue: QueuedChunk[] = []
  private scheduledEndAt = 0
  private sources = new Set<AudioBufferSourceNode>()
  private analyser: AnalyserNode | null = null
  private meterSamples = new Float32Array(512)
  private meterFrame = 0
  private lastMeterAt = 0
  private lastLevel = 0
  private currentTurnId: string | null = null
  private completedFired = true
  private cancelled = false

  private readonly options: AudioPlaybackOptions

  constructor(options: AudioPlaybackOptions) {
    this.options = options
  }

  get isPlaying(): boolean {
    return !this.completedFired || this.queue.length > 0
  }

  get turnId(): string | null {
    return this.currentTurnId
  }

  private ensureGraph(): AudioContext {
    if (!this.context) {
      this.context = new AudioContext()
      this.gain = this.context.createGain()
      this.gain.connect(this.context.destination)
      if (this.options.onLevel && typeof this.context.createAnalyser === 'function') {
        this.analyser = this.context.createAnalyser()
        this.analyser.fftSize = this.meterSamples.length
        // A passive tap: the primary output graph and completion timing remain unchanged.
        this.gain.connect(this.analyser)
      }
    }
    return this.context
  }

  /** Begin a new TTS turn. Resets completion tracking and cancellation flag. */
  startTurn(turnId: string): void {
    const context = this.ensureGraph()
    this.stopSources()
    this.currentTurnId = turnId
    this.completedFired = false
    this.cancelled = false
    this.queue = []
    this.scheduledEndAt = context.currentTime
  }

  /** Queue one PCM16 16 kHz mono chunk (Int16Array or ArrayBuffer). */
  enqueue(chunk: Int16Array | ArrayBuffer | ArrayBufferView): void {
    if (this.cancelled || !this.currentTurnId) return
    const context = this.ensureGraph()
    const pcm = pcm16ToFloat(chunk)
    this.queue.push({ pcm })
    this.schedule(context)
  }

  private schedule(context: AudioContext): void {
    while (this.queue.length > 0 && !this.cancelled) {
      const { pcm } = this.queue.shift()!
      const buffer = context.createBuffer(1, pcm.length, PCM_SAMPLE_RATE)
      buffer.copyToChannel(Float32Array.from(pcm), 0)
      const source = context.createBufferSource()
      source.buffer = buffer
      source.connect(this.gain!)
      const startAt = Math.max(context.currentTime, this.scheduledEndAt)
      this.scheduledEndAt = startAt + buffer.duration
      source.onended = () => {
        this.sources.delete(source)
        if (!this.sources.size) this.stopMeter()
        this.checkComplete(context)
      }
      source.start(startAt)
      this.sources.add(source)
      if (!this.meterFrame && this.analyser) this.meterFrame = requestAnimationFrame(this.measureOutput)
    }
    this.checkComplete(context)
  }

  private checkComplete(context: AudioContext): void {
    if (this.completedFired || this.cancelled || this.queue.length > 0) return
    if (this.sources.size > 0 || this.scheduledEndAt > context.currentTime) return
    this.completedFired = true
    const turnId = this.currentTurnId
    if (turnId) this.options.onComplete?.(turnId)
  }

  private measureOutput = (now: number): void => {
    this.meterFrame = 0
    if (!this.analyser || !this.sources.size) return
    if (now - this.lastMeterAt >= 32) {
      this.lastMeterAt = now
      this.analyser.getFloatTimeDomainData(this.meterSamples)
      let sum = 0
      for (const sample of this.meterSamples) sum += sample * sample
      const level = Math.min(1, Math.max(0, (Math.sqrt(sum / this.meterSamples.length) - .008) * 3.5))
      if (level === 0 ? this.lastLevel > 0 : Math.abs(level - this.lastLevel) >= .018) {
        this.lastLevel = level
        this.options.onLevel?.(level)
      }
    }
    if (this.sources.size) this.meterFrame = requestAnimationFrame(this.measureOutput)
  }

  private stopMeter(): void {
    if (this.meterFrame) cancelAnimationFrame(this.meterFrame)
    this.meterFrame = 0
    this.lastMeterAt = 0
    this.lastLevel = 0
    this.options.onLevel?.(0)
  }

  private stopSources(): void {
    for (const source of this.sources) {
      source.onended = null
      try { source.stop() } catch { /* already stopped */ }
    }
    this.sources.clear()
    this.stopMeter()
  }

  /** Barge-in: stop playback, discard queued chunks. */
  cancel(): void {
    this.cancelled = true
    this.queue = []
    this.stopSources()
  }

  /** Flush, close the AudioContext, and release resources. */
  dispose(): void {
    this.cancel()
    if (this.context) {
      void this.context.close().catch(() => undefined)
      this.context = null
      this.gain = null
      this.analyser = null
    }
    this.currentTurnId = null
  }
}

export function pcm16ToFloat(chunk: Int16Array | ArrayBuffer | ArrayBufferView): Float32Array {
  const view =
    chunk instanceof Int16Array
      ? chunk
      : chunk instanceof ArrayBuffer
        ? new Int16Array(chunk)
        : new Int16Array(chunk.buffer, chunk.byteOffset, Math.floor(chunk.byteLength / 2))
  const out = new Float32Array(view.length)
  for (let i = 0; i < view.length; i++) out[i] = view[i] / 0x8000
  return out
}
