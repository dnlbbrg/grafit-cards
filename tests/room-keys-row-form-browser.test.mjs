// Room keys in a real browser (headless Chromium): a row form key stretched to a taller neighbour centres glyph, text
// block and LED in its tile (the stacked form keeps its top anchored content), and a row form key uses the list row's type and
// a glyph that scales with it at every card width.
// Run: node --test tests/room-keys-row-form-browser.test.mjs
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

async function open(card, w, measure, arg, extra = {}) {
  const target = { id: 'keys-row', host: 'ha', screen: 'ha', theme: 'light', w, h: 900, dpr: 1, columns: 1, sections: 1, sidebar: 'none', key: `keys-row-${JSON.stringify(card)}-${w}` };
  const page = await openPage(browser, target, bundle);
  await mount(page, { household: 'family', target, palette: 'grafit', card: card.tag ? card : undefined, mix: card.mix, ...extra });
  await settle(page);
  const out = await page.evaluate(measure, arg);
  await page.context().close();
  return out;
}

// two keys in a row of one height: the first gets a name of several lines, so the second is stretched
const stretch = ({ cols, gridW }) => {
  const g = window.__card.screenEl.querySelector('.rm-grid'), ks = [...g.querySelectorAll('.key')];
  g.style.setProperty('--cols', String(cols)); g.style.width = `${gridW}px`;
  ks[0].querySelector('.kn').textContent = 'Steckdose Drucker Drucker Strom Büro links Keller';
  window.dispatchEvent(new Event('resize'));
  return new Promise(res => setTimeout(() => res(ks.slice(0, 2).map(k => {
    const b = k.getBoundingClientRect(), r = s => k.querySelector(s).getBoundingClientRect(), n = r('.kn'), s = r('.ks');
    const mid = (a, z) => (a + z) / 2 - (b.top + b.height / 2);
    return { st: k.hasAttribute('data-st'), h: b.height, name: n.top - b.top, glyph: r('.kg').top - b.top, led: r('.led').top - b.top,
      text: mid(n.top, s.bottom), glyphMid: mid(r('.kg').top, r('.kg').bottom), ledMid: mid(r('.led').top, r('.led').bottom) };
  })), 400));
};

describe('room keys', { concurrency: true }, () => {
  test('a row form key stretched to a taller neighbour centres glyph, text block and LED', async () => {
    const r = await open({ tag: 'grafit-room', area: 'living' }, 700, stretch, { cols: 2, gridW: 420 });
    assert.ok(!r[0].st && !r[1].st, `both keys are row form: ${JSON.stringify(r)}`);
    assert.ok(Math.abs(r[0].h - r[1].h) <= 0.5 && r[1].h > 80, `the row is stretched: ${JSON.stringify(r)}`);
    for (const k of r) assert.ok(Math.abs(k.text) <= 2 && Math.abs(k.glyphMid) <= 2 && Math.abs(k.ledMid) <= 2, `centred in the tile: ${JSON.stringify(k)}`);
  });

  test('the stacked form keeps glyph, LED and name at the same tops in a stretched row', async () => {
    const r = await open({ tag: 'grafit-room', area: 'living' }, 700, stretch, { cols: 3, gridW: 330 });
    assert.ok(r[0].st && r[1].st, `both keys are stacked: ${JSON.stringify(r)}`);
    assert.ok(Math.abs(r[0].h - r[1].h) <= 0.5, JSON.stringify(r));
    assert.ok(Math.abs(r[0].name - r[1].name) <= 0.5 && Math.abs(r[0].glyph - r[1].glyph) <= 0.5 && Math.abs(r[0].led - r[1].led) <= 0.5, JSON.stringify(r));
  });

  // 390 phone, 1440 desktop, 1920 wall: the --body of the screen steps 16, 19, 22 px
  for (const w of [390, 1440, 1920]) {
    test(`at ${w} px a row form key has the name size of a list row and a glyph that scales with it`, async () => {
      const r = await open({ mix: [{ tag: 'grafit-glance', section: 0, conf: { topic: 'climate' } }, { tag: 'grafit-room', section: 0, conf: { area: 'garage' } }] }, w, () => {
        const room = window.__cards[1].shadowRoot, gl = window.__cards[0].shadowRoot, px = (e, p) => parseFloat(getComputedStyle(e)[p]);
        const row = gl.querySelector('.gn'), k = [...room.querySelectorAll('.rm-grid .key')].find(x => !x.hasAttribute('data-st'));
        if (!row || !k) return { row: !!row, key: !!k };
        return { row: px(row, 'fontSize'), kn: px(k.querySelector('.kn'), 'fontSize'), ks: px(k.querySelector('.ks'), 'fontSize'), kg: k.querySelector('.kg').getBoundingClientRect().width, kw: k.getBoundingClientRect().width };
      });
      assert.ok(typeof r.row === 'number', `needs a list row and a row form key: ${JSON.stringify(r)}`);
      assert.ok(Math.abs(r.kn - r.row) <= 0.5, `key name equals list row name: ${JSON.stringify(r)}`);
      assert.ok(Math.abs(r.ks / r.kn - 0.92) < 0.01, `the state keeps its ratio: ${JSON.stringify(r)}`);
      assert.ok(Math.abs(r.kg - r.kn * 1.5) <= 0.5, `the glyph scales with the name: ${JSON.stringify(r)}`);
    });
  }
});
