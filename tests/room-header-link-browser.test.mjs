// The room header as the way into the room (issue #5) in a real browser (headless Chromium, the built bundle, HA's sections view from
// tests/lib/ha-sections.mjs): the link sits inside the card's content edge, moves no text and no line, its chevron hangs into the gap, it
// navigates (pointer, keyboard, touch), and it is absent while arranging, in a room view and in a normal HA dashboard.
// Run: node --test tests/room-header-link-browser.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadChromium, ROOT } from '../tools/demo-lib.mjs';
import { openHa, useHass, mountView } from './lib/ha-sections.mjs';
import { PHASES } from './lib/layout-matrix.mjs';

let browser, bundle;
before(async () => {
  bundle = join(mkdtempSync(join(tmpdir(), 'gc-rhl-')), 'grafit-card.js');
  execFileSync('python3', [`${ROOT}tools/build-card.py`, '--out', bundle, '--code-gzip-kb', '999'], { stdio: 'ignore' });
  browser = await (await loadChromium()).launch({ headless: true });
});
after(async () => { if (browser) await browser.close(); });

const TOL = 0.5;
const near = (a, b, msg) => assert.ok(Math.abs(a - b) <= TOL, `${msg}: ${a} vs ${b}`);

// runs in the page: every room card of every columns card, as the user sees it
function measure() {
  const out = {};
  const rooms = [];
  for (const c of window.__ha.cards) if (c.tagName === 'GRAFIT-COLUMNS') rooms.push(...c.shadowRoot.querySelectorAll('grafit-room'));
  const box = r => r ? { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height } : null;
  for (const el of rooms) {
    const root = el.shadowRoot, scr = root.querySelector('.screen'), h3 = root.querySelector('.rm-title');
    if (!scr || !h3) continue;
    // the surface the card paints on: the first opaque background up the tree (the screen itself may be transparent), composed over what is behind it
    const bgOf = n => {
      const layers = [];
      for (let e = n; e; e = e.parentNode instanceof ShadowRoot ? e.parentNode.host : e.parentElement) {
        const m = /rgba?\(([^)]+)\)/.exec(getComputedStyle(e).backgroundColor), v = m ? m[1].split(',').map(Number) : [0, 0, 0, 0];
        if (v.length === 3) v.push(1);
        if (v[3] > 0) layers.push(v);
        if (v[3] === 1) break;
      }
      return layers.reduceRight((under, v) => under.map((u, i) => (i < 3 ? Math.round(v[i] * v[3] + u * (1 - v[3])) : 1)), [255, 255, 255, 1]);
    };
    const cs = getComputedStyle(scr), lines = [];
    const walk = document.createTreeWalker(h3, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const rg = document.createRange();
      rg.selectNodeContents(n);
      for (const r of rg.getClientRects()) if (r.width > 0) lines.push(box(r));
    }
    const open = root.querySelector('.rm-open'), chev = root.querySelector('.rm-chev'), read = root.querySelector('.rm-read');
    const sent = root.querySelector('.rm-sent:not(:empty)'), key = root.querySelector('.key');
    const below = sent || key;
    out[el._cfg.area] = {
      scr: box(scr.getBoundingClientRect()), pad: { l: parseFloat(cs.paddingLeft), r: parseFloat(cs.paddingRight), t: parseFloat(cs.paddingTop) },
      bg: `rgb(${bgOf(scr).slice(0, 3).join(',')})`, head: box(root.querySelector('.rm-head').getBoundingClientRect()), lines,
      sw: h3.scrollWidth, cw: h3.clientWidth, hy: h3.dataset.hy || null, sm: h3.dataset.sm || null,
      read: box(read && read.getBoundingClientRect()), below: box(below && below.getBoundingClientRect()), key: box(key && key.getBoundingClientRect()),
      cardH: el.getBoundingClientRect().height,
      open: open ? { tag: open.tagName, href: open.getAttribute('href'), role: open.getAttribute('role'), ...box(open.getBoundingClientRect()) } : null,
      chev: chev ? box(chev.getBoundingClientRect()) : null,
      chevColor: chev ? getComputedStyle(chev, '::before').backgroundColor : null,
      more: !!root.querySelector('.rm-more'),
    };
  }
  return out;
}

