// The case 'ha-mix' of the layout matrix and the guards 18 (text overlaps text) and 19 (clipped by a fixed card height):
// each fires on the real cards of the sections mix in the household longnames and goes quiet on a hand mutation that fixes it.
// Run: node --test tests/layout-text-guards.test.mjs   (headless Chromium, builds the cards from the sources)
import { test, before, after } from 'node:test';
import strict from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadChromium, ROOT } from '../tools/demo-lib.mjs';
import { cases, openPage, mount, settle, pick } from './lib/layout-matrix.mjs';
import { ALLOW, guards, wordGuard } from './lib/layout-guards.mjs';

const assert = strict;
const mixCases = cases().filter(c => c.mix);
let browser, bundle;
before(async () => {
  bundle = join(mkdtempSync(join(tmpdir(), 'gc-guard18-')), 'grafit-card.js');
  execFileSync('python3', [`${ROOT}tools/build-card.py`, '--out', bundle, '--code-gzip-kb', '999'], { stdio: 'ignore' });
  browser = await (await loadChromium()).launch({ headless: true });
});
after(async () => { if (browser) await browser.close(); });

// the guards of one card of ha-mix (index into the composition), after `fix` ran in the page (a hand mutation)
async function onMix(c, index, fix) {
  const page = await openPage(browser, c.target, bundle);
  try {
    await mount(page, c);
    await pick(page, index);
    await settle(page);
    if (fix) await page.evaluate(fix);
    return (await page.evaluate(guards, { allow: ALLOW, target: c.target, c })).fails;
  } finally { await page.context().close(); }
}
const only = (fails, g) => fails.filter(f => f.g === g);
const HOME = 0, LOCK = 5, MOWER = 6, KITCHEN = 2;

test('ha-mix: the matrix has the four sections for the household longnames at 1440 with a sidebar and at 1024', () => {
  assert.deepEqual(mixCases.map(c => [c.household, c.target.w, c.target.sidebar, c.target.sections]), [['longnames', 1440, 'collapsed', 4], ['longnames', 1024, 'collapsed', 4]]);
  assert.deepEqual(mixCases[0].mix.map(m => m.tag), ['grafit-card', 'grafit-room', 'tile', 'grafit-room', 'grafit-media', 'grafit-glance', 'grafit-key', 'grafit-key', 'grafit-room']);
  assert.deepEqual(mixCases[0].mix.map(m => m.section), [0, 1, 1, 2, 2, 3, 3, 3, 3]);
  assert.deepEqual(mixCases[0].mix[3].grid, { columns: 12, rows: 5 });
  assert.deepEqual(mixCases[0].mix[7].grid, { columns: 6, rows: 3 });
});

test('ha-mix: a section is about 330 px wide at 1440 and the cards stand in their sections', async () => {
  const c = mixCases[0], page = await openPage(browser, c.target, bundle);
  try {
    await mount(page, c);
    const r = await page.evaluate(() => [...document.querySelectorAll('.section')].map(s => ({ w: Math.round(s.getBoundingClientRect().width), n: s.querySelectorAll(':scope > .cell').length })));
    assert.deepEqual(r.map(x => x.n), [1, 2, 2, 4]);
    for (const x of r) assert.ok(x.w >= 320 && x.w <= 345, `section width ${x.w}`);
  } finally { await page.context().close(); }
});

for (const c of mixCases) {
  test(`ha-mix at ${c.target.w} px: the energy footer of the home card trips neither guard 17 nor guard 18`, async () => {
    const f = await onMix(c, HOME);
    assert.deepEqual(f.filter(x => (x.g === 17 || x.g === 18) && /Keller|Garage|Anbau|Akku|Verbrauch|Woher|Solar/.test(x.what)), []);
  });

  test(`guard 19 fires in ha-mix at ${c.target.w} px when the lock key sits in a fixed one-row cell, quiet in its own (content high) cell`, async () => {
    const f = only(await onMix(c, LOCK, () => { window.__cell.style.height = '56px'; window.__cell.style.overflow = 'hidden'; window.__card.style.height = '56px'; }), 19);
    assert.ok(f.length >= 1);
    assert.deepEqual(only(await onMix(c, LOCK), 19), [], 'the key keeps its natural height, no clipping');
  });

  test(`ha-mix at ${c.target.w} px: the lock key takes HA's tile width in a two row (120 px) cell, at its natural height, with its state line whole, a 3 column room is held at half a section and shows keys`, async () => {
    const page = await openPage(browser, c.target, bundle);
    try {
      await mount(page, c);
      await pick(page, LOCK);
      await settle(page);
      const k = await page.evaluate(() => { const cell = window.__cell.getBoundingClientRect(), s = window.__card.root.querySelector('.ks'); return { cell: Math.round(cell.height), card: Math.round(window.__card.getBoundingClientRect().height), clipped: s.getBoundingClientRect().bottom > window.__card.getBoundingClientRect().bottom + 1 }; });
      assert.equal(k.cell, 120);
      assert.ok(k.card >= 56 && k.card <= 120, `the key keeps its natural height (${k.card}) and never clips its own state line`);
      assert.equal(k.clipped, false);
      await pick(page, 7);
      await settle(page);
      const r = await page.evaluate(() => { const root = window.__card.root; return { keys: root.querySelectorAll('.rm-grid > .key').length, compact: root.querySelector('.screen').classList.contains('rm-compact'), w: Math.round(window.__card.getBoundingClientRect().width) }; });
      assert.ok(r.w >= 140, `room width ${r.w}: min_columns 6 holds a 3 column config at half a section`);
      assert.equal(r.compact, false, 'never the bare "+N" summary');
      assert.ok(r.keys >= 1, 'the room shows at least one key');
    } finally { await page.context().close(); }
  });

  test(`ha-mix at ${c.target.w} px: the climate glance, the lock key and the 3 column bedroom room trip none of the guards 1, 3, 17, 18, 19`, async () => {
    for (const i of [4, LOCK, 7]) {
      const f = await onMix(c, i);
      assert.deepEqual(f.filter(x => [1, 3, 17, 18, 19].includes(x.g)).map(x => `${x.g} ${x.what}`), [], `card ${i}`);
    }
  });

  test(`ha-mix at ${c.target.w} px: the fixed room card of 5 rows and the mower key of 3 rows trip neither guard`, async () => {
    for (const i of [KITCHEN, MOWER]) {
      const f = await onMix(c, i);
      assert.deepEqual(f.filter(x => x.g === 18 || x.g === 19), [], `card ${i}`);
    }
  });
}

