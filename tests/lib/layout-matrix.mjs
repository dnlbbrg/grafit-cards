// The matrix of tests/layout.mjs: households x screens x palettes x sizes, and the page each case runs in.
// Sizes come from tests/screens.mjs (single source). Demo households only: no token, no Home Assistant.
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { SCREENS, targets } from '../screens.mjs'

export const HOUSEHOLDS = ['empty', 'studio', 'flat', 'family', 'estate', 'noareas', 'messy', 'us', 'v1', 'sensors', 'longnames']
// the households that also run every card column and row count of ha-desktop (guard 10), and cameras: false (guard 11)
const GRID_HOUSES = ['family', 'studio', 'messy']
const CAMERA_HOUSES = HOUSEHOLDS
const LONG_AREAS = ['living', 'guest', 'utility']
// The view that looked terrible while every guard passed: a sections view of 4 sections (S1 .. S4), the cards of a real mix. HA
// shows up to 4 columns; at 1440 px with the collapsed sidebar a section is about 330 px wide, at 1024 px there are 3 columns and
// the fourth section wraps. `tile` stands for the HA tile card (a plain box, 6 columns, 1 row) and is not measured.
const MIX = [
  { tag: 'grafit-card', section: 0 },
  { tag: 'grafit-room', section: 1, conf: { area: 'living' } },
  { tag: 'tile', section: 1 },
  { tag: 'grafit-room', section: 2, conf: { area: 'kitchen' }, grid: { columns: 12, rows: 5 } },
  { tag: 'grafit-media', section: 2 },
  { tag: 'grafit-glance', section: 3, conf: { topic: 'climate' } },
  { tag: 'grafit-key', section: 3, conf: { entity: 'lock.cellar_door' } },
  { tag: 'grafit-key', section: 3, conf: { entity: 'lawn_mower.garden' }, grid: { columns: 6, rows: 3 } },
  { tag: 'grafit-room', section: 3, conf: { area: 'bedroom' }, grid: { columns: 3 } },
]
const MIX_TARGETS = [
  { key: 'ha-mix#0:light', id: 'ha-mix', host: 'ha', screen: 'ha', theme: 'light', w: 1440, h: 900, columns: 4, sections: 4, sidebar: 'collapsed' },
  { key: 'ha-mix#1:light', id: 'ha-mix', host: 'ha', screen: 'ha', theme: 'light', w: 1024, h: 768, columns: 3, sections: 4, sidebar: 'collapsed' },
]
const SHELL = fileURLToPath(new URL('../harness/ha-shell.html', import.meta.url))

// Phase clocks (Europe/Berlin), one per day phase of the card. The wall palette follows the phase: day, evening, night; the
// morning keeps the day palette and has its own sentence and agenda, so only the family household runs it (MORNING_HOUSES).
export const MORNING_HOUSES = ['family']
export const PHASES = { day: '2026-11-24T12:00:00+01:00', evening: '2026-11-24T19:00:00+01:00', night: '2026-11-25T01:00:00+01:00', morning: '2026-11-24T07:00:00+01:00' } // morning last: the first variants stay the ones other tests pick

