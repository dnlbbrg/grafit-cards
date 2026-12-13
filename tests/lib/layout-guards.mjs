// The in-page guards of tests/layout.mjs (spec 12.3). `guards` is serialized into the page: it uses nothing outside itself.
// It measures window.__card (a grafit-card in the shadow DOM) and returns [{ g, what, px }], g being the guard number.
// Guards 6, 13 (pixels) and 14 (keyboard) need the browser from outside: see layout.mjs.

// What is meant to move, sit outside or overlap, each with its reason. Nothing else is ignored.
export const ALLOW = [
  { name: 'clock digits', selector: '.digits', guards: [2, 18], reason: 'the big digits are set with negative spacing: their advance boxes touch the colon, the ink does not' },
  { name: 'leaving', gone: true, reason: 'a node that animates out keeps its box until the animation ends (morph leave marks it _gone)' },
  { name: 'toast', selector: '[data-r="toast"]', guards: [2, 18], reason: 'a toast is a transient layer drawn over the view on purpose' },
  { name: 'tab row', selector: '[data-r="head"] .nav', guards: [1, 2], reason: 'a tab row wider than the screen scrolls and snaps on purpose (pages.css, the wall head), a fade at the edge tells it' },
  { name: 'people clause', selector: '.mast .mast-pp', guards: [3], reason: 'a link inside the masthead sentence keeps the line height of the sentence (WCAG 2.5.8 inline exception); the 48 px target to the same sheet is the People row of the house glance' },
  { name: 'layers', selector: '[data-r="ov"], [data-r="dlg"], .sheet-scrim', guards: [2, 7, 18, 19], reason: 'sheets and dialogs are layers over the view and scroll their long text on purpose' },
]

