// Client-side voice-session orchestration for MIRROR.
// The voice server owns canonical state; this hook mirrors it and adds the
// purely client-side `requesting_permission` phase. It wires the WebSocket
// client, mic capture, and TTS playback together and exposes a React-friendly
// surface for the interview UI.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { VoiceClient } from './VoiceClient'
import { AudioCapture, pcm16ToBytes } from './audioCapture'
import { AudioPlayback } from './audioPlayback'
import {
  MSG,
  VOICE_UNAVAILABLE_NOTICE,
  voiceStateToOrbState,
  type OrbState,
  type VoiceState,
  type VoiceCoachMode,
} from './protocol'

export type MirroredVoiceState = VoiceState | 'requesting_permission' | 'inactive'

export interface VoiceError {
  code: string
  message: string
  recoverable: boolean
}

export interface VoiceSessionApi {
  voiceState: MirroredVoiceState
  orbState: OrbState
  partialTranscript: string
  finalTranscript: string
  questionText: string
  /** A calm line from the interviewer after a long silence; clears on the next words, question or answer. */
  nudgeText: string
  error: VoiceError | null
  inputLevel: number
  outputLevel: number
  isMuted: boolean
  /** True once the mic is live and the WS session is established. */
  active: boolean
  start: (interviewId: string, mode?: VoiceCoachMode) => Promise<boolean>
  stop: () => void
  retry: () => void
  interrupt: () => void
  repeatQuestion: () => void
  requestHint: () => void
  mute: (muted: boolean) => void
  /** Leave voice mode without touching the text composer. */
  continueByTyping: () => void
  /** Finalize the current spoken turn (user finished answering). */
  commitSpokenAnswer: () => void
  /** Plain line to show when `start` returned false. */
  failureNotice: () => string
}

