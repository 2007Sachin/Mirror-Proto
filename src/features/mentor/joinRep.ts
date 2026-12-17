// A deliberately narrow reviewer for the 120-order exercise. These text cues do not
// execute a query, prove causation, or grade an answer that uses different wording.
import type { MentorCue } from './mentor'

export const JOIN_EXPECTED_RESULT = 'join_expected_result'

const idPhrase = /\b(?:(?:distinct|unique)\s*(?:\(\s*)?(?:order(?:[ _-]+id(?:s)?)?|ids?)\b)|\bcount\s*\(\s*distinct\s+(?:\w+\.)?order_id\b/i
const orderMatch = /\b(?:120\s+(?:(?:distinct|unique)\s+(?:orders?|(?:order[ _-]+)?ids?)|different\s+orders?)|(?:distinct|unique)\s*(?:\(\s*)?(?:order(?:[ _-]+ids?)?|ids?)(?:\s+count)?\s*\)?\s*(?:(?:should|would|must|will|to)\s+)?(?:(?:be|show|return|stay(?: at)?|remain(?: at)?|is|are|equals?|comes? (?:back|out) (?:at|to))\s*|[:=]\s*)?120)\b/i
const rowMatch = /\b(?:147\s+(?:(?:joined|total|output|result(?:ing)?)\s+)?rows?|(?:joined (?:row count|rows?)|(?:total |overall )?(?:rows?|row count)|count\s*\(\s*\*\s*\))\s*(?:(?:should|would|must|will)\s+)?(?:(?:be|show|return|stay(?: at)?|remain(?: at)?|is|are|equals?)\s*|[:=]\s*)?147)\b/i
const perOrder = /\b(?:per\s+order(?:[ _-]+id)?|(?:for|by|group(?:ed|ing)?\s+by)\s+(?:each\s+)?order[ _-]+ids?|for\s+the\s+same\s+order)\b/i
const duplicates = /\b(?:more\s+than\s+one|at\s+least\s+two|multiple|several|2\s+or\s+more|(?:counts?|rows?|attempts?)\s*(?:above|greater\s+than|>)\s*1|repeated|duplicate(?:d|s)?|twice)\b/i
const childRow = /\b(?:payments?|attempts?|rows?|records?)\b/i
const instruction = /\b(?:check|compare|count|inspect|look|sample|trace|group|verify|validate|measure|find|search|test|confirm|see)\b/i
const expectation = /\b(?:expect(?:ed)?|should|would\s+(?:be|see|find|show|mean|return)|if\s+(?:i|we|the|there)|tells?\s+(?:me|us)|confirms?|supports?|evidence|means?)\b/i
const negation = /\b(?:not|never|no|without|cannot|can't|won't|wouldn't|shouldn't|isn't|aren't)\b/i

function bounded(answer: string): string {
  return answer.slice(0, 3000).replace(/[’‘]/g, "'")
    .replace(/\b(?:(?:one|a) hundred(?: and)?[ -]+twenty|one twenty)\b/gi, '120')
    .replace(/\b(?:(?:one|a) hundred(?: and)?[ -]+forty[ -]+seven|one forty[ -]+seven)\b/gi, '147')
}
function exactQuotes(answer: string): string[] {
  // Keep originals for quotes. Periods in identifiers such as "o.order_id" are not breaks.
  return answer.slice(0, 3000).split(/[!?;\n]+|\.(?=\s|$)/).map(line => line.trim()).filter(Boolean)
}
function quoted(source: string): string {
  return source.length > 150 ? source.slice(0, 147) + '…' : source
}
function positive(clause: string, signal: RegExp): boolean {
  const match = signal.exec(clause)
  if (!match) return false
  const before = clause.slice(0, match.index).split(/\b(?:but|rather|instead)\b|[,;]/i).at(-1) ?? ''
  return !negation.test(before.split(/\s+/).slice(-7).join(' ')) && !negation.test(match[0])
}

function expectedResult(answer: string): 'counts' | 'matches' | null {
  const clauses = exactQuotes(bounded(answer))
  // A correction like "not 120 unique orders" is not confirming evidence. The numbers can
  // occur in adjacent statements, since interviews naturally answer in short sentences.
  for (const [i, clause] of clauses.entries()) {
    const next = clauses[i + 1]
    if (
      (positive(clause, orderMatch) || (next != null && positive(next, orderMatch))) &&
      (positive(clause, rowMatch) || (next != null && positive(next, rowMatch)))
    ) return 'counts'

    // Also accept a concrete drill-down: group by order ID, then identify IDs with
    // more than one match. Merely saying "it's a one-to-many join" is not a test.
    const window = next == null ? clause : clause + '; ' + next
    if (positive(window, perOrder) && positive(window, duplicates) && childRow.test(window) &&
        instruction.test(window) && (expectation.test(window) || /\b(?:only|where|with|having)\b/i.test(window))) return 'matches'
  }
  return null
}

export function coachJoinRep(answer: string): MentorCue {
  const clauses = exactQuotes(answer)
  const counted = clauses.find(line => positive(line, idPhrase))
  const relevant = counted ?? clauses.find(line =>
    (instruction.test(line) && /\b(?:join|rows?|orders?|ids?|payments?|attempts?)\b/i.test(line)) ||
    (duplicates.test(line) && childRow.test(line)))
  const ready = expectedResult(answer)
  return {
    heading: ready ? 'Explain what the check would establish' : 'Say what result would confirm it',
    detail: ready
      ? 'Your answer names a confirming result. Explain to Finance why more joined rows need not mean more orders.'
      : (counted ? 'You named a count of distinct orders. ' : relevant ? 'You started to explain or check the extra rows. ' : 'Start by counting rows and unique order IDs after the join. ') +
        'What should both counts show if one order is appearing more than once? Or describe what you would expect to find for an order with several payment attempts.',
    excerpt: relevant ? quoted(relevant) : null,
    criterion: JOIN_EXPECTED_RESULT,
  }
}

export function compareJoinReps(first: string, second: string): {detail: string; matched: boolean} {
  const baseline = expectedResult(first)
  const retake = expectedResult(second)
  if (retake && !baseline) return {
    detail: 'Your second take adds a result Finance could check: ' +
      (retake === 'counts' ? '120 unique orders across 147 joined rows.' : 'more than one joined row for the same order.') +
      ' That is a prediction they can test, not a finding from the data.',
    matched: true,
  }
  if (retake && baseline) return {
    detail: 'Both takes give a result Finance could check. The second doesn’t add that result for the first time. Compare which explanation is easier to follow.',
    matched: false,
  }
  return {
    detail: baseline
      ? 'Your first take named a result to check. Keep it in the second: what would the two counts show, or what would repeat for one order?'
      : 'The second take still needs an observable result. What should the unique-order count be alongside 147 joined rows, or what would you find when inspecting a repeated order ID?',
    matched: false,
  }
}