export function guards({ allow, target, c }) {
  const card = window.__card, F = card.frame.getBoundingClientRect(), TOL = 1
  const wall = card.hostKind() === 'wall', hostEl = wall ? card.frame : card
  const H = hostEl.getBoundingClientRect()
  const cs = e => getComputedStyle(e)
  const fails = []
  const fail = (g, what, px) => fails.push({ g, what, px })
  const hasGone = el => { for (let n = el; n && n !== card.frame; n = n.parentElement) if (n._gone) return true; return false }
  const allowed = (el, g) => allow.some(a => (!a.guards || a.guards.includes(g)) && (a.gone ? hasGone(el) : el.closest(a.selector)))
  const opC = new Map()
  const opOf = el => {
    if (!el || el === card.frame) return 1
    if (!opC.has(el)) opC.set(el, opOf(el.parentElement) * (parseFloat(cs(el).opacity) || 0))
    return opC.get(el)
  }
  const shown = el => cs(el).visibility !== 'hidden' && opOf(el) > 0
  const name = el => {
    const t = el.tagName.toLowerCase(), k = [...el.classList].slice(0, 2).map(x => `.${x}`).join('')
    const p = el.parentElement && el.parentElement !== card.frame ? `${el.parentElement.tagName.toLowerCase()}${[...el.parentElement.classList].slice(0, 1).map(x => `.${x}`).join('')} > ` : ''
    return `${p}${t}${k}`
  }
  const own = el => [...el.childNodes].filter(n => n.nodeType === 3 && n.textContent.trim())
  const snip = el => own(el).map(n => n.textContent.trim()).join(' ').slice(0, 28)
  const lbl = el => `${name(el)}${snip(el) ? ` "${snip(el)}"` : el.getAttribute('data-p') ? ` [${el.getAttribute('data-p').slice(0, 24)}]` : ''}`
  const clippers = (start, includeSelf) => {
    const out = []
    let cur = includeSelf ? start : start.parentElement, place = includeSelf ? 'static' : cs(start).position
    while (cur && cur !== card.frame) {
      const k = cs(cur), contains = k.position !== 'static' || k.transform !== 'none' || k.filter !== 'none'
      if (place === 'fixed') break
      if (place === 'absolute' && !contains) { cur = cur.parentElement; continue }
      if (k.display !== 'inline' && k.display !== 'contents' && (k.overflowX !== 'visible' || k.overflowY !== 'visible')) {
        const r = cur.getBoundingClientRect()
        // clientWidth and clientLeft are unzoomed CSS px, the rect is in screen px: scale the client box by the ratio
        // (page zoom, transforms), or at 200 % the right edge of every clip lands at half the width
        const sx = cur.offsetWidth > 0 ? r.width / cur.offsetWidth : 1, sy = cur.offsetHeight > 0 ? r.height / cur.offsetHeight : 1
        const b = cur instanceof SVGElement ? { l: r.left, t: r.top, r: r.right, b: r.bottom } : { l: r.left + cur.clientLeft * sx, t: r.top + cur.clientTop * sy, r: r.left + (cur.clientLeft + cur.clientWidth) * sx, b: r.top + (cur.clientTop + cur.clientHeight) * sy }
        out.push({ el: cur, x: k.overflowX !== 'visible', y: k.overflowY !== 'visible', box: b })
      }
      place = k.position
      cur = cur.parentElement
    }
    return out
  }
  const cut = (r, list) => {
    let { left: l, top: t, right: rr, bottom: b } = r
    for (const k of list) { if (k.x) { l = Math.max(l, k.box.l); rr = Math.min(rr, k.box.r) } if (k.y) { t = Math.max(t, k.box.t); b = Math.min(b, k.box.b) } }
    return rr - l > 0 && b - t > 0 ? { left: l, top: t, right: rr, bottom: b } : null
  }
  const inter = (a, b) => ({ w: Math.min(a.right, b.right) - Math.max(a.left, b.left), h: Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) })
  const outside = (r, B = H) => Math.max(B.left - r.left, r.right - B.right, B.top - r.top, r.bottom - B.bottom)
  const zoom = target.zoom || 1

  const modal = !!card.root.querySelector('[data-r="ov"] .ov, [data-r="dlg"] .dlg')
  const all = [...card.frame.querySelectorAll('*')].filter(e => !['STYLE', 'SCRIPT'].includes(e.tagName) && shown(e) && e.getClientRects().length)

  // text leaves: own text, glyph rectangles, and the part a clip leaves visible
  const leaves = []
  for (const el of all) {
    const nodes = own(el)
    if (!nodes.length) continue
    const clips = clippers(el, true), raw = []
    for (const n of nodes) { const rg = document.createRange(); rg.selectNodeContents(n); raw.push(...[...rg.getClientRects()].filter(r => r.width > 0 && r.height > 0)) }
    const vis = raw.map(r => cut(r, clips)).filter(Boolean).map(r => { const d = (r.bottom - r.top) * 0.2; return { left: r.left, right: r.right, top: r.top + d, bottom: r.bottom - d } })
    if (raw.length) leaves.push({ el, raw, vis, clips })
  }
  const INTERACTIVE = 'button, a[href], [data-a], [data-hold], [data-slider], [role="button"], [role="slider"], [role="switch"], [role="tab"], input, select, textarea, [tabindex]:not([tabindex="-1"])'
  const acts = all.filter(e => e.matches(INTERACTIVE) && !hasGone(e) && cs(e).pointerEvents !== 'none')
    .map(el => ({ el, r: el.getBoundingClientRect(), vis: cut(el.getBoundingClientRect(), clippers(el, false)) })).filter(a => a.r.width > 0 && a.r.height > 0 && a.vis)
  const capped = new Map()
  const cap = (g, what, px) => { const n = (capped.get(g) || 0) + 1; capped.set(g, n); if (n <= 12) fail(g, what, px); else if (n === 13) fail(g, 'more of this guard in this case', 0) }

  // 1 text overflows its box
  const NO_ELLIPSIS = '.dg, .digits, .date span:first-child, [data-tw], .status b, .wx .t, .t, .ks, .ks span, .st'
  const TITLE = '.kn, .rm-title, .row b, .row h3, .scene h3, .first h2'
  const truncated = el => { for (let n = el, i = 0; n && n !== card.frame && i < 3; n = n.parentElement, i++) if (cs(n).textOverflow === 'ellipsis' && n.scrollWidth - n.clientWidth > 0.5) return true; return false }
  const clipOk = (k, vertical) => cs(k).textOverflow === 'ellipsis' || (cs(k).webkitLineClamp && cs(k).webkitLineClamp !== 'none') || (vertical && ['auto', 'scroll'].includes(cs(k).overflowY))
  const seenClip = new Set()
  for (const l of leaves) {
    if (allowed(l.el, 1) || (modal && !l.el.closest('[data-r="ov"],[data-r="dlg"]'))) continue
    const e = l.el, k = cs(e)
    if (k.display !== 'inline' && k.overflowX !== 'visible' && e.scrollWidth - e.clientWidth > TOL && !clipOk(e) && !seenClip.has(e)) { seenClip.add(e); cap(1, `text wider than its box: ${lbl(e)}`, Math.round(e.scrollWidth - e.clientWidth)) }
    const u = { left: Math.min(...l.raw.map(r => r.left)), right: Math.max(...l.raw.map(r => r.right)), top: Math.min(...l.raw.map(r => r.top)), bottom: Math.max(...l.raw.map(r => r.bottom)) }
    const d = (u.bottom - u.top) * 0.2
    for (const kk of l.clips) {
      const cx = kk.x && Math.max(u.right - kk.box.r, kk.box.l - u.left), cy = kk.y && Math.max(u.bottom - d - kk.box.b, kk.box.t - (u.top + d))
      if (!(cx > TOL || cy > TOL)) continue
      if (!clipOk(kk.el, !(cx > TOL)) && !seenClip.has(kk.el)) { seenClip.add(kk.el); cap(1, `text cut by ${name(kk.el)}: ${lbl(e)}${cx > TOL ? '' : ' (cut below)'}`, Math.round(cx > TOL ? cx : cy)) }
      break
    }
    const px = Math.max(0, ...l.vis.map(r => outside(r)))
    if (px > TOL) cap(1, `text outside the card: ${lbl(e)}`, Math.round(px))
    if (e.matches(NO_ELLIPSIS) && truncated(e)) cap(1, `ellipsis on a clock, temperature or state figure: ${lbl(e)}`, Math.round(e.scrollWidth - e.clientWidth))
    if (card.screenEl.dataset.w !== 'xs' && e.matches(TITLE) && own(e).map(n => n.textContent.trim()).join(' ').length <= 24 && truncated(e)) cap(1, `room title ellipsis at ${card.screenEl.dataset.w}: ${lbl(e)}`, Math.round(e.scrollWidth - e.clientWidth))
  }

  // 2 overlap, page scroll, nested scroll
  const live = leaves.filter(l => !allowed(l.el, 2) && (!modal || l.el.closest('[data-r="ov"],[data-r="dlg"]')))
  const seen = new Set()
  for (let i = 0; i < live.length; i++) for (let j = i + 1; j < live.length; j++) {
    const a = live[i], b = live[j]
    if (a.el.contains(b.el) || b.el.contains(a.el)) continue
    for (const ra of a.vis) {
      const hit = b.vis.map(rb => inter(ra, rb)).find(x => x.w > TOL && x.h > TOL)
      if (hit) { if (!seen.has(`${i}-${j}`)) { seen.add(`${i}-${j}`); cap(2, `text overlaps text: ${lbl(a.el)} x ${lbl(b.el)}`, `${Math.round(hit.w)}x${Math.round(hit.h)}`) } break }
    }
  }
  // 18 text overlaps text: the visible Range rects of two text leaves (no inset) cross by more than 2 px in both axes; a node
  // and its ancestors or descendants are never a pair. Guard 2 insets the rects by a fifth: this one takes them as they are.
  const live18 = leaves.filter(l => !allowed(l.el, 18) && (!modal || l.el.closest('[data-r="ov"],[data-r="dlg"]')))
    .map(l => ({ el: l.el, rects: l.raw.map(r => cut(r, l.clips)).filter(Boolean) })).filter(l => l.rects.length)
  for (let i = 0; i < live18.length; i++) for (let j = i + 1; j < live18.length; j++) {
    const a = live18[i], b = live18[j]
    if (a.el.contains(b.el) || b.el.contains(a.el)) continue
    for (const ra of a.rects) {
      const hit = b.rects.map(rb => inter(ra, rb)).find(x => x.w > 2 && x.h > 2)
      if (hit) { cap(18, `text overlaps text: ${lbl(a.el)} x ${lbl(b.el)}`, `${Math.round(hit.w)}x${Math.round(hit.h)}`); break }
    }
  }
  // 19 clipped by a fixed card height: text lies below the bottom of a host whose height is fixed (grid rows, or a height set on it)
  const fixedHeight = !wall && !!(card.style.height || (card.__cell && card.__cell.style.height))
  if (fixedHeight) {
    const low = new Set()
    for (const l of leaves) {
      if (allowed(l.el, 19) || low.has(l.el) || (modal && !l.el.closest('[data-r="ov"],[data-r="dlg"]'))) continue
      const px = Math.max(...l.vis.map(r => r.bottom - H.bottom))
      if (px > TOL) { low.add(l.el); cap(19, `text below the fixed card height: ${lbl(l.el)}`, Math.round(px)) }
    }
  }
  const ac = acts.filter(a => !allowed(a.el, 2) && (!modal || a.el.closest('[data-r="ov"],[data-r="dlg"]')))
  for (let i = 0; i < ac.length; i++) for (let j = i + 1; j < ac.length; j++) {
    const a = ac[i], b = ac[j]
    if (a.el.contains(b.el) || b.el.contains(a.el)) continue
    const x = inter(a.vis, b.vis)
    if (x.w > TOL && x.h > TOL) cap(2, `interactive boxes overlap: ${lbl(a.el)} x ${lbl(b.el)}`, `${Math.round(x.w)}x${Math.round(x.h)}`)
  }
  for (const l of live) for (const a of ac) {
    if (a.el.contains(l.el)) continue
    const hit = l.vis.map(v => inter(v, a.vis)).find(x => x.w > TOL && x.h > TOL)
    if (hit) cap(2, `text on an interactive box: ${lbl(l.el)} on ${lbl(a.el)}`, `${Math.round(hit.w)}x${Math.round(hit.h)}`)
  }
  const blocks = [...card.root.querySelectorAll('[data-r]')].filter(w => !allowed(w, 2)).map(w => ({ id: w.dataset.r, items: [...w.children].filter(x => shown(x) && x.getBoundingClientRect().width > 0 && x.getBoundingClientRect().height > 0) }))
  for (let i = 0; i < blocks.length; i++) for (let j = i + 1; j < blocks.length; j++) for (const a of blocks[i].items) for (const b of blocks[j].items) {
    const ra = cut(a.getBoundingClientRect(), clippers(a, false)), rb = cut(b.getBoundingClientRect(), clippers(b, false))
    if (!ra || !rb) continue
    const x = inter(ra, rb)
    if (x.w > TOL && x.h > TOL) cap(2, `regions overlap: ${blocks[i].id} (${name(a)}) x ${blocks[j].id} (${name(b)})`, `${Math.round(x.w)}x${Math.round(x.h)}`)
  }
  const de = document.documentElement
  if (de.scrollWidth - de.clientWidth > TOL) fail(2, 'the page scrolls horizontally', de.scrollWidth - de.clientWidth)
  for (const el of [card, card.frame, card.screenEl, document.getElementById('main')].filter(Boolean)) if (el.scrollWidth - el.clientWidth > TOL && cs(el).overflowX !== 'visible') cap(2, `horizontal scroll in ${name(el)}`, el.scrollWidth - el.clientWidth)
  for (const el of all) {
    if (allowed(el, 2)) continue
    const k = cs(el)
    if (!['auto', 'scroll'].includes(k.overflowY) && !['auto', 'scroll'].includes(k.overflowX)) continue
    if (el.scrollHeight - el.clientHeight > TOL || el.scrollWidth - el.clientWidth > TOL) cap(2, `nested scroll in ${name(el)}`, Math.max(el.scrollHeight - el.clientHeight, el.scrollWidth - el.clientWidth))
  }

  // 3 interactive boxes 48 x 48 and 8 px apart
  for (const a of acts) {
    if (allowed(a.el, 3) || (modal && !a.el.closest('[data-r="ov"],[data-r="dlg"]'))) continue
    if (a.vis.right - a.vis.left < 48 - 0.5 || a.vis.bottom - a.vis.top < 48 - 0.5) cap(3, `interactive box under 48x48: ${lbl(a.el)}`, `${Math.round(a.vis.right - a.vis.left)}x${Math.round(a.vis.bottom - a.vis.top)}`)
  }
  const ac3 = acts.filter(a => !allowed(a.el, 3) && (!modal || a.el.closest('[data-r="ov"],[data-r="dlg"]')))
  for (let i = 0; i < ac3.length; i++) for (let j = i + 1; j < ac3.length; j++) {
    const a = ac3[i], b = ac3[j]
    if (a.el.contains(b.el) || b.el.contains(a.el)) continue
    const x = inter(a.vis, b.vis)
    const sep = Math.max(-x.w, -x.h) // the larger gap along one axis; a diagonal neighbour counts by it
    if (x.w > 0 && x.h > 0) continue // overlap is guard 2
    if (sep < 8 - 0.5) cap(3, `interactive boxes closer than 8 px: ${lbl(a.el)} and ${lbl(b.el)}`, Math.round(sep))
  }

  // 4 text size
  const min = target.screen === 'eink' ? 16 : 12
  for (const l of leaves) {
    if (allowed(l.el, 4)) continue
    let fs = parseFloat(cs(l.el).fontSize)
    if (l.el instanceof SVGElement && l.el.getScreenCTM) fs *= l.el.getScreenCTM().a
    if (fs < min - 0.01) cap(4, `text ${fs.toFixed(1)} px, under ${min}: ${lbl(l.el)}`, Math.round(fs * 10) / 10)
  }

  // 5 contrast
  const cv = document.createElement('canvas'); cv.width = cv.height = 1
  const g2 = cv.getContext('2d', { willReadFrequently: true })
  const rgba = col => { g2.clearRect(0, 0, 1, 1); g2.fillStyle = '#000'; g2.fillStyle = col; g2.fillRect(0, 0, 1, 1); const d = g2.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255] }
  // premultiplied canvas readback loses precision at low alpha; the colors here are opaque or near opaque
  const over = (top, bot) => { const a = top[3]; return [0, 1, 2].map(i => top[i] * a + bot[i] * (1 - a)).concat([1]) }
  const lum = ([r, g, b]) => { const f = x => { x /= 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4) }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b) }
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05) }
  const bgOf = el => { // null when an image or gradient lies under it
    const layers = []
    for (let n = el; n; n = n.parentElement || (n.getRootNode() && n.getRootNode().host)) {
      const k = cs(n)
      if (k.backgroundImage !== 'none') return null
      const col = rgba(k.backgroundColor)
      if (col[3] > 0) { layers.push(col); if (col[3] >= 0.99) break }
    }
    return layers.reduceRight((b, l) => over(l, b), [255, 255, 255, 1])
  }
  const inactive = el => !!el.closest('[aria-disabled="true"], [disabled], .off-line')
  let skipped = 0
  for (const l of leaves) {
    if (allowed(l.el, 5) || inactive(l.el) || !l.vis.length) continue
    const bg = bgOf(l.el)
    if (!bg) { skipped++; continue }
    const k = cs(l.el), tc = rgba(k.color)
    tc[3] *= opOf(l.el)
    const fg = over(tc, bg), fs = parseFloat(k.fontSize) * (l.el instanceof SVGElement && l.el.getScreenCTM ? l.el.getScreenCTM().a : 1)
    const need = fs >= 24 || (fs >= 18.66 && parseInt(k.fontWeight, 10) >= 700) ? 3 : 4.5
    const r = ratio(fg, bg)
    if (r < need) cap(5, `text contrast ${r.toFixed(2)}:1, needs ${need}: ${lbl(l.el)} (${k.color} on rgb(${bg.slice(0, 3).map(Math.round)}))`, Math.round(r * 100) / 100)
  }
  for (const svg of all.filter(e => e.matches('svg') && e.getBoundingClientRect().width >= 8 && !allowed(e, 5) && !inactive(e))) {
    const bg = bgOf(svg), shapes = [...svg.querySelectorAll('path,circle,rect,line,polyline,polygon,ellipse')].filter(s => shown(s))
    if (!bg || !shapes.length) { if (!bg) skipped++; continue }
    let worst = Infinity
    for (const s of shapes) {
      const k = cs(s), paint = k.fill !== 'none' && rgba(k.fill)[3] > 0 ? k.fill : k.stroke !== 'none' ? k.stroke : null
      if (!paint) continue
      const p = rgba(paint); p[3] *= opOf(svg)
      worst = Math.min(worst, ratio(over(p, bg), bg))
    }
    if (worst < 3) cap(5, `glyph contrast ${worst.toFixed(2)}:1, needs 3: ${name(svg)} in ${name(svg.parentElement)}`, Math.round(worst * 100) / 100)
  }
  for (const led of all.filter(e => e.matches('.led') && !allowed(e, 5) && !inactive(e))) {
    const bg = bgOf(led.parentElement)
    if (!bg) { skipped++; continue }
    const k = cs(led), fillC = rgba(k.backgroundColor), edge = rgba(k.borderTopColor)
    const paint = fillC[3] > 0.05 ? fillC : parseFloat(k.borderTopWidth) > 0 ? edge : null
    const r = paint ? ratio(over(paint, bg), bg) : 1
    if (r < 3) cap(5, `LED contrast ${r.toFixed(2)}:1, needs 3: ${name(led)} in ${name(led.parentElement)}`, Math.round(r * 100) / 100)
  }

  // 7 rank order: a lower-rank block is never whole while a higher one is cut
  if (card.root.querySelector('.home')) {
    const RANK = { masthead: 1, attn: 2, lead: 3, keys: 4, on: 5, also: 6, foot: 9 }
    // a block is cut when any glyph or action in it is clipped, outside the card, or hidden by a clip; absent when it has none
    // a caption line box (line-height 1) is 1 CSS px shorter than its glyph box: the tolerance is in CSS px, the rects in screen px
    const tol = TOL * zoom
    const state = w => {
      const ls = leaves.filter(l => w.contains(l.el)), as = acts.filter(a => w.contains(a.el))
      if (!ls.length && !as.length) return 'absent'
      for (const l of ls) for (const r of l.raw) {
        const v = cut(r, l.clips)
        if (!v || v.bottom - v.top < r.height - tol || v.right - v.left < r.width - tol || outside(r) > tol) return 'cut'
      }
      for (const a of as) if (a.vis.bottom - a.vis.top < a.r.height - tol || a.vis.right - a.vis.left < a.r.width - tol || outside(a.r) > tol) return 'cut'
      return 'whole'
    }
    const st = Object.keys(RANK).map(id => ({ id, rank: RANK[id], s: card.root.querySelector(`[data-r="${id}"]`) ? state(card.root.querySelector(`[data-r="${id}"]`)) : 'absent' }))
    for (const hi of st) if (hi.s === 'cut') for (const lo of st) if (lo.rank > hi.rank && lo.s === 'whole') cap(7, `${lo.id} (rank ${lo.rank}) whole while ${hi.id} (rank ${hi.rank}) is cut`, lo.rank - hi.rank)
  }

  // 8 no transform or zoom on .screen or an owned ancestor, no position: fixed in card mode
  for (const el of [card.screenEl, card.frame, wall ? card.host : card]) {
    const k = cs(el)
    for (const p of ['transform', 'translate', 'rotate', 'scale']) if (k[p] && k[p] !== 'none') fail(8, `${name(el)} has ${p}: ${k[p].slice(0, 40)}`, 1)
    if (k.zoom && k.zoom !== '1') fail(8, `${name(el)} has zoom: ${k.zoom}`, 1)
  }
  if (card.hostKind() === 'card') {
    if (cs(card).position === 'fixed') fail(8, 'the card element is position: fixed', 1)
    for (const el of card.frame.querySelectorAll('*')) if (cs(el).position === 'fixed') cap(8, `position: fixed in card mode: ${name(el)}`, 1)
  }

  // 11 shown entities are watched; nothing hidden, disabled or grafit_hide; no camera when cameras are off
  const spec = typeof HOUSES !== 'undefined' && card._demo && HOUSES[card._demo.id]
  if (spec && card._demo.id !== 'v1') {
    const html = card.root.innerHTML.replace(/<style[\s\S]*?<\/style>/g, '')
    const known = new Set(spec.entities.map(e => e.id))
    const shownIds = new Set((html.match(/\b[a-z_]+\.[a-z0-9_]+\b/g) || []).filter(id => known.has(id)))
    for (const id of shownIds) if (!card._watch.has(id)) cap(11, `shown entity not in the watch set: ${id}`, 1)
    // an area's temperature or humidity setting may point at a hidden sensor: the room reading shows it on purpose (issue #8)
    const areaSet = new Set((spec.areas || []).flatMap(a => [a.temperature_entity_id, a.humidity_entity_id]).filter(Boolean))
    for (const e of spec.entities) {
      if (areaSet.has(e.id)) continue
      const why = e.hidden ? 'hidden' : e.disabled || e.disabled_by ? 'disabled' : (e.labels || []).includes('grafit_hide') ? 'grafit_hide' : null
      if (why && shownIds.has(e.id)) cap(11, `${why} entity in the DOM: ${e.id}`, 1)
    }
    if (c.cameras === false) for (const id of shownIds) if (id.startsWith('camera.')) cap(11, `camera shown with cameras: false: ${id}`, 1)
  }

  // 16 safe area and viewport: nothing inside an inset, the bottom stays inside the visual viewport, no vh unit
  const vv = window.visualViewport, ins = target.insets || { top: 0, right: 0, bottom: 0, left: 0 }
  const W = innerWidth, Hh = innerHeight
  if (target.insets || target.visual) {
    const vw = vv ? vv.width : W, vh = vv ? vv.height : Hh
    const box = { left: ins.left, top: ins.top, right: vw - ins.right, bottom: vh - ins.bottom }
    // A card host sits in a scrolling page (HA's main). The top inset is judged at scroll top, the bottom inset at maximum
    // scroll, and only rects that are on screen in that state: text below the fold is not in the bottom inset.
    let scroller = null
    if (!wall) for (let n = card.parentElement || (card.getRootNode().host || null); n && !scroller; n = n.parentElement || (n.getRootNode().host || null)) { if (['auto', 'scroll'].includes(cs(n).overflowY) && n.scrollHeight - n.clientHeight > 1) scroller = n }
    const states = scroller
      ? [{ dy: scroller.scrollTop, sides: ['left', 'right', 'top'] }, { dy: scroller.scrollTop - (scroller.scrollHeight - scroller.clientHeight), sides: ['left', 'right', 'bottom'] }]
      : [{ dy: 0, sides: ['left', 'right', 'top', 'bottom'] }]
    const past = r => Math.max(...states.map(st => {
      const t = r.top + st.dy, b = r.bottom + st.dy
      if (scroller && !(b > 0 && t < vh)) return 0
      return Math.max(0, ...st.sides.map(sd => sd === 'left' ? box.left - r.left : sd === 'right' ? r.right - box.right : sd === 'top' ? box.top - t : b - box.bottom))
    }))
    for (const l of leaves) { if (allowed(l.el, 16)) continue; const px = Math.max(0, ...l.vis.map(past)); if (px > TOL) cap(16, `text inside an inset or outside the visual viewport: ${lbl(l.el)}`, Math.round(px)) }
    for (const a of acts) { if (allowed(a.el, 16)) continue; const px = past(a.vis); if (px > TOL) cap(16, `interactive box inside an inset or outside the visual viewport: ${lbl(a.el)}`, Math.round(px)) }
    if (wall && F.bottom > box.bottom + TOL) fail(16, 'the wall frame ends below the visual viewport', Math.round(F.bottom - box.bottom))
  }
  const sheets = [...card.root.adoptedStyleSheets, ...[...card.root.querySelectorAll('style')].map(s => s.sheet)].filter(Boolean)
  for (const sh of sheets) { let text = ''; try { text = [...sh.cssRules].map(r => r.cssText).join('\n') } catch (e) { /* cross origin */ } if (/\d\s*vh\b/.test(text)) { fail(16, `a stylesheet uses a vh unit: ${(text.match(/[^{}]*\d\s*vh\b[^;}]*/) || [''])[0].trim().slice(0, 80)}`, 1); break } }

  return { fails, skipped }
}

