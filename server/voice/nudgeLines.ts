// Calm scripted lines for live-call events. Plain, no scores, no counts.
export type LineKind = 'first' | 'second' | 'ramble' | 'repeat'

export const LINES: Record<LineKind, readonly string[]> = {
  first: ["Take your time, I'm here.", 'No rush. Whenever you are ready.', "Take a moment if you need one, I'm listening."],
  second: [
    'Want me to repeat the question, or give you a moment?',
    'Shall I say the question again, or would you like a little more time?',
    'I can repeat that, or we can wait a bit longer. Whichever helps.',
  ],
  ramble: [
    'Shall we move on, or is there one more point?',
    'That is plenty to work with. Move on, or one more point first?',
    'I have got that. Ready to move on, or is there something to add?',
  ],
  repeat: ['Of course, here it is again.', 'Sure, let me say that again.', 'No problem, once more.'],
}

const normalize = (t: string) => t.toLowerCase().replace(/[.,!?;:]/g, ' ').replace(/\s+/g, ' ').trim()

// Whole-utterance matching matters: “I would try it one more time” is an answer.
export function isRepeatRequest(text: string): boolean {
  return /^(?:please )?(?:(?:(?:can|could|would) you )?(?:please )?(?:repeat(?: that| it| the question)?|say (?:that|it|the question) again)|one more time|pardon|come again)(?: please)?$/.test(normalize(text))
}

export function isHintRequest(text: string): boolean {
  return /^(?:please )?(?:(?:(?:can|could|would) you )?(?:give|offer) me (?:a|one) hint|(?:can|could|may) i (?:have|get) (?:a|one) hint|a hint|hint)(?: please)?$/.test(normalize(text))
}

/** One concrete scaffold, not a model-written answer or a judgment of the speaker. */
export function questionHint(question: string): string {
  if (/tell me about yourself|introduce yourself|background/i.test(question))
    return 'Start with what you do now. Pick one project and say how it connects to this role.'
  if (/sql|query|join|dataset|metric|measure/i.test(question))
    return 'Name what you would measure first. Then explain one check you would make before trusting the number.'
  if (/decision|trade.?off|prioriti[sz]/i.test(question))
    return 'Name the two options you considered. What tipped the decision toward one of them?'
  return 'Pick one example. Say what you personally did, then describe what changed.'
}

/** Pick a variant not yet used in this call; when all are used, start over but never repeat the last. */
export function pickLine(kind: LineKind, used: Set<string>, rand: () => number = Math.random): string {
  const all = LINES[kind]
  let pool = all.filter(l => !used.has(l))
  if (pool.length === 0) {
    const last = [...used].filter(l => all.includes(l)).pop()
    all.forEach(l => used.delete(l))
    pool = all.filter(l => l !== last)
    if (last) used.add(last)
  }
  const line = pool[Math.floor(rand() * pool.length)]
  used.add(line)
  return line
}
