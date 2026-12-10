#!/usr/bin/env node
// Screenshot of the card's demo world in headless Chromium at the viewport of --aspect (default 16:10: 1280 x 800, DPR 1.5).
//
//   node tools/shot.mjs <out.png> [--view now|rooms|media|weather|energy|house] [--phase morning|day|evening|night] [--click "<css>"] [--eval "<js body, `card` is the element>"] [--fixture tests/fixtures/x.js] [--bundle [path]] [--demo]
//        [--aspect 16:10|16:9|4:3] [--size 1280x800] [--at 2026-11-23T12:30]
//        [--house family|scripts (with --strategy-view only)] [--cameras (with --strategy-view)] [--screen auto|ha|wall|tv|eink] [--palette auto|grafit|ha|phases|eink] [--language auto|de|en] [--dark] [--host panel|wall|ha]   (the last six only with --demo)
//
// --demo renders a synthetic household (--house, default family) on a temporary local HTTP server (127.0.0.1): no token, no
// Home Assistant. --host: panel (the card fills the page, default), wall (the overlay of a wall tablet), ha (inside the
// sections shell of tests/harness). Without --demo the page is HA_URL (env, with HA_TOKEN) and the card must sit on its default view.
// The page loads dist/grafit-card.js (python3 tools/build-card.py); --bundle swaps in another build.
// A --demo shot is also recorded in out/render-manifest.json (path, sha256, command, demo); a shot without --demo writes nothing there.
// Prints console errors of the page. The server and the browser are always closed in `finally`.
import { readFileSync } from 'node:fs'
import { ROOT, loadChromium, serve, findCard, routeBundle, recordRender, VIEWPORT } from './demo-lib.mjs'
import { HOUSES } from './lib/gallery-run.mjs'

const chromium = await loadChromium()

const args = process.argv.slice(2)
const out = args[0]
const opt = k => { const i = args.indexOf(`--${k}`); return i > 0 ? args[i + 1] : null }
if (!out) { console.error('usage: shot.mjs <out.png> [--view v] [--phase p] [--click css] [--eval js-body-returning-value] [--fixture file] [--bundle [path]] [--demo] [--aspect key] [--size WxH] [--house id] [--screen s] [--palette p] [--language l] [--dark] [--host h]  (without --demo: HA_URL and HA_TOKEN env)'); process.exit(2) }
const demo = args.includes('--demo')
const aspect = opt('aspect') || '16:10'
if (!VIEWPORT[aspect]) { console.error(`unknown aspect ${aspect}`); process.exit(2) }
const sz = opt('size') ? (opt('size').match(/^(\d+)x(\d+)$/) || []).slice(1).map(Number) : null
if (sz && sz.length !== 2) { console.error('--size must look like 1280x800'); process.exit(2) }
const viewport = sz ? { width: sz[0], height: sz[1] } : VIEWPORT[aspect]
const house = opt('house') || 'family', host = opt('host') || 'panel', dark = args.includes('--dark')
// 'scripts' is a demo household outside the gallery: only the strategy view shot takes it (the camera demo)
const allowed = opt('strategy-view') ? [...HOUSES, 'scripts'] : HOUSES
if (!allowed.includes(house)) { console.error(`unknown household ${house} (known: ${allowed.join(', ')})`); process.exit(2) }
if (!['panel', 'wall', 'ha'].includes(host)) { console.error(`unknown host ${host}`); process.exit(2) }
const cfg = { type: 'custom:grafit-card', demo: house, ...(opt('view') ? { view: opt('view') } : {}), ...(opt('screen') ? { screen: opt('screen') } : {}), ...(opt('palette') ? { palette: opt('palette') } : {}),
  ...(opt('language') ? { language: opt('language') } : {}), ...(host === 'ha' ? {} : { display: host }) }
const URL_BASE = process.env.HA_URL, TOKEN = process.env.HA_TOKEN
if (!demo && !(URL_BASE && TOKEN)) { console.error('set HA_URL and HA_TOKEN, or use --demo'); process.exit(2) }