// Guard 17: a word broken inside. overflow-wrap can make text fit its box by cutting a word letter by letter, which every
// box guard accepts. A word whose characters sit on more than one line is broken, unless every break is right after a soft
// hyphen or a hyphen character; a line that holds a single character of a word is flagged even then. Self-contained like
// `guards`: it runs in the page on window.__card and returns [{ g: 17, what, px }], px being the width of the text's box.
export function wordGuard({ allow }) {
  const card = window.__card, cs = e => getComputedStyle(e)
  const HYPHENS = '\u00ad-\u2010\u2011'
  const hasGone = el => { for (let n = el; n && n !== card.frame; n = n.parentElement) if (n._gone) return true; return false }
  const allowed = el => allow.some(a => (!a.guards || a.guards.includes(17)) && (a.gone ? hasGone(el) : el.closest(a.selector)))
  const shown = el => { for (let n = el; n && n !== card.frame; n = n.parentElement) if (cs(n).visibility === 'hidden' || !(parseFloat(cs(n).opacity) > 0)) return false; return true }
  const name = el => `${el.parentElement && el.parentElement !== card.frame ? `${el.parentElement.tagName.toLowerCase()}${[...el.parentElement.classList].slice(0, 1).map(x => `.${x}`).join('')} > ` : ''}${el.tagName.toLowerCase()}${[...el.classList].slice(0, 2).map(x => `.${x}`).join('')}`
  const modal = !!card.root.querySelector('[data-r="ov"] .ov, [data-r="dlg"] .dlg')
  const lineOf = (tops, r) => { let k = tops.findIndex(t => Math.abs(t - r.top) <= r.height / 2); if (k < 0) { tops.push(r.top); k = tops.length - 1 } return k }
  const found = new Map()
  const walk = document.createTreeWalker(card.frame, NodeFilter.SHOW_TEXT)
  for (let node = walk.nextNode(); node; node = walk.nextNode()) {
    const el = node.parentElement
    if (!el || ['STYLE', 'SCRIPT'].includes(el.tagName) || !node.textContent.trim() || !el.getClientRects().length) continue
    if (allowed(el) || !shown(el) || (modal && !el.closest('[data-r="ov"],[data-r="dlg"]'))) continue
    for (const m of node.textContent.matchAll(/\S+/g)) {
      const rg = document.createRange(); rg.setStart(node, m.index); rg.setEnd(node, m.index + m[0].length)
      if ([...rg.getClientRects()].filter(r => r.width > 0 && r.height > 0).length < 2) continue
      const tops = [], lines = []
      for (let i = 0; i < m[0].length; i++) {
        const cr = document.createRange(); cr.setStart(node, m.index + i); cr.setEnd(node, m.index + i + 1)
        const r = [...cr.getClientRects()].filter(x => x.width > 0 && x.height > 0).pop() // the last box: a hyphen at a break reports the line it ends and the one it starts
        lines.push(r ? lineOf(tops, r) : -1)
      }
      if (new Set(lines.filter(k => k >= 0)).size < 2) continue
      const letters = new Map()
      let inside = false
      for (const [i, ch] of [...m[0]].entries()) {
        if (lines[i] < 0) continue
        if (!HYPHENS.includes(ch)) letters.set(lines[i], (letters.get(lines[i]) || 0) + 1)
        // the next character that has a box: a soft hyphen at a break has none, so the hyphens between the two count as the break
        let j = i + 1
        while (j < lines.length && lines[j] < 0) j++
        if (j < lines.length && lines[j] !== lines[i] && ![...m[0]].slice(i, j).some(h => HYPHENS.includes(h))) inside = true
      }
      const single = [...letters.values()].includes(1)
      // hyphens:auto with the default wrap rules breaks a word only at a syllable and draws the hyphen itself (it is not in the text)
      const k = cs(el), syllables = k.hyphens === 'auto' && k.overflowWrap === 'normal' && k.wordBreak === 'normal'
      if ((!inside || syllables) && !single) continue
      const w = Math.round(el.getBoundingClientRect().width), key = `${m[0]}|${name(el)}`
      if (!found.has(key)) found.set(key, { g: 17, what: `${inside ? 'word broken inside' : 'a single character of a word on its own line'} "${m[0]}" in ${name(el)}, box ${w} px wide`, px: w })
    }
  }
  const all = [...found.values()]
  return all.length > 12 ? [...all.slice(0, 12), { g: 17, what: `${all.length - 12} more broken words in this case`, px: all.length - 12 }] : all
}

