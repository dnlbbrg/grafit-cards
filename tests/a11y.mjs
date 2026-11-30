// The accessibility guard (spec 12.3 guard 15), headless Chromium, demo households only: no token, no Home Assistant.
// Every card and every view of the card is mounted in the HA shell (tests/harness/ha-shell.html) or as the wall, and
// each is checked on its own:
//   axe        axe-core (pinned devDependency, loaded from node_modules) with the WCAG 2.0 to 2.2 A and AA rules reports nothing
//   tab        the Tab key walks the interactive elements in DOM order and, on the home card, in rank order (spec 4.1)
//   reach      every element that acts on a click (data-a, role button or slider) can take focus, itself or through an ancestor
//   focus      the focused element shows an outline of at least 2 px and at least 3:1 against what is behind it
//   state      with forced-colors or prefers-contrast emulated, keys in different states differ by border, text or
//              decoration, not only by colour (LED, pressed, offline)
//   reflow     at ha-zoom (200 %) no horizontal page scroll and no text cut at the side by a clipping box
// The second pass (forced-colors: active, then prefers-contrast: more) runs on a subset of the screens (PASSES).
// Not covered here: the e-ink screen (guard 13 owns it), vertical cut text at zoom (the rank fill decides it).
// Exit 1 on any finding, each printed as `<case>: <rule>: <detail>`; a case is `<house>/<screen>/<mode>/<card>`.
//
//   python3 tools/build-card.py && node tests/a11y.mjs [--bundle path] [--only substring] [--houses a,b] [--times day,night] [--list]
//
// The clock: the card reads new Date(), so every page gets a fixed clock (tests/lib/page-clock.mjs, Europe/Berlin) and the
// run no longer depends on the hour it starts. One fixed default time (day, 12:00) for every case; the households family
// (every screen) and flat (the legacy shell, the sweep screens) also run their card hosts (card.*, the ones that read the day phase) at 07:00 (morning),
// 19:00 (evening) and 01:00 (night), filed as `<house>/<screen>@<phase>/...`. Rooms, keys, glances and the media card do
// not read the phase, the second passes (forced colours, contrast) and the sheet run at the default time only.
//
// --bundle checks a locally built card (default dist/grafit-card.js), --only keeps the cases whose id contains the text,
// --times limits the phases (morning, day, evening, night), --houses limits the household sweep (default: every household on the two sweep screens, family elsewhere).
import { readFileSync, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { loadChromium, ROOT } from '../tools/demo-lib.mjs'
import { targets, shellQuery } from './screens.mjs'
import { HOME_RANK, LEGACY_RANK } from './lib/a11y-rank.mjs'
import { TZ, TIMES, DEFAULT_TIME, freezeClock } from './lib/page-clock.mjs'

const arg = (name, dflt = null) => { const i = process.argv.indexOf(name); return i < 0 ? dflt : process.argv[i + 1] ?? true }
const BUNDLE = arg('--bundle') || `${ROOT}dist/grafit-card.js`
const ONLY = arg('--only')
const SHELL = fileURLToPath(new URL('./harness/ha-shell.html', import.meta.url))
const AXE = `${ROOT}node_modules/axe-core/axe.min.js`
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']

const HOUSES = ['family', 'flat', 'studio', 'estate', 'empty', 'noareas', 'messy', 'us', 'sensors', 'longnames']
const houses = (arg('--houses') || HOUSES.join(',')).split(',')
// the phases the clock is fixed at (default: all four, see the top of the file)
const times = (arg('--times') || Object.keys(TIMES).join(',')).split(',')
for (const t of times) if (!TIMES[t]) throw new Error(`unknown --times ${t}: ${Object.keys(TIMES).join(', ')}`)
// the households that also run at the other times: family (the v2 home card) and flat (the legacy v1 shell, its own markup)
const PHASE_HOUSES = ['family', 'flat']
// screens that sweep every household; the other screens run the family household only
const SWEEP = new Set(['ha-desktop#0:light', 'ha-phone#0:dark'])
// screens that get the forced-colors and prefers-contrast passes on top of the normal one
const PASSES = new Set(['ha-desktop#0:dark', 'ha-phone#0:light', 'wall-1610#0:grafit'])
// HA screens of the matrix, the editor preview, the sheet screens and e-ink are left out: the editor is not a card,
// the notch screens repeat the phone with the shell's stub sheet, e-ink is guard 13. The garish theme is a third party's
// colours: the card cannot promise contrast on a magenta card background.
const HA_IDS = ['ha-phone', 'ha-phone-small', 'ha-phone-land', 'ha-zoom', 'ha-tablet-p', 'ha-tablet-l', 'ha-desktop', 'ha-masonry']
const WALL_IDS = ['wall-1610', 'wall-169', 'wall-43', 'wall-p', 'tv']
const VIEWS = ['now', 'rooms', 'media', 'weather', 'energy', 'house']
const TOPICS = ['now', 'lights', 'climate', 'security', 'energy', 'media', 'weather', 'agenda', 'house']
// grid rows a card gets in the shell (rows 'auto' has no height of its own in the stub)
const SPAN = { 'grafit-card': 10, 'grafit-room': 5, 'grafit-key': 1, 'grafit-glance': 6, 'grafit-media': 8 }

// runs in the page: helpers the checks share
const LIB = `(() => {
  const SEL = 'button:not([disabled]),a[href],input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"]),summary'
  const visible = el => { const r = el.getBoundingClientRect(), s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && !el.closest('[inert],[aria-hidden="true"]') }
  const cv = document.createElement('canvas').getContext('2d', { willReadFrequently: true })
  const rgba = c => { cv.clearRect(0, 0, 1, 1); cv.fillStyle = '#000'; cv.fillStyle = c; cv.fillRect(0, 0, 1, 1); const d = cv.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255] }
  const up = n => n.parentElement || (n.getRootNode && n.getRootNode().host) || null
  // the colour behind an element: backgrounds composited from the nearest opaque one down, white at the root
  const behind = el => {
    const layers = []
    for (let n = el; n; n = up(n)) { const c = rgba(getComputedStyle(n).backgroundColor); if (c[3] > 0) { layers.push(c); if (c[3] >= 1) break } }
    let out = [255, 255, 255]
    for (const c of layers.reverse()) out = out.map((v, i) => c[i] * c[3] + v * (1 - c[3]))
    return out
  }
  const lum = ([r, g, b]) => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4) }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b) }
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05) }
  const label = el => { const t = el.tagName.toLowerCase(), c = [...el.classList].slice(0, 2).map(x => '.' + x).join(''), a = el.dataset && el.dataset.a ? '[data-a=' + el.dataset.a + ']' : ''; return t + c + a }
  window.__a11y = { SEL, visible, rgba, behind, ratio, label }
})()`

// ---- page-side checks (each is a function whose source runs in the page; arguments are JSON) ----

// the tab stops the DOM promises, and the elements that act on a click but cannot be reached
function inspect(hostId) {
  const { SEL, visible, label } = window.__a11y
  const host = document.querySelector(`[data-a11y="${hostId}"]`), root = host.shadowRoot
  // on the tv screen the roving tabindex parks all but one element per region at -1, and the card's own Tab handler
  // (tvTab, spec guard 14) still walks every one of them in document order: those are stops too
  const sel = root.querySelector('[data-tv]') ? SEL + ',[tabindex="-1"]' : SEL
  const stops = [...root.querySelectorAll(sel)].filter(visible)
  const unreachable = []
  for (const el of root.querySelectorAll('[data-a],[role=button],[role=slider],[onclick]')) {
    if (!visible(el) || el.matches(sel) || el.parentElement.closest(sel)) continue
    // a container that carries data-a for its children (the key rows) holds a focusable stop itself
    if (el.querySelector(sel)) continue
    unreachable.push(label(el) + ' "' + (el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 24) + '"')
  }
  const pos = stops.filter(e => e.tabIndex > 0).map(label)
  window.__stops = stops
  return { stops: stops.length, unreachable, positive: pos, regions: [...root.querySelectorAll('[data-r]')].map(e => e.dataset.r) }
}

// where focus is now, as an index into __stops, with its outline measured
function where(hostId) {
  const { behind, ratio, label } = window.__a11y
  const host = document.querySelector(`[data-a11y="${hostId}"]`)
  if (host !== document.activeElement) return null
  const el = host.shadowRoot.activeElement
  if (!el) return null
  const s = getComputedStyle(el), r = window.__stops.indexOf(el)
  const seen = s.outlineStyle !== 'none' && s.outlineStyle !== 'hidden'
  const w = seen ? parseFloat(s.outlineWidth) : 0
  const oc = window.__a11y.rgba(s.outlineColor)
  // a ring set off from the element (positive outline-offset) lies on what surrounds it, not on the element's own fill
  const bg = parseFloat(s.outlineOffset) > 0 && s.outlineStyle !== 'none' ? behind(el.parentElement || host) : behind(el)
  const mix = oc.slice(0, 3).map((v, i) => v * oc[3] + bg[i] * (1 - oc[3]))
  const region = el.closest('[data-r]')
  return { i: r, name: label(el), w, ratio: ratio(mix, bg), style: s.outlineStyle, region: region ? region.dataset.r : null }
}

// keys of different states: the non-colour look of each
function stateLook(hostId) {
  const host = document.querySelector(`[data-a11y="${hostId}"]`)
  const out = []
  for (const k of host.shadowRoot.querySelectorAll('button.key[data-a=key]')) {
    const s = getComputedStyle(k), led = k.querySelector('.led'), ls = led && getComputedStyle(led)
    const flags = ['on', 'off-line', 'armed', 'err', 'unk', 'wait'].filter(c => k.classList.contains(c)).join('+') + '|' + k.getAttribute('aria-pressed')
    const kind = [...k.classList].find(c => c.startsWith('k-'))
    const side = e => ['Top', 'Right', 'Bottom', 'Left'].map(x => e[`border${x}Width`] + e[`border${x}Style`]).join(' ')
    const look = [side(s), s.textDecorationLine, s.fontWeight, s.outlineStyle, (k.querySelector('.ks') || {}).textContent, ls ? side(ls) + ls.borderRadius + ls.width : 'noled'].join('|')
    out.push({ kind, flags, look, name: k.getAttribute('aria-label') })
  }
  return out
}

// zoom: horizontal scroll and text cut at the side by a box that clips
function reflow(hostId) {
  const host = document.querySelector(`[data-a11y="${hostId}"]`), out = []
  const H = host.getBoundingClientRect()
  const clips = (el, host) => { const list = []; for (let n = el.parentElement; n; n = n.parentElement) { const c = getComputedStyle(n); if (c.overflowX !== 'visible' && c.overflowX !== 'auto' && c.overflowX !== 'scroll') list.push(n); if (n === host.shadowRoot.firstElementChild) break } return list }
  if (host.scrollWidth > host.clientWidth + 1) out.push(`host scrolls sideways (${host.scrollWidth} > ${host.clientWidth})`)
  const walk = document.createTreeWalker(host.shadowRoot, NodeFilter.SHOW_TEXT)
  const seen = new Set()
  for (let t = walk.nextNode(); t; t = walk.nextNode()) {
    if (!t.textContent.trim() || seen.has(t.parentElement)) continue
    const el = t.parentElement
    seen.add(el)
    if (!el.getClientRects().length || getComputedStyle(el).visibility === 'hidden' || el.closest('svg,[aria-hidden="true"]')) continue
    // text hidden for the eye but kept for screen readers (1 px box, clip-path inset(50%)) is not on screen, so it cannot leave the card
    let srOnly = false
    for (let n = el; n && n !== host.shadowRoot; n = n.parentElement) { const c = getComputedStyle(n), b = n.getBoundingClientRect(); if (c.clipPath === 'inset(50%)' && c.position === 'absolute' && b.width <= 1 && b.height <= 1) { srOnly = true; break } }
    if (srOnly) continue
    const range = document.createRange(); range.selectNodeContents(t)
    const r = range.getBoundingClientRect()
    if (!r.width) continue
    let scroller = false
    for (let n = el; n && n !== host.shadowRoot; n = n.parentElement) { const o = getComputedStyle(n).overflowX; if (o === 'auto' || o === 'scroll') scroller = true }
    if (scroller) continue // a sideways scroller shows the rest by scrolling
    if (r.right > H.right + 1 || r.left < H.left - 1) { out.push(`text leaves the card: "${t.textContent.trim().slice(0, 24)}"`); continue }
    for (const c of clips(el, host)) {
      const b = c.getBoundingClientRect(), s = getComputedStyle(c)
      if (s.textOverflow === 'ellipsis' || getComputedStyle(el).textOverflow === 'ellipsis' || s.webkitLineClamp !== 'none') continue
      if (r.right > b.right + 1 || r.left < b.left - 1) { out.push(`text cut at the side: "${t.textContent.trim().slice(0, 24)}" by ${window.__a11y.label(c)}`); break }
    }
  }
  return out
}

// ---- the runner ----
const findings = []
const add = (id, rule, detail) => findings.push({ id, rule, detail })

async function mountAll(page, spec, house, theme) {
  // spec: list of [tag, cfg, label]; returns the host ids placed
  return page.evaluate(async ({ spec, house, theme, shell }) => {
    const boom = n => () => { throw new Error(`demo must never call hass.${n}`) }
    const hass = () => ({ states: {}, callService: boom('callService'), callApi: boom('callApi'), callWS: boom('callWS'),
      connection: { subscribeMessage: boom('connection.subscribeMessage') }, themes: { darkMode: theme === 'dark' } })
    const ids = []
    for (const [tag, cfg, name, span, grid] of spec) {
      const el = document.createElement(tag)
      el.dataset.a11y = name
      el.setConfig({ type: `custom:${tag}`, ...cfg })
      if (grid) el.getGridOptions = () => ({ ...el.constructor.GRID, ...grid }) // a narrow column count or fixed rows, as HA writes it
      if (shell) { const cell = window.GrafitShell.place(el); if (span > 1 && !(el.getGridOptions && el.getGridOptions().rows)) cell.style.gridRow = `span ${span}` }
      else document.body.append(el)
      el.hass = hass()
      ids.push(name)
    }
    await new Promise(r => setTimeout(r, 1800))
    return ids
  }, { spec, house, theme, shell: spec.shell !== false })
}

async function plan(page) {
  return page.evaluate(() => {
    const el = document.querySelector('[data-a11y="probe"]'), p = el && el.plan
    if (!p) return null
    const kinds = {}
    for (const e of Object.values(p.entities)) if (!kinds[e.kind] && !e.secondaryOf) kinds[e.kind] = e.id
    return { rooms: (p.roomOrder || []).filter(id => p.rooms[id] && p.rooms[id].keys.length).slice(0, 3), kinds: Object.values(kinds).slice(0, 8) }
  })
}

async function checkHost(page, id, hostId, opts) {
  const run = async (mode, emu) => {
    const cid = `${id}/${mode}/${hostId}`
    // axe, per host, with its shadow tree
    const res = await page.evaluate(async ({ hostId, tags, emu }) => {
      const host = document.querySelector(`[data-a11y="${hostId}"]`)
      // colour is read at rest: a key still fading to the dark theme is mid-blend grey, which no one sees as a state (finite animations only)
      const roots = [document]; for (let i = 0; i < roots.length; i++) for (const e of roots[i].querySelectorAll('*')) if (e.shadowRoot) roots.push(e.shadowRoot)
      await Promise.all(roots.flatMap(r => r.getAnimations()).filter(a => isFinite(a.effect.getComputedTiming().endTime)).map(a => a.finished.catch(() => {})))
      const r = await axe.run({ include: [[`[data-a11y="${hostId}"]`]] }, { runOnly: { type: 'tag', values: tags }, resultTypes: ['violations'], rules: emu ? { 'color-contrast': { enabled: false } } : {} })
      return r.violations.map(v => ({ rule: v.id, impact: v.impact, nodes: v.nodes.slice(0, 3).map(n => `${n.target.flat().join(' >> ')} :: ${(n.failureSummary || '').split('\n').slice(1, 2).join('').trim().slice(0, 140)}${(n.any || []).flatMap(c => c.relatedNodes || []).slice(0, 2).map(r => ` [related: ${r.target.flat().join(' >> ')}]`).join('')}`), count: v.nodes.length }))
    }, { hostId, tags: TAGS, emu: !!emu })
    for (const v of res) add(cid, `axe:${v.rule}`, `${v.count} node(s), ${v.impact}: ${v.nodes.join(' | ')}`)

    const info = await page.evaluate(inspect, hostId)
    if (info.unreachable.length) add(cid, 'reach', `${info.unreachable.length} element(s) act on click but cannot take focus: ${info.unreachable.slice(0, 4).join('; ')}`)
    for (const p of info.positive) add(cid, 'tab', `positive tabindex on ${p}`)

    // walk the Tab key from a sentinel before the card
    await page.evaluate(hid => {
      const host = document.querySelector(`[data-a11y="${hid}"]`)
      let s = document.getElementById('a11y-sentinel')
      if (!s) { s = document.createElement('button'); s.id = 'a11y-sentinel'; s.textContent = 'start'; s.style.cssText = 'position:fixed;left:0;top:0;width:1px;height:1px;opacity:0' }
      host.before(s)
      host.scrollIntoView({ block: 'center' })
      s.focus()
    }, hostId)
    const walked = []
    for (let n = 0; n < info.stops + 3; n++) {
      await page.keyboard.press('Tab')
      const w = await page.evaluate(where, hostId)
      if (!w) break
      walked.push(w)
    }
    const order = walked.map(w => w.i)
    const want = [...order.keys()].map((_, k) => k)
    if (info.stops && walked.length !== info.stops) add(cid, 'tab', `Tab reached ${walked.length} of ${info.stops} interactive elements`)
    else if (order.some((v, k) => v !== want[k])) add(cid, 'tab', `Tab order differs from DOM order: ${order.join(',')}`)
    if (opts.rank) {
      const RANK = info.regions.some(r => LEGACY_RANK.includes(r) && !HOME_RANK.includes(r)) ? LEGACY_RANK : HOME_RANK
      const idx = walked.map(w => RANK.indexOf(w.region))
      if (idx.some((v, k) => k && v < idx[k - 1])) add(cid, 'tab', `Tab order differs from rank order: ${walked.map(w => w.region).join(',')}`)
      const regs = info.regions.map(r => RANK.indexOf(r)).filter(v => v >= 0)
      if (regs.some((v, k) => k && v < regs[k - 1])) add(cid, 'tab', `regions are not in rank order in the DOM: ${info.regions.join(',')}`)
    }
    for (const w of walked) {
      if (w.w < 2) add(cid, 'focus', `no outline of 2 px on ${w.name} (${w.style} ${w.w}px)`)
      else if (w.ratio < 3) add(cid, 'focus', `outline contrast ${w.ratio.toFixed(2)}:1 on ${w.name}`)
    }
    if (emu) {
      const looks = await page.evaluate(stateLook, hostId)
      const byKind = new Map()
      for (const l of looks) { if (!byKind.has(l.kind)) byKind.set(l.kind, new Map()); const m = byKind.get(l.kind); if (!m.has(l.flags)) m.set(l.flags, l) }
      for (const [kind, m] of byKind) {
        const flags = [...m.values()]
        for (let a = 0; a < flags.length; a++) for (let b = a + 1; b < flags.length; b++) {
          if (flags[a].look === flags[b].look) add(cid, 'state', `${kind} states "${flags[a].flags}" and "${flags[b].flags}" look the same without colour`)
        }
      }
    }
    if (opts.zoom) { const m = await page.evaluate(reflow, hostId); if (m.length) add(cid, 'reflow', `${m.length} finding(s): ${m.slice(0, 3).join('; ')}`) }
  }
  await run('normal', false)
  if (opts.passes) {
    for (const [mode, emu] of [['forced', { forcedColors: 'active' }], ['contrast', { contrast: 'more' }]]) {
      await page.emulateMedia(emu)
      await run(mode, true)
      await page.emulateMedia({ forcedColors: 'none', contrast: 'no-preference' })
    }
  }
}
export async function openPage(browser, t, house, time = DEFAULT_TIME) {
  // page zoom as a browser does it: the CSS viewport shrinks to w / zoom, the pixels per CSS px grow by zoom
  const z = t.zoom || 1
  const ctx = await browser.newContext({ viewport: { width: Math.round(t.w / z), height: Math.round(t.h / z) }, deviceScaleFactor: (t.dpr || 1) * z, timezoneId: TZ })
  const page = await ctx.newPage()
  await freezeClock(page, time)
  const errors = []
  page.on('pageerror', e => errors.push(String(e.stack || e).split('\n').slice(0, 3).join(' | ')))
  if (t.host === 'ha') await page.goto(`file://${SHELL}?${shellQuery({ ...t, zoom: 0 })}&grafit-demo=${house}`) // the page switch turns the demo on for every card
  else await page.setContent('<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><title>wall</title><body style="margin:0">')
  await page.addScriptTag({ content: readFileSync(BUNDLE, 'utf8') })
  await page.addScriptTag({ path: AXE })
  await page.addScriptTag({ content: `window.__lib = ${LIB}` })
  return { page, ctx, errors }
}

// time: the phase the page clock is fixed at; any other than the default runs the card hosts only (see the top of the file)
async function runHA(browser, t, house, list, time = DEFAULT_TIME) {
  const extra = time !== DEFAULT_TIME
  const id = `${house}/${t.key}${extra ? `@${time}` : ''}`
  const { page, ctx, errors } = await openPage(browser, t, house, time)
  try {
    await mountAll(page, [['grafit-card', { view: 'now' }, 'probe', SPAN['grafit-card']]], house, t.theme)
    const p = await plan(page)
    const spec = []
    for (const v of VIEWS) if (v !== 'now') spec.push(['grafit-card', { view: v }, `card.${v}`, SPAN['grafit-card']])
    for (const a of (p ? p.rooms : [])) spec.push(['grafit-room', { area: a }, `room.${a}`, SPAN['grafit-room']])
    ;(p ? p.kinds : []).forEach((k, i) => spec.push(['grafit-key', { entity: k, grid_options: { rows: i ? 1 : 3 } }, `key.${k}`, i ? 1 : 3]))
    for (const tp of TOPICS) spec.push(['grafit-glance', { topic: tp }, `glance.${tp}`, SPAN['grafit-glance']])
    spec.push(['grafit-media', {}, 'media', SPAN['grafit-media']])
    if (house === 'longnames') {
      // long names (guard 17): narrow room cards of 3 and 6 columns, and a fixed 5 row room card next to a media card
      for (const a of (p ? p.rooms : [])) for (const c of [3, 6]) spec.push(['grafit-room', { area: a }, `room.${a}.${c}col`, SPAN['grafit-room'], { columns: c, rows: 'auto' }])
      for (const a of (p ? p.rooms : [])) spec.push(['grafit-room', { area: a }, `room.${a}.rows5`, 5, { columns: 6, rows: 5 }], ['grafit-media', {}, `media.beside.${a}`, SPAN['grafit-media'], { columns: 6 }])
    }
    // the rooms, keys, glances and media card do not read the phase: at a time other than the default only the cards run
    const ids = await mountAll(page, extra ? spec.filter(x => x[2].startsWith('card.')) : spec, house, t.theme)
    const hosts = ['probe', ...ids]
    const opts = { passes: !extra && PASSES.has(t.key) && house === 'family', zoom: !!t.zoom }
    for (const h of hosts) {
      const name = h === 'probe' ? 'card.now' : h
      if (ONLY && !`${id}/${name}`.includes(ONLY)) continue
      list.push(`${id}/${name}`)
      if (arg('--list')) continue
      await checkHost(page, id, h, { ...opts, rank: h === 'probe' })
      const renamed = findings.filter(f => f.id.endsWith('/probe')); renamed.forEach(f => { f.id = f.id.replace(/\/probe$/, '/card.now') })
    }
    // a sheet: holding a key opens it; the sheet is a dialog with its own tab loop
    if (!arg('--list') && !extra && house === 'family' && (!ONLY || `${id}/normal/sheet`.includes(ONLY))) await checkSheet(page, id)
  } catch (e) { add(id, 'run', String(e.stack || e).split('\n').slice(0, 3).join(' | ')) }
  for (const e of errors) add(id, 'pageerror', e)
  await ctx.close()
}

async function checkSheet(page, id) {
  const cid = `${id}/normal/sheet`
  // the first light key of any card on the page (the home keys are scenes, which have no sheet)
  const hid = await page.evaluate(async () => {
    for (const host of document.querySelectorAll('[data-a11y]')) {
      const k = host.shadowRoot && host.shadowRoot.querySelector('button.key.k-light[data-a=key]')
      if (!k) continue
      host.scrollIntoView({ block: 'center' })
      const b = k.getBoundingClientRect(), at = { bubbles: true, composed: true, clientX: b.left + 5, clientY: b.top + 5, button: 0 }
      k.dispatchEvent(new PointerEvent('pointerdown', at)) // a 500 ms hold opens the sheet
      await new Promise(r => setTimeout(r, 800))
      k.dispatchEvent(new PointerEvent('pointerup', at))
      await new Promise(r => setTimeout(r, 400))
      return host.shadowRoot.querySelector('[role=dialog]') ? host.dataset.a11y : null
    }
    return null
  })
  if (!hid) { add(cid, 'sheet', 'holding a light key opened no dialog'); return }
  const res = await page.evaluate(async hid => {
    const host = document.querySelector(`[data-a11y="${hid}"]`)
    const r = await axe.run({ include: [[`[data-a11y="${hid}"]`]] }, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] }, resultTypes: ['violations'] })
    const dlg = host.shadowRoot.querySelector('[role=dialog]'), a = host.shadowRoot.activeElement
    return { v: r.violations.map(v => ({ rule: v.id, count: v.nodes.length, node: v.nodes[0].target.flat().join(' >> ') })), inside: !!(a && dlg.contains(a)) }
  }, hid)
  for (const v of res.v) add(cid, `axe:${v.rule}`, `${v.count} node(s): ${v.node}`)
  if (!res.inside) add(cid, 'focus', 'focus is not inside the dialog after it opened')
  // Tab must stay inside the dialog; Escape closes it
  let out = false
  for (let n = 0; n < 12; n++) {
    await page.keyboard.press('Tab')
    out = out || await page.evaluate(hid => { const h = document.querySelector(`[data-a11y="${hid}"]`), a = h.shadowRoot.activeElement; return document.activeElement !== h || !a || !h.shadowRoot.querySelector('[role=dialog]').contains(a) }, hid)
  }
  if (out) add(cid, 'tab', 'Tab leaves the open dialog')
  await page.keyboard.press('Escape')
  await page.waitForTimeout(500)
  const closed = await page.evaluate(hid => !document.querySelector(`[data-a11y="${hid}"]`).shadowRoot.querySelector('[role=dialog]'), hid)
  if (!closed) add(cid, 'sheet', 'Escape does not close the dialog')
}

