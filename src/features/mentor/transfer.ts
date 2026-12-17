import { chooseOrbMission, firstRepOpening, mentorCoach, type MentorMission } from './mentor'
import { JOIN_EXPECTED_RESULT } from './joinRep'

export type TransferPlan = { mission: MentorMission; cue: string }
export type TransferReview = {
  status: 'specific' | 'needs-detail' | 'try-in-own-words'
  heading: string
  detail: string
  excerpt: string | null
}

/** An optional transfer question, not a level gate or prediction of mastery. */
export function planTransfer({ role, focus, mission, answer }: {
  role: string; focus?: string; mission: MentorMission; answer: string
}): TransferPlan | null {
  if (!role.trim() || !answer.trim()) return null
  const first = firstRepOpening(mission)
  // The existing dashboard planner also knows the authored sibling cases.
  const decision = chooseOrbMission({
    role, focus: focus ?? (['join', 'tickets'].includes(mission.id) ? 'SQL' : ''), history: [],
    recentRooms: [{ role, status: 'completed', turns: [{ question: first, answer }] }],
  })
  if (pairs[mission.id] !== decision.mission.id) return null
  const cue = decision.mission.id === 'tickets' || decision.mission.id === 'join'
    ? 'Same skill, different tables. Say what you’d check and what result would support your explanation.'
    : decision.mission.id === 'reminder' || decision.mission.id === 'activation'
      ? 'Same skill, different decision. Say what you’d compare and what would change your recommendation.'
      : 'Same skill, different decision. Pick a first move and say what would make you change it.'
  return { mission: decision.mission, cue }
}

const pairs: Record<string, string> = {
  join: 'tickets', tickets: 'join', release: 'handoff', handoff: 'release',
  activation: 'reminder', reminder: 'activation',
}
const ticketID = '(?:(?:[a-z_]\\w*\\.)?ticket[ _-]+ids?|tickets?)'
const distinct = `(?:distinct|unique)\\s*(?:\\(\\s*)?${ticketID}\\s*\\)?`
const resultLink = '(?:\\s+(?:count|total))?(?:\\s+should|\\s+would|\\s+will|\\s+must)?(?:\\s+(?:(?:to )?be|stay(?: at)?|return|remain(?: at)?|equal|show|is|are))?\\s*[:=]?\\s*'
const ticketCount = new RegExp(`\\b(?:80\\s+(?:distinct|unique)\\s+${ticketID}|(?:count\\s*\\(\\s*)?${distinct}\\s*\\)?${resultLink}80)\\b`, 'i')
const rowCount = new RegExp(`\\b(?:137\\s+(?:(?:total|joined|resulting|output)\\s+)?rows?|(?:joined (?:row count|rows?)|row count|total rows?|count\\s*\\(\\s*\\*\\s*\\))${resultLink}137)\\b`, 'i')
const perTicket = /\b(?:per ticket(?:[ _-]+id)?|for (?:the same|one|each|every|a single) ticket|group(?:ed|ing)? by (?:the )?ticket[ _-]+id|by ticket[ _-]+id|per (?:resolved )?ticket)\b/i
const multiple = /\b(?:multiple|more than one|two or more|at least two|several|duplicat(?:e|ed)|repeated)\s+(?:(?:matching|joined|reply)\s+)?(?:repl(?:y|ies)|rows?|match(?:es)?|records?)\b|\bcount\s*\([^)]*\)\s*>\s*1\b/i
const verify = /\b(?:count|group|select|look for|check|compare|verify|trace|inspect|find|expect|confirm|if|would see)\b/i
const otherScope = /\bper (?:customer|account|agent|reply|day|user|order|session)\b/i
const object = /\b(?:ticket(?:s|[ _-]+id)?|replies|join(?:ed)?|rows?)\b/i
const negated = /\b(?:not|no|never|without|can't|cannot|wouldn't|shouldn't|isn't|aren't|fewer than|less than|greater than|more than|at least|at most)\b/i

function positive(clause: string, signal: RegExp, allowBound = false): boolean {
  const match = signal.exec(clause)
  if (!match) return false
  const before = clause.slice(0, match.index).split(/\b(?:but|instead|rather)\b|[;,]/i).at(-1) ?? ''
  // Reject nearby negation and inequalities. For multiplicity, > 1 is part of the evidence.
  const fallback = /\b(?:not|no|never|without|can't|cannot|wouldn't|shouldn't|isn't|aren't)\b/i
  return !(allowBound ? fallback : negated).test(before.trim().split(/\s+/).slice(-6).join(' '))
    && !(allowBound ? fallback : negated).test(match[0])
}

function reviewTickets(answer: string): TransferReview {
  const clauses = answer.slice(0, 3000).split(/[!?;\n]+|\.(?=\s|$)/).map(s => s.trim()).filter(Boolean)
  const normalized = clauses.map(s => s.toLowerCase().replace(/[’‘]/g, "'")
    .replace(/\beighty\b/g, '80')
    .replace(/\b(?:one|a) hundred(?: and)?[ -]+thirty[ -]+seven\b/g, '137'))
  function snippet(value: string | undefined) {
    return !value ? null : value.length > 150 ? value.slice(0, 147) + '…' : value
  }
  for (const [i, line] of normalized.entries()) {
    const next = normalized[i + 1] ?? ''
    if ((positive(line, ticketCount) || positive(next, ticketCount)) && (positive(line, rowCount) || positive(next, rowCount))) return {
      status: 'specific',
      heading: 'You gave a result someone could check',
      detail: '80 distinct tickets alongside 137 joined rows would support the duplicate-match explanation. This is a prediction from your answer, not a verified finding.',
      excerpt: snippet(clauses[i]),
    }
    const window = line + '; ' + next
    if (verify.test(window) && !otherScope.test(window) && positive(window, perTicket) && positive(window, multiple, true)) return {
      status: 'specific',
      heading: 'You gave a result someone could check',
      detail: 'Looking for one ticket ID with multiple reply rows is a concrete check. To explain the overall gap, you could count how many extra rows those matches contribute.',
      excerpt: snippet(object.test(clauses[i]) ? clauses[i] : clauses[i + 1]),
    }
  }
  return {
    status: clauses.some(line => object.test(line)) ? 'needs-detail' : 'try-in-own-words',
    heading: 'Say what result would support your explanation',
    detail: 'Compare distinct ticket IDs with the joined row count, or inspect one ticket ID. What would you expect to see if replies inflated the total?',
    excerpt: snippet(clauses.find(line => object.test(line))),
  }
}

/** Assesses only what the answer says, never correctness on unseen data or learning transfer. */
export function transferReview(mission: MentorMission, answer: string): TransferReview {
  if (mission.id === 'tickets') return reviewTickets(answer)
  const cue = mentorCoach(mission, answer)
  if (mission.id === 'join' && cue.criterion === JOIN_EXPECTED_RESULT && cue.heading === 'Explain what the check would establish') return {
    status: 'specific', heading: 'You gave a result someone could check', detail: cue.detail, excerpt: cue.excerpt,
  }
  return {
    status: cue.excerpt ? 'needs-detail' : 'try-in-own-words', heading: cue.heading, detail: cue.detail, excerpt: cue.excerpt,
  }
}
