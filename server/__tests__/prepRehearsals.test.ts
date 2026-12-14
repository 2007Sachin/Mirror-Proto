import { describe, expect, it } from 'vitest'
import { as, j, makeApp } from './helpers.js'

const input = {
  id: 'ffda1280-eec5-4c90-b518-4c225cd1d411',
  role: 'Data analyst',
  requirement: 'Explain data findings to senior leaders',
  question: 'Tell me about a time you explained data to a senior leader.',
  firstAnswer: 'I built a dashboard and presented it to stakeholders.',
  secondAnswer: 'I showed the operations lead where ticket volume rose and suggested reallocating shifts.',
  interviewDate: '2028-02-29',
}

type App = ReturnType<typeof makeApp>['app']

const post = (app: App, body: unknown, user = 'ann') =>
  app.request('/api/prep-rehearsals', {
    method: 'POST',
    headers: { ...as(user), 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })

describe('saved prep rehearsals', () => {
  it('requires a user and validates the complete pair before storing it', async () => {
    const { app } = makeApp()
    expect((await app.request('/api/prep-rehearsals')).status).toBe(401)
    expect((await app.request('/api/prep-rehearsals', { method: 'POST' })).status).toBe(401)
    for (const invalid of [
      { id: 'not-a-uuid' },
      { interviewDate: '2027-02-29' },
      { secondAnswer: '   ' },
      { requirement: 'x'.repeat(501) },
      { firstAnswer: input.firstAnswer + '\0' },
      { user_id: 'bob' },
    ]) {
      expect((await post(app, { ...input, ...invalid })).status).toBe(400)
    }
    expect(await j(await app.request('/prep-rehearsals', { headers: as('ann') }))).toEqual({ rehearsals: [] })
  })

  it('accepts an unknown interview date', async () => {
    const { app } = makeApp()
    const response = await post(app, { ...input, interviewDate: null })
    expect(response.status).toBe(201)
    expect((await j(response)).rehearsal.interviewDate).toBeNull()
  })

  it('preserves both takes across retries, rejects changed content, and isolates owners', async () => {
    const { app } = makeApp()
    const replies = await Promise.all([post(app, input), post(app, { ...input, id: input.id.toUpperCase(), role: ' Data analyst ' })])
    expect(replies.map(r => r.status).sort()).toEqual([200, 201])
    const [saved, replayed] = await Promise.all(replies.map(reply => j(reply)))
    expect(saved).toEqual(replayed)
    expect(saved.rehearsal).toMatchObject(input)
    expect((await post(app, { ...input, role: 'Other role' })).status).toBe(409)
    expect(await j(await app.request('/prep-rehearsals', { headers: as('ann') }))).toEqual({ rehearsals: [saved.rehearsal] })
    expect(await j(await app.request('/prep-rehearsals', { headers: as('bob') }))).toEqual({ rehearsals: [] })
    const ownCopy = { ...input, role: 'Bob’s role' }
    expect((await post(app, ownCopy, 'bob')).status).toBe(201)
    expect(await j(await app.request('/prep-rehearsals', { headers: as('bob') }))).toMatchObject({ rehearsals: [ownCopy] })
  })

  it('links only owned rehearsals to owned targets and clears the link when a target is deleted', async () => {
    const { app, repo } = makeApp()
    const mine = await repo.createTarget('ann', { company: 'Acme', role: 'Analyst', jd: 'Synthetic job description for SQL analysis', interviewDate: null })
    const other = await repo.createTarget('bob', { company: 'Other', role: 'Analyst', jd: 'Synthetic job description for SQL analysis', interviewDate: null })
    await post(app, input)
    const link = (user: string, targetId: string | null) => app.request(`/api/prep-rehearsals/${input.id}/target`, { method: 'PATCH', headers: { ...as(user), 'Content-Type': 'application/json' }, body: JSON.stringify({ targetId }) })
    expect((await link('ann', other.id)).status).toBe(404)
    expect((await link('bob', mine.id)).status).toBe(404)
    expect((await link('ann', mine.id)).status).toBe(200)
    expect((await j(await app.request('/api/prep-rehearsals', { headers: as('ann') }))).rehearsals[0].targetId).toBe(mine.id)
    await repo.deleteTarget('ann', mine.id)
    expect((await j(await app.request('/api/prep-rehearsals', { headers: as('ann') }))).rehearsals[0].targetId).toBeNull()
  })

  it('includes saved rehearsals in the account export and clears them on deletion', async () => {
    const { app } = makeApp()
    expect((await post(app, input)).status).toBe(201)
    expect((await post(app, input, 'bob')).status).toBe(201)
    expect(await j(await app.request('/me/export', { headers: as('ann') }))).toMatchObject({ prepRehearsals: [input] })
    const deleted = await app.request('/me/data', {
      method: 'DELETE',
      headers: { ...as('ann'), 'Content-Type': 'application/json' },
      body: JSON.stringify({ confirm: 'DELETE' }),
    })
    expect(deleted.status).toBe(200)
    expect(await j(await app.request('/prep-rehearsals', { headers: as('ann') }))).toEqual({ rehearsals: [] })
    expect(await j(await app.request('/prep-rehearsals', { headers: as('bob') }))).toMatchObject({ rehearsals: [input] })
  })
})
