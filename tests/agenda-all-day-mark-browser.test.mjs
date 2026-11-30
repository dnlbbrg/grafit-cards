// Agenda in a real browser (headless Chromium, the built bundle, the real Home card at phone width, clock pinned):
// 1) an all-day row carries its mark in the time column (with the day prefix of the timed rows) and not again in the meta line;
//    its title starts where the titles of the timed rows start and the mark never reaches into the title.
// 2) a hero title that wraps continues under the title, not under the time (hanging indent).
// Run: node --test tests/agenda-all-day-mark-browser.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadChromium, ROOT } from '../tools/demo-lib.mjs';
import { openPage, mount, settle, PHASES } from './lib/layout-matrix.mjs';

let browser, bundle;
before(async () => {
  bundle = join(mkdtempSync(join(tmpdir(), 'gc-agenda47-')), 'grafit-card.js');
  execFileSync('python3', [`${ROOT}tools/build-card.py`, '--out', bundle, '--code-gzip-kb', '999'], { stdio: 'ignore' });
  browser = await (await loadChromium()).launch({ headless: true });
});
after(async () => { if (browser) await browser.close(); });

const TARGET = { key: 'mark-390', id: 'ha', host: 'ha', screen: 'ha', theme: 'dark', w: 390, h: 900, columns: 1, sections: 1, sidebar: 'none' };

// runs in the page: tonight one hero with a long title, tomorrow an all-day entry and two timed ones
function seed() {
  const card = window.__card, sleep = ms => new Promise(r => setTimeout(r, ms));
  const at = (n, h, m = 0) => { const d = new Date(); d.setDate(d.getDate() + n); d.setHours(h, m, 0, 0); return d.toISOString(); };
  const day = n => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const first = Object.keys(card.cal)[0], src = { mark: 'accent', name: 'HAUS' };
  const ev = (summary, a, b, description) => parseEvent({ summary, description, start: { dateTime: a }, end: { dateTime: b } }, src);
  for (const id of Object.keys(card.cal)) {
    card.cal[id] = id !== first ? [] : [
      ev('Choir rehearsal for the whole family Mia', at(0, 20), at(0, 21), 'Hall'),
      parseEvent({ summary: 'Weekend away', description: 'Cabin', start: { date: day(1) }, end: { date: day(2) } }, src),
      ev('Backtag for little ones', at(1, 11), at(1, 12), 'Bakery'),
      ev('Sleepover at our place', at(1, 14), at(1, 15), 'Pickup'),
    ];
  }
  card.invalidate();
  return sleep(900);
}

async function run(fn, { target = TARGET, household = 'family', phase = 'evening', seeded = true, palette = 'grafit' } = {}) {
  const page = await openPage(browser, target, bundle, { time: PHASES[phase] });
  try {
    await mount(page, { household, target, palette, phase, key: target.key });
    await settle(page);
    if (seeded) await page.evaluate(`(${seed.toString()})()`);
    return await page.evaluate(fn);
  } finally { await page.context().close(); }
}

test('an all-day row shows its mark in the time column, not in the meta line, and never reaches the title: phone 390', async () => {
  const rows = await run(() => [...window.__card.screenEl.querySelectorAll('.agenda > .rows > .row')].map(row => {
    const h = row.querySelector('.h'), b = row.querySelector('b'), rg = document.createRange();
    rg.selectNodeContents(h);
    const ink = Math.max(...[...rg.getClientRects()].map(r => r.right));
    return { title: b.textContent, label: h.textContent.replace(/\s+/g, ' ').trim(), meta: row.querySelector('small').textContent, x: b.getBoundingClientRect().left, ink };
  }));
  const all = rows.find(r => r.title === 'Weekend away'), timed = rows.filter(r => /\d\d:\d\d/.test(r.label));
  assert.ok(all && timed.length >= 2, JSON.stringify(rows));
  assert.match(all.label, /^\S+ (Ganztägig|All day)$/, 'day prefix and the mark sit in the time column');
  assert.doesNotMatch(all.meta, /Ganztägig|All day/, 'the meta line does not repeat the mark');
  for (const t of timed) assert.ok(Math.abs(t.x - all.x) <= 1, `titles share one x: ${JSON.stringify(rows)}`);
  assert.ok(all.ink <= all.x + 0.5, `the mark ends before the title: ${JSON.stringify(all)}`);
});

test('a wrapped hero title continues under the title, not under the time: phone 390', async () => {
  const m = await run(() => {
    const h2 = window.__card.screenEl.querySelector('.agenda .first h2'), time = h2.querySelector('span'), rg = document.createRange();
    const w = document.createTreeWalker(h2, NodeFilter.SHOW_TEXT);
    const lefts = [];
    for (let n; (n = w.nextNode());) {
      if (time.contains(n) || !n.nodeValue.trim()) continue;
      rg.selectNodeContents(n);
      for (const r of rg.getClientRects()) lefts.push(Math.round(r.left * 10) / 10);
    }
    return { lefts, timeRight: time.getBoundingClientRect().right, text: h2.textContent };
  });
  assert.ok(m.lefts.length >= 2, `the long title wraps: ${JSON.stringify(m)}`);
  assert.ok(m.lefts[0] >= m.timeRight - 0.5, `the first line sits beside the time: ${JSON.stringify(m)}`);
  for (const l of m.lefts) assert.ok(Math.abs(l - m.lefts[0]) <= 1, `every line starts at the title's x: ${JSON.stringify(m)}`);
});

// every agenda row of the Home card: the right edge of the time column text against the title's left edge
const rowGeometry = () => [...window.__card.screenEl.querySelectorAll('.agenda > .rows > .row')].filter(r => r.querySelector('.h').offsetParent).map(row => {
  const h = row.querySelector('.h'), b = row.querySelector('b'), rg = document.createRange();
  rg.selectNodeContents(h);
  const ink = Math.max(...[...rg.getClientRects()].map(r => r.right));
  return { title: b.textContent, label: h.textContent.replace(/\s+/g, ' ').trim(), ad: h.classList.contains('ad'), x: b.getBoundingClientRect().left, ink, box: h.getBoundingClientRect().right };
});
const WALL_BIG = { key: 'mark-wall-big', id: 'wall-169', host: 'wall', screen: 'wall', theme: 'grafit', w: 1920, h: 1080 };
const PHONE = { key: 'mark-390-v1', id: 'ha-phone', host: 'ha', screen: 'ha', theme: 'light', w: 390, h: 844, columns: 1, sections: 1, sidebar: 'none' };

for (const [name, opts] of [
  ['v1 household, phone 390, day', { target: PHONE, household: 'v1', phase: 'day', seeded: false }],
  ['family, later-day all-day entry with a day prefix, phone 390', { target: PHONE, household: 'family' }],
  ['family, later-day all-day entry with a day prefix, wall 1920', { target: WALL_BIG, household: 'family', palette: 'auto' }],
]) {
  test(`the all-day mark never reaches the title and the titles share one left edge: ${name}`, async () => {
    const rows = await run(rowGeometry, opts);
    const ad = rows.filter(r => r.ad);
    assert.ok(ad.length >= 1 && rows.length >= 2, JSON.stringify(rows));
    for (const r of ad) assert.ok(r.ink <= r.x + 0.5 && r.box <= r.x + 0.5, `the mark ends before the title: ${JSON.stringify(r)}`);
    for (const r of rows) assert.ok(Math.abs(r.x - rows[0].x) <= 1, `titles share one x: ${JSON.stringify(rows)}`);
  });
}
