import { describe, expect, it } from 'vitest'
import { makeApp } from './helpers.js'

const body = { requirement: 'Explain SQL findings to stakeholders.', question: 'Tell me how you explained your findings.', answer: "I don't know" }
const send = (app: ReturnType<typeof makeApp>['app'], input: unknown) => app.request('/api/rehearsal-feedback', {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input),
})

describe('public rehearsal feedback', () => {
  it('returns a validated response for a short uncertain answer', async () => {
    const { app } = makeApp({ provider: {
      generateReflection: async () => { throw new Error('unused') },
      generateAnswerFeedback: async () => ({ kind: 'uncertain', heading: 'Start small', detail: 'Describe a related project or course.', excerpt: null }),
    } })
    const res = await send(app, body)
    expect(res.status).toBe(200)
    expect(((await res.json()) as { kind: string }).kind).toBe('uncertain')
  })
  it('rejects invented quotations and reports an unavailable provider', async () => {
    const { app } = makeApp({ provider: {
      generateReflection: async () => { throw new Error('unused') },
      generateAnswerFeedback: async () => ({ kind: 'relevant', heading: 'Next step', detail: 'Add a detail about the situation.', excerpt: 'invented' }),
    } })
    expect((await send(app, body)).status).toBe(503)
    expect((await send(makeApp({ provider: null }).app, body)).status).toBe(503)
    expect((await send(app, { ...body, answer: '' })).status).toBe(400)
  })
})
