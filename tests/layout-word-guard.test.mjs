// Guard 17 (a word broken inside) on small hand-made pages: it must fire on a letter-by-letter break, on a single
// character left alone on a line, and stay quiet on whole words, soft hyphens and breaks after a hyphen.
// Run: node --test tests/layout-word-guard.test.mjs   (headless Chromium)
import { test, before, after } from 'node:test';
import strict from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadChromium, ROOT } from '../tools/demo-lib.mjs';
import { cases, openPage, mount, settle } from './lib/layout-matrix.mjs';
import { ALLOW, wordGuard } from './lib/layout-guards.mjs';

const assert = strict;
let browser, page;
before(async () => { browser = await (await loadChromium()).launch({ headless: true }); page = await browser.newPage(); });
after(async () => { if (browser) await browser.close(); });

// a fake card: a host with a shadow root, a frame, and one box of text whose style the case gives
async function run(style, html) {
  await page.setContent('<body></body>');
  return page.evaluate(({ style, html }) => {
    const host = document.createElement('div');
    document.body.append(host);
    const root = host.attachShadow({ mode: 'open' });
    root.innerHTML = `<div class="frame"><p class="box" style="font:16px monospace;margin:0;${style}">${html}</p></div>`;
    window.__card = { frame: root.querySelector('.frame'), root };
    return null;
  }, { style, html }).then(() => page.evaluate(wordGuard, { allow: ALLOW }));
}

test('a whole word on its own line is fine, even when the box is too narrow for it to share', async () => {
  assert.deepEqual(await run('width:11ch', 'Garagentor Antrieb'), []);
});

test('overflow-wrap: anywhere cuts a word letter by letter: reported with word, path and width', async () => {
  const f = await run('width:6ch;overflow-wrap:anywhere', 'Rollladen');
  assert.equal(f.length, 1);
  assert.equal(f[0].g, 17);
  assert.match(f[0].what, /word broken inside "Rollladen" in p\.box, box 58 px wide/);
  assert.equal(f[0].px, 58);
});

test('word-break: break-all is caught as well', async () => {
  assert.equal((await run('width:6ch;word-break:break-all', 'Garagentor')).length, 1);
});

test('a soft hyphen or a real hyphen is a legal break', async () => {
  assert.deepEqual(await run('width:9ch;hyphens:manual', 'Spül&shy;maschine&shy;Steckdose'), []);
  assert.deepEqual(await run('width:9ch', 'Spülmaschinen-Steckdose'), []);
});

test('a single character alone on a line is flagged even after a hyphen', async () => {
  const f = await run('width:2ch', 'A-B');
  assert.equal(f.length, 1);
  assert.match(f[0].what, /single character of a word on its own line "A-B"/);
});

test('a layer in the allow list is left alone', async () => {
  const f = await page.evaluate(wordGuard, { allow: [{ name: 'box', selector: '.box', guards: [17], reason: 'test' }] });
  assert.deepEqual(f, []);
});

// ---- the real card: a fresh build of the sources, the household longnames, the guard as tests/layout.mjs runs it ----
// (the committed dist can be stale inside a work branch, so the bundle is built here)
const caseOf = part => cases().find(c => c.household === 'longnames' && c.card && c.key.includes(part));
async function onRealCard(part, css) {
  const c = caseOf(part);
  const p = await openPage(browser, c.target, bundle);
  try {
    await mount(p, c); await settle(p, {});
    if (css) await p.evaluate(m => { const st = document.createElement('style'); st.textContent = m; window.__card.root.append(st); }, css);
    return await p.evaluate(wordGuard, { allow: ALLOW });
  } finally { await p.context().close(); }
}
let bundle;
before(() => { bundle = join(mkdtempSync(join(tmpdir(), 'gc-guard17-')), 'grafit-card.js'); execFileSync('python3', [`${ROOT}tools/build-card.py`, '--out', bundle, '--code-gzip-kb', '999'], { stdio: 'ignore' }); });

// the card's own break handling, switched off by hand: words overflow their box instead of being cut
const NO_BREAK = '*{overflow-wrap:normal!important;word-break:normal!important;hyphens:manual!important}';

test('the real card in longnames: a 6 column room card on a desktop section breaks no word inside (soft hyphens at joints), for every room', async () => {
  for (const area of ['living', 'guest', 'utility']) assert.deepEqual(await onRealCard(`ha-desktop#0:light|room-${area}-6col`), [], area);
});

test('the real card in longnames: a fixed 5 row room card next to a media card breaks no word inside the room', async () => {
  for (const area of ['living', 'guest', 'utility']) assert.deepEqual(await onRealCard(`ha-desktop#0:light|room-${area}-rows5-next-to-media|room`), [], area);
});

test('the real card in longnames: a 3 column room card is a summary now, its title breaks at hyphens only and no key is a sliver', async () => {
  assert.deepEqual(await onRealCard('ha-desktop#0:light|room-living-3col'), []);
});

test('syllable hyphenation (hyphens: auto, default wrap rules) is a legal break, anywhere is not', async () => {
  await page.setContent('<body></body>');
  const run2 = style => page.evaluate(({ style }) => {
    const host = document.createElement('div'); document.body.append(host);
    const root = host.attachShadow({ mode: 'open' });
    root.innerHTML = `<div class="frame" lang="de"><p class="box" style="font:16px sans-serif;margin:0;width:8ch;${style}">Hauswirtschaftsraum Küchenschrank</p></div>`;
    window.__card = { frame: root.querySelector('.frame'), root };
  }, { style }).then(() => page.evaluate(wordGuard, { allow: [] }));
  assert.deepEqual(await run2('hyphens:auto'), []);
  assert.ok((await run2('hyphens:auto;overflow-wrap:anywhere')).length > 0);
});

test('hand mutation 1: with the card\'s overflow-wrap and word-break handling removed the guard goes quiet', async () => {
  assert.deepEqual(await onRealCard('ha-desktop#0:light|room-living-6col', NO_BREAK), []);
});

test('hand mutation 2: a key name squeezed to 3 characters wide with overflow-wrap: anywhere fires again', async () => {
  const f = await onRealCard('ha-desktop#0:light|room-living-6col', `${NO_BREAK}.kn{width:3ch!important;overflow-wrap:anywhere!important}`);
  assert.ok(f.length > 0);
  assert.ok(f.some(x => /"Ess\u00ad?tisch" in button\.key > span\.kn, box (24|26) px wide/.test(x.what)));   // shown name after the sibling prefix rule
});
