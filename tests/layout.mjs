// The layout guard of spec 12.3: the matrix households x screens x palettes x sizes in headless Chromium, measured in the
// shadow DOM of the built card. Demo households only: no token, no Home Assistant.
//   1 text overflows its box (no ellipsis on clock, temperatures, figures, room titles)   9 v1 character on wall and tv
//   2 overlap, page scroll, nested scroll                                                 10 grid hosts (rows, getCardSize)
//   3 interactive boxes 48 x 48 and 8 px apart                                            11 shown entities watched, none hidden
//   4 text 12 px (16 on e-ink)                                                            12 unavailable entities, no active control
//   5 contrast 4.5 text, 3 glyphs and LED                                                 13 e-ink: no chroma, no animation, grey text
//   6 hue area at most 6 % of a view                                                      14 tv: arrows and Tab reach every action
//   7 rank order                                                                          16 safe area, visual viewport, no vh unit
//   8 no transform or zoom, no position: fixed in card mode                               R rotation relayout; E script errors
//   17 no word broken inside (a word on more than one line, except right after a hyphen)
//   18 text overlaps text (two text boxes cross by more than 2 px each way)   19 text below the fixed height of its card
// Guard 15 (accessibility) lives in tests/a11y.mjs.
// The clock: every case moves the page clock to the time of its phase (tests/lib/layout-matrix.mjs PHASES: morning 07:00, day
// 12:00, evening 19:00, night 01:00, Europe/Berlin). HA screens run at day, the wall and tv screens at every phase (the
// morning for the family household only), so the run does not depend on the hour it starts.
//
//   node tests/layout.mjs [--bundle file] [--out dir] [--only substring] [--households a,b] [--quick] [--workers 4] [--png-max 150]
//
// Builds the card to a scratch bundle unless --bundle is given. Writes results.json and a PNG per failing case into --out
// (default: a fresh directory under the system temp dir, never the repository). Exit 1 on any failure. Each failure is
// printed as `<household> | <screen#viewport:theme> | <palette> | <phase>: guard <n>: <what> (<measure>)`.
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { loadChromium } from '../tools/demo-lib.mjs'
import { cases, ROTATE, HOUSEHOLDS, openPage, mount, settle, setPhase, pick } from './lib/layout-matrix.mjs'
import { ALLOW, guards, guards2, wordGuard, tapOffline, pixelStats, einkDom, tvCollect, tvWhere, tvFocus } from './lib/layout-guards.mjs'

const args = process.argv.slice(2)
const opt = k => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : null }
const flag = k => args.includes(`--${k}`)
const root = new URL('..', import.meta.url).pathname
const out = resolve(opt('out') || mkdtempSync(join(tmpdir(), 'grafit-layout-')))
mkdirSync(join(out, 'png'), { recursive: true })
let bundle = opt('bundle') ? resolve(opt('bundle')) : null
if (!bundle) {
  bundle = join(out, 'grafit-card.js')
  execFileSync('python3', ['tools/build-card.py', '--out', bundle, '--code-gzip-kb', '999'], { cwd: root, stdio: 'pipe' })
}
const workers = Number(opt('workers') || 4), pngMax = Number(opt('png-max') || 150)
const only = opt('only'), hs = opt('households') ? opt('households').split(',') : null
for (const h of hs || []) if (!HOUSEHOLDS.includes(h)) { console.log(`unknown household ${h}`); process.exit(2) }

const list = cases({ quick: flag('quick') }).filter(c => (!only || c.key.includes(only)) && (!hs || hs.includes(c.household)))
const rotate = ROTATE.length && (!only || 'wall-rotate'.includes(only) || only.includes('rotate')) ? ROTATE[0] : null
if (!list.length && !rotate) { console.log('no case matches'); process.exit(1) }

