// Browser and git work of tools/gallery.mjs: the household sheet shots, the v1 build, the v1 beside v2 shots.
// Every function that opens a context closes it in `finally`; the caller closes the browser.
import { readFileSync, existsSync, mkdirSync, unlinkSync, rmdirSync, mkdtempSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ROOT, openDemo, applyState, VIEWPORT } from '../demo-lib.mjs'
import { targets, shellQuery } from '../../tests/screens.mjs'

// the household ids of contract 12 (fixed list, a new house is added here)
export const HOUSES = ['empty', 'studio', 'flat', 'family', 'estate', 'noareas', 'messy', 'us', 'v1', 'sensors']
const ORIGIN = 'http://gallery.test'
const SHELL = `${ROOT}tests/harness/ha-shell.html`
const WALL = '<!doctype html><meta charset="utf-8"><style>html,body{margin:0;background:#fff}</style>'
// a fixed instant: the same sheet on every run. Wall palettes follow the phase, so each gets its own time of day.
const DAY = [2026, 10, 24] // 2026-11-24
const PHASES = { day: [12, 0], evening: [19, 30], night: [23, 30] }
const atTime = ([h, m]) => new Date(DAY[0], DAY[1], DAY[2], h, m)

export const slug = s => String(s).replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '')

// One entry per picture: the screen matrix of tests/screens.mjs times the palettes of its host.
// ha: Grafit (palette auto: grafit-day, grafit-dark in HA dark mode) and the HA theme variables (palette ha), the garish
// third-party theme only with ha. wall and tv: the three phase palettes. eink: its own.
// shortcut: no sequence (rotation), editor, safe-area insets, URL bar or open-sheet emulation on the sheet, a screen
// size is drawn once; upgrade when Daniel wants those states on the sheet (tests/a11y.mjs covers them).
export function sheetJobs({ house = HOUSES, screen = null } = {}) {
  const seen = new Set(), out = []
  for (const t of targets()) {
    if (t.host === 'editor' || t.sequence || (screen && !t.id.includes(screen))) continue
    const base = `${t.id}-${t.w}x${t.h}${t.zoom ? `-z${t.zoom}` : ''}-${t.theme}`
    if (seen.has(base)) continue
    seen.add(base)
    const pals = t.host === 'ha'
      ? (t.theme === 'garish' ? [{ pal: 'ha' }] : [{ pal: 'auto' }, { pal: 'ha' }]).map(p => ({ ...p, dark: t.theme === 'dark' }))
      : t.screen === 'eink' ? [{ pal: 'eink' }] : Object.keys(PHASES).map(ph => ({ pal: 'auto', phase: ph }))
    for (const p of pals) {
      const pname = p.phase || p.pal
      for (const h of house) {
        out.push({ house: h, screen: t.id, note: t.note, host: t.host, kind: t.screen, theme: t.theme, w: t.w, h: t.h, zoom: t.zoom, columns: t.columns,
          sidebar: t.sidebar, mode: t.mode, pal: p.pal, dark: !!p.dark, at: atTime(PHASES[p.phase] || [11, 0]),
          label: `${t.w}x${t.h}${t.zoom ? ` zoom ${t.zoom}` : ''} ${t.theme} ${pname}`, file: `sheet/${h}/${slug(`${base}-${pname}`)}.jpg` })
      }
    }
  }
  return out
}

export async function pool(items, n, fn) {
  let i = 0
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { for (;;) { const k = i++; if (k >= items.length) return; await fn(items[k]) } }))
}

const collect = page => {
  const errors = []
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
  page.on('pageerror', e => errors.push(String(e.stack || e).split('\n').slice(0, 3).join(' | ')))
  return errors
}

// runs in the page: the card of one household, placed the way its host places it, settled
async function mountCard({ cfg, dark }) {
  await import('/grafit-card.js')
  const sleep = ms => new Promise(r => setTimeout(r, ms))
  const boom = name => () => { throw new Error(`demo must never call hass.${name}`) }
  const card = document.createElement('grafit-card')
  card.setConfig(cfg)
  if (window.GrafitShell) window.GrafitShell.place(card); else document.body.appendChild(card)
  card.hass = { states: {}, themes: { darkMode: dark }, callService: boom('callService'), callApi: boom('callApi'), callWS: boom('callWS'), connection: { subscribeMessage: boom('connection.subscribeMessage') } }
  // the demo hass has no dark mode of its own: the page's HA theme decides, as in real HA
  if (dark && card._demo) { card._demo.api = { ...card._demo.api, themes: { darkMode: true } }; card._hass = card._demo.snapshot(); card.invalidate() }
  for (let i = 0; i < 200 && !card._rendered; i++) await sleep(50)
  if (!card._rendered) throw new Error('the card did not render')
  await sleep(1200) // calendars and the forecast arrive through the world's async paths
  await document.fonts.ready
  const end = Date.now() + 3500, finite = a => { const t = a.effect && a.effect.getComputedTiming(); return t && Number.isFinite(t.endTime) && t.endTime <= 5000 }
  while (Date.now() < end && card.root.getAnimations().some(a => finite(a) && a.playState === 'running')) await sleep(60)
  // a card in a grid cell has no height of its own: the cell gets the height the card declares, as the shell does in masonry
  const cell = card.parentElement
  if (window.GrafitShell && cell && cell.className === 'cell' && !cell.style.minHeight) {
    cell.style.minHeight = `${card.getCardSize() * 50}px`
    await sleep(600)
  }
  await sleep(150)
}

