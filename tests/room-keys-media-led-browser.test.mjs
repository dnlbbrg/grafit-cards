// Room, key and media cards in a real browser (headless Chromium): the
// media card's two columns end together, the unlit LED is a filled dot of the lit LED's size (the lone key rule moved to room-keys-lone-key-browser.test.mjs).
// Run: node --test tests/room-keys-media-led-browser.test.mjs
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

async function open(household, card, w, theme, measure, grid) {
  const target = { id: 'keys-media', host: 'ha', screen: 'ha', theme, w, h: 900, dpr: 1, key: `keys-media-${household}-${JSON.stringify(card)}-${w}-${theme}` };
  const page = await openPage(browser, target, bundle);
  await mount(page, { household, target, palette: 'grafit', card, grid });
  await settle(page);
  const out = await page.evaluate(measure);
  await page.context().close();
  return out;
}

describe('room, key and media', { concurrency: true }, () => {
  test('media card with a switcher: a taller player list never pulls the volume block apart (the left column ends with its content, tests/media-gap.test.mjs measures the gaps)', async () => {
    const r = await open('family', { tag: 'grafit-media' }, 1000, 'light', () => {
      const root = window.__card.screenEl, mu = root.querySelector('.mu'), pcol = root.querySelector('.pcol');
      pcol.style.minHeight = '700px';   // a long player list: the right column is the taller one
      const bottom = e => e.getBoundingClientRect().bottom;
      return { sw: mu.classList.contains('sw'), cols: getComputedStyle(mu).gridTemplateColumns.split(' ').length,
        left: bottom(root.querySelector('.both')), right: bottom(pcol) };
    });
    assert.ok(r.sw && r.cols === 2, `need the two column switcher form: ${JSON.stringify(r)}`);
    assert.ok(r.left < r.right - 14, `the step keys stay with the slider instead of being pinned to the foot of the taller column: ${JSON.stringify(r)}`);
  });

  for (const theme of ['light', 'dark']) {
    test(`unlit LED is a filled dot of the lit LED's size (${theme})`, async () => {
      const r = await open('family', { tag: 'grafit-room', area: 'living' }, 900, theme, () => {
        const q = on => { const l = window.__card.screenEl.querySelector(`.rm-grid .key .led${on ? '.on' : ':not(.on)'}`); if (!l) return null;
          const s = getComputedStyle(l), b = l.getBoundingClientRect(); return { w: b.width, h: b.height, fill: s.backgroundColor, clip: s.backgroundClip, pad: parseFloat(s.paddingTop), bw: s.borderTopWidth, bc: s.borderTopColor }; };
        return { on: q(true), off: q(false) };
      });
      assert.ok(r.on && r.off, `need a lit and an unlit LED: ${JSON.stringify(r)}`);
      assert.equal(r.off.w, r.on.w); assert.equal(r.off.h, r.on.h);
      assert.ok(!/rgba\(0, 0, 0, 0\)|transparent/.test(r.off.fill), `unlit LED draws a filled dot: ${r.off.fill}`);
      assert.ok(r.off.clip === 'content-box' && r.off.pad >= 3, `the dot is smaller than its box, a dot not a disc: ${r.off.clip} ${r.off.pad}`);
      assert.equal(r.off.bw, '0px', 'no ring: it must not read as a radio button');
    });
  }
});