// Tab and arrow keys on the tv screen: every action reachable by both, a visible focus on each (guard 14)
async function tvGuard(page) {
  const fails = [], names = await page.evaluate(tvCollect)
  if (!names.length) return [{ g: 14, what: 'no action on the screen', px: 0 }]
  await page.evaluate(() => { const b = document.activeElement; if (b && b.blur) b.blur() })
  const viaTab = new Set(), noFocus = new Set()
  for (let i = 0; i < names.length + 6; i++) {
    await page.keyboard.press('Tab')
    const w = await page.evaluate(tvWhere)
    if (w.i >= 0) { viaTab.add(w.i); if (!w.visible) noFocus.add(`${names[w.i]} (${w.outline})`) }
  }
  for (let i = 0; i < names.length; i++) if (!viaTab.has(i)) fails.push({ g: 14, what: `not reachable by Tab: ${names[i]}`, px: 0 })
  for (const n of [...noFocus].slice(0, 12)) fails.push({ g: 14, what: `no visible focus: ${n}`, px: 0 })
  // arrows: from every action a press moves focus to another; the graph from the first must cover them all
  const seen = new Set([0]), queue = [0]
  while (queue.length && seen.size < names.length) {
    const from = queue.shift()
    for (const key of ['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp']) {
      await page.evaluate(tvFocus, from)
      await page.keyboard.press(key)
      const w = await page.evaluate(tvWhere)
      if (w.i >= 0 && !seen.has(w.i)) { seen.add(w.i); queue.push(w.i) }
    }
  }
  const lost = names.filter((_, i) => !seen.has(i))
  if (lost.length) fails.push({ g: 14, what: `not reachable by arrow keys (${lost.length} of ${names.length}): ${lost.slice(0, 4).join(', ')}`, px: lost.length })
  return fails
}

async function cardShot(page) {
  const b = await page.evaluate(() => { const r = window.__card.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height } }), v = page.viewportSize()
  if (!b || !v) return page.screenshot()
  const x = Math.max(0, b.x), y = Math.max(0, b.y), w = Math.min(v.width, b.x + b.width) - x, h = Math.min(v.height, b.y + b.height) - y
  return w >= 1 && h >= 1 ? page.screenshot({ clip: { x, y, width: w, height: h } }) : page.screenshot()
}

// one case on an open page: every guard, in the order of the spec
async function measureCase(page, c, { rotated = false } = {}) {
  const t = c.target, fails = []
  const run = async (f, a) => { try { fails.push(...await page.evaluate(f, a)) } catch (e) { fails.push({ g: 'E', what: `${f.name} failed: ${String(e.message || e).split('\n')[0]}`, px: 0 }) } }
  const r = await page.evaluate(guards, { allow: ALLOW, target: t, c })
  fails.push(...r.fails)
  await run(guards2, { target: t, c })
  await run(wordGuard, { allow: ALLOW })
  if (t.screen === 'eink') await run(einkDom)
  // a card host: the part of the card inside the viewport only, the page ground below the fold is not the card's hue
  const shot = t.host === 'wall' ? await page.screenshot() : await cardShot(page)
  const px = await page.evaluate(pixelStats, shot.toString('base64'))
  if (px.hue > 0.06) fails.push({ g: 6, what: `hue covers ${(px.hue * 100).toFixed(1)} % of the view`, px: Math.round(px.hue * 1000) / 10 })
  if (t.screen === 'eink' && px.chroma8 > 0) fails.push({ g: 13, what: `${px.chroma8} pixels with chroma over 8 % (max ${(px.worst * 100).toFixed(0)} %)`, px: px.chroma8 })
  if (t.keyboardOnly) fails.push(...await tvGuard(page))
  if (!rotated) await run(tapOffline)
  return { fails, skipped: r.skipped, hue: Math.round(px.hue * 1000) / 10 }
}

const results = [], started = Date.now()
let pngs = 0
async function record(page, c, res, errors, seenErrors) {
  for (const e of errors.slice(seenErrors)) res.fails.push({ g: 'E', what: e.slice(0, 200), px: 0 })
  const entry = { key: c.key, household: c.household, screen: c.target.key, palette: c.palette, phase: c.phase, grid: c.grid, cameras: c.cameras, fails: res.fails, hue: res.hue, skipped: res.skipped }
  if (res.fails.length && pngs < pngMax) { pngs++; entry.png = `png/${String(pngs).padStart(3, '0')}-${c.key.replace(/[^a-z0-9#:.-]+/gi, '_')}.png`; await page.screenshot({ path: join(out, entry.png) }).catch(() => {}) }
  results.push(entry)
  for (const f of res.fails) console.log(`${c.key}: guard ${f.g}: ${f.what} (${f.px})`)
}