// --strategy-view <id> (home, rooms, lights, ...): the cards of a view of the Grafit dashboard strategy, laid out in the
// sections host of tests/lib/ha-sections.mjs (how Home Assistant places them), on the demo household. --size is the window.
if (opt('strategy-view')) {
  if (!demo) { console.error('--strategy-view needs --demo'); process.exit(2) }
  const { openHa, mountView } = await import('../tests/lib/ha-sections.mjs')
  let b = null
  try {
    b = await chromium.launch({ headless: true })
    const page = await openHa(b, { w: viewport.width, h: viewport.height, sidebar: 'none', bundle: opt('bundle') || new URL('../dist/grafit-card.js', import.meta.url).pathname })
    if (opt('at')) await page.clock.setFixedTime(new Date(opt('at')))
    // a household of the gallery is switched on by the page switch; one outside it ('scripts') is handed over as the hass itself
    const gallery = HOUSES.includes(house)
    if (gallery) await page.evaluate(house => { const q = new URLSearchParams(location.search); q.set('grafit-demo', house); history.replaceState(null, '', `${location.pathname}?${q}`) }, house)
    if (dark) await page.evaluate(() => { document.body.style.background = '#111' })
    await page.evaluate(() => { window.__hass = { states: {}, themes: { darkMode: false }, locale: { language: 'de' }, language: 'de', user: { is_admin: true, name: 'T' }, callService() {}, callApi: async () => [], callWS: async () => ({}), connection: { subscribeMessage: async () => () => {} } } })
    if (!gallery) await page.evaluate(({ house, dark }) => { window.__hass = { ...demoWorld(house, {}).hass, themes: { darkMode: dark } } }, { house, dark })
    else if (dark) await page.evaluate(() => { window.__hass.themes.darkMode = true })
    const options = { ...(gallery ? { demo: house } : {}), ...(args.includes('--cameras') ? { cameras: true } : {}), ...(opt('language') ? { language: opt('language') } : {}), ...(opt('screen') ? { screen: opt('screen') } : {}) }
    const view = await page.evaluate(async ({ id, options }) => JSON.parse(JSON.stringify(await GrafitViewStrategy.generate({ view: id, options }, window.__hass))), { id: opt('strategy-view'), options })
    await page.evaluate(() => { window.__ha.gridConfig = true })   // a card's grid_options (full width) count, as in Home Assistant
    await mountView(page, view, 3000)
    await page.screenshot({ path: out })
    recordRender(out, `node tools/shot.mjs ${args.join(' ')}`)
    console.log(out)
    if (page.__errors.length) console.log('page errors:\n' + [...new Set(page.__errors)].join('\n'))
  } finally { if (b) await b.close() }
  process.exit(0)
}

