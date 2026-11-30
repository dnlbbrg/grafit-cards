// Sheet details measured in a real browser: muted option labels of an off entity keep 4.5:1, the sheet title uses the
// width up to the close key, the empty rail track of the dark palette is quiet, a wrapped option keeps its bottom padding.
// Run: node --test tests/sheet-option-labels-browser.test.mjs   (needs headless Chromium, builds the card)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadChromium, ROOT } from '../tools/demo-lib.mjs';
import { openPage, mount, settle } from './lib/layout-matrix.mjs';

let browser, bundle;
before(async () => {
  bundle = join(mkdtempSync(join(tmpdir(), 'gc-sheetw21-')), 'grafit-card.js');
  execFileSync('python3', [`${ROOT}tools/build-card.py`, '--out', bundle, '--code-gzip-kb', '999'], { stdio: 'ignore' });
  browser = await (await loadChromium()).launch({ headless: true });
});
after(async () => { if (browser) await browser.close(); });

const LONG = 'Das große Einschlaf-Hörbuch. Fantasiereisen mit Gutenacht-Garantie und noch einem langen Zusatz';
const MODEL = {
  id: 'x.y', title: 'Mähl\u00ADanie Garten schedule 1', cap: 'Kalender', rows: [],
  rails: [{ id: 'x.y', kind: 'brightness', label: 'Helligkeit', min: 0, max: 100, step: 1, value: 0, text: '0 %', action: 'noop', disabled: false, off: true }],
  words: [
    { label: 'Modus', action: 'noop', options: ['Direct', 'Natural', 'Sleep', 'Baby'].map(v => ({ value: v, text: v, on: false })) },
    { label: 'Quelle', action: 'noop', options: ['A', 'B', 'C', 'D', 'E', 'F', LONG].map(v => ({ value: v, text: v, on: false })) },
  ],
};

async function open(w, h, theme) {
  const target = { key: `sh-${w}-${theme}`, id: 'sh', host: 'ha', screen: 'ha', theme, w, h, columns: 1, sections: 1, sidebar: 'none' };
  const page = await openPage(browser, target, bundle);
  await mount(page, { household: 'family', target, palette: 'grafit', phase: 'day', key: target.key });
  await settle(page);
  await page.evaluate(m => {
    const c = window.__card;
    c.open({ ...m, glyph: '<svg viewBox="0 0 24 24"><path d="M3 3h18v18H3z"/></svg>' });
  }, MODEL);
  await page.waitForTimeout(600);
  return page;
}

for (const theme of ['light', 'dark']) {
  test(`off option labels keep 4.5:1 and no opacity (${theme})`, async () => {
    const page = await open(390, 844, theme);
    try {
      const r = await page.evaluate(() => {
        const root = window.__card.shadowRoot;
        // the wrapper of an off entity is added by sheetHtml from the entity state: force the class on the Modus group
        const g = root.querySelector('.sheet .words'); g.classList.add('sh-off');
        const w = g.querySelector('.word'), cs = getComputedStyle(w);
        const parse = c => c.match(/[\d.]+/g).slice(0, 3).map(Number);
        const lin = v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; };
        const L = c => { const [r, g, b] = c.map(lin); return .2126 * r + .7152 * g + .0722 * b; };
        const fg = parse(cs.color), bg = parse(cs.backgroundColor);
        let op = 1; for (let e = w; e && e !== root; e = e.parentElement) op *= +getComputedStyle(e).opacity;
        const a = L(fg), b = L(bg);
        return { ratio: (Math.max(a, b) + .05) / (Math.min(a, b) + .05), op };
      });
      assert.equal(r.op, 1, 'no opacity on the label or above it');
      assert.ok(r.ratio >= 4.5, `ratio ${r.ratio.toFixed(2)}`);
    } finally { await page.context().close(); }
  });
}

for (const [w, h] of [[390, 844], [1440, 900]]) {
  test(`sheet title runs up to the close key at ${w}`, async () => {
    const page = await open(w, h, 'light');
    try {
      const r = await page.evaluate(() => {
        const root = window.__card.shadowRoot, box = e => e.getBoundingClientRect();
        const h2 = root.querySelector('.sheet h2'), x = root.querySelector('.sheet .sh-x'), tx = h2.parentElement;
        const range = document.createRange(); range.selectNodeContents(h2);
        const lines = new Set([...range.getClientRects()].map(q => Math.round(q.top)));
        return { tx: box(tx).right, x: box(x).left, h2: box(h2).right, lines: lines.size, gap: box(x).left - box(tx).right };
      });
      assert.ok(r.gap <= 0.5, `the title column ends ${r.gap}px before the close key`);
      assert.ok(r.x - r.h2 >= 0, 'the title never runs under the key');
      const k = await page.evaluate(() => { const q = window.__card.shadowRoot.querySelector('.sheet .sh-x').getBoundingClientRect(); return [q.width, q.height]; });
      assert.ok(k[0] >= 48 && k[1] >= 48, `close key target ${k[0]}x${k[1]} must be at least 48x48`);
    } finally { await page.context().close(); }
  });
}

test('dark empty rail track is quiet: at most 3:1 to the surface, never brighter than the fill', async () => {
  const page = await open(390, 844, 'dark');
  try {
    const r = await page.evaluate(() => {
      const root = window.__card.shadowRoot, rail = root.querySelector('.sheet .rail');
      // a mixed colour is reported as color(srgb r g b) with 0..1 channels
      const parse = c => { const n = c.match(/[\d.]+/g).slice(0, 3).map(Number); return /^color\(/.test(c) ? n.map(v => v * 255) : n; };
      const lin = v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; };
      const L = c => { const [r, g, b] = c.map(lin); return .2126 * r + .7152 * g + .0722 * b; };
      rail.classList.remove('off');   // the rail itself, without the off fade, so the token is measured
      const track = parse(getComputedStyle(rail, '::before').backgroundColor), sheet = parse(getComputedStyle(root.querySelector('.sheet')).backgroundColor);
      const fill = parse(getComputedStyle(root.querySelector('.rail-fill')).backgroundColor);
      const a = L(track), b = L(sheet);
      return { ratio: (Math.max(a, b) + .05) / (Math.min(a, b) + .05), track: a, fill: L(fill) };
    });
    assert.ok(r.ratio <= 3, `track to surface ${r.ratio.toFixed(2)}`);
    assert.ok(r.ratio > 1.5, `still visible ${r.ratio.toFixed(2)}`);
    assert.ok(r.track <= r.fill, 'never brighter than the fill');
  } finally { await page.context().close(); }
});

test('a wrapped option at the end of the list keeps its bottom padding', async () => {
  const page = await open(390, 844, 'light');
  try {
    const r = await page.evaluate(() => {
      const root = window.__card.shadowRoot, list = root.querySelector('.sheet .opt-list');
      list.scrollTop = list.scrollHeight;
      const last = list.querySelector('.opt:last-of-type'), t = last.querySelector('.opt-t');
      const range = document.createRange(); range.selectNodeContents(t);
      const rects = [...range.getClientRects()], lb = Math.max(...rects.map(q => q.bottom)), ob = last.getBoundingClientRect();
      return { lines: new Set(rects.map(q => Math.round(q.top))).size, below: ob.bottom - lb, inList: list.getBoundingClientRect().bottom - lb };
    });
    assert.ok(r.lines >= 2, 'the option wraps');
    assert.ok(r.below >= 8, `padding below the text ${r.below}`);
    assert.ok(r.inList >= 8, `air between the text and the list edge ${r.inList}`);
  } finally { await page.context().close(); }
});