// Guard 9 (v1 character) on wall and tv, guard 10 (grid hosts), guard 12 (unavailable entities).
export function guards2({ target, c }) {
  const card = window.__card, cs = e => getComputedStyle(e), fails = []
  const fail = (g, what, px) => fails.push({ g, what, px })
  const wall = card.hostKind() === 'wall'
  const TOL = 1
  const clipBox = (el, within) => { // visible part of an element inside `within`, or null
    const r = el.getBoundingClientRect()
    if (!(r.width > 0 && r.height > 0) || cs(el).visibility === 'hidden') return null
    for (let n = el.parentElement; n && n !== card.frame; n = n.parentElement) {
      const k = cs(n)
      if (k.display === 'contents' || (k.overflowX === 'visible' && k.overflowY === 'visible')) continue
      const b = n.getBoundingClientRect()
      if (r.right <= b.left || r.left >= b.right || r.bottom <= b.top || r.top >= b.bottom) return null
      if (r.bottom > b.bottom + TOL || r.right > b.right + TOL || r.top < b.top - TOL || r.left < b.left - TOL) return false
    }
    return r.bottom <= within.bottom + TOL && r.right <= within.right + TOL && r.top >= within.top - TOL && r.left >= within.left - TOL
  }
  const whole = (el, within) => clipBox(el, within) === true

  if (wall) {
    const F = card.frame.getBoundingClientRect(), s = card.screenEl, v1 = !!card._v1World
    const q = sel => [...card.root.querySelectorAll(sel)]
    const first = sel => q(sel).find(e => e.getBoundingClientRect().height > 0) || q(sel)[0]
    // the night view (v-nacht) is its own composition: Home's sentence, key row and clock size do not apply there;
    // e-ink shows state only (no keys, spec 6.7) at its own weight (eink.css)
    const night = s.classList.contains('v-nacht'), eink = target.screen === 'eink'
    const must = (what, el) => { if (!el) fail(9, `${what} is not rendered`, 0); else if (!whole(el, F)) fail(9, `${what} is cut or outside the screen`, 0) }
    must('status line', first('.status'))
    must('clock digits', first('.digits'))
    must('date', first('.date'))
    if (!night) must('sentence', first('.mast, .wx p, .sentence'))
    const plan = card.plan, hasKeys = v1 ? true : !!(plan && plan.home && plan.home.keys.length)
    if (hasKeys && !night && !eink) must('key row', first('.homekeys .key, .key, .scene'))
    if (!v1) { const r = card.root.querySelector('[data-r="masthead"]'); if (r && r.children.length) must('masthead', r.children[0]) }
    for (const id of ['attn', 'lead', 'agenda']) { const w = card.root.querySelector(`[data-r="${id}"]`); if (w && w.children.length && w.textContent.trim()) must(id === 'attn' ? 'attention line' : 'agenda', w.children[0]) }
    const dg = first('.dg'), clock = parseFloat(s.dataset.clock)
    if (dg && !night) {
      const fs = parseFloat(cs(dg).fontSize), wght = cs(dg).fontWeight + ' ' + cs(dg).fontVariationSettings
      if (Math.abs(fs - clock) > 0.5) fail(9, `clock digits ${fs}px but data-clock is ${clock}`, fs)
      if (!eink && !/\b290\b/.test(wght)) fail(9, `clock weight is not 290 (${wght})`, 0)
      if (target.id === 'wall-1610' && clock !== 200) fail(9, `wall clock at 1280x800 is ${clock}, not 200`, clock)
    }
    const want = target.screen === 'eink' ? 'grafit-eink' : { morning: 'grafit-day', day: 'grafit-day', evening: 'grafit-evening', night: 'grafit-night' }[c.phase]
    // a dark HA profile keeps the wall dark: grafit-dark, except the dimmed night palette (paletteOf in 86-theme.js)
    const wantNow = target.theme === 'dark' && want !== 'grafit-eink' && want !== 'grafit-night' ? 'grafit-dark' : want
    if (s.dataset.palette !== wantNow) fail(9, `v1 phase palette not applied: ${s.dataset.palette}, expected ${wantNow}`, 0)
    const de = document.documentElement
    if (de.scrollHeight - de.clientHeight > TOL || de.scrollWidth - de.clientWidth > TOL) fail(9, 'the page scrolls on the wall', de.scrollHeight - de.clientHeight)
    const regions = [s, card.frame, ...q('.home, main, [data-r] > *')].filter(e => cs(e).display !== 'contents' && cs(e).display !== 'inline')
    for (const e of regions) {
      const d = e.scrollHeight - e.clientHeight, dx = e.scrollWidth - e.clientWidth
      if (d > TOL || dx > TOL) fail(9, `scrollHeight exceeds clientHeight in ${e.tagName.toLowerCase()}${e.className ? '.' + String(e.className).split(' ')[0] : ''}`, Math.max(d, dx))
    }
  }

  // 10 grid hosts: rows given by the sections grid, getCardSize in masonry
  if (target.host === 'ha') {
    const h = card.getBoundingClientRect().height
    if (c.grid && c.grid.rows) {
      const want = c.grid.rows * 56 + (c.grid.rows - 1) * 8
      if (Math.abs(h - want) > TOL) fail(10, `card is ${Math.round(h)} px at rows ${c.grid.rows}, the grid gives ${want}`, Math.round(h - want))
      const cell = window.__cell.getBoundingClientRect()
      if (Math.abs(cell.height - want) > TOL) fail(10, `the shell cell is ${Math.round(cell.height)} px, not ${want}`, Math.round(cell.height - want))
    } else if (target.mode === 'masonry') {
      const want = card.getCardSize() * 50
      if (Math.abs(h - want) > 50) fail(10, `masonry card is ${Math.round(h)} px, getCardSize ${card.getCardSize()} asks ${want} (one unit is 50)`, Math.round(h - want))
    }
  }

  // 12 unavailable entities render without an active control
  const states = card.hass.states, off = new Set(Object.keys(states).filter(id => states[id].state === 'unavailable'))
  for (const el of card.root.querySelectorAll('[data-p]')) {
    const id = el.getAttribute('data-p')
    if (!off.has(id) || !el.matches('button, [data-a]')) continue
    if (!el.classList.contains('off-line') && !el.hasAttribute('disabled') && el.getAttribute('aria-disabled') !== 'true') fail(12, `unavailable ${id} is not marked offline`, 0)
    if (el.getAttribute('aria-pressed') === 'true' || el.querySelector('.led.on')) fail(12, `unavailable ${id} shows an on state`, 0)
    if (el.querySelector('[data-slider], [data-step]')) fail(12, `unavailable ${id} has a slider`, 0)
  }
  return fails
}