// context with the virtual origin served from memory: the bundle, the HA shell page and the bare wall page
async function open(browser, job, bundle) {
  const ctx = await browser.newContext({ viewport: { width: job.w, height: job.h }, deviceScaleFactor: 1 })
  const page = await ctx.newPage()
  const errors = collect(page)
  await ctx.route(`${ORIGIN}/**`, r => {
    const { pathname } = new URL(r.request().url())
    if (pathname === '/grafit-card.js') return r.fulfill({ body: readFileSync(bundle), contentType: 'application/javascript' })
    if (pathname === '/shell.html') return r.fulfill({ body: readFileSync(SHELL), contentType: 'text/html; charset=utf-8' })
    if (pathname === '/wall.html') return r.fulfill({ body: WALL, contentType: 'text/html; charset=utf-8' })
    return r.fulfill({ status: 404, body: '' })
  })
  if (job.at) await page.clock.setFixedTime(job.at)
  return { ctx, page, errors }
}

export async function shootSheet(browser, job, outdir, bundle) {
  const { ctx, page, errors } = await open(browser, job, bundle)
  try {
    const url = job.host === 'ha' ? `${ORIGIN}/shell.html?${shellQuery({ ...job, sheet: false })}` : `${ORIGIN}/wall.html`
    await page.goto(url)
    // rows 'auto' of getGridOptions: the section row grows with its cell (the shell stub keeps every row at 56 px)
    if (job.host === 'ha') await page.addStyleTag({ content: '.section{grid-auto-rows:minmax(var(--row-h),auto)}' })
    const cfg = { type: 'custom:grafit-card', demo: job.house, screen: job.kind, palette: job.pal, ...(job.host === 'wall' ? { display: 'wall' } : {}) }
    try { await page.evaluate(mountCard, { cfg, dark: job.dark }) } catch (e) { errors.push(`setup failed: ${String(e.message || e).split('\n')[0]}`) }
    mkdirSync(`${outdir}/sheet/${job.house}`, { recursive: true })
    await page.screenshot({ path: `${outdir}/${job.file}`, type: 'jpeg', quality: 80, scale: 'css' })
    return { ...job, at: undefined, errors: [...new Set(errors)] }
  } finally {
    await ctx.close()
  }
}

// ----- v1 beside v2 -----

