// Real Chromium native-form test through the hosted Worker handler. Every request is
// fulfilled locally; the two HTTPS origins are synthetic and never resolve on network.
// Set PLAYWRIGHT_MODULE and CHROMIUM_EXECUTABLE to local installed files.
import { pathToFileURL } from 'node:url'
import { makeHostedHandler } from '../worker/hosted-staging.ts'

for (const key of ['PLAYWRIGHT_MODULE', 'CHROMIUM_EXECUTABLE']) if (!process.env[key]) throw Error(`Set ${key} to a local test file`)
const { chromium } = await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href)
const code = 'A'.repeat(43), cookieSecret = 'B'.repeat(43), resetToken = 'synthetic-reset-token-abcdef'
const site = 'https://stage.mirror.test', outside = 'https://outside.other.test', requests = [], redirects = []
const assets = { fetch: async request => new Response(new URL(request.url).pathname === '/' ? '<!doctype html><h1>Staging home</h1>' : '<!doctype html><h1>Reset callback reached</h1>', { headers: { 'Content-Type': 'text/html; charset=utf-8' } }) }
const guard = { idFromName: name => name, get: () => ({ fetch: async () => Response.json({ allowed: true }) }) }
const handler = makeHostedHandler({ keys: async () => { throw Error('unused') }, api: async () => Response.json({}) })
const env = {
  MIRROR_HOSTED_STAGING: '1', STAGING_GATE_MODE: 'code', MIRROR_VOICE: 'disabled', DEMO_MODE: '0', STAGING_ORIGIN: site,
  STAGING_DATABASE_URL: 'postgres://synthetic:synthetic@db.invalid/db?sslmode=require',
  NEON_AUTH_BASE_URL: 'https://auth.example.invalid/neondb/auth', NEON_AUTH_JWKS_URL: 'https://auth.example.invalid/neondb/auth/.well-known/jwks.json',
  STAGING_ACCESS_CODE: code, STAGING_COOKIE_SECRET: cookieSecret, GUARD_SECRET: 'synthetic-test-secret-32-characters-long', ASSETS: assets, BETA_GUARD: guard,
}

let browser
try {
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_EXECUTABLE, headless: true, args: ['--no-sandbox', '--ignore-certificate-errors', '--no-proxy-server'] })
  const context = await browser.newContext({ ignoreHTTPSErrors: true, serviceWorkers: 'block' })
  const page = await context.newPage()
  page.setDefaultTimeout(10000)
  await page.route('**/*', async route => {
    const req = route.request(), url = new URL(req.url())
    if (url.origin === outside) {
      return route.fulfill({ status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Referrer-Policy': 'strict-origin-when-cross-origin' }, body: `<!doctype html><a id="email-reset-link" href="${site}/reset-password?token=${resetToken}">Open the password setup link</a>` })
    }
    if (url.origin !== site) return route.abort()
    const headers = new Headers(await req.allHeaders())
    headers.set('CF-Connecting-IP', '192.0.2.44')
    const method = req.method(), postData = await req.postDataBuffer()
    const request = new Request(req.url(), { method, headers, ...(method === 'GET' || method === 'HEAD' ? {} : { body: postData ?? undefined }) })
    const response = await handler.fetch(request, env)
    requests.push({ method, path: url.pathname, search: url.search, origin: headers.get('origin'), referer: headers.get('referer'), hasGateCookie: Boolean(headers.get('cookie')?.includes('mirror_stage_gate=')), status: response.status })
    if (response.status === 303) {
      const responseHeaders = new Headers(response.headers), location = responseHeaders.get('location')
      redirects.push({ path: url.pathname, location, status: response.status })
      responseHeaders.delete('location')
      return route.fulfill({ status: 200, headers: Object.fromEntries(responseHeaders.entries()), body: '<!doctype html><h1>Local redirect intercepted</h1>' })
    }
    return route.fulfill({ status: response.status, headers: Object.fromEntries(response.headers.entries()), body: Buffer.from(await response.arrayBuffer()) })
  })

  await page.goto(`${site}/_staging/unlock`)
  if (await page.locator('form').getAttribute('action') !== '/_staging/unlock') throw Error('generic unlock form did not use the fixed unlock action')
  await page.getByLabel('Access code').fill(code)
  await page.getByRole('button', { name: 'Continue' }).click()
  await page.getByRole('heading', { name: 'Local redirect intercepted' }).waitFor()
  if (redirects.shift()?.location !== '/') throw Error('generic unlock did not issue its fixed root redirect')
  const unlockCookie = (await context.cookies(site)).find(cookie => cookie.name === 'mirror_stage_gate')
  if (!unlockCookie?.httpOnly || !unlockCookie.secure || unlockCookie.sameSite !== 'Strict') throw Error('gate cookie attributes were not preserved')

  await page.goto(`${outside}/email`)
  await page.getByRole('link', { name: 'Open the password setup link' }).click()
  await page.getByRole('heading', { name: 'Private staging' }).waitFor()
  if (await page.locator('form').getAttribute('action')) throw Error('reset unlock form must self-post to its exact callback URL')
  if ((await page.locator('body').textContent())?.includes(resetToken)) throw Error('reset token appeared in unlock HTML')
  const initialGet = requests.findLast(request => request.method === 'GET' && request.path === '/reset-password')
  if (!initialGet || initialGet.hasGateCookie || initialGet.search !== `?token=${resetToken}`) throw Error('external email navigation did not omit the existing Strict cookie')

  await page.getByLabel('Access code').fill('wrong-synthetic-code')
  await page.getByRole('button', { name: 'Continue' }).click()
  await page.getByText('Enter the staging access code to continue.').waitFor()
  const wrongPost = requests.findLast(request => request.method === 'POST' && request.path === '/reset-password')
  if (!wrongPost || wrongPost.status !== 401 || wrongPost.origin !== site || !wrongPost.referer?.startsWith(`${site}/`) || wrongPost.referer.includes('token=')) throw Error('wrong code form retry lost its same-origin native POST headers')

  await page.getByLabel('Access code').fill(code)
  await page.getByRole('button', { name: 'Continue' }).click()
  await page.getByRole('heading', { name: 'Local redirect intercepted' }).waitFor()
  const resetRedirect = redirects.shift()
  if (resetRedirect?.status !== 303 || resetRedirect.location !== `/reset-password?token=${resetToken}`) throw Error('Worker did not issue the exact reset callback redirect')
  const resetPost = requests.findLast(request => request.method === 'POST' && request.path === '/reset-password')
  if (!resetPost || !resetPost.hasGateCookie) throw Error('same-site native form POST did not include the existing Strict cookie')
  if (resetPost.origin !== site) throw Error(`native form Origin mismatch: ${resetPost.origin}`)
  if (!resetPost.referer?.startsWith(`${site}/`) || resetPost.referer.includes('token=')) throw Error('native form Referer was not restricted to same-origin')
  await page.goto(new URL(resetRedirect.location, site).href)
  await page.getByRole('heading', { name: 'Reset callback reached' }).waitFor()
  if (new URL(page.url()).search !== `?token=${resetToken}`) throw Error('reset callback token was not returned after unlock')
  const finalGet = requests.findLast(request => request.method === 'GET' && request.path === '/reset-password')
  if (!finalGet?.hasGateCookie || finalGet.status !== 200) throw Error('reset assets were not served after the unlock redirect')
  console.log('Chromium external-link GET omitted Strict cookie; native reset POST included it and returned to reset assets')
} finally {
  if (browser) await browser.close()
}
