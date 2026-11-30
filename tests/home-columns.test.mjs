// The Home view in a real browser (headless Chromium, the built bundle, HA's sections view reproduced by tests/lib/ha-sections.mjs): the container
// card places the Home card, the glance and the rooms into the columns HA's formula gives, no hole under any card, column ends close, nothing
// reconnects when the layout changes. The Home card itself: tests/home-card-browser.test.mjs. Run: node --test tests/home-columns.test.mjs
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadChromium, ROOT } from '../tools/demo-lib.mjs';

import { openHa, generate, mountView, resize, setSidebar, measureColumns } from './lib/ha-sections.mjs';

let browser, bundle;
before(async () => {
  bundle = join(mkdtempSync(join(tmpdir(), 'gc-hcol-')), 'grafit-card.js');
  execFileSync('python3', [`${ROOT}tools/build-card.py`, '--out', bundle, '--code-gzip-kb', '999'], { stdio: 'ignore' });
  browser = await (await loadChromium()).launch({ headless: true });
});
after(async () => { if (browser) await browser.close(); });

const SCREENS = [
  { w: 390, h: 844, sidebar: 'none', columns: 1 }, { w: 768, h: 1024, sidebar: 'none', columns: 2 }, { w: 1024, h: 768, sidebar: 'collapsed', columns: 2 },
  { w: 1280, h: 800, sidebar: 'full', columns: 2 }, { w: 1280, h: 800, sidebar: 'none', columns: 3 }, { w: 1440, h: 900, sidebar: 'full', columns: 3 },
  { w: 1920, h: 1080, sidebar: 'full', columns: 4 },
];
const DEMO = ['empty', 'studio', 'flat', 'family', 'estate', 'messy', 'longnames', 'us'];
const SYNTH = [0, 1, 2, 12, 40];
const HOUSES = [...DEMO.map(house => ({ name: house, house })), ...SYNTH.map(rooms => ({ name: `${rooms} rooms`, rooms }))];
const ROW_GAP = 24, NOW_GAP = 8, KEY = 72;

// the rules of the layout, asserted against what the user sees (rects of the item boxes in the sections view)
function assertLayout(m, expectColumns, label, slack = 0) {
  const at = `${label}`;
  // a. the count is HA's formula on the measured width, and the one this screen has
  assert.equal(m.haColumns, Math.min(4, m.haFit), `${at}: HA count`);
  assert.equal(m.columns, m.haColumns, `${at}: the container uses HA's column count`);
  if (expectColumns) assert.equal(m.columns, expectColumns, `${at}: expected columns`);
  const items = m.items, byCol = new Map();
  for (const it of items) { const k = Math.round(it.left); if (!byCol.has(k)) byCol.set(k, []); byCol.get(k).push(it); }
  assert.ok(byCol.size <= m.columns, `${at}: ${byCol.size} column positions for ${m.columns} columns`);
  assert.ok(byCol.size >= Math.min(m.columns, items.length - 1), `${at}: ${byCol.size} columns hold cards, ${m.columns} are there for ${items.length} cards`);
  // b. no hole, no overlap, inside the host
  const ends = [];
  for (const col of byCol.values()) {
    col.sort((a, b) => a.top - b.top);
    assert.ok(Math.abs(col[0].top) <= 1, `${at}: the first item of the column at ${Math.round(col[0].left)} starts at ${Math.round(col[0].top)} px, not at the top`);
    col.forEach((it, j) => {
      if (j) {
        const prev = col[j - 1], want = prev.i === 0 && it.type === 'custom:grafit-glance' ? NOW_GAP : ROW_GAP;
        assert.ok(Math.abs(it.top - (prev.top + prev.height) - want) <= 1, `${at}: ${it.top - (prev.top + prev.height)} px between item ${prev.i} and ${it.i}, want ${want}`);
      }
    });
    ends.push(col[col.length - 1].top + col[col.length - 1].height);
  }
  for (const it of items) {
    assert.ok(it.left >= -1 && it.left + it.width <= m.hostW + 1 && it.top >= -1 && it.top + it.height <= m.hostH + 1, `${at}: item ${it.i} lies inside the host`);
  }
  // c. one section, as tall as the container: no grid hole around it
  assert.equal(m.sections, 1, `${at}: one section`);
  assert.ok(Math.abs(m.viewH - m.hostH) <= 1, `${at}: the view is ${m.viewH} px, the container ${m.hostH}`);
  assert.ok(Math.abs(Math.max(...ends) - m.hostH) <= 1, `${at}: the container ends with its longest column`);
  // d. the ends of the columns that hold something: within the tallest movable card plus one gap (the LPT bound); `slack` is the one key a kept assignment may be off after a height change
  const movable = Math.max(0, ...items.filter(it => it.i > 0).map(it => it.height));
  const col0 = byCol.get(0) || [], only = col0.every(it => it.i <= 1 && it.type !== 'custom:grafit-room');
  const spread = Math.max(...ends) - Math.min(...ends);
  const limited = m.columns > 1 && col0.length && only && Math.max(...ends) === col0[col0.length - 1].top + col0[col0.length - 1].height;
  if (m.columns > 1 && !limited) assert.ok(spread <= movable + ROW_GAP + slack + 1, `${at}: column ends ${ends.map(Math.round)} differ by ${Math.round(spread)} px, tallest movable ${Math.round(movable)}`);
  // e. the first card at the top left; at one column the tops follow the reading order
  assert.ok(Math.abs(items[0].top) <= 1 && Math.abs(items[0].left) <= 1, `${at}: the Home card at the top left`);
  if (m.columns === 1) items.forEach((it, j) => { if (j) assert.ok(it.top > items[j - 1].top, `${at}: tops increase in reading order`); });
}