async function runWall(browser, t, list, time = DEFAULT_TIME) {
  for (const view of VIEWS) {
    const id = `family/${t.key}${time !== DEFAULT_TIME ? `@${time}` : ''}`
    const name = `card.${view}`
    if (ONLY && !`${id}/${name}`.includes(ONLY)) continue
    list.push(`${id}/${name}`)
    if (arg('--list')) continue
    const { page, ctx, errors } = await openPage(browser, t, 'family', time)
    try {
      await page.evaluate(async ({ view, screen }) => {
        const boom = n => () => { throw new Error(`demo must never call hass.${n}`) }
        const el = document.createElement('grafit-card')
        el.dataset.a11y = 'wall'
        el.setConfig({ type: 'custom:grafit-card', demo: 'family', display: 'wall', view, screen })
        document.body.append(el)
        el.hass = { states: {}, callService: boom('callService'), callApi: boom('callApi'), callWS: boom('callWS'), connection: { subscribeMessage: boom('connection.subscribeMessage') }, themes: { darkMode: false } }
        await new Promise(r => setTimeout(r, 2200))
      }, { view, screen: t.screen })
      const key = t.key
      const passes = PASSES.has(key) && time === DEFAULT_TIME
      // checkHost files under `<id>/<mode>/<hostId>`: the wall host is named after the view
      // the wall draws into a shadow root of its own overlay element (card.host), that element is the one to check
      await page.evaluate(n => { const c = document.querySelector('[data-a11y="wall"]'); if (!c.host) throw new Error('no wall overlay'); c.host.dataset.a11y = n; c.removeAttribute('data-a11y') }, name)
      await checkHost(page, id, name, { passes, zoom: false, rank: view === 'now' })
    } catch (e) { add(`${id}/${name}`, 'run', String(e.stack || e).split('\n').slice(0, 3).join(' | ')) }
    for (const e of errors) add(`${id}/${name}`, 'pageerror', e)
    await ctx.close()
  }
}

