// Room keys in a real browser (headless Chromium): a long compound name stays whole when its word fits the tile's
// text area, the keys of a row share one height with their content top-aligned.
// Run: node --test tests/room-keys-compound-name-browser.test.mjs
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

async function open(card, w, measure) {
  const target = { id: 'keys-compound', host: 'ha', screen: 'ha', theme: 'light', w, h: 900, dpr: 1, key: `keys-compound-${JSON.stringify(card)}-${w}` };
  const page = await openPage(browser, target, bundle);
  await mount(page, { household: 'family', target, palette: 'grafit', card });
  await settle(page);
  const out = await page.evaluate(measure);
  await page.context().close();
  return out;
}

// the grid of the card with one column and keys `extra` px wider than their longest word (the earlier chrome beside the name was 82 px: 22 border and padding, 24 glyph, 16 LED, 20 gaps)
const NARROW = async extra => {
  const root = window.__card.screenEl, g = root.querySelector('.rm-grid'), ks = [...g.querySelectorAll('.key')];
  const set = (k, t, s) => { const n = k.querySelector(s); n.textContent = t; return n; };
  const kn = set(ks[0], 'Hintergrundbeleuchtung (links)', '.kn');
  set(ks[1], 'Mac Mini', '.kn');
  g.style.setProperty('--cols', '1');
  const r = document.createRange(), t = kn.firstChild; r.setStart(t, 0); r.setEnd(t, 'Hintergrundbeleuchtung'.length);
  const word = r.getBoundingClientRect().width;
  g.style.width = `${word + extra}px`;
  window.dispatchEvent(new Event('resize'));
  await new Promise(res => setTimeout(res, 400));
  const k = g.querySelector('.key').querySelector('.kn');
  return { word, box: k.clientWidth, hy: k.hasAttribute('data-hy'), text: k.textContent, lh: parseFloat(getComputedStyle(k).lineHeight), h: k.getBoundingClientRect().height };
};

describe('room keys', { concurrency: true }, () => {
  test('a name whose long word fits the text area breaks only between words', async () => {
    // 77 px beyond the word: the text area holds it with the tighter gaps (72 px of chrome), not with the earlier ones (82 px)
    const r = await open({ tag: 'grafit-room', area: 'living' }, 700, `(${NARROW})(77)`);
    assert.ok(r.box >= r.word, `the box must hold the word: ${JSON.stringify(r)}`);
    assert.ok(!r.hy && !/­/.test(r.text), `no hyphen inside the word: ${JSON.stringify(r)}`);
    assert.ok(r.h <= 2 * r.lh + 1, `two lines by words: ${JSON.stringify(r)}`);
  });

  test('keys of one row share a height (row form keys centre their content, tests/room-keys-row-form-browser.test.mjs)', async () => {
    const r = await open({ tag: 'grafit-room', area: 'living' }, 700, () => {
      const g = window.__card.screenEl.querySelector('.rm-grid'), ks = [...g.querySelectorAll('.key')];
      ks[0].querySelector('.kn').textContent = 'Steckdose Drucker Drucker Strom Büro links';   // a three line name beside short ones
      g.style.setProperty('--cols', '3'); g.style.width = '640px';
      window.dispatchEvent(new Event('resize'));
      return new Promise(res => setTimeout(() => res(ks.slice(0, 3).map(k => {
        const b = k.getBoundingClientRect(), y = s => k.querySelector(s).getBoundingClientRect().top - b.top;
        return { h: b.height, name: y('.kn'), glyph: y('.kg'), led: y('.led'), nh: k.querySelector('.kn').getBoundingClientRect().height };
      })), 400));
    });
    assert.ok(r[0].nh > r[1].nh, `need a taller name beside shorter ones: ${JSON.stringify(r)}`);
    for (const k of r) {
      assert.ok(Math.abs(k.h - r[0].h) <= 0.5, `one height per row: ${JSON.stringify(r)}`);
    }
  });

  for (const [area, w] of [['garage', 1300], ['living', 330], ['living', 700]]) {
    test(`name and state size are the same in every key of a ${area} card at ${w}px`, async () => {
      const r = await open({ tag: 'grafit-room', area }, w, () => [...window.__card.screenEl.querySelectorAll('.rm-grid .key')].map(k => {
        const b = k.getBoundingClientRect();
        return { w: Math.round(b.width), kn: getComputedStyle(k.querySelector('.kn')).fontSize, ks: getComputedStyle(k.querySelector('.ks')).fontSize };
      }));
      assert.ok(r.length >= 2, JSON.stringify(r));
      for (const k of r) { assert.equal(k.kn, r[0].kn, JSON.stringify(r)); assert.equal(k.ks, r[0].ks, JSON.stringify(r)); }
    });
  }
});