const run = async (page, h) => {
  const view = await generate(page, h.house ? { house: h.house } : { rooms: h.rooms });
  await mountView(page, view);
  const m = await page.evaluate(measureColumns);
  assert.deepEqual(m.items.map(i => i.key), view.sections[0].cards[0].cards.map(c => c.type + (c.area || c.topic || '')), `${h.name}: DOM order is the reading order`);
  return { view, m };
};

// the screens run side by side (one page each), so the file stays inside the suite's per-file timeout
describe('every screen', { concurrency: true }, () => {
for (const scr of SCREENS) {
  test(`the Home view at ${scr.w} x ${scr.h} (${scr.sidebar} sidebar, ${scr.columns} columns): HA's column count, no hole, columns end together`, async () => {
    const page = await openHa(browser, { ...scr, bundle });
    try {
      for (const h of HOUSES) {
        const { m } = await run(page, h);
        assertLayout(m, scr.columns, `${h.name} at ${scr.w}`);
      }
      assert.deepEqual(page.__errors, []);
    } finally { await page.context().close(); }
  });
}
});

test('take control: the view as plain data (JSON round trip) lays out the same', async () => {
  const page = await openHa(browser, { w: 1440, h: 900, sidebar: 'full', bundle });
  try {
    const { view, m } = await run(page, { name: 'family', house: 'family' });
    await mountView(page, JSON.parse(JSON.stringify(view)));
    const again = await page.evaluate(measureColumns);
    assertLayout(again, 3, 'after take control');
    assert.deepEqual(again.items.map(i => i.key), m.items.map(i => i.key));
    assert.equal(again.columns, m.columns);
  } finally { await page.context().close(); }
});

// window.__disc counts the disconnects of grafit cards (tests/lib/ha-sections.mjs); a mount of a view disconnects the old one, so it starts at 0 after it
const countDisconnects = () => { window.__disc = 0; };

test('a Home card that grows by 600 px or shrinks by 400 px: no hole appears, the ends follow, no card disconnects', async () => {
  const page = await openHa(browser, { w: 1440, h: 900, sidebar: 'full', bundle });
  try {
    for (const name of ['family', 'estate']) {
      const { m: first } = await run(page, { name, house: name });
      await page.evaluate(countDisconnects);
      assertLayout(first, 3, `${name} first`);
      const home = first.items[0].height;
      await page.evaluate(h => { const e = window.__ha.cards[0].shadowRoot.querySelector('.it').firstElementChild; e.style.minHeight = `${h + 600}px`; }, home);
      await page.waitForTimeout(1200);
      assertLayout(await page.evaluate(measureColumns), 3, `${name} +600`, KEY);
      await page.evaluate(h => { const e = window.__ha.cards[0].shadowRoot.querySelector('.it').firstElementChild; e.style.minHeight = ''; e.style.height = `${h - 400}px`; e.style.overflow = 'hidden'; }, home);
      await page.waitForTimeout(1200);
      assertLayout(await page.evaluate(measureColumns), 3, `${name} -400`, KEY);
      assert.equal(await page.evaluate(() => window.__disc), 0, `${name}: no card was disconnected by a re-layout`);
    }
  } finally { await page.context().close(); }
});

test('rotation and a sidebar toggle re-place the cards at once: 768, 1024, 1440 and 390 px', async () => {
  const page = await openHa(browser, { w: 768, h: 1024, sidebar: 'none', bundle });
  try {
    await run(page, { name: 'family', house: 'family' });
    await page.evaluate(countDisconnects);
    for (const [w, h, sidebar, columns] of [[768, 1024, 'none', 2], [1024, 768, 'collapsed', 2], [1440, 900, 'full', 3], [390, 844, 'none', 1], [1920, 1080, 'full', 4]]) {
      await setSidebar(page, sidebar);
      await resize(page, w, h, 450);   // before any debounce: the new width is laid out at once
      assertLayout(await page.evaluate(measureColumns), columns, `rotation to ${w} at once`);
      await page.waitForTimeout(600);
      assertLayout(await page.evaluate(measureColumns), columns, `rotation to ${w} after 1 s`);
    }
    assert.equal(await page.evaluate(() => window.__disc), 0, 'no card was disconnected by a resize');
  } finally { await page.context().close(); }
});