export function useVoiceSession(options: {
  /** Called when a final transcript arrives for the active turn. Exactly once per turn. */
  onFinalTranscript?: (text: string) => void
  /** Called when the server pushes a question (voice turn accepted / next question). */
  onQuestion?: (text: string, questionIndex: number) => void
  /** Called when the voice session completes (server state `completed`). */
  onCompleted?: () => void
} = {}): VoiceSessionApi {
  const [voiceState, setVoiceState] = useState<MirroredVoiceState>('inactive')
  const [orbState, setOrbState] = useState<OrbState>('idle')
  const [partialTranscript, setPartialTranscript] = useState('')
  const [finalTranscript, setFinalTranscript] = useState('')
  const [questionText, setQuestionText] = useState('')
  const [nudgeText, setNudgeText] = useState('')
  const [error, setError] = useState<VoiceError | null>(null)
  const [inputLevel, setInputLevel] = useState(0)
  const [outputLevel, setOutputLevel] = useState(0)
  const [isMuted, setIsMuted] = useState(false)
  const [active, setActive] = useState(false)

  const optionsRef = useRef(options)
  useEffect(() => {
    optionsRef.current = options
  })
  const unavailableRef = useRef(false)
  const interviewIdRef = useRef<string | null>(null)
  const coachModeRef = useRef<VoiceCoachMode>('mock')

  const clientRef = useRef<VoiceClient | null>(null)
  const captureRef = useRef<AudioCapture | null>(null)
  const playbackRef = useRef<AudioPlayback | null>(null)
  // Track which turnId has already produced a final transcript / playback_complete.
  const finalizedTurnsRef = useRef(new Set<string>())
  const playbackCompletedRef = useRef(new Set<string>())
  const finalizeSentRef = useRef(new Set<string>())
  const lastTurnIdRef = useRef<string | null>(null)
  // True while the server is speaking: mic chunks are suppressed (half-duplex).
  const serverSpeakingRef = useRef(false)
  const desiredMutedRef = useRef(false)
  const generationRef = useRef(0)
  const cancelStartRef = useRef<(() => void) | null>(null)

  const syncState = useCallback((state: VoiceState) => {
    setVoiceState(state)
    setOrbState(voiceStateToOrbState(state))
    if (state === 'listening') serverSpeakingRef.current = false
    if (state === 'speaking') serverSpeakingRef.current = true
  }, [])

  const release = useCallback((reason: string) => {
    // Invalidate before closing: close, stop and dispose can fire callbacks synchronously.
    ++generationRef.current
    cancelStartRef.current?.()
    cancelStartRef.current = null
    const client = clientRef.current
    const capture = captureRef.current
    const playback = playbackRef.current
    clientRef.current = null
    captureRef.current = null
    playbackRef.current = null
    client?.close(reason)
    capture?.stop()
    playback?.dispose()
  }, [])

  const teardown = useCallback((nextState: MirroredVoiceState = 'inactive') => {
    release('client_stop')
    finalizedTurnsRef.current.clear()
    playbackCompletedRef.current.clear()
    finalizeSentRef.current.clear()
    lastTurnIdRef.current = null
    serverSpeakingRef.current = false
    desiredMutedRef.current = false
    setVoiceState(nextState)
    setOrbState('idle')
    setPartialTranscript('')
    setFinalTranscript('')
    setQuestionText('')
    setNudgeText('')
    setError(null)
    setInputLevel(0)
    setOutputLevel(0)
    setIsMuted(false)
    setActive(false)
  }, [release])

  const start = useCallback(async (interviewId: string, mode: VoiceCoachMode = 'mock'): Promise<boolean> => {
    teardown()
    const generation = generationRef.current
    const owns = () => generation === generationRef.current
    const cancelled = new Promise<false>(resolve => { cancelStartRef.current = () => resolve(false) })
    unavailableRef.current = false
    interviewIdRef.current = interviewId
    coachModeRef.current = mode

    // 1. Mic permission is a purely client-side, user-gated phase.
    setVoiceState('requesting_permission')
    setOrbState('idle')
    const capture = new AudioCapture({
      onChunk: chunk => {
        // Half-duplex: never send mic audio while the server is speaking.
        if (!owns() || serverSpeakingRef.current || desiredMutedRef.current) return
        clientRef.current?.sendAudioChunk(pcm16ToBytes(chunk))
      },
      onLevel: level => { if (owns()) setInputLevel(level) },
    })
    captureRef.current = capture
    try {
      if (await Promise.race([capture.start(), cancelled]) === false || !owns()) return false
    } catch (err) {
      if (!owns()) return false
      teardown('error')
      setError({ code: 'mic_error', message: err instanceof Error ? err.message : 'Microphone unavailable.', recoverable: true })
      return false
    }

    // 2. Connect to the voice gateway.
    setVoiceState('connecting')
    const client = new VoiceClient()
    clientRef.current = client
    if (desiredMutedRef.current) client.mute(true)
    const on = (type: string, handler: (payload: unknown) => void) =>
      client.on(type, payload => { if (owns()) handler(payload) })

    on(MSG.PARTIAL_TRANSCRIPT, payload => {
      const { text } = payload as { text: string }
      setPartialTranscript(text) // UI only — never submitted.
      setNudgeText('')
    })

    const onNudge = (payload: unknown) => setNudgeText((payload as { text?: string }).text ?? '')
    on(MSG.NUDGE, onNudge)
    on(MSG.RAMBLE_HINT, onNudge)

    on(MSG.FINAL_TRANSCRIPT, payload => {
      const { text } = payload as { text: string; confidence?: number }
      const turnId = client.currentTurnId ?? lastTurnIdRef.current
      // Swallow duplicates for the same turn.
      if (turnId && finalizedTurnsRef.current.has(turnId)) return
      if (turnId) finalizedTurnsRef.current.add(turnId)
      setFinalTranscript(text)
      setPartialTranscript('')
      optionsRef.current.onFinalTranscript?.(text)
    })

    on(MSG.QUESTION, payload => {
      const { turnId, text, questionIndex, repeated } = payload as { turnId: string; text: string; questionIndex: number; repeated?: boolean }
      lastTurnIdRef.current = turnId
      playbackCompletedRef.current.delete(turnId)
      setQuestionText(text)
      if (repeated) return // Same turn; keep the voice draft and the existing save guard.
      finalizedTurnsRef.current.delete(turnId)
      setNudgeText('')
      finalizeSentRef.current.delete(turnId)
      setFinalTranscript('')
      setPartialTranscript('')
      optionsRef.current.onQuestion?.(text, questionIndex)
    })

    on(MSG.TTS_START, payload => {
      const { turnId } = payload as { turnId: string }
      lastTurnIdRef.current = turnId
      playbackCompletedRef.current.delete(turnId)
      playbackRef.current?.startTurn(turnId)
    })

    on(MSG.TTS_AUDIO, payload => {
      const data = payload as ArrayBuffer | Blob
      if (data instanceof Blob) {
        void data.arrayBuffer().then(buf => { if (owns()) playbackRef.current?.enqueue(buf) }).catch(() => undefined)
        return
      }
      playbackRef.current?.enqueue(data)
    })

    on(MSG.TURN_ACCEPTED, payload => {
      const { turnId } = payload as { turnId: string; questionIndex: number }
      lastTurnIdRef.current = turnId
      playbackCompletedRef.current.delete(turnId)
      finalizedTurnsRef.current.delete(turnId)
    })

    on(MSG.TURN_REJECTED, payload => {
      const { reason, code } = payload as { turnId: string; reason: string; code: string }
      const turnId = client.currentTurnId ?? lastTurnIdRef.current
      if (turnId) finalizeSentRef.current.delete(turnId)
      const message =
        code === 'empty_transcript'
          ? 'No speech detected. Try speaking again, or type instead.'
          : code === 'turn_too_long'
            ? reason
            : reason
      setError({ code, message, recoverable: true })
      setPartialTranscript('')
    })

    on(MSG.STATE, payload => {
      const { state } = payload as { state: VoiceState }
      syncState(state)
      // A nudge stays through its own speech and the return to listening; any other change clears it.
      if (state !== 'speaking' && state !== 'listening') setNudgeText('')
      if (state === 'completed') {
        // The interview is over: release mic, socket and speaker before notes are written.
        teardown()
        optionsRef.current.onCompleted?.()
      }
    })

    on(MSG.TTS_END, () => {
      /* playback_complete is sent from AudioPlayback.onComplete */
    })

    on(MSG.ERROR, payload => {
      const err = payload as { code: string; message: string; recoverable: boolean }
      setError(err)
      if (err.code === 'turn_too_long') {
        const turnId = client.currentTurnId ?? lastTurnIdRef.current
        if (turnId) finalizeSentRef.current.delete(turnId)
      }
      if (!err.recoverable) setVoiceState('error')
    })

    on(MSG.CLOSE_SERVER, payload => {
      const { reason, code } = payload as { reason?: string; code?: string }
      // The interview finished: that is a normal end, not an error.
      if (code === 'interview_completed' || reason === 'interview_completed') return
      setError({ code: 'server_close', message: reason ?? 'Voice session closed by server.', recoverable: true })
      syncState('error')
    })

    const playback = new AudioPlayback({
      onComplete: turnId => {
        // Send playback_complete exactly once per turn.
        if (!owns() || playbackCompletedRef.current.has(turnId)) return
        playbackCompletedRef.current.add(turnId)
        client.playbackComplete(turnId)
      },
      onLevel: level => { if (owns()) setOutputLevel(level) },
    })
    playbackRef.current = playback

    try {
      if (await Promise.race([client.connect(interviewId, mode), cancelled]) === false || !owns()) return false
    } catch (err) {
      if (!owns()) return false
      teardown()
      if (err instanceof Error && err.message === 'voice_unavailable') {
        // Voice is not set up on this server: calmly switch to typing, no error shown.
        unavailableRef.current = true
        setVoiceState('inactive')
        setOrbState('idle')
        setActive(false)
        return false
      }
      // Gateway unreachable: surface a recoverable error, keep text flow alive.
      setError({ code: 'connection_failed', message: 'Voice service unreachable — continuing with typing.', recoverable: true })
      setVoiceState('error')
      setActive(false)
      return false
    }

    cancelStartRef.current = null
    setActive(true)
    return true
  }, [syncState, teardown])

  const stop = useCallback(() => teardown(), [teardown])

  const retry = useCallback(() => {
    const interviewId = interviewIdRef.current
    if (!interviewId) return
    setError(null)
    void start(interviewId, coachModeRef.current)
  }, [start])

  const interrupt = useCallback(() => {
    const client = clientRef.current
    if (!client) return
    const turnId = client.currentTurnId ?? undefined
    client.interrupt(turnId)
    playbackRef.current?.cancel()
    serverSpeakingRef.current = false
  }, [])

  const repeatQuestion = useCallback(() => {
    const client = clientRef.current
    const turnId = client?.currentTurnId ?? lastTurnIdRef.current
    if (client && turnId) client.repeatQuestion(turnId)
  }, [])

  const requestHint = useCallback(() => {
    const client = clientRef.current
    const turnId = client?.currentTurnId ?? lastTurnIdRef.current
    if (client && turnId && coachModeRef.current === 'coached') client.requestHint(turnId)
  }, [])

  const mute = useCallback((muted: boolean) => {
    desiredMutedRef.current = muted
    setIsMuted(muted)
    captureRef.current?.mute(muted)
    clientRef.current?.mute(muted)
  }, [])

  const continueByTyping = useCallback(() => {
    stop()
  }, [stop])

  const failureNotice = useCallback(
    () => (unavailableRef.current ? VOICE_UNAVAILABLE_NOTICE : 'Voice is unavailable. Type your answer instead.'),
    [],
  )

  const commitSpokenAnswer = useCallback(() => {
    const client = clientRef.current
    if (!client) return
    const turnId = client.currentTurnId ?? lastTurnIdRef.current
    if (!turnId || finalizeSentRef.current.has(turnId)) return
    finalizeSentRef.current.add(turnId)
    client.finalizeTurn(turnId)
  }, [])

  // Clean up on unmount.
  useEffect(() => {
    return () => release('unmount')
  }, [release])

  return useMemo(() => ({
    voiceState,
    orbState,
    partialTranscript,
    finalTranscript,
    questionText,
    nudgeText,
    error,
    inputLevel,
    outputLevel,
    isMuted,
    active,
    start,
    stop,
    retry,
    interrupt,
    repeatQuestion,
    requestHint,
    mute,
    continueByTyping,
    commitSpokenAnswer,
    failureNotice,
  }), [
    voiceState, orbState, partialTranscript, finalTranscript, questionText, nudgeText, error,
    inputLevel, outputLevel, isMuted, active, start, stop, retry, interrupt, repeatQuestion, requestHint, mute, continueByTyping, commitSpokenAnswer, failureNotice,
  ])
}
