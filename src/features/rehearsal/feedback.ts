import { analyseAnswer, DID } from '../../lib/analyse'

const query = /\b(?:join(?:ed|s)?|window function|row_number|partition by|group(?:ed)? by|grouping|sum(?:med)?|count distinct|cte|subquery|aggregat\w*|filter(?:ed|ing)?|cohort\w*)\b/i
const check = /\b(?:cross[- ]?check\w*|reconcil\w*|spot[- ]?check\w*|checked (?:the )?(?:row counts?|totals?|sample|duplicates?|missing values)|compared (?:the )?(?:totals?|counts?)|verified (?:against|that)|validated (?:against|by|with)|matched (?:the )?(?:row counts?|totals?))\b/i
const quantity = /\b\d+(?:\.\d+)?\s*(?:%|percentage points?\b|(?:minutes?|hours?|days?|weeks?|seconds?|users?|customers?|rows?|records?)\b)|[$\u00a3\u20ac\u20b9]\s*\d/i
const measurement = /(?:\b\d+(?:\.\d+)?\s*%|\b(?:conversion rate|completion rate|error rate|revenue per|average order value|time to complete|baseline|denominator|percentage points?|before and after)\b)/i
const consequence = /\b(?:decided to|agreed to|chose to|prioriti[sz]ed|recommend(?:ed|ation)|(?:the team|they|we) (?:changed|launched|paused|approved|rejected))\b/i
const personalAction = /\bI\s+(?:query|queried|checked|compared|measured|analysed|analyzed|presented|identified|recommended|calculated|investigated)\b/i
const outcome = /\b(?:result(?:ed)? in|led to|(?:conversion|completion|retention|revenue|errors?|counts?|time) (?:rose|fell|improved|increased|decreased|dropped)|(?:more|fewer) (?:people|users|customers) (?:finished|completed|converted))\b/i

const nextSteps = {
  query: { signal: query, heading: 'Explain one query choice', detail: 'Name one join, grouping, filter, or window function you used and explain why it fit the question you were answering.' },
  check: { signal: check, heading: 'Show how you checked the result', detail: 'Name one check you actually ran, such as reconciling a total to the source or checking row counts after a join. Say what that check showed.' },
  measurement: { signal: measurement, heading: 'Name the measure you used', detail: 'Say which metric you used and what you compared it with. If you have both, name the time window and baseline.' },
  consequence: { signal: consequence, heading: 'Connect your work to a decision', detail: 'State the recommendation you made and who used it. If there was no decision yet, say what action you proposed.' },
  ownership: { signal: personalAction, heading: 'Make your contribution clear', detail: 'Replace one broad team statement with the specific action or decision you personally owned.' },
  outcome: { signal: outcome, heading: 'Close with what happened', detail: 'Add the observed outcome. If you did not measure it, say what you could verify and what you would measure next.' },
}

const topics = [
  { signal: /\b(?:sql|joins?|query|queries|window functions?|group by|common table expressions?)\b/i, question: 'Walk me through how you designed the query and checked that it answered the right question.', steps: [nextSteps.query, nextSteps.check] },
  { signal: /\b(?:data quality|duplicates?|missing|nulls?|clean(?:ing)?|validation|reconciliation|inconsistent|anomal(?:y|ies))\b/i, question: 'What problem did you find in the data, and what check showed that your result was reliable?', steps: [nextSteps.check, nextSteps.outcome] },
  { signal: /\b(?:metrics?|kpis?|conversion|funnel|retention|experiment|a\/b|impact|dashboards?)\b/i, question: 'What did you measure, and how did you decide whether the change mattered?', steps: [nextSteps.measurement, nextSteps.outcome] },
  { signal: /\b(?:stakeholders?|non-technical|leaders?|leadership|present\w*|communicat\w*|recommend\w*)\b/i, question: 'How did you explain what you found, and what recommendation did you make?', steps: [nextSteps.consequence, nextSteps.outcome] },
]

const negation = /\b(?:never|not|without|didn['\u2019]t|couldn['\u2019]t|haven['\u2019]t)(?:\s+[^.!?,;\s]+){0,3}\s+$/i

function hasDetail(signal: RegExp, text: string): boolean {
  const matches = text.matchAll(new RegExp(signal.source, signal.flags + 'g'))
  for (const match of matches) {
    if (!negation.test(text.slice(Math.max(0, match.index - 80), match.index))) return true
  }
  return false
}

const compact = (value: string) => value.trim().replace(/\s+/g, ' ')

export function makeQuestion(requirement: string): string {
  const focus = compact(requirement).slice(0, 400)
  if (!focus) return 'Tell me about a time you used data to help someone make a decision. What did you do?'
  const followUp = topics.find(topic => topic.signal.test(focus))?.question ?? 'What did you do, and what changed as a result?'
  return `Tell me about a time your work addressed this requirement: "${focus}" ${followUp}`
}

export function feedbackFor(requirement: string, answer: string): { heading: string; detail: string; excerpt: string | null } {
  if (/\b(?:i (?:do not|don't|dont) know|not sure|no idea|never done|no experience)\b/i.test(answer)) {
    return { heading: 'Start with what you know', detail: 'Have you encountered a similar problem in a project or course? Begin with what you were trying to find out, or describe how you would approach it.', excerpt: null }
  }
  const topic = topics.find(item => item.signal.test(requirement))
  const { sentences } = analyseAnswer(answer)
  const excerpt = sentences.find(sentence => topic?.signal.test(sentence.text))?.text
    ?? sentences.find(sentence => DID.test(sentence.text) || personalAction.test(sentence.text))?.text
    ?? sentences[0]?.text
    ?? null

  // shortcut: use text cues for coaching, upgrade when the feedback needs to assess the validity of the underlying work.
  const step = topic?.steps.find(item => !hasDetail(item.signal, answer))
    ?? (!DID.test(answer) && !personalAction.test(answer) ? nextSteps.ownership : null)
    ?? (!hasDetail(outcome, answer) ? nextSteps.outcome : null)

  return step
    ? { heading: step.heading, detail: step.detail, excerpt }
    : { heading: 'Make the reasoning explicit', detail: 'Add one sentence linking your action to the outcome. Explain why this approach made sense for this job requirement.', excerpt }
}

export function compareAnswers(first: string, second: string): string {
  if (compact(first).toLowerCase() === compact(second).toLowerCase()) {
    return 'The two takes use the same wording. Try adding the one detail suggested in the feedback.'
  }

  const signals = [
    [check, 'a verification detail'],
    [quantity, 'a specific quantity'],
    [measurement, 'a measurement detail'],
    [consequence, 'a recommendation or decision'],
    [query, 'a method detail'],
    [outcome, 'an outcome'],
    [personalAction, 'a personal action'],
  ] as const

  const { sentences } = analyseAnswer(second)
  for (const [signal, label] of signals) {
    if (hasDetail(signal, first)) continue
    const added = sentences.find(sentence => hasDetail(signal, sentence.text))
    if (added) return `The second take adds ${label}: "${added.text}"`
  }
  return 'Look at both takes and check whether the second includes the detail suggested in the feedback.'
}
