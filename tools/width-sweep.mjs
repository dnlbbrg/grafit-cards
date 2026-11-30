#!/usr/bin/env node
// Width sweep: every Grafit card type rendered at a range of widths in both HA themes, the single-card layout guards run on each,
// screenshots and contact sheets written for a reviewer who judges whether every card is fully responsive.
//
//   node tools/width-sweep.mjs --out <dir> [--only substring] [--widths 84,250,900] [--workers 3] [--bundle file]
//
// Host: the ha-shell sections mode with one section whose width is set to the card width, and the card cell spanning all 12
// columns of it (so the card is exactly the width asked, in a viewport far wider than the card, as in HA). A card whose
// getGridOptions returns numeric rows gets a cell of rows * 56 + (rows - 1) * 8 px, a card with rows 'auto' its content height.
// grid_options.columns follows the width (about 30.7 px per column of a 360 px section), so a key reports the rows HA would give it.
// Demo households only, locale de-DE, fixed time of layout-matrix PHASES.day, card default palette, headless Chromium.
//
// Output in --out: results.json [{config, card, width, theme, size, guards, png}], png/<config>/<theme>-<width>.png,
// sheets/<config>-<theme>-narrow.png (84 to 430, side by side, device scale 2), sheets/<config>-<theme>-wide[-n].png
// (520 to 1600, stacked, device scale 1, long side under 8000 px) and sheets/index.json [{config, card, sheets, guardFailures}].
// Builds the card to a scratch bundle unless --bundle is given. Every browser is closed in `finally`.
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export const WIDTHS = [84, 120, 170, 250, 330, 360, 430, 520, 690, 900, 1050, 1250, 1600]
export const NARROW_MAX = 430
export const THEMES = ['light', 'dark']
export const TOPICS = ['now', 'lights', 'climate', 'security', 'energy', 'media', 'weather', 'agenda', 'house']
const MAX_SHEET_PX = 8000

// One config = one card in one demo household. `unavailable` entities are set unavailable in the demo world after the mount.
const key = (id, household, entity, extra = {}) => ({ id: `key-${id}`, card: 'grafit-key', household, conf: { entity }, ...extra })
export const CONFIGS = [
  { id: 'home', card: 'grafit-card', household: 'family', conf: {} },
  { id: 'display-wall', card: 'grafit-card', household: 'family', conf: { display: 'wall' } },
  { id: 'room-ordinary', card: 'grafit-room', household: 'family', conf: { area: 'kitchen' } },
  { id: 'room-living-longnames', card: 'grafit-room', household: 'longnames', conf: { area: 'living' } },
  { id: 'room-utility-longnames', card: 'grafit-room', household: 'longnames', conf: { area: 'utility' } },
  { id: 'room-estate-most-keys', card: 'grafit-room', household: 'estate', conf: { area: '@most-keys' } },
  key('light', 'longnames', 'light.guest_bedside'),
  key('lock', 'longnames', 'lock.cellar_door'),
  key('climate', 'longnames', 'climate.guest_floor'),
  key('cover', 'longnames', 'cover.garage_drive'),
  key('media-player', 'longnames', 'media_player.living_assistant'),
  key('temperature', 'longnames', 'sensor.utility_temperature'),
  key('outlet', 'longnames', 'switch.dishwasher'),
  key('scene', 'family', 'scene.morning'),
  key('lawn-mower', 'longnames', 'lawn_mower.garden'),
  key('unavailable', 'family', 'light.living_lamp', { unavailable: ['light.living_lamp'] }),
  ...TOPICS.map(topic => ({ id: `glance-${topic}`, card: 'grafit-glance', household: topic === 'energy' ? 'longnames' : 'family', conf: { topic } })),
  { id: 'media', card: 'grafit-media', household: 'longnames', conf: {} },
]

// columns of the 12-column grid a card of this width would span in a 360 px section (30.7 px per column), at least 3, at most 12
export const columnsFor = w => Math.max(3, Math.min(12, Math.round((w + 8) / 30.67)))
export const rowsHeight = rows => rows * 56 + (rows - 1) * 8
export const kindOf = w => (w <= NARROW_MAX ? 'narrow' : 'wide')
export const sheetName = (config, theme, kind, part = 1, parts = 1) => `${config}-${theme}-${kind}${parts > 1 ? `-${part}` : ''}.png`