let server = null
let browser = null
try {
  if (demo) server = await serve()
  browser = await chromium.launch({ headless: true })
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1.5, timezoneId: 'Europe/Berlin' })
  if (!demo) {
    await ctx.addInitScript(([t, u]) => {
      localStorage.setItem('hassTokens', JSON.stringify({ access_token: t, token_type: 'Bearer', expires_in: 1e9, hassUrl: u,
        clientId: `${u}/`, expires: Date.now() + 1e12, refresh_token: '' }))
    }, [TOKEN.trim(), URL_BASE])
  }
  const page = await ctx.newPage()
  // --at <local ISO time>: freeze the page clock so a README shot shows a time that fits its phase
  const at = opt('at')
  if (at) {
    const t = new Date(at)
    if (isNaN(t)) { console.error(`bad --at ${at}`); process.exit(2) }
    await page.clock.setFixedTime(t)
  }
  if (args.includes('--bundle')) {
    const b = opt('bundle'), file = b && !b.startsWith('--') ? b : new URL('../dist/grafit-card.js', import.meta.url).pathname
    await routeBundle(page, file)
  }
  const errors = []
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
  page.on('pageerror', e => errors.push(String(e.stack || e).split('\n').slice(0, 4).join(' | ')))
  const base = demo ? `http://127.0.0.1:${server.address().port}` : null
  if (demo) {
    // a blank page (or the HA-like shell) that the card of the chosen household is put on; the server only serves the bundle
    const html = host === 'ha' ? readFileSync(`${ROOT}tests/harness/ha-shell.html`, 'utf8').replace('<span class="title">Home</span>', `<span class="title">${opt('language') === 'de' ? 'Zuhause' : 'Home'}</span>`) : '<!doctype html><meta charset="utf-8"><style>html,body{margin:0;background:#fff}</style>'
    await page.route(`${base}/page.html*`, r => r.fulfill({ body: html, contentType: 'text/html; charset=utf-8' }))
  }
  await page.goto(!demo ? URL_BASE : `${base}/page.html${host === 'ha' ? `?mode=sections&cols=1&sidebar=none&theme=${dark ? 'dark' : 'light'}` : ''}`, { waitUntil: 'networkidle' })
  if (demo) {
    // the card of the chosen household, placed the way its host places it (as tools/lib/gallery-run.mjs does); the page then carries the ready marker
    await page.evaluate(async ({ cfg, dark, ha }) => {
      await import('/grafit-card.js')
      const boom = name => () => { throw new Error(`demo must never call hass.${name}`) }
      const card = document.createElement('grafit-card')
      card.setConfig(cfg)
      if (ha) window.GrafitShell.place(card); else document.body.appendChild(card)
      card.hass = { states: {}, themes: { darkMode: dark }, callService: boom('callService'), callApi: boom('callApi'), callWS: boom('callWS'), connection: { subscribeMessage: boom('connection.subscribeMessage') } }
      if (dark && card._demo) { card._demo.api = { ...card._demo.api, themes: { darkMode: true } }; card._hass = card._demo.snapshot(); card.invalidate() }
      for (let i = 0; i < 200 && !card._rendered; i++) await new Promise(r => setTimeout(r, 50))
      if (!card._rendered) throw new Error('the card did not render')
      window.__card = card
      document.documentElement.dataset.grafitDemoReady = ''
    }, { cfg, dark, ha: host === 'ha' })
  }
  if (demo) await page.waitForFunction(() => 'grafitDemoReady' in document.documentElement.dataset, null, { timeout: 30000 })
  else {
    await page.waitForFunction(src => !!(0, eval)(`(${src})`)(document), findCard.toString(), { timeout: 30000 })
    await page.evaluate(src => { window.__card = (0, eval)(`(${src})`)(document) }, findCard.toString())
  }
  const view = opt('view'), phase = opt('phase'), click = opt('click')
  await page.evaluate(([view, phase]) => {
    const c = window.__card
    if (phase) c.phase = () => phase
    if (view && !c._cfg.demo) c.view = view   // in demo the view is in the card config
    c.invalidate()
  }, [view, phase])
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(2500)
  if (click) {
    await page.evaluate(sel => window.__card.root.querySelector(sel)?.click(), click)
    await page.waitForTimeout(800)
  }
  // --fixture <file.js>: a JS body run in the page with `card` bound, to fake states and events for a layout check
  const fx = opt('fixture')
  if (fx) {
    await page.evaluate(src => (0, eval)(`(async () => { const card = window.__card; ${src}; card._html = {}; card.render() })()`), readFileSync(fx, 'utf8'))
    await page.waitForTimeout(800)
  }
  const ev = opt('eval')
  if (ev) console.log('eval:', JSON.stringify(await page.evaluate(src => (0, eval)(src), `(async () => { const card = window.__card; ${ev} })()`)))
  await page.screenshot({ path: out })
  if (demo) recordRender(out, `node tools/shot.mjs ${args.join(' ')}`)
  console.log(out)
  if (errors.length) console.log('console errors:\n' + [...new Set(errors)].join('\n'))
} finally {
  if (browser) await browser.close()
  if (server) await new Promise(done => server.close(done))
}