const git = args => execFileSync('git', ['-C', ROOT, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()

// The commit of the v1 card, named by the caller.
export function v1Ref(ref = null) {
  if (!ref) throw new Error('no v1 commit given: pass --v1-ref <ref> or --v1-bundle <file>')
  return git(['rev-parse', '--verify', `${ref}^{commit}`])
}

// Builds the card of `ref` with that ref's own tools/build-card.py in a temporary worktree, which is removed again.
// Returns { file, done }; done() deletes the build and its directory.
export function buildV1(ref) {
  const dir = mkdtempSync(join(tmpdir(), 'grafit-v1-')), wt = `${dir}/wt`, file = `${dir}/grafit-card-v1.js`
  const done = () => { if (existsSync(file)) unlinkSync(file); try { rmdirSync(dir) } catch { /* not empty: the worktree removal failed, git worktree prune cleans it */ } }
  try {
    git(['worktree', 'add', '--detach', wt, ref])
    execFileSync('python3', [`${wt}/tools/build-card.py`, '--out', file], { cwd: wt, stdio: ['ignore', 'pipe', 'pipe'] })
  } catch (e) {
    done()
    throw e
  } finally {
    if (existsSync(wt)) git(['worktree', 'remove', '--force', wt])
  }
  if (!existsSync(file)) { done(); throw new Error(`the v1 build of ${ref} wrote no file`) }
  return { file, done }
}

// the portrait sizes only v2 is shown at (v1 has no portrait canvas)
Object.assign(VIEWPORT, { '10:16': { width: 800, height: 1280 }, '3:4': { width: 960, height: 1280 } })
const SIZES = { '16:10': '1280x800', '16:9': '1424x800', '4:3': '1280x960', '10:16': '800x1280', '3:4': '960x1280' }

// One page per (build, size) shows every state of its list in turn; a state that cannot be set up is still shot and carries its error.
// The v1 build comes up through tools/demo-lib.mjs openDemo (its own canvas sizes). The current build is fluid and its wall
// is a viewport overlay: the same demo page state (v1 world, paused, __card and __orig set) at any viewport size.
async function openCurrent(browser, bundle, size) {
  const { ctx, page, errors } = await open(browser, { w: VIEWPORT[size].width, h: VIEWPORT[size].height }, bundle)
  await page.goto(`${ORIGIN}/wall.html`)
  await page.evaluate(async () => {
    await import('/grafit-card.js')
    const card = document.createElement('grafit-card')
    card.setConfig({ type: 'custom:grafit-card', demo: true, display: 'wall' })
    document.body.appendChild(card)
    card.hass = { states: {}, callService() {}, callApi() {}, callWS() {}, connection: { subscribeMessage() {} } }
  })
  await page.waitForFunction(() => !!document.querySelector('body > div[style*="z-index: 10000"]'), null, { timeout: 30000 })
  await page.evaluate(`(async () => {
    const card = document.querySelector('grafit-card')
    window.__card = card
    await new Promise(r => setTimeout(r, 1200))
    card._demo.stop()
    window.__orig = { cal: card.cal, calAt: card.calAt, fc: card.fc }
  })()`)
  return { page, errors, ctx }
}

async function shootStates(browser, port, { bundle, size, states, tag, outdir, wantAspect }) {
  const { page, errors } = wantAspect ? await openCurrent(browser, bundle, size) : await openDemo(browser, port, { bundle, aspect: size })
  const out = []
  try {
    errors.length = 0
    for (const s of states) {
      let failed = null
      // applyState empties the screen and v1 keeps its shell key in _shellKey; the current card caches its shell in _shell
      const st = wantAspect ? { ...s, aspect: wantAspect, setup: `card._shell = null\n${s.setup}` } : s
      try { await applyState(page, st) } catch (e) { failed = `setup failed: ${String(e.message || e).split('\n')[0]}` }
      const file = `compare/${slug(s.id)}-${tag}-${SIZES[size]}.jpg`
      await page.screenshot({ path: `${outdir}/${file}`, type: 'jpeg', quality: 80, scale: 'css' })
      out.push({ id: s.id, build: tag, size: SIZES[size], file, label: `${tag} ${SIZES[size]}`, errors: [...new Set([...(failed ? [failed] : []), ...errors.splice(0)])] })
    }
  } finally {
    await page.context().close()
  }
  return out
}

// states: STATES of tools/states.mjs. Returns the shots; the v1 pages see each state at its own aspect (same size on both
// sides), v2 draws the same fixture again at those sizes (its canvas stays 16:10 inside, the page size does the work) and
// at the two portrait sizes, one fixture per id.
export async function compareShots(browser, port, { v1Bundle, v2Bundle, states, outdir, jobs }) {
  mkdirSync(`${outdir}/compare`, { recursive: true })
  const asp = ['16:10', '16:9', '4:3']
  const firstOfId = [...new Map(states.map(s => [s.id, s])).values()]
  const work = [
    ...asp.map(a => ({ bundle: v1Bundle, size: a, states: states.filter(s => s.aspect === a), tag: 'v1' })),
    ...asp.map(a => ({ bundle: v2Bundle, size: a, states: states.filter(s => s.aspect === a), tag: 'v2', wantAspect: '16:10' })),
    ...['10:16', '3:4'].map(a => ({ bundle: v2Bundle, size: a, states: firstOfId, tag: 'v2', wantAspect: '16:10' })),
  ].filter(w => w.states.length)
  const shots = []
  await pool(work, jobs, async w => { shots.push(...await shootStates(browser, port, { ...w, outdir })) })
  return shots
}

// rows for comparePage: per state id, per v1 size a v1/v2 pair, then the v2-only sizes
export function compareRows(shots, states) {
  const at = (id, build, size) => shots.find(s => s.id === id && s.build === build && s.size === size) || null
  return [...new Map(states.map(s => [s.id, s])).values()].map(s => ({
    id: s.id, desc: s.desc,
    cells: ['1280x800', '1424x800', '1280x960'].map(z => ({ aspect: z, v1: at(s.id, 'v1', z), v2: at(s.id, 'v2', z) })).filter(c => c.v1 || c.v2),
    extra: ['800x1280', '960x1280'].map(z => at(s.id, 'v2', z)).filter(Boolean),
  }))
}