// Wide sheets stack the cards: a new chunk starts when the next card would take the sheet over maxPx (label and gap included).
export function chunkStack(heights, maxPx = MAX_SHEET_PX, extra = 0) {
  const chunks = []
  let cur = [], used = 0
  heights.forEach((h, i) => {
    if (cur.length && used + h + extra > maxPx) { chunks.push(cur); cur = []; used = 0 }
    cur.push(i); used += h + extra
  })
  if (cur.length) chunks.push(cur)
  return chunks
}

// ---- the browser side ----
const VIEW = { w: 1800, h: 3000 }
const MARGIN = 8

// runs in the page: one card of a config at one width, in the shell. Returns the grid options it reported.
async function mountCard({ tag, conf, household, dark, width, cols, unavailable }) {
  const sleep = ms => new Promise(r => setTimeout(r, ms))
  window.__cards = null
  for (const old of document.querySelectorAll('grafit-card, grafit-room, grafit-media, grafit-key, grafit-glance')) old.remove()
  window.GrafitShell.clear()
  const q = new URLSearchParams(location.search); q.set('grafit-demo', household)
  history.replaceState(null, '', `${location.pathname}?${q}`)
  const boom = n => () => { throw new Error(`demo must never call hass.${n}`) }
  const hass = { states: {}, themes: { darkMode: dark }, callService: boom('callService'), callApi: boom('callApi'), callWS: boom('callWS'),
    connection: { subscribeMessage: boom('connection.subscribeMessage') } }
  const cfg = { type: `custom:${tag}`, ...conf }
  if (tag === 'grafit-card') cfg.demo = household
  else cfg.grid_options = { columns: cols }
  if (cfg.area === '@most-keys') {
    // the area with the most keys, as the card picker would pick it
    const probe = document.createElement('grafit-card'); probe.setConfig({ type: 'custom:grafit-card', demo: household }); probe.hass = hass
    document.body.append(probe)
    await sleep(500)
    const plan = probe.ctx.plan
    cfg.area = plan.roomOrder.reduce((a, b) => (plan.rooms[b].keys.length > plan.rooms[a].keys.length ? b : a))
    probe._demo && probe._demo.stop(); probe.remove()
  }
  const e = document.createElement(tag)
  e.setConfig(cfg)
  const cell = window.GrafitShell.place(e, 0)
  e.hass = hass
  document.getElementById('view').style.width = `${width}px`
  document.querySelector('.section').style.columnGap = '0' // 11 gaps of 8 px would be wider than the narrowest card
  cell.style.gridColumn = '1 / -1'
  const g = e.getGridOptions ? e.getGridOptions() : {}
  let rows = typeof g.rows === 'number' ? g.rows : 0
  if (rows) { if (g.min_rows) rows = Math.max(rows, g.min_rows); if (g.max_rows) rows = Math.min(rows, g.max_rows) }
  cell.style.gridRow = 'auto'
  cell.style.height = rows ? `${rows * 56 + (rows - 1) * 8}px` : ''
  if (e._demo && dark) { e._demo.api.themes = { darkMode: true }; e._demo.emit() }
  if (!e.frame) Object.defineProperty(e, 'frame', { get() { return this.screenEl }, configurable: true })
  e.__cell = cell
  window.__card = e; window.__cell = cell
  await sleep(1300) // calendars and the forecast arrive through the world's async paths
  if (e._demo) {
    for (const id of unavailable || []) e._demo.put(id, 'unavailable')
    if (unavailable && unavailable.length) e._demo.emit()
    e._demo.stop() // the world ticks every second and would move the numbers under the measurement
  }
  return { rows, columns: g.columns }
}

