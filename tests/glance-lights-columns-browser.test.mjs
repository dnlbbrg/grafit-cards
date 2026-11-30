// Layout: the lights summary is one column only on a narrow card. A short list on a wide card (wall 1280, desktop 1440)
// flows into columns like a long one, so a room name and its count stay close together.
// Run: node --test tests/glance-lights-columns-browser.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadChromium, ROOT } from '../tools/demo-lib.mjs';
import { openPage, mount, settle } from './lib/layout-matrix.mjs';

let browser, bundle;
before(async () => {
  bundle = join(mkdtempSync(join(tmpdir(), 'glance-lights-cols-')), 'grafit-card.js');
  execFileSync('python3', ['tools/build-card.py', '--out', bundle, '--code-gzip-kb', '999'], { cwd: ROOT, stdio: 'pipe' });
  browser = await (await loadChromium()).launch({ headless: true });
});
after(async () => { if (browser) await browser.close(); });

async function rows(w, n) {
  const target = { id: 'glance-lights', host: 'ha', screen: 'ha', theme: 'dark', w, h: 800, dpr: 1, columns: 1, sections: 1, sidebar: 'none', key: `glance-lights-${w}` };
  const page = await openPage(browser, target, bundle);
  try {
    await mount(page, { household: 'family', target, palette: 'grafit', mix: [{ tag: 'grafit-glance', section: 0, conf: { topic: 'lights' } }], key: target.key });
    await settle(page);
    return await page.evaluate(count => {
      const root = window.__cards[0].shadowRoot, ul = root.querySelector('.gr');
      // invented rooms, a short list (five rows) as on the wall
      ul.className = 'gr gshort';
      ul.innerHTML = ['Küche', 'Wohnzimmer', 'Bad', 'Flur', 'Arbeitszimmer'].slice(0, count)
        .map((r, i) => window.glRowHtml({ name: r, value: `${i + 1} von 5`, entity: null })).join('');
      return [...ul.querySelectorAll('li')].map(li => {
        const rg = document.createRange(); rg.selectNodeContents(li.querySelector('.gn'));
        const a = rg.getBoundingClientRect(), b = li.querySelector('.gv').getBoundingClientRect();
        const cs = getComputedStyle(li), r = li.getBoundingClientRect();
        // a hairline is visible when its width is above 0 and its colour is not transparent
        const line = (side) => parseFloat(cs[`border${side}Width`]) > 0 && !/rgba\(.*, 0\)$|transparent/.test(cs[`border${side}Color`]);
        return { left: Math.round(r.left), top: Math.round(r.top), gap: Math.round(b.left - a.right), lines: line('Top') || line('Bottom') };
      });
    }, n);
  } finally { await page.context().close(); }
}

for (const w of [1280, 1440]) {
  test(`at ${w} px a five row lights summary sits in two or more columns, name and count at most 480 px apart`, async () => {
    const r = await rows(w, 5);
    assert.ok(new Set(r.map(x => x.left)).size >= 2, `columns: ${JSON.stringify(r)}`);
    for (const x of r) assert.ok(x.gap <= 480, `gap ${x.gap}: ${JSON.stringify(r)}`);
  });
}

test('at 390 px the summary stays one column', async () => {
  const r = await rows(390, 5);
  assert.equal(new Set(r.map(x => x.left)).size, 1, JSON.stringify(r));
});

for (const w of [1280, 1440]) {
  test(`at ${w} px the multi-column lights summary draws no hairline and keeps its row pitch`, async () => {
    const r = await rows(w, 5);
    assert.ok(new Set(r.map(x => x.left)).size >= 2, `columns: ${JSON.stringify(r)}`);
    assert.ok(r.every(x => !x.lines), `hairlines: ${JSON.stringify(r)}`);
    const tops = [...new Set(r.map(x => x.top))].sort((a, b) => a - b);
    assert.ok(tops.length >= 2 && Math.abs(tops[1] - tops[0] - 56) <= 2, `pitch: ${JSON.stringify(tops)}`);
  });
}

test('at 390 px the one column summary keeps its hairlines', async () => {
  const r = await rows(390, 5);
  assert.ok(r.every(x => x.lines), JSON.stringify(r));
});
