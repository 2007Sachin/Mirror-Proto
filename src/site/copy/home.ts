export const HOME = {
  title: ['Practise interviews for', 'data and analytics', 'roles'],
  description: 'Have a data analyst interview coming up? Bring one line from the job description. Practise a question, get one concrete tip, and try your answer again.',
  steps: [
    { title: 'Bring one job requirement', detail: 'Paste a line from the job description to get a question for that role.' },
    { title: 'Answer and try again', detail: 'Type an answer, get one specific suggestion, then give it a second take.' },
    { title: 'Prepare for interview day', detail: 'Save both takes to your interview date and come back to practise another requirement.' },
  ],
  feedback: 'Review how clearly you structured your answer, what details you gave, what you did, and what changed as a result.',
  tools: [
    { title: 'Targeted prep', detail: 'Use the job description and your experience to decide which rounds to practise.' },
    { title: 'SQL and Python', detail: 'Work through hands-on exercises for technical interviews.' },
    { title: 'Story bank', detail: 'Save examples from your work so you can find them when a question calls for one.' },
  ],
}

export const ROOM = {
  label: 'Sample transcript for a data analyst interview',
  script: [
    { who: 'mirror', text: 'Tell me about a time your work with data changed a decision.' },
    { who: 'you', text: 'I compared sign-ups by device and found that mobile users were leaving at the address form. I suggested moving the optional fields to a later step.' },
    { who: 'mirror', text: 'How did you check whether moving the fields made a difference?' },
    { who: 'you', text: 'I checked our sign-up data after the change. More people finished sign-up after that.' },
  ] as { who: 'mirror' | 'you'; text: string }[],
}

/** A sample evaluation of the answers in ROOM; quotes are exact pieces of those answers, as the real check requires. */
export const SAMPLE_EVALUATION = [
  { competency: 'structure', level: 'clear', quote: 'I compared sign-ups by device and found that mobile users were leaving at the address form', observation: 'The situation and your action are clear.', fix: 'Close with one line on the outcome for users.' },
  { competency: 'specificity', level: 'strong', quote: 'mobile users were leaving at the address form', observation: 'You named the exact step where users dropped off.', fix: 'Bring the same precision to your other answers.' },
  { competency: 'ownership', level: 'starting', quote: 'I suggested moving the optional fields to a later step', observation: 'You name your suggestion. It is unclear whether you also helped put it into practice.', fix: 'Say what you did after making the suggestion.' },
  { competency: 'result', level: 'clear', quote: 'More people finished sign-up after that.', observation: 'There is an outcome, but not how it was measured.', fix: 'Name the measure you used to confirm the change.' },
] as { competency: string; level: 'starting' | 'clear' | 'strong'; quote: string; observation: string; fix: string }[]
