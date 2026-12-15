// Local-only harness; never use as a deployed entry point.
export { BetaGuard } from '../guard.js'
export default { async fetch(request: Request, env: { BETA_GUARD: { idFromName(name: string): unknown; get(id: unknown): { fetch(r: Request): Promise<Response> } } }) {
  if (new URL(request.url).hostname !== '127.0.0.1') return new Response('local only', { status: 403 })
  return env.BETA_GUARD.get(env.BETA_GUARD.idFromName('synthetic-qa-only')).fetch(request)
} }
