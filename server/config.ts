import { config as loadDotenv } from 'dotenv'
import { parseEnv } from './env-core.js'
export { parseEnv, isSupabaseConfigured, isNimConfigured, isSarvamConfigured } from './env-core.js'
export type { Env } from './env-core.js'

// The Node bootstrap is the only place that loads .env or process.env.
loadDotenv()
export const env = parseEnv(process.env)