const generate = (page, view, options) => page.evaluate(async o => JSON.parse(JSON.stringify(await GrafitViewStrategy.generate({ view: o.view, options: o.options }, window.__hass))), { view, options });
const withoutOrigin = v => JSON.parse(JSON.stringify(v, (k, x) => (k === '_grafit_origin' ? undefined : x)));
const replacePath = (page, p) => page.evaluate(p => history.replaceState(null, '', p + location.search), p);

async function mountRooms(page, house, options = {}, { settle = 1800, origin = true, dark = false } = {}) {
  await replacePath(page, '/grafit/rooms');
  await useHass(page, { house });
  if (dark) await page.evaluate(() => { window.__hass.themes = { darkMode: true }; });
  const view = await generate(page, 'rooms', { demo: house, ...options });
  await mountView(page, origin ? view : withoutOrigin(view), settle);
}

const rgb = s => { const m = /rgba?\(([^)]+)\)/.exec(s); return m ? m[1].split(',').map(Number) : null; };
const lum = ([r, g, b]) => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

// the target and chevron rules of the spec, for every room card but the loose devices
function checkTarget(m, label) {
  const log = [];
  for (const [area, r] of Object.entries(m)) {
    if (area === '_unassigned') { assert.equal(r.open, null, `${label} ${area}: no target`); continue; }
    const o = r.open;
    assert.ok(o && o.tag === 'A' && o.href === `/grafit/room-${area}`, `${label} ${area}: link`);
    const id = `${label} ${area}`;
    assert.ok(o.left >= r.scr.left + r.pad.l - TOL && o.right <= r.scr.right - r.pad.r + TOL, `${id}: target inside the content edge (${o.left} ${o.right} vs ${r.scr.left + r.pad.l} ${r.scr.right - r.pad.r})`);
    assert.ok(o.top >= r.scr.top - TOL, `${id}: target inside the card`);
    near(o.top, r.head.top - r.pad.t, `${id} target top`);
    near(o.bottom, r.head.bottom, `${id} target bottom`);
    assert.ok(o.height >= 32 + r.pad.t - TOL, `${id}: target height ${o.height}`);
    if (r.pad.t >= 16) assert.ok(o.height >= 48 - TOL, `${id}: 48 px target, got ${o.height}`);
    for (const l of r.lines.concat(r.read ? [r.read] : [])) assert.ok(l.left >= o.left - TOL && l.right <= o.right + TOL && l.top >= o.top - TOL && l.bottom <= o.bottom + TOL, `${id}: text inside the target`);
    if (r.below) assert.ok(r.below.top - o.bottom >= 7.5, `${id}: ${r.below.top - o.bottom} px to the body`);
    const last = r.lines[r.lines.length - 1], c = r.chev;
    assert.ok(c, `${id}: chevron`);
    const gl = c.left + 2, gr = c.left + 12;
    assert.ok(gl >= last.right + TOL, `${id}: chevron after the name`);
    assert.ok(gr <= r.scr.right + TOL, `${id}: chevron inside the card`);
    if (r.read) assert.ok(gr <= r.read.left + TOL || gl >= r.read.right || c.top + 14 <= r.read.top || c.top >= r.read.bottom, `${id}: chevron clear of the reading`);
    const off = (c.top + 7) - (last.top + last.height / 2);
    assert.ok(Math.abs(off) <= 2, `${id}: chevron centre ${off} px off the last line`);
    log.push({ area, off });
  }
  return log;
}

// the room cards with and without the target lay out identically
function checkIdentity(a, b, label) {
  assert.deepEqual(Object.keys(a).sort(), Object.keys(b).sort());
  for (const area of Object.keys(a)) {
    const x = a[area], y = b[area], id = `${label} ${area}`;
    if (area !== '_unassigned') assert.equal(y.open, null, `${id}: no target without origin`);
    assert.equal(x.lines.length, y.lines.length, `${id}: title line count`);
    x.lines.forEach((l, i) => { near(l.left, y.lines[i].left, `${id} line ${i} left`); near(l.top, y.lines[i].top, `${id} line ${i} top`); near(l.width, y.lines[i].width, `${id} line ${i} width`); });
    assert.equal(x.sw, y.sw, `${id}: h3 scrollWidth`);
    assert.equal(x.hy, y.hy, `${id}: data-hy`);
    assert.equal(x.sm, y.sm, `${id}: data-sm`);
    assert.equal(!!x.read, !!y.read);
    if (x.read) for (const k of ['left', 'top', 'width', 'height']) near(x.read[k], y.read[k], `${id} reading ${k}`);
    if (x.key) near(x.key.top, y.key.top, `${id}: first key top`);
    near(x.cardH, y.cardH, `${id}: card height`);
  }
}