async function sweepGroup(browser, jobs, bundle, outDir, results, log) {
  const { openPage, settle } = await import('../tests/lib/layout-matrix.mjs')
  const { ALLOW, guards, guards2, wordGuard, tapOffline } = await import('../tests/lib/layout-guards.mjs')
  const { cfg, theme, dpr, widths } = jobs
  const target = { id: 'sweep', host: 'ha', screen: 'ha', mode: 'sections', theme, w: VIEW.w, h: VIEW.h, dpr, columns: 1, sidebar: 'none', key: 'sweep' }
  const page = await openPage(browser, target, bundle)
  try {
    for (const width of widths) {
      const entry = { config: cfg.id, card: cfg.card, width, theme, size: null, guards: [], png: null }
      const seen = page.__errors.length
      try {
        const cols = columnsFor(width)
        const info = await page.evaluate(mountCard, { tag: cfg.card, conf: cfg.conf, household: cfg.household, dark: theme === 'dark', width, cols, unavailable: cfg.unavailable || [] })
        await settle(page)
        const c = { household: cfg.household, palette: 'auto', phase: 'day', grid: { columns: cols, rows: info.rows } }
        const run = async (f, a) => { try { entry.guards.push(...await page.evaluate(f, a)) } catch (e) { entry.guards.push({ g: 'E', what: `${f.name} failed: ${String(e.message || e).split('\n')[0]}`, px: 0 }) } }
        entry.guards.push(...(await page.evaluate(guards, { allow: ALLOW, target, c })).fails)
        await run(guards2, { target, c })
        await run(wordGuard, { allow: ALLOW })
        await run(tapOffline)
        const box = await page.evaluate(() => {
          window.__cell.scrollIntoView({ block: 'start' })
          const r = window.__card.getBoundingClientRect()
          return { x: r.x, y: r.y, w: r.width, h: r.height }
        })
        entry.size = { w: Math.round(box.w * 10) / 10, h: Math.round(box.h * 10) / 10 }
        const x = Math.max(0, box.x - MARGIN), y = Math.max(0, box.y - MARGIN)
        const clip = { x, y, width: Math.min(VIEW.w, box.x + box.w + MARGIN) - x, height: Math.min(VIEW.h, box.y + box.h + MARGIN) - y }
        entry.png = `png/${cfg.id}/${theme}-${width}.png`
        mkdirSync(join(outDir, 'png', cfg.id), { recursive: true })
        await page.screenshot({ path: join(outDir, entry.png), clip })
        if (box.y + box.h + MARGIN > VIEW.h) entry.guards.push({ g: 'S', what: `card is ${Math.round(box.h)} px high, the screenshot is cut at ${VIEW.h}`, px: 0 })
      } catch (e) { entry.guards.push({ g: 'E', what: `setup failed: ${String(e.message || e).split('\n')[0]}`, px: 0 }) }
      for (const e of page.__errors.slice(seen)) entry.guards.push({ g: 'E', what: e.slice(0, 200), px: 0 })
      results.push(entry)
      for (const f of entry.guards) log(`${cfg.id} ${theme} ${width}: guard ${f.g}: ${f.what} (${f.px})`)
    }
  } finally { await page.context().close() }
}

// One contact sheet from the PNGs of entries, rendered in a blank page. narrow: side by side, wide: stacked.
async function makeSheet(browser, outDir, file, entries, { kind, theme, dsf, title }) {
  const bg = theme === 'dark' ? '#000' : '#cfcfcf', fg = theme === 'dark' ? '#f0f0f0' : '#111'
  const items = entries.map(e => {
    const b64 = readFileSync(join(outDir, e.png)).toString('base64')
    const w = e.size.w + 2 * MARGIN
    return `<figure style="margin:0;${kind === 'wide' ? 'margin-bottom:12px' : 'margin-right:16px'}"><figcaption>${e.width} px (${Math.round(e.size.w)} × ${Math.round(e.size.h)})</figcaption><img style="display:block;width:${w}px" src="data:image/png;base64,${b64}"></figure>`
  }).join('')
  const html = `<!doctype html><meta charset="utf-8"><body style="margin:0;padding:12px;background:${bg};color:${fg};font:600 16px/22px sans-serif"><style>figcaption{margin-bottom:4px}</style><div style="display:flex;${kind === 'wide' ? 'flex-direction:column;align-items:flex-start' : 'align-items:flex-start'}">${items}</div></body>`
  const ctx = await browser.newContext({ viewport: { width: 400, height: 400 }, deviceScaleFactor: dsf })
  try {
    const page = await ctx.newPage()
    await page.setContent(html)
    await page.evaluate(() => Promise.all([...document.images].map(i => i.decode())))
    await page.screenshot({ path: join(outDir, 'sheets', file), fullPage: true })
  } finally { await ctx.close() }
}