// One case = one household in one target with one palette and phase. HA targets run the grafit and the ha palette in the
// light, dark and garish shell theme; wall and tv run the phase palette in all three phases, e-ink its own.
export function cases({ quick = false } = {}) {
  const out = []
  for (const t of targets()) {
    if (t.id === 'wall-rotate') continue // the sequence runs on its own (rotation)
    const ha = t.host === 'ha' || t.host === 'editor'
    const variants = ha ? [{ palette: 'grafit', phase: 'day' }, { palette: 'ha', phase: 'day' }]
      : t.screen === 'eink' ? [{ palette: 'auto', phase: 'day' }]
      : Object.keys(PHASES).map(phase => ({ palette: 'auto', phase }))
    for (const v of quick ? variants.slice(0, 1) : variants) {
      for (const household of HOUSEHOLDS) if (v.phase !== 'morning' || MORNING_HOUSES.includes(household)) out.push({ household, target: t, ...v, key: `${household}|${t.key}|${v.palette}|${v.phase}` })
    }
  }
  const find = (id, theme) => targets().find(t => t.id === id && t.theme === theme)
  // card columns and rows in the sections grid of ha-desktop (spec 12.2), light theme
  const desk = find('ha-desktop', 'light'), deskScreen = SCREENS.find(s => s.id === 'ha-desktop')
  for (const household of GRID_HOUSES) for (const columns of deskScreen.cardColumns) for (const rows of deskScreen.cardRows) {
    out.push({ household, target: desk, palette: 'grafit', phase: 'day', grid: { columns, rows }, key: `${household}|${desk.key}|grid-${columns}x${rows}` })
  }
  // long names (guard 17): narrow room cards of 3 and 6 columns on a desktop and a phone section, and a room card of a fixed
  // 5 rows next to a media card (the room, then the media card, is the card under test)
  for (const id of ['ha-desktop', 'ha-phone']) for (const area of LONG_AREAS) for (const columns of [3, 6]) {
    const t = find(id, 'light')
    out.push({ household: 'longnames', target: t, palette: 'grafit', phase: 'day', grid: { columns, rows: 0 }, card: { tag: 'grafit-room', area }, key: `longnames|${t.key}|room-${area}-${columns}col` })
  }
  for (const area of LONG_AREAS) for (const measure of ['room', 'media']) {
    out.push({ household: 'longnames', target: desk, palette: 'grafit', phase: 'day', grid: { columns: 6, rows: 5 }, card: { tag: 'grafit-room', area, neighbour: 'grafit-media', measure }, key: `longnames|${desk.key}|room-${area}-rows5-next-to-media|${measure}` })
  }
  // ha-mix: the four sections above, every grafit card of them measured on its own
  for (const t of MIX_TARGETS) out.push({ household: 'longnames', target: t, palette: 'grafit', phase: 'day', mix: MIX, key: `longnames|${t.key}|ha-mix` })
  // cameras: false on a tablet and on the wall
  for (const household of CAMERA_HOUSES) for (const [id, theme] of [['ha-tablet-l', 'light'], ['wall-1610', 'grafit']]) {
    const t = find(id, theme)
    out.push({ household, target: t, palette: id.startsWith('wall') ? 'auto' : 'grafit', phase: 'day', cameras: false, key: `${household}|${t.key}|cameras-off` })
  }
  return out
}

export const ROTATE = targets().filter(t => t.id === 'wall-rotate')

const SHELL_FIX = '.section{grid-auto-rows:auto!important}' // the shell sizes an auto-height card as one 56 px row; HA sizes it by content
const boom = 'const boom = n => () => { throw new Error(`demo must never call hass.${n}`) }'

// A page for a target: the HA shell (file://) for ha targets, a blank page for wall, tv and e-ink. Returns the page.
export async function openPage(browser, target, bundlePath, { time = PHASES.day } = {}) {
  const ctx = await browser.newContext({
    viewport: { width: target.w, height: target.h }, deviceScaleFactor: target.dpr || 1, timezoneId: 'Europe/Berlin', locale: 'de-DE',
    reducedMotion: 'no-preference', hasTouch: false,
  })
  const page = await ctx.newPage()
  const errors = []
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
  page.on('pageerror', e => errors.push(String(e.stack || e).split('\n').slice(0, 3).join(' | ')))
  await page.clock.setFixedTime(new Date(time))
  if (target.host === 'wall') await page.setContent('<!doctype html><meta charset="utf-8"><body style="margin:0;background:#fff"></body>')
  else {
    const q = new URLSearchParams({ mode: target.mode || 'sections', cols: String(target.columns || 1), sidebar: target.sidebar || 'none', theme: target.theme })
    if (target.sections) q.set('sections', String(target.sections))
    if (target.zoom) q.set('zoom', String(target.zoom))
    if (target.sheet) q.set('sheet', '1')
    if (target.insets) q.set('inset', [target.insets.top, target.insets.right, target.insets.bottom, target.insets.left].join(','))
    await page.goto(`file://${SHELL}?${q}`)
    await page.addStyleTag({ content: SHELL_FIX })
  }
  await page.addScriptTag({ content: readFileSync(bundlePath, 'utf8') })
  if (target.host === 'wall') await page.evaluate(wallEnv, { insets: target.insets || null, visual: target.visual || null })
  page.__errors = errors
  return page
}