const ctxOf = page => page.context();

test('A: the link moves nothing and sits inside the card, at phone, tablet and desktop width', async () => {
  for (const house of ['longnames', 'family']) {
    const page = await openHa(browser, { w: 360, h: 900, bundle });
    try {
      for (const w of [360, 768, 1440]) {
        await page.setViewportSize({ width: w, height: 900 });
        await mountRooms(page, house);
        const withLink = await page.evaluate(measure);
        await mountRooms(page, house, {}, { origin: false });
        const without = await page.evaluate(measure);
        assert.ok(Object.keys(withLink).length >= 3, `${house} ${w}: rooms measured`);
        checkIdentity(withLink, without, `${house}@${w}`);
        const log = checkTarget(withLink, `${house}@${w}`);
        if (house === 'longnames' && (w === 360 || w === 1440)) {
          const r = withLink.living || Object.values(withLink)[0];
          console.log(`# ${house}@${w} ${Object.keys(withLink)[0]} lines`, JSON.stringify(r.lines.map(l => [l.left, l.top, l.width].map(v => +v.toFixed(1)))), 'target', JSON.stringify([r.open.left, r.open.top, r.open.width, r.open.height].map(v => +v.toFixed(1))), 'chevron offsets', JSON.stringify(log.map(l => +l.off.toFixed(2))));
        }
      }
      assert.deepEqual(page.__errors, []);
    } finally { await ctxOf(page).close(); }
  }
});

test('B: every day phase, the e-ink screen and dark keep the target and a chevron of 3:1', async () => {
  const runs = [];
  for (const p of Object.keys(PHASES)) runs.push({ name: p, phase: p, options: { palette: 'phases' } });
  runs.push({ name: 'eink', phase: 'day', options: { screen: 'eink' } }, { name: 'dark', phase: 'day', options: { palette: 'grafit' }, dark: true });
  for (const run of runs) {
    const page = await openHa(browser, { w: 430, h: 900, bundle });
    try {
      await page.clock.setFixedTime(new Date(PHASES[run.phase]));
      await mountRooms(page, 'longnames', run.options, { dark: run.dark });
      const m = await page.evaluate(measure);
      checkTarget(m, run.name);
      const ratios = [];
      for (const [area, r] of Object.entries(m)) {
        if (area === '_unassigned') continue;
        const fg = rgb(r.chevColor), bg = rgb(r.bg);
        assert.ok(fg && bg, `${run.name} ${area}: colours ${r.chevColor} on ${r.bg}`);
        const ratio = contrast(fg, bg);
        ratios.push(ratio);
        assert.ok(ratio >= 3, `${run.name} ${area}: chevron contrast ${ratio.toFixed(2)} (${r.chevColor} on ${r.bg})`);
      }
      console.log(`# contrast ${run.name}: min ${Math.min(...ratios).toFixed(2)} max ${Math.max(...ratios).toFixed(2)}`);
      assert.deepEqual(page.__errors, []);
    } finally { await ctxOf(page).close(); }
  }
});

