// Glance: the key grid starts on the title edge (never centred), the narrowest key keeps its padding, the "on now"
// grid has no half empty rows and no lost hairlines, and the +N row keeps one size and its chevron next to its label.
// Run: node --test tests/glance-grid-edges-browser.test.mjs   (needs headless Chromium, builds the card)
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadChromium, ROOT } from '../tools/demo-lib.mjs';
import { openPage, mount, settle } from './lib/layout-matrix.mjs';

let browser, bundle;
before(async () => {
  bundle = join(mkdtempSync(join(tmpdir(), 'gc-glance-grid-')), 'grafit-card.js');
  execFileSync('python3', [`${ROOT}tools/build-card.py`, '--out', bundle, '--code-gzip-kb', '999'], { stdio: 'ignore' });
  browser = await (await loadChromium()).launch({ headless: true });
});
after(async () => { if (browser) await browser.close(); });

async function withGlance(w, topic, fn) {
  const target = { key: `ge-${topic}-${w}`, id: 'ge', host: 'ha', screen: 'ha', theme: 'dark', w, h: 800, columns: 1, sections: 1, sidebar: 'none' };
  const page = await openPage(browser, target, bundle);
  try {
    await mount(page, { household: 'family', target, palette: 'grafit', phase: 'day', mix: [{ tag: 'grafit-glance', section: 0, conf: { topic } }], key: target.key });
    await settle(page);
    return await page.evaluate(fn.toString().replace(/^/, '(') + ')()');
  } finally { await page.context().close(); }
}

describe('glance grid edges', { concurrency: true }, () => {
  for (const topic of ['media', 'security']) {
    for (const w of [690, 1250, 1600]) {
      test(`${topic} at ${w} px: the first key starts on the title edge`, async () => {
        const r = await withGlance(w, topic, () => {
          const root = window.__cards[0].shadowRoot, gk = root.querySelector('.gk');
          return { h: root.querySelector('.gh').getBoundingClientRect().left, k: gk.querySelector('.key').getBoundingClientRect().left, n: gk.children.length };
        });
        assert.ok(r.n >= 2, `needs keys: ${r.n}`);
        assert.ok(Math.abs(r.k - r.h) <= 1, `the first key starts ${r.k - r.h}px right of the title`);
      });
    }
  }

  test('at 120 px a key keeps its padding (the 2 px step is for 84 px only)', async () => {
    const p = await withGlance(120, 'media', () => {
      const k = window.__cards[0].shadowRoot.querySelector('.gk .key[data-a=key]');
      return parseFloat(getComputedStyle(k).paddingInlineStart);
    });
    assert.ok(p >= 6, `padding ${p}px`);
  });

  for (const w of [1250, 1600]) {
    test(`now at ${w} px: at most three columns, no hairline lost to a short last row, the +N label and its chevron centred`, async () => {
      const r = await withGlance(w, 'now', () => {
        const root = window.__cards[0].shadowRoot, ul = root.querySelector('.gr'), lis = [...ul.querySelectorAll('li:not(.gmore)')];
        const gm = root.querySelector('.gm'), lab = document.createRange();
        lab.selectNodeContents(gm);
        const g = gm.getBoundingClientRect(), t = lab.getBoundingClientRect();
        return { cols: getComputedStyle(ul).gridTemplateColumns.split(' ').length, n: lis.length, rule: lis.map(li => getComputedStyle(li).borderTopColor), left: t.left - g.left, right: g.right - t.right };
      });
      assert.ok(r.cols <= 3, `${r.cols} columns`);
      assert.ok(r.n % r.cols === 0 || r.cols === 1, `${r.n} rows in ${r.cols} columns leave an orphan`);
      assert.ok(r.rule.every(c => c === 'rgba(0, 0, 0, 0)'), `hairlines in a grid: ${r.rule}`);
      assert.ok(Math.abs(r.left - r.right) <= 30, `the +N label sits ${r.left}px from the left and ${r.right}px from the right`);
    });
  }

  for (const w of [84, 120]) {
    test(`at ${w} px the +N row has the type size of the sentence line and breathing room`, async () => {
      const r = await withGlance(w, 'now', () => {
        const root = window.__cards[0].shadowRoot, gm = root.querySelector('.gm'), gv = root.querySelector('.gv'), cs = getComputedStyle(gm);
        return { gm: parseFloat(cs.fontSize), gv: parseFloat(getComputedStyle(gv).fontSize), pad: parseFloat(cs.paddingInlineStart), over: gm.scrollWidth - gm.clientWidth };
      });
      assert.ok(r.gm <= r.gv + 0.5, `+N is ${r.gm}px, the sentence ${r.gv}px`);
      assert.ok(r.pad >= 6, `padding ${r.pad}px`);
      assert.ok(r.over <= 0, `the +N row overflows by ${r.over}px`);
    });
  }
});
