// Shared by tools/shot.mjs, tools/gallery.mjs and tests/layout.mjs: the local demo server, the headless Chromium, the
// lookup of the card element, and the switch from one card state (tools/states.mjs) to the next.
// Everything here talks to 127.0.0.1 only: no token, no Home Assistant. Needs dist/grafit-card.js (python3 tools/build-card.py).
import { createHash } from 'node:crypto'
import { readFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { dirname, extname, relative, resolve } from 'node:path'

export const ROOT = new URL('..', import.meta.url).pathname
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript' }

export async function loadChromium() {
  const local = `${ROOT}node_modules/playwright-core/index.mjs`
  const PW = process.env.PLAYWRIGHT_CORE || (existsSync(local) ? local : null)
  if (!PW) throw new Error(`playwright-core not found: set PLAYWRIGHT_CORE to its index.mjs, or run npm install (looked for ${local})`)
  return (await import(PW)).chromium
}

// /grafit-card.js is the built bundle (dist/), /demo.html the headless page (tools/), nothing else is served
const FILES = { '/grafit-card.js': `${ROOT}dist/grafit-card.js`, '/demo.html': `${ROOT}tools/demo.html` }
export const serve = () => new Promise(done => {
  const srv = createServer((req, res) => {
    const file = FILES[decodeURIComponent(new URL(req.url, 'http://x').pathname)]
    if (!file || !existsSync(file)) { res.writeHead(404).end(); return }
    res.writeHead(200, { 'content-type': MIME[extname(file)] || 'application/octet-stream' }).end(readFileSync(file))
  })
  srv.listen(0, '127.0.0.1', () => done(srv))
})

// runs in the page (shot.mjs evals its source): the card sits in a shadow root of HA's own tree
export function findCard(root) {
  for (const el of root.querySelectorAll('*')) {
    if (el.tagName === 'GRAFIT-CARD') return el
    if (el.shadowRoot) { const f = findCard(el.shadowRoot); if (f) return f }
  }
  return null
}

// another built bundle instead of dist/grafit-card.js, for a comparison between two builds
export const routeBundle = (page, file) =>
  page.route('**/grafit-card.js*', r => r.fulfill({ body: readFileSync(file), contentType: 'application/javascript' }))

// One demo page, with the demo world paused: it ticks every second and would overwrite a faked state (its own
// timers and forecasts). A state that needs the world calls it by hand.
// The overlay picks its canvas from the window (auto), so the viewport of an aspect is its canvas size.
export const VIEWPORT = { '16:10': { width: 1280, height: 800 }, '16:9': { width: 1424, height: 800 }, '4:3': { width: 1280, height: 960 } }
export async function openDemo(browser, port, { bundle = null, aspect = '16:10' } = {}) {
  if (!VIEWPORT[aspect]) throw new Error(`unknown aspect ${aspect}`)
  const ctx = await browser.newContext({ viewport: VIEWPORT[aspect], deviceScaleFactor: 1.5 })
  const page = await ctx.newPage()
  if (bundle) await routeBundle(page, bundle)
  const errors = []
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
  page.on('pageerror', e => errors.push(String(e.stack || e).split('\n').slice(0, 4).join(' | ')))
  await page.goto(`http://127.0.0.1:${port}/demo.html?grafit-demo`, { waitUntil: 'networkidle' })
  await page.waitForFunction(() => 'grafitDemoReady' in document.documentElement.dataset, null, { timeout: 30000 })
  await page.evaluate(`(async () => {
    const card = (${findCard.toString()})(document)
    window.__card = card
    await new Promise(r => setTimeout(r, 1200)) // calendars and the forecast arrive through the world's async paths
    card._demo.stop()
    window.__orig = { cal: card.cal, calAt: card.calAt, fc: card.fc }
  })()`)
  return { page, errors }
}

// Puts the card into one state of tools/states.mjs: back to the demo world as loaded, then phase, view and setup.
// Returns when every finite animation has settled, so the picture and the measurement see the end state.
// The page must come from openDemo with the state's aspect (the viewport decides the canvas); a state whose aspect the
// card does not show is an error, not a silent 16:10 picture.
export async function applyState(page, s) {
  await page.evaluate(async ({ view, phase, setup, patch, aspect }) => {
    const card = window.__card, o = window.__orig, sleep = ms => new Promise(r => setTimeout(r, ms))
    // reset: overlays, faked methods and data, every node of the last state
    for (const k of ['st', 'sv', 'phase']) delete card[k]
    Object.assign(card, { _overlay: null, _toast: null, _nightAwake: false, _pending: null, _wtFocus: null, _wait: {},
      cal: o.cal, calAt: o.calAt, fc: o.fc, _demoPatch: undefined, _lastTouch: Date.now() })
    card._demoPatch = patch // a partial config over the demo household, undefined for the plain one
    if (card.canvasSize() !== card.canvas) card.remount()
    if (card.canvas.key !== aspect) throw new Error(`the page shows ${card.canvas.key}, the state wants ${aspect}`)
    card._demo.refresh(new Date())
    card._hass = card._demo.snapshot()
    card.screenEl.innerHTML = ''
    card._shellKey = null
    card._html = {}
    // the state
    card.phase = () => phase
    card._ph = phase // no colour fade from the last state's phase
    card.view = view === 'nacht' ? 'jetzt' : view // the night view is Jetzt in the night phase while the screen rests
    const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor
    await new AsyncFunction('card', setup)(card)
    card._html = {}
    card.render()
    // settle: the springs and staggers of the arrival run out, long loops (countdown bar, drift) stay as they are
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))
    const finite = a => { const t = a.effect && a.effect.getComputedTiming(); return t && Number.isFinite(t.endTime) && t.endTime <= 5000 }
    const end = Date.now() + 3500
    while (Date.now() < end && card.root.getAnimations().some(a => finite(a) && a.playState === 'running')) await sleep(60)
    for (const a of card.root.getAnimations()) if (finite(a)) { try { a.finish() } catch (e) { /* infinite or detached */ } }
    await sleep(120)
    await document.fonts.ready
    await Promise.race([sleep(2000), Promise.all([...card.root.querySelectorAll('img')].map(i => i.complete ? 0 : new Promise(r => { i.onload = i.onerror = r })))])
  }, { view: s.view, phase: s.phase, setup: s.setup, patch: s.patch, aspect: s.aspect || '16:10' })
}

// Provenance of a rendered image: appends {path, sha256, command, demo: true} to out/render-manifest.json (a JSON array,
// one entry per path). Only demo renders call it, so an image that is not in the manifest did not come from the demo world.
// The video cards pass { demo: false, video: <id> }: a published YouTube thumbnail, not a screenshot of a house.
export function recordRender(file, command, manifest = `${ROOT}out/render-manifest.json`, fields = {}) {
  const list = existsSync(manifest) ? JSON.parse(readFileSync(manifest, 'utf8')) : []
  const abs = resolve(file), rel = relative(ROOT, abs)
  const path = rel.startsWith('..') ? abs : rel
  const entry = { path, sha256: createHash('sha256').update(readFileSync(abs)).digest('hex'), command, demo: true, ...fields }
  mkdirSync(dirname(manifest), { recursive: true })
  writeFileSync(manifest, JSON.stringify([...list.filter(e => e.path !== path), entry], null, 2) + '\n')
}