// runs in the page: safe-area insets (CSS env() cannot be emulated in headless Chromium, so the viewport box adds them
// the way the env() probe would) and a visual viewport that the test moves (URL bar shown or hidden)
function wallEnv({ insets, visual }) {
  if (visual) {
    const vv = new EventTarget()
    Object.assign(vv, { width: visual.w, height: visual.h, offsetLeft: 0, offsetTop: 0 })
    Object.defineProperty(window, 'visualViewport', { value: vv, configurable: true })
  }
  if (insets) {
    const real = window.viewportBox
    window.viewportBox = root => {
      const b = real(root)
      return { x: b.x + insets.left, y: b.y + insets.top, w: Math.max(0, b.w - insets.left - insets.right), h: Math.max(0, b.h - insets.top - insets.bottom), insets: { ...insets } }
    }
  }
}

// Mounts the card of a case (replacing the one of the last case) and waits until it is still. Runs in the page.
export async function mount(page, c) {
  const t = c.target
  const cfg = { type: 'custom:grafit-card', demo: c.household === 'v1' ? 'v1' : c.household, screen: t.screen, palette: c.palette }
  if (t.host === 'wall') cfg.display = 'wall'
  if (c.cameras === false) cfg.cameras = false
  const dark = t.theme === 'dark'
  await page.evaluate(async ({ cfg, grid, dark, editor, boomSrc, host, sheetOpen, cardSpec, mix }) => {
    const sleep = ms => new Promise(r => setTimeout(r, ms))
    window.__cards = null
    for (const old of document.querySelectorAll('grafit-card, grafit-room, grafit-media')) old.remove()
    if (window.GrafitShell) window.GrafitShell.clear()
    const boom = n => () => { throw new Error(`demo must never call hass.${n}`) }
    const hassOf = () => ({ states: {}, themes: { darkMode: dark }, callService: boom('callService'), callApi: boom('callApi'), callWS: boom('callWS'),
      connection: { subscribeMessage: boom('connection.subscribeMessage') } })
    // a card of the matrix: grid is { columns, rows } in the sections shell, rows 0 is a height by content
    const put = (tag, conf, g, section) => {
      const e = document.createElement(tag)
      if (editor) e.preview = true
      e.setConfig(conf)
      if (host === 'ha') {
        if (g) e.getGridOptions = () => ({ ...e.constructor.GRID, columns: g.columns, rows: g.rows || 'auto' })
        const cell = window.GrafitShell.place(e, section)
        cell.style.gridRow = g && g.rows ? 'auto' : ''
        if (g && g.rows) cell.style.height = `${g.rows * 56 + (g.rows - 1) * 8}px`
        e.__cell = cell
      } else document.body.append(e)
      e.hass = hassOf()
      if (e._demo && dark) { e._demo.api.themes = { darkMode: true }; e._demo.emit() }
      return e
    }
    let el
    if (mix) {
      // the cards of a composition, each in its section; the demo comes from the page switch (as for a room card), the home card also from its config
      const q = new URLSearchParams(location.search); q.set('grafit-demo', cfg.demo)
      history.replaceState(null, '', `${location.pathname}?${q}`)
      const cards = []
      for (const m of mix) {
        if (m.tag === 'tile') {
          // a plain HA tile card: 6 columns, 1 row, no grafit code
          const tile = document.createElement('div')
          tile.getGridOptions = () => ({ columns: 6, rows: 1 })
          tile.style.cssText = 'background:#fff;border-radius:12px;padding:8px'
          tile.textContent = 'Tile'
          window.GrafitShell.place(tile, m.section)
          continue
        }
        const conf = m.tag === 'grafit-card' ? { ...cfg } : { type: `custom:${m.tag}`, palette: cfg.palette, ...m.conf, ...(m.grid ? { grid_options: { columns: m.grid.columns, rows: m.grid.rows || 'auto' } } : {}) }
        const e = put(m.tag, conf, m.grid, m.section)
        if (!e.frame) Object.defineProperty(e, 'frame', { get() { return this.screenEl }, configurable: true })
        e.__tag = m.tag === 'grafit-card' ? m.tag : `${m.tag} ${Object.values(m.conf || {}).join(' ')}`
        cards.push(e)
      }
      window.__cards = cards
      el = cards[0]
    } else if (cardSpec) {
      // a room or media card; the guards read frame (the card host has it, the others show their screen)
      // room and media cards take no demo option: the page switch turns the demo on for them (as tests/a11y.mjs does)
      const q = new URLSearchParams(location.search); q.set('grafit-demo', cfg.demo)
      history.replaceState(null, '', `${location.pathname}?${q}`)
      const conf = (tag, area) => ({ type: `custom:${tag}`, palette: cfg.palette, ...(tag === 'grafit-room' ? { area } : {}) })
      const room = put(cardSpec.tag, conf(cardSpec.tag, cardSpec.area), grid)
      const next = cardSpec.neighbour ? put(cardSpec.neighbour, conf(cardSpec.neighbour), grid) : null
      el = cardSpec.measure === 'media' ? next : room
      if (!el.frame) Object.defineProperty(el, 'frame', { get() { return this.screenEl }, configurable: true })
      window.__cards = [room, next].filter(Boolean)
    } else el = put('grafit-card', cfg, grid)
    window.__cell = el.__cell
    window.__card = el
    await sleep(1500) // calendars and the forecast arrive through the world's async paths
    for (const e of window.__cards || [el]) if (e._demo) e._demo.stop() // the world ticks every second and would move the numbers under the measurement
  }, { cfg, grid: c.grid || null, dark, editor: t.host === 'editor', boomSrc: boom, host: t.host === 'wall' ? 'wall' : 'ha', sheetOpen: !!t.sheet, cardSpec: c.card || null, mix: c.mix || null })
}