// a room card of the longnames rooms view that has no "+N", with the centre of its first title line
async function pickSmall(page) {
  return page.evaluate(() => {
    for (const c of window.__ha.cards) if (c.tagName === 'GRAFIT-COLUMNS') for (const e of c.shadowRoot.querySelectorAll('grafit-room')) {
      const root = e.shadowRoot, a = root.querySelector('a.rm-open');
      if (!a || root.querySelector('.rm-more')) continue;
      const h3 = root.querySelector('.rm-title'), rg = document.createRange();
      rg.selectNodeContents(h3.firstChild);
      const r = [...rg.getClientRects()].find(x => x.width > 0);
      if (r.top < 0 || r.bottom > innerHeight) e.scrollIntoView({ block: 'center' });
      const r2 = (() => { const g = document.createRange(); g.selectNodeContents(h3.firstChild); return [...g.getClientRects()].find(x => x.width > 0); })();
      return { area: e._cfg.area, x: r2.left + r2.width / 2, y: r2.top + r2.height / 2 };
    }
    return null;
  });
}
const listen = page => page.evaluate(() => { window.__loc = []; if (!window.__locOn) { window.__locOn = true; window.addEventListener('location-changed', e => window.__loc.push(e.detail)); } });

test('C: a tap, a click and the keyboard open the room view of a room without "+N"', async () => {
  const page = await openHa(browser, { w: 1440, h: 900, bundle });
  try {
    await mountRooms(page, 'longnames');
    await listen(page);
    const pick = await pickSmall(page);
    assert.ok(pick, 'a room card without "+N"');
    await page.mouse.click(pick.x, pick.y);
    assert.equal(await page.evaluate(() => location.pathname), `/grafit/room-${pick.area}`);
    assert.equal(JSON.stringify(await page.evaluate(() => window.__loc)), '[{"replace":false}]');
    // keyboard
    await mountRooms(page, 'longnames');
    await listen(page);
    await page.evaluate(a => { for (const c of window.__ha.cards) if (c.tagName === 'GRAFIT-COLUMNS') for (const e of c.shadowRoot.querySelectorAll('grafit-room')) if (e._cfg.area === a) e.scrollIntoView({ block: 'center' }); }, pick.area);
    const deep = () => page.evaluate(a => {
      let e = document.activeElement;
      while (e && e.shadowRoot && e.shadowRoot.activeElement) e = e.shadowRoot.activeElement;
      const host = e && e.getRootNode && e.getRootNode().host;
      if (!e || !e.classList || !e.classList.contains('rm-open') || !host) return null;
      const cs = getComputedStyle(e);
      return { area: host._cfg.area, style: cs.outlineStyle, width: parseFloat(cs.outlineWidth) };
    }, pick.area);
    let got = null;
    for (let i = 0; i < 80 && !(got && got.area === pick.area); i++) { await page.keyboard.press('Tab'); got = await deep(); }
    assert.ok(got && got.area === pick.area, 'Tab reaches the header link');
    assert.equal(got.style, 'solid');
    assert.ok(got.width >= 2, `focus ring ${got.width}px`);
    await page.keyboard.press('Enter');
    assert.equal(await page.evaluate(() => location.pathname), `/grafit/room-${pick.area}`);
    assert.equal(JSON.stringify(await page.evaluate(() => window.__loc)), '[{"replace":false}]');
    assert.deepEqual(page.__errors, []);
  } finally { await ctxOf(page).close(); }
  // a phone: a tap
  const phone = await openHa(browser, { w: 390, h: 844, bundle, touch: true });
  try {
    await mountRooms(phone, 'longnames');
    await listen(phone);
    const pick = await pickSmall(phone);
    assert.ok(pick);
    await phone.touchscreen.tap(pick.x, pick.y);
    await phone.waitForTimeout(300);
    assert.equal(await phone.evaluate(() => location.pathname), `/grafit/room-${pick.area}`);
  } finally { await ctxOf(phone).close(); }
});