// a composition: every grafit card of it is a case of its own (key suffix `|<n> <tag> <config>`)
async function mixCases(page, c, seen) {
  const n = await page.evaluate(() => window.__cards.length)
  for (let i = 0; i < n; i++) {
    const tag = await pick(page, i)
    const sub = { ...c, key: `${c.key}|${i} ${tag}` }
    let res
    try {
      await settle(page)
      res = await measureCase(page, sub)
    } catch (e) { res = { fails: [{ g: 'E', what: `setup failed: ${String(e.message || e).split('\n')[0]}`, px: 0 }] } }
    await record(page, sub, res, page.__errors, seen)
    seen = page.__errors.length
  }
}

async function runGroup(browser, targetKey, group) {
  const t = group[0].target
  const page = await openPage(browser, t, bundle)
  try {
    for (const c of group) {
      const seen = page.__errors.length
      let res
      try {
        await setPhase(page, c.phase)
        await mount(page, c)
        if (c.mix) { await mixCases(page, c, seen); continue }
        await settle(page, { keepAnimations: t.screen === 'eink' })
        res = await measureCase(page, c)
      } catch (e) { res = { fails: [{ g: 'E', what: `setup failed: ${String(e.message || e).split('\n')[0]}`, px: 0 }] } }
      await record(page, c, res, page.__errors, seen)
    }
  } finally { await page.context().close() }
}

async function runRotate(browser) {
  const t = rotate, page = await openPage(browser, t, bundle)
  try {
    for (const household of HOUSEHOLDS) {
      if (hs && !hs.includes(household)) continue
      const base = { household, palette: 'auto', phase: 'day' }
      const steps = [[1280, 800], [800, 1280], [1280, 800]]
      for (const [i, [w, h]] of steps.entries()) {
        const target = { ...t, w, h, key: `wall-rotate#${i}:grafit` }
        const c = { ...base, target, key: `${household}|${target.key}|auto|day` }
        const seen = page.__errors.length
        let res
        try {
          if (i === 0) { await mount(page, c); }
          else { await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(500) }
          await settle(page)
          res = await measureCase(page, c, { rotated: i > 0 })
          const shape = await page.evaluate(() => ({ got: window.__card.screenEl.dataset.shape, want: shapeOf(innerWidth, innerHeight) }))
          if (shape.got !== shape.want) res.fails.push({ g: 'R', what: `after rotation to ${w}x${h} data-shape is ${shape.got}, expected ${shape.want}`, px: 0 })
        } catch (e) { res = { fails: [{ g: 'E', what: `setup failed: ${String(e.message || e).split('\n')[0]}`, px: 0 }] } }
        await record(page, c, res, page.__errors, seen)
      }
    }
  } finally { await page.context().close() }
}

let browser = null
try {
  browser = await (await loadChromium()).launch({ headless: true })
  const groups = new Map()
  for (const c of list) { const k = `${c.target.key}`; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(c) }
  const queue = [...groups.entries()]
  const jobs = Array.from({ length: Math.max(1, workers) }, async () => {
    for (let g = queue.shift(); g; g = queue.shift()) await runGroup(browser, g[0], g[1])
  })
  if (rotate) jobs.push(runRotate(browser))
  await Promise.all(jobs)
} finally {
  if (browser) await browser.close()
}

const byGuard = {}, byMsg = new Map()
for (const r of results) for (const f of r.fails) { byGuard[f.g] = (byGuard[f.g] || 0) + 1; const k = `${f.g}|${f.what.replace(/\d+(\.\d+)?/g, '#').slice(0, 90)}`; byMsg.set(k, (byMsg.get(k) || 0) + 1) }
const failedCases = results.filter(r => r.fails.length).length
const summary = { cases: results.length, failedCases, byGuard, seconds: Math.round((Date.now() - started) / 1000), bundle, out }
writeFileSync(join(out, 'results.json'), JSON.stringify({ summary, results }, null, 1))
console.log(`\n${JSON.stringify(summary)}`)
console.log('failures by guard:', Object.entries(byGuard).sort().map(([g, n]) => `${g}: ${n}`).join(', ') || 'none')
console.log('most common:'); for (const [k, n] of [...byMsg.entries()].sort((a, b) => b[1] - a[1]).slice(0, 15)) console.log(`  ${n}x guard ${k.replace('|', ': ')}`)
console.log(`results: ${join(out, 'results.json')}`)
process.exit(failedCases ? 1 : 0)
