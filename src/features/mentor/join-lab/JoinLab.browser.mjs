// From repo root: PLAYWRIGHT_MODULE=/installed/playwright-core/index.mjs \
// CHROMIUM_EXECUTABLE=/path/to/chromium node src/features/mentor/join-lab/JoinLab.browser.mjs
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { createServer } from 'vite'
import react from '@vitejs/plugin-react'

const { PLAYWRIGHT_MODULE, CHROMIUM_EXECUTABLE, JOIN_LAB_SCREENSHOT } = process.env
if (!PLAYWRIGHT_MODULE || !CHROMIUM_EXECUTABLE) throw new Error('Set PLAYWRIGHT_MODULE and CHROMIUM_EXECUTABLE to installed files')
const { chromium } = await import(pathToFileURL(PLAYWRIGHT_MODULE).href)
const entry = '/join-lab-browser-fixture.tsx'
const source = `
  import { createRoot } from 'react-dom/client'
  import JoinLab from '/src/features/mentor/join-lab/JoinLab'
  createRoot(document.getElementById('root')!).render(<JoinLab/>)
`
const html = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>SQL Join Lab test</title><style>body{font:16px system-ui;margin:0}*,*::before,*::after{box-sizing:border-box}#root{width:min(calc(100% - 28px),570px);margin:24px auto}</style>
<div id="root"></div><script type="module" src="${entry}"></script></html>`
const vite = await createServer({
  configFile: false, server: { host:'127.0.0.1', port:0 },
  plugins: [
    react(),
    {
      name:'join-lab-test',
      resolveId(id) { if (id === entry) return process.cwd() + entry },
      load(id) { if (id === process.cwd() + entry) return source },
      configureServer(server) {
        server.middlewares.use(async (request, response, next) => {
          if (request.url !== '/') return next()
          response.setHeader('Content-Type','text/html')
          response.end(await server.transformIndexHtml('/', html))
        })
      },
    },
  ],
})
let browser
try {
  await vite.listen()
  const port = vite.httpServer.address().port
  browser = await chromium.launch({ executablePath:CHROMIUM_EXECUTABLE, args:['--no-sandbox','--disable-dev-shm-usage','--no-proxy-server','--disable-background-networking'] })
  for (const width of [320, 390, 1024]) {
    const page = await browser.newPage({ viewport:{width,height:840} })
    const errors = []
    let wasmRequests = 0
    page.on('pageerror', error => errors.push(error.message))
    page.on('request', req => { if (req.url().includes('sql-wasm.wasm')) wasmRequests++ })
    await page.goto('http://127.0.0.1:'+port)
    await page.getByText('Open SQL Join Lab').waitFor()
    assert.equal(wasmRequests,0)
    await page.keyboard.press('Tab')
    assert.match(await page.locator(':focus').textContent(),/Open SQL Join Lab/)
    await page.keyboard.press('Enter')
    await page.getByRole('table').waitFor()
    assert.ok(wasmRequests > 0,'browser should load bundled SQLite WASM')
    assert.match(await page.getByRole('status').textContent(),/Joined rows147Unique orders120/)
    await page.keyboard.press('Tab')
    assert.equal(await page.locator(':focus').getAttribute('id'),await page.getByRole('combobox',{name:'Join type'}).getAttribute('id'))
    await page.getByRole('combobox',{name:'Join type'}).selectOption('left')
    await page.getByRole('checkbox').check()
    assert.match(await page.getByRole('status').textContent(),/Matched attempts146/)
    assert.equal(await page.getByText('No match').count(),1)
    await page.getByRole('combobox',{name:'Check'}).selectOption('repeats')
    await page.getByRole('table',{name:/27 orders have multiple attempts/}).waitFor()
    await page.getByText('See the SQL used').click()
    assert.match(await page.getByText(/COUNT\(DISTINCT o.order_id\)/).textContent(),/LEFT JOIN/)
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),true, `no horizontal overflow at ${width}px`)
    assert.deepEqual(errors,[])
    if (JOIN_LAB_SCREENSHOT && width === 390) await page.screenshot({path:JOIN_LAB_SCREENSHOT,fullPage:true})
    console.log(`${width}px: keyboard disclosure, in-browser WASM query, controls, SQL and no horizontal overflow`)
    await page.close()
  }
} finally {
  await browser?.close()
  await vite.close()
}