// Guard 12, behaviour: a tap on an unavailable key calls no service. Runs last (a tap may redraw).
export async function tapOffline() {
  const card = window.__card, fails = []
  const states = card.hass.states
  const keys = [...card.root.querySelectorAll('button[data-a="key"][data-p]')].filter(b => states[b.dataset.p] && states[b.dataset.p].state === 'unavailable')
  if (!card._demo || !card._demo.callService || !keys.length) return fails
  const calls = []
  const orig = card._demo.callService
  card._demo.callService = (...a) => { calls.push(a); return orig.apply(card._demo, a) }
  for (const k of keys) k.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true, cancelable: true }))
  await new Promise(r => setTimeout(r, 120))
  card._demo.callService = orig
  if (calls.length) fails.push({ g: 12, what: `a tap on an unavailable key called ${calls.map(c => c[0] + '.' + c[1]).join(', ')}`, px: calls.length })
  return fails
}

// Pixels, runs in the page on a PNG: the share of hue pixels (chroma over 25 %, not the card's own ground) and the
// pixels with chroma over 8 % (e-ink).
export async function pixelStats(b64) {
  const img = new Image()
  await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = `data:image/png;base64,${b64}` })
  const cv = document.createElement('canvas'); cv.width = img.width; cv.height = img.height
  const x = cv.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0)
  const d = x.getImageData(0, 0, cv.width, cv.height).data, n = d.length / 4
  const hist = new Map()
  for (let i = 0; i < d.length; i += 4 * 7) { const k = (d[i] >> 3) << 10 | (d[i + 1] >> 3) << 5 | d[i + 2] >> 3; hist.set(k, (hist.get(k) || 0) + 1) }
  const top = [...hist.entries()].sort((a, b) => b[1] - a[1])[0][0]
  const bg = [(top >> 10 & 31) * 8 + 4, (top >> 5 & 31) * 8 + 4, (top & 31) * 8 + 4]
  let hue = 0, chroma8 = 0, worst = 0
  for (let i = 0; i < d.length; i += 4) {
    const mx = Math.max(d[i], d[i + 1], d[i + 2]), mn = Math.min(d[i], d[i + 1], d[i + 2]), ch = (mx - mn) / 255
    if (ch > 0.08) { chroma8++; worst = Math.max(worst, ch) }
    if (ch > 0.25 && Math.abs(d[i] - bg[0]) + Math.abs(d[i + 1] - bg[1]) + Math.abs(d[i + 2] - bg[2]) > 48) hue++
  }
  return { hue: hue / n, chroma8, worst, pixels: n }
}