async function main() {
  if (!existsSync(BUNDLE)) throw new Error(`no bundle at ${BUNDLE}: run python3 tools/build-card.py`)
  const browser = await (await loadChromium()).launch({ headless: true })
  const list = []
  const all = targets().filter(t => t.theme !== 'garish')
  for (const t of all.filter(t => HA_IDS.includes(t.id))) {
    for (const house of SWEEP.has(t.key) ? houses : ['family', 'longnames']) {
      if (!houses.includes(house) || (ONLY && !(`${house}/${t.key}/`.includes(ONLY) || ONLY.startsWith(`${house}/${t.key}/`) || ONLY.length < `${house}/${t.key}`.length))) continue
      for (const time of times) if (time === DEFAULT_TIME || PHASE_HOUSES.includes(house)) await runHA(browser, t, house, list, time)
    }
  }
  for (const t of all.filter(t => WALL_IDS.includes(t.id) && t.key.includes('#0:') && (!ONLY || ONLY.startsWith(`family/${t.key}/`) || ONLY.length < `family/${t.key}`.length))) for (const time of times) await runWall(browser, t, list, time)
  await browser.close()
  if (arg('--list')) { console.log(list.join('\n')); return }
  const byRule = {}
  for (const f of findings) { console.log(`${f.id}: ${f.rule}: ${f.detail}`); byRule[f.rule] = (byRule[f.rule] || 0) + 1 }
  console.log(`a11y: ${list.length} case(s), ${findings.length} finding(s)${findings.length ? ' ' + JSON.stringify(byRule) : ''}`)
  if (findings.length) process.exitCode = 1
}
// imported by tests/a11y-clock.test.mjs, which only needs openPage: the run starts when this file is the entry point
if (process.argv[1] === fileURLToPath(import.meta.url)) await main()