test('D: arranging removes the target, the lines stay and a click opens nothing', async () => {
  const page = await openHa(browser, { w: 768, h: 900, bundle });
  try {
    await mountRooms(page, 'longnames', {}, { origin: false });
    const base = await page.evaluate(measure);
    await mountRooms(page, 'longnames');
    await page.evaluate(() => { Arrange.on = true; Arrange.seg = null; Arrange.subs.forEach(f => f()); });
    await page.waitForTimeout(600);
    const arr = await page.evaluate(measure);
    for (const [area, r] of Object.entries(arr)) {
      assert.equal(r.open, null, `${area}: no target while arranging`);
      assert.equal(r.lines.length, base[area].lines.length, `${area}: lines`);
      r.lines.forEach((l, i) => { near(l.left, base[area].lines[i].left, `${area} left`); near(l.width, base[area].lines[i].width, `${area} width`); });
    }
    const pick = await page.evaluate(() => {
      const e = window.__ha.cards.find(c => c.tagName === 'GRAFIT-COLUMNS').shadowRoot.querySelector('grafit-room');
      const rg = document.createRange(); rg.selectNodeContents(e.shadowRoot.querySelector('.rm-title').firstChild);
      const r = [...rg.getClientRects()].find(x => x.width > 0);
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    });
    await page.mouse.click(pick.x, pick.y);
    assert.equal(await page.evaluate(() => location.pathname), '/grafit/rooms');
    await page.evaluate(() => { Arrange.on = false; Arrange.subs.forEach(f => f()); });
    await page.waitForTimeout(600);
    const back = await page.evaluate(measure);
    for (const [area, r] of Object.entries(back)) if (area !== '_unassigned') assert.ok(r.open, `${area}: target back`);
  } finally { await ctxOf(page).close(); }
});

test('E: no target inside a room view, a sheet button in a normal HA dashboard', async () => {
  const page = await openHa(browser, { w: 1440, h: 900, bundle });
  try {
    await replacePath(page, '/grafit/room-living');
    await useHass(page, { house: 'longnames' });
    await mountView(page, await generate(page, 'room-living', { demo: 'longnames' }), 1800);
    const rooms = await page.evaluate(() => window.__ha.cards.flatMap(c => c.tagName === 'GRAFIT-ROOM' ? [c] : c.shadowRoot ? [...c.shadowRoot.querySelectorAll('grafit-room')] : []).map(e => !!e.shadowRoot.querySelector('.rm-open')));
    assert.ok(rooms.length >= 1, 'room cards measured');
    assert.ok(rooms.every(x => !x), 'no target in the room view');
    // the section strategy in a normal dashboard
    await replacePath(page, '/lovelace/0');
    await useHass(page, { house: 'family' });
    const section = await page.evaluate(async () => {
      const probe = document.createElement('grafit-room'); probe.setConfig({ area: 'x' }); probe.hass = window.__hass;
      const plan = probe.plan, best = plan.roomOrder.filter(i => i !== '_unassigned').sort((a, b) => plan.rooms[b].keys.length - plan.rooms[a].keys.length)[0];
      return JSON.parse(JSON.stringify(await GrafitRoomSectionStrategy.generate({ area: best }, window.__hass)));
    });
    await mountView(page, { type: 'sections', max_columns: 4, sections: [section] }, 1800);
    const r = await page.evaluate(() => {
      const e = window.__ha.cards.find(c => c.tagName === 'GRAFIT-ROOM'), root = e.shadowRoot;
      return { link: !!root.querySelector('a.rm-open[href]'), open: root.querySelector('.rm-open') ? root.querySelector('.rm-open').getAttribute('role') : null, more: !!root.querySelector('.rm-more') };
    });
    assert.equal(r.link, false, 'no link');
    const sheetOpen = () => page.evaluate(() => !!window.__ha.cards.find(c => c.tagName === 'GRAFIT-ROOM').shadowRoot.querySelector('.sheet-scrim'));
    const clickIn = sel => page.evaluate(s => window.__ha.cards.find(c => c.tagName === 'GRAFIT-ROOM').shadowRoot.querySelector(s).click(), sel);
    const closeSheet = () => page.evaluate(() => window.__ha.cards.find(c => c.tagName === 'GRAFIT-ROOM').closeSheet());
    assert.ok(r.more, 'the fullest room hides keys, so "+N" and the header button exist');
    {
      assert.equal(r.open, 'button');
      await clickIn('.rm-open');
      assert.equal(await sheetOpen(), true, 'the header opens the sheet');
      assert.equal(await page.evaluate(() => location.pathname), '/lovelace/0');
      await closeSheet();
    }
    if (r.more) {
      await clickIn('.rm-more');
      assert.equal(await sheetOpen(), true, '"+N" opens the sheet');
      assert.equal(await page.evaluate(() => location.pathname), '/lovelace/0');
    }
  } finally { await ctxOf(page).close(); }
});