// runs in the page: lets finite animations end (long loops stay), fonts and images load
export async function settle(page, { keepAnimations = false } = {}) {
  await page.evaluate(async keep => {
    const card = window.__card, sleep = ms => new Promise(r => setTimeout(r, ms))
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))
    const finite = a => { const t = a.effect && a.effect.getComputedTiming(); return t && Number.isFinite(t.endTime) && t.endTime <= 5000 }
    if (!keep) {
      const end = Date.now() + 3500
      while (Date.now() < end && card.root.getAnimations().some(a => finite(a) && a.playState === 'running')) await sleep(60)
      for (const a of card.root.getAnimations()) if (finite(a)) { try { a.finish() } catch (e) { /* infinite or detached */ } }
    } else await sleep(700)
    await sleep(150)
    await document.fonts.ready
    await Promise.race([sleep(1500), Promise.all([...card.root.querySelectorAll('img')].map(i => i.complete ? 0 : new Promise(r => { i.onload = i.onerror = r })))])
  }, keepAnimations)
}

// the phase of a case: the page clock moves to the time of the phase and the card renders again
export async function setPhase(page, phase) {
  await page.clock.setFixedTime(new Date(PHASES[phase]))
}

// the card under test of a composition (case.mix): the guards read window.__card; the card scrolls into the shell's view first
export async function pick(page, i) {
  return page.evaluate(i => {
    const e = window.__cards[i]
    window.__card = e; window.__cell = e.__cell
    e.__cell.scrollIntoView({ block: 'nearest' })
    return e.__tag
  }, i)
}
