import { z } from 'zod'
import { AppError } from '../middleware/errors.js'
import type { PrepRehearsalInput } from '../repo/types.js'
import type { Api } from './deps.js'

const text = (min: number, max: number) => z.string().trim().min(min).max(max).refine(value => !value.includes('\0'), 'Contains an unsupported character')
const input = z.strictObject({
  id: z.uuidv4().transform(id => id.toLowerCase()),
  requirement: text(8, 500),
  question: text(8, 600),
  firstAnswer: text(1, 3000),
  secondAnswer: text(1, 3000),
  interviewDate: z.iso.date().refine(date => date >= '1900-01-01', 'Use an interview date in 1900 or later').nullable(),
  role: text(1, 120),
})

export function registerPrepRehearsalRoutes(api: Api): void {
  api.get('/prep-rehearsals', async c => {
    c.header('Cache-Control', 'no-store')
    return c.json({ rehearsals: await c.get('repo').listPrepRehearsals(c.get('workspace')) })
  })

  api.patch('/prep-rehearsals/:id/target', async c => {
    const id = z.uuid().parse(c.req.param('id'))
    const { targetId } = z.strictObject({ targetId: z.uuid().nullable() }).parse(await c.req.json().catch(() => null))
    const repo = c.get('repo'), workspace = c.get('workspace')
    if (targetId && !await repo.getTarget(workspace, targetId)) throw new AppError(404, 'target_not_found')
    const rehearsal = await repo.linkPrepRehearsal(workspace, id, targetId)
    if (!rehearsal) throw new AppError(404, 'rehearsal_not_found')
    c.header('Cache-Control', 'no-store')
    return c.json({ rehearsal })
  })

  api.post('/prep-rehearsals', async c => {
    const body = input.parse(await c.req.json().catch(() => null))
    const { rehearsal, created } = await c.get('repo').createPrepRehearsal(c.get('workspace'), body)
    if (!created && Object.entries(body).some(([key, value]) => rehearsal[key as keyof PrepRehearsalInput] !== value)) {
      throw new AppError(409, 'rehearsal_id_conflict')
    }
    c.header('Cache-Control', 'no-store')
    return c.json({ rehearsal }, created ? 201 : 200)
  })
}