// Guard 13 in the DOM: no running animation, no grey text lighter than 60 % black. Runs on an e-ink case.
export function einkDom() {
  const card = window.__card, fails = [], cs = e => getComputedStyle(e)
  const run = card.root.getAnimations().filter(a => a.playState === 'running')
  if (run.length) fails.push({ g: 13, what: `${run.length} running animation(s): ${run.slice(0, 3).map(a => a.animationName || (a.effect && a.effect.target && a.effect.target.className) || a.constructor.name).join(', ')}`, px: run.length })
  const cv = document.createElement('canvas'); cv.width = cv.height = 1
  const g = cv.getContext('2d', { willReadFrequently: true })
  for (const el of card.root.querySelectorAll('*')) {
    if (!el.getClientRects().length || ![...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()) || cs(el).visibility === 'hidden') continue
    g.clearRect(0, 0, 1, 1); g.fillStyle = '#000'; g.fillStyle = cs(el).color; g.fillRect(0, 0, 1, 1)
    const p = g.getImageData(0, 0, 1, 1).data
    let op = 1; for (let n = el; n && n !== card.frame; n = n.parentElement) op *= parseFloat(cs(n).opacity)
    const a = (p[3] / 255) * op, ink = 1 - ((0.2126 * p[0] + 0.7152 * p[1] + 0.0722 * p[2]) / 255) * a - (1 - a)
    if (ink < 0.6 - 0.01) fails.push({ g: 13, what: `grey text lighter than 60% black (${Math.round(ink * 100)}%): ${el.tagName.toLowerCase()}${el.className ? '.' + String(el.className).split(' ')[0] : ''} "${el.textContent.trim().slice(0, 24)}"`, px: Math.round(ink * 100) })
  }
  return fails
}

