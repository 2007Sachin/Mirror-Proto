import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'
import { describe, expect, it } from 'vitest'
import { atomicRoutes } from '../../experiments/neon-portable/atomic-routes.js'
import { localProductRepository } from '../../experiments/neon-portable/app-repository.js'
import { buildApp } from '../app.js'
import { testAuth } from '../auth/testAuth.js'
import { submitVoiceTurn } from '../voice/interviewBridge.js'
import { j, makeApp, makeEnv, WS } from './helpers.js'

const question = 'You had 120 orders. After joining payment attempts, the report shows 147. What would you check first?'
const answer = 'I would count distinct order IDs before and after the join.'
const create = { role: 'Data Analyst', openingQuestion: question, firstRep: true }
const request = (body: object, key = 'create_first_rep_01') => ({
  method: 'POST',
  headers: { ...WS, 'Content-Type': 'application/json', 'Idempotency-Key': key },
  body: JSON.stringify(body),
})

describe('one-question first practice', () => {
  it('opens on the exact selected question and completes from a typed answer', async () => {
    const { app } = makeApp()
    const response = await app.request('/api/interviews', request(create))
    expect(response.status).toBe(201)
    const session = await j(response)
    expect(session).toMatchObject({ questionCap: 1, currentQuestion: question, questions: [question] })
    const turn = await app.request(`/api/interviews/${session.id}/turns`, request({ questionIndex: 0, answer }, 'typed_first_rep_01'))
    expect(turn.status).toBe(201)
    expect(await j(turn)).toMatchObject({ status: 'completed', nextQuestionIndex: null, nextQuestion: null, turn: { question, answer } })
    const reopened = await j(await app.request(`/api/interviews/${session.id}`, { headers: WS }))
    expect(reopened).toMatchObject({ status: 'completed', currentQuestion: null, questions: [question], turns: [{ answer }] })
  })

  it('rejects first-rep combinations that would start a different flow', async () => {
    const { app } = makeApp()
    for (const override of [
      { openingQuestion: undefined }, { kind: 'screen' }, { warmUp: true }, { questionCount: 5 },
      { questions: Array(5).fill(question) }, { timeCapMinutes: 5 }, { targetId: '00000000-0000-0000-0000-000000000001' },
    ]) {
      const response = await app.request('/api/interviews', request({ ...create, ...override }))
      expect(response.status).toBe(400)
    }
  })

  it('completes from the real voice bridge without calling a follow-up provider', async () => {
    const { app, repo } = makeApp()
    const session = await j(await app.request('/api/interviews', request(create)))
    const result = await submitVoiceTurn(repo, 'dev', session.id, 0, answer, {
      async generateFollowUp() { throw Error('unexpected follow-up') },
      async generateReflection() { throw Error('unexpected reflection') },
    })
    expect(result).toMatchObject({ ok: true, completed: true, nextQuestionIndex: null, nextQuestion: null, turn: { transcriptSource: 'voice', question, answer } })
    const reopened = await j(await app.request(`/api/interviews/${session.id}`, { headers: WS }))
    expect(reopened).toMatchObject({ status: 'completed', questions: [question], turns: [{ answer, transcriptSource: 'voice' }] })
  })

  it('persists and replays exactly one question and one completed turn on the Neon staging SQL', async () => {
    const db = new PGlite()
    try {
      await db.exec(await readFile('neon/staging/001_base.sql', 'utf8'))
      await db.exec(`insert into portable_users(id) values ('00000000-0000-0000-0000-000000000001');
        insert into portable_identities values ('test','dev','00000000-0000-0000-0000-000000000001');`)
      const make = () => buildApp({
        env: makeEnv(), auth: testAuth(), provider: null, atomicInterview: atomicRoutes(db, 'test'),
        repoFor: user => localProductRepository(db, { issuer: 'test', subject: user.id }, user.id),
      })
      const app = make()
      const response = await app.request('/api/interviews', request(create))
      expect(response.status).toBe(201)
      const session = await j(response)
      expect(session).toMatchObject({ questionCap: 1, currentQuestion: question, questions: [question] })
      expect(await j(await app.request('/api/interviews', request(create)))).toEqual(session)
      expect((await app.request('/api/interviews', request({ ...create, firstRep: false }))).status).toBe(409)
      const send = (target: typeof app) => target.request(`/api/interviews/${session.id}/turns`, request({ questionIndex: 0, answer }, 'atomic_first_rep_turn'))
      const turn = await send(app)
      expect(turn.status).toBe(201)
      const result = await j(turn)
      expect(result).toMatchObject({ status: 'completed', nextQuestionIndex: null, nextQuestion: null, turn: { question, answer } })
      const restarted = make()
      expect(await j(await send(restarted))).toEqual(result)
      const reopened = await j(await restarted.request(`/api/interviews/${session.id}`, { headers: WS }))
      expect(reopened).toMatchObject({ status: 'completed', questionCap: 1, questions: [question], turns: [{ answer }] })
    } finally {
      await db.close()
    }
  }, 30000)
})