async function main() {
  const args = process.argv.slice(2)
  const opt = k => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : null }
  const root = fileURLToPath(new URL('..', import.meta.url))
  if (!opt('out')) { console.error('usage: width-sweep.mjs --out <dir> [--only substring] [--widths 84,250] [--workers 3] [--bundle file]'); process.exit(2) }
  const out = resolve(opt('out'))
  mkdirSync(join(out, 'sheets'), { recursive: true })
  let bundle = opt('bundle') ? resolve(opt('bundle')) : null
  if (!bundle) {
    bundle = mkdtempSync(join(tmpdir(), 'grafit-sweep-')) + '/grafit-card.js'
    execFileSync('python3', ['tools/build-card.py', '--out', bundle, '--code-gzip-kb', '999'], { cwd: root, stdio: 'pipe' })
  }
  const only = opt('only'), widths = opt('widths') ? opt('widths').split(',').map(Number) : WIDTHS
  const configs = CONFIGS.filter(c => !only || c.id.includes(only))
  if (!configs.length) { console.error('no config matches'); process.exit(2) }
  const { loadChromium } = await import('./demo-lib.mjs')
  const results = [], log = l => console.log(l)
  let browser = null
  try {
    browser = await (await loadChromium()).launch({ headless: true })
    // one page per config, theme and device scale (2 for the narrow widths, 1 for the wide ones)
    const queue = []
    for (const cfg of configs) for (const theme of THEMES) for (const [dpr, ws] of [[2, widths.filter(w => w <= NARROW_MAX)], [1, widths.filter(w => w > NARROW_MAX)]]) if (ws.length) queue.push({ cfg, theme, dpr, widths: ws })
    const workers = Number(opt('workers') || 3)
    await Promise.all(Array.from({ length: Math.max(1, workers) }, async () => {
      for (let j = queue.shift(); j; j = queue.shift()) await sweepGroup(browser, j, bundle, out, results, log)
    }))
    const order = (a, b) => CONFIGS.findIndex(c => c.id === a.config) - CONFIGS.findIndex(c => c.id === b.config) || THEMES.indexOf(a.theme) - THEMES.indexOf(b.theme) || a.width - b.width
    results.sort(order)
    writeFileSync(join(out, 'results.json'), JSON.stringify(results, null, 1))

    const index = []
    for (const cfg of configs) {
      const row = { config: cfg.id, card: cfg.card, sheets: [], guardFailures: 0 }
      for (const theme of THEMES) {
        const mine = results.filter(r => r.config === cfg.id && r.theme === theme && r.png)
        row.guardFailures += results.filter(r => r.config === cfg.id && r.theme === theme).reduce((n, r) => n + r.guards.length, 0)
        const narrow = mine.filter(r => kindOf(r.width) === 'narrow'), wide = mine.filter(r => kindOf(r.width) === 'wide')
        if (narrow.length) {
          const cssW = narrow.reduce((n, r) => n + r.size.w + 2 * MARGIN + 16, 24), cssH = Math.max(...narrow.map(r => r.size.h)) + 2 * MARGIN + 46
          const file = sheetName(cfg.id, theme, 'narrow')
          await makeSheet(browser, out, file, narrow, { kind: 'narrow', theme, dsf: Math.min(2, MAX_SHEET_PX / Math.max(cssW, cssH)) })
          row.sheets.push(`sheets/${file}`)
        }
        const chunks = chunkStack(wide.map(r => r.size.h + 2 * MARGIN), MAX_SHEET_PX - 24, 34)
        for (const [i, idx] of chunks.entries()) {
          const file = sheetName(cfg.id, theme, 'wide', i + 1, chunks.length)
          await makeSheet(browser, out, file, idx.map(k => wide[k]), { kind: 'wide', theme, dsf: 1 })
          row.sheets.push(`sheets/${file}`)
        }
      }
      index.push(row)
    }
    writeFileSync(join(out, 'sheets', 'index.json'), JSON.stringify(index, null, 1))
    console.log(`\n${results.length} renders, ${results.filter(r => r.guards.length).length} with guard findings, out: ${out}`)
  } finally {
    if (browser) await browser.close()
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main()
