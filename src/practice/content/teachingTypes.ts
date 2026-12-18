export interface TeachingLesson {
  goal: string
  strategy: string[]
  example?: { prompt: string; walkthrough: string }
  selfExplain: string
  transfer: { scenario: string; question: string; choices: [string, string, string]; correct: 0 | 1 | 2; reason: string }
}
