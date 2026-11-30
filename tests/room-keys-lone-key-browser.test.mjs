// Room and key edges in a real browser (headless Chromium): a lone last key keeps its column width and sits at the
// start of its row (a grid of one key fills its width), keys of a stretched row keep glyph, LED and name at the same top
// offsets, and an active key has one crisp accent edge.
// Run: node --test tests/room-keys-lone-key-browser.test.mjs
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadChromium, ROOT } from '../tools/demo-lib.mjs';
import { openPage, mount, settle } from './lib/layout-matrix.mjs';

let browser, bundle;
before(async () => {
  bundle = join(mkdtempSync(join(tmpdir(), 'room-keys-')), 'grafit-card.js');
  execFileSync('python3', ['tools/build-card.py', '--out', bundle, '--code-gzip-kb', '999'], { cwd: ROOT, stdio: 'pipe' });
  browser = await (await loadChromium()).launch({ headless: true });
});
after(async () => { if (browser) await browser.close(); });

async function open(household, card, w, theme, measure) {
  const target = { id: 'keys-lone', host: 'ha', screen: 'ha', theme, w, h: 900, dpr: 1, key: `keys-lone-${household}-${JSON.stringify(card)}-${w}-${theme}` };
  const page = await openPage(browser, target, bundle);
  await mount(page, { household, target, palette: 'grafit', card });
  await settle(page);
  const out = await page.evaluate(measure);
  await page.context().close();
  return out;
}

describe('room keys', { concurrency: true }, () => {
  test('a lone last key keeps its column width and sits at the start of the row', async () => {
    const r = await open('family', { tag: 'grafit-room', area: 'bedroom' }, 600, 'light', () => {
      const g = window.__card.screenEl.querySelector('.rm-grid'), ks = [...g.querySelectorAll('.key')];
      const cols = getComputedStyle(g).gridTemplateColumns.split(' ').length;
      const b = ks.map(k => k.getBoundingClientRect()), gb = g.getBoundingClientRect();
      return { n: ks.length, cols, first: b[0].width, last: b[b.length - 1].width, lastLeft: b[b.length - 1].left, gridLeft: gb.left };
    });
    assert.ok(r.cols >= 2 && r.n % r.cols === 1, `need a lone last key: ${JSON.stringify(r)}`);
    assert.ok(Math.abs(r.last - r.first) <= 1, `the lone key keeps the column width: ${JSON.stringify(r)}`);
    assert.ok(Math.abs(r.lastLeft - r.gridLeft) <= 1, `and starts the row: ${JSON.stringify(r)}`);
  });

  test('a grid of exactly one key fills its width', async () => {
    const r = await open('longnames', { tag: 'grafit-room', area: 'hall' }, 600, 'light', () => {
      const g = window.__card.screenEl.querySelector('.rm-grid'), ks = [...g.querySelectorAll('.key')];
      return { n: ks.length, key: ks[0].getBoundingClientRect().width, grid: g.getBoundingClientRect().width };
    });
    assert.equal(r.n, 1, JSON.stringify(r));
    assert.ok(Math.abs(r.key - r.grid) <= 1, JSON.stringify(r));
  });

  test('stacked keys of a stretched row keep glyph, LED and name at the same offsets from their top (row form keys centre)', async () => {
    const r = await open('family', { tag: 'grafit-room', area: 'living' }, 700, 'light', () => {
      const g = window.__card.screenEl.querySelector('.rm-grid'), ks = [...g.querySelectorAll('.key')];
      g.style.setProperty('--cols', '3'); g.style.width = '330px';
      ks[0].querySelector('.kn').textContent = 'Steckdose Drucker Drucker Strom Büro links Keller';   // a tall neighbour stretches the row
      window.dispatchEvent(new Event('resize'));
      return new Promise(res => setTimeout(() => res(ks.slice(0, 2).map(k => {
        const b = k.getBoundingClientRect(), y = s => k.querySelector(s).getBoundingClientRect().top - b.top;
        return { st: k.hasAttribute('data-st'), h: b.height, name: y('.kn'), glyph: y('.kg'), led: y('.led') };
      })), 400));
    });
    assert.ok(r[0].st && r[1].st, `the keys are stacked: ${JSON.stringify(r)}`);
    assert.ok(Math.abs(r[0].h - r[1].h) <= 0.5, `the row is stretched to one height: ${JSON.stringify(r)}`);
    assert.ok(Math.abs(r[0].name - r[1].name) <= 0.5 && Math.abs(r[0].glyph - r[1].glyph) <= 0.5 && Math.abs(r[0].led - r[1].led) <= 0.5, JSON.stringify(r));
  });

  for (const theme of ['light', 'dark']) {
    test(`an active key has one accent edge, no grey line outside it (${theme})`, async () => {
      const r = await open('family', { tag: 'grafit-room', area: 'living' }, 600, theme, () => {
        const k = window.__card.screenEl.querySelector('.rm-grid .key.on');
        if (!k) return null;
        const cs = getComputedStyle(k);
        return { border: cs.borderTopColor, bw: cs.borderTopWidth, shadow: cs.boxShadow, signal: getComputedStyle(k.querySelector('.led.on') || k).getPropertyValue('--signal').trim() };
      });
      assert.ok(r, 'the living room needs an active key');
      const sh = r.shadow.match(/rgb[a]?\([^)]*\)/g) || [];
      assert.ok(/inset/.test(r.shadow) && sh.length === 1 && sh[0] === r.border, `the border and the ring share one colour: ${JSON.stringify(r)}`);
    });
  }
});