// Guard 14 helpers, run in the page. `collect` lists the visible actions; `where` names the focused one.
export function tvCollect() {
  const card = window.__card, cs = e => getComputedStyle(e)
  const sel = 'button, a[href], [data-a], [data-hold], [data-slider], [role="button"], [role="slider"], input, select, textarea, [tabindex]:not([tabindex="-1"])'
  const list = [...card.root.querySelectorAll(sel)].filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && cs(e).visibility !== 'hidden' && !e.closest('[data-r="ov"]:empty') })
  window.__acts = list
  return list.map(e => `${e.tagName.toLowerCase()}${e.className ? '.' + String(e.className).split(' ')[0] : ''}[${e.getAttribute('data-p') || e.getAttribute('data-a') || ''}]`)
}
export function tvWhere() {
  const card = window.__card
  let a = document.activeElement
  while (a && a.shadowRoot && a.shadowRoot.activeElement) a = a.shadowRoot.activeElement
  const i = window.__acts.indexOf(a)
  const k = a && a !== document.body ? getComputedStyle(a) : null
  const ow = k ? parseFloat(k.outlineWidth) : 0
  return { i, visible: !!k && ((k.outlineStyle !== 'none' && ow >= 2) || (k.boxShadow && k.boxShadow !== 'none')), outline: k ? `${k.outlineStyle} ${k.outlineWidth}` : null }
}
export function tvFocus(i) { window.__acts[i].focus() }