// the ha-zoom cases (200 % page zoom): the home and jetzt views must not scroll sideways (guard 2), the energy heading must
// not be cut (guard 1) and no lower-rank block may stay whole while a higher one is cut (guard 7). At 200 % the caption
// line box (line-height 1) is 2 screen px (1 CSS px) shorter than its glyph box: measured glyph 32 px, visible 30 px, so
// guard 7 has to scale its 1 px tolerance by the zoom or it reads the caption as cut.
const zoomCases = cases().filter(c => c.target.zoom === 2 && ['flat', 'messy'].includes(c.household));
test('ha-zoom: the matrix has zoom 2 cases for flat and messy', () => { assert.ok(zoomCases.length >= 2); });
for (const c of zoomCases) {
  test(`ha-zoom (${c.key}): no sideways scroll, no cut energy heading, no rank break`, async () => {
    const page = await openPage(browser, c.target, bundle);
    try {
      await mount(page, c);
      await settle(page);
      const f = (await page.evaluate(guards, { allow: ALLOW, target: c.target, c })).fails;
      assert.deepEqual(f.filter(x => [1, 2, 7].includes(x.g)).map(x => `${x.g}: ${x.what}`), []);
    } finally { await page.context().close(); }
  });
}

// guard 7 on the wall: a key name is not clamped to three lines (a long name grows the key, homeFit sheds the lower-rank
// "on" block first), and on e-ink the agenda heading (captions at 16 px) is not clipped at 15 px.
const tailCases = cases().filter(c => (c.household === 'messy' && /^wall-(169|p|ipad-safe)#/.test(c.target.key)) || (/^eink#0/.test(c.target.key) && ['flat', 'family', 'us'].includes(c.household)));
test('rank order: the wall and e-ink cases of the tail are in the matrix', () => { assert.ok(tailCases.length >= 6); });
for (const c of tailCases) {
  test(`rank order (${c.key}): no lower-rank block whole while a higher one is cut`, async () => {
    const page = await openPage(browser, c.target, bundle);
    try {
      await mount(page, c);
      await settle(page);
      const f = (await page.evaluate(guards, { allow: ALLOW, target: c.target, c })).fails;
      assert.deepEqual(f.filter(x => x.g === 7).map(x => x.what), []);
    } finally { await page.context().close(); }
  });
}

// guard 1 and 17 on a tiny Home card (50 px key names, 3 column grids): "Deckenlicht" never runs past its key, and a name that
// only fits with a word broken inside leaves the card instead (the ladder of homeSettle)
const narrowCases = cases().filter(c => c.household === 'studio' && /^ha-desktop#0:light\|grid-(3x3|3x5|6x6)$/.test(c.key.split('|').slice(1).join('|')));
test('narrow keys: the studio grid cases are in the matrix', () => { assert.equal(narrowCases.length, 3); });
for (const c of narrowCases) {
  test(`narrow keys (${c.key}): no key name wider than its box, none cut, no word broken inside`, async () => {
    const page = await openPage(browser, c.target, bundle);
    try {
      await mount(page, c);
      await settle(page);
      const f = (await page.evaluate(guards, { allow: ALLOW, target: c.target, c })).fails.concat(await page.evaluate(wordGuard, { allow: ALLOW }));
      assert.deepEqual(f.filter(x => x.g === 1 || x.g === 17).map(x => x.what), []);
    } finally { await page.context().close(); }
  });
}