// ---------- hysteresis: boxes of known heights in a container (a test element the container accepts as a grafit card) ----------
const BOXES = [400, 300, 200, 200, 100];
async function boxView(page, heights) {
  await page.evaluate(() => {
    if (customElements.get('grafit-test-box')) return;
    customElements.define('grafit-test-box', class extends HTMLElement { setConfig(c) { this.style.cssText = `display:block;height:${c.h}px;background:#9cf`; } set hass(v) {} });
  });
  await page.evaluate(() => { window.__hass = {}; });
  await mountView(page, { type: 'sections', max_columns: 4, sections: [{ type: 'grid', column_span: 4, cards: [{ type: 'custom:grafit-columns', cards: heights.map(h => ({ type: 'custom:grafit-test-box', h })) }] }] }, 1500);
}
const colsOf = page => page.evaluate(() => window.__ha.cards[0]._col.slice());
// a change of one box that improves the spread by `want` px or more / less, found with the container's own functions
const findChange = (page, kind) => page.evaluate(kind => {
  const c = window.__ha.cards[0], hs = c._hs.slice(), n = hs.length;
  for (let i = 1; i < n; i++) for (let d = -200; d <= 400; d += 10) {
    if (!d || hs[i] + d < 20) continue;
    const next = hs.slice(); next[i] += d;
    const gain = colSpread(colLayout(next, c._col, c._c, -1, 24).ends) - colSpread(colAssign(next, c._c, -1, 24).ends);
    if (kind === 'small' ? gain > 10 && gain < 60 : gain > 110) return { i, d, gain };
  }
  return null;
}, kind);
const growBox = (page, { i, d }) => page.evaluate(({ i, d }) => { const k = window.__ha.cards[0]._kids[i]; k.style.height = `${parseFloat(k.style.height) + d}px`; }, { i, d });

test('a change that gains less than one key leaves every card in its column', async () => {
  const page = await openHa(browser, { w: 768, h: 1024, sidebar: 'none', bundle });
  try {
    await boxView(page, BOXES);
    const before = await colsOf(page);
    const ch = await findChange(page, 'small');
    assert.ok(ch, 'a change with a small gain exists for these heights');
    await growBox(page, ch);
    await page.waitForTimeout(1500);
    assert.deepEqual(await colsOf(page), before, `box ${ch.i} by ${ch.d} px (gain ${ch.gain})`);
  } finally { await page.context().close(); }
});

test('a change that gains more than one key moves cards, but not while a pointer is down or for 2 s after it', async () => {
  const page = await openHa(browser, { w: 768, h: 1024, sidebar: 'none', bundle });
  try {
    await boxView(page, BOXES);
    const before = await colsOf(page), ch = await findChange(page, 'big');
    assert.ok(ch, 'a change with a large gain exists for these heights');
    const r = await page.evaluate(() => { const b = window.__ha.cards[0].getBoundingClientRect(); return { x: b.left + 20, y: b.top + 20 }; });
    await page.mouse.move(r.x, r.y);
    await page.mouse.down();
    await growBox(page, ch);
    await page.waitForTimeout(1300);
    assert.deepEqual(await colsOf(page), before, 'nothing moves while the pointer is down');
    await page.mouse.up();
    await page.waitForTimeout(900);
    assert.deepEqual(await colsOf(page), before, 'nothing moves within 2 s after the pointer went up');
    await page.waitForTimeout(2600);
    assert.notDeepEqual(await colsOf(page), before, `the cards move once the pointer was idle (box ${ch.i} by ${ch.d} px, gain ${ch.gain})`);
  } finally { await page.context().close(); }
});

test('a theme that sets the sections gap is followed: the cards sit that far apart', async () => {
  const page = await openHa(browser, { w: 768, h: 1024, sidebar: 'none', bundle });
  try {
    await page.addStyleTag({ content: ':root{--ha-view-sections-row-gap:40px}' });
    await boxView(page, BOXES);
    const m = await page.evaluate(measureColumns);
    const col = m.items.filter(it => Math.round(it.left) === 0).sort((a, b) => a.top - b.top);
    assert.ok(col.length >= 2 && Math.abs(col[1].top - col[0].top - col[0].height - 40) <= 1, `${col[1].top - col[0].top - col[0].height} px`);
  } finally { await page.context().close(); }
});
