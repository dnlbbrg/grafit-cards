// The Home card in a very narrow column (headless Chromium, the built bundle, page clock pinned by openPage):
// the energy source row wraps its value under the name instead of cutting the name, the "also" links keep their dot
// and stay on one line, and a wrapped section heading keeps a line height that separates its lines.
// Run: node --test tests/home-narrow-browser.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadChromium, ROOT } from '../tools/demo-lib.mjs';
import { cases, openPage, mount, settle } from './lib/layout-matrix.mjs';

let browser, bundle;
before(async () => {
  bundle = process.env.GC_BUNDLE || join(mkdtempSync(join(tmpdir(), 'gc-homenarrow-')), 'grafit-card.js');
  if (!process.env.GC_BUNDLE) execFileSync('python3', [`${ROOT}tools/build-card.py`, '--out', bundle, '--code-gzip-kb', '999'], { stdio: 'ignore' });
  browser = await (await loadChromium()).launch({ headless: true });
});
after(async () => { if (browser) await browser.close(); });

// one home card in a section of exactly this width; fn runs in the page with the card's shadow root
async function measure(width, fn) {
  const target = { key: `homenarrow-${width}`, id: 'homenarrow', host: 'ha', screen: 'ha', theme: 'dark', w: 900, h: 1600, columns: 1, sections: 1, sidebar: 'none' };
  const page = await openPage(browser, target, bundle);
  try {
    await page.evaluate(w => { document.getElementById('view').style.width = `${w}px`; document.querySelector('.section').style.columnGap = '0'; }, width);
    await mount(page, { household: 'family', target, palette: 'grafit', phase: 'day', grid: { columns: 12, rows: 0 }, key: target.key });
    await page.evaluate(() => { window.__card.__cell.style.gridColumn = '1 / -1'; });
    await settle(page);
    return await page.evaluate(fn);
  } finally { await page.context().close(); }
}

for (const w of [84, 120, 170]) {
  test(`energy source row at ${w} px: the name is whole and the value sits under it`, async () => {
    const m = await measure(w, () => [...window.__card.shadowRoot.querySelectorAll('.legend > span')].map(s => {
      const cap = s.querySelector('.cap'), b = s.querySelector('b');
      return { clipped: cap.scrollWidth > cap.clientWidth,  under: b.getBoundingClientRect().top >= cap.getBoundingClientRect().bottom - 1, text: cap.textContent };
    }));
    assert.ok(m.length, 'the energy footer has a source');
    for (const s of m) { assert.equal(s.clipped, false, `${s.text} is cut`); assert.ok(s.under, `value of ${s.text} is beside its name`); }
  });
}

for (const w of [170, 250]) {
  test(`also links at ${w} px: one line with a dot between them`, async () => {
    const m = await measure(w, () => {
      const [a, b] = window.__card.shadowRoot.querySelectorAll('.also a');
      return { sameLine: a.getBoundingClientRect().top === b.getBoundingClientRect().top, dot: getComputedStyle(b, '::before').content };
    });
    assert.equal(m.sameLine, true, 'the links wrap apart');
    assert.notEqual(m.dot, 'none', 'no dot between the links');
  });
}

test('section heading at 170 px: a wrapped heading has air between its lines', async () => {
  const m = await measure(170, () => {
    const c = [...window.__card.shadowRoot.querySelectorAll('.home .cap')].find(e => /AKTUELL|Aktuell/.test(e.textContent));
    const cs = getComputedStyle(c);
    return { lines: c.getBoundingClientRect().height / parseFloat(cs.lineHeight), lh: parseFloat(cs.lineHeight) / parseFloat(cs.fontSize) };
  });
  assert.ok(m.lines >= 1.5, 'the heading wraps at this width');
  assert.ok(m.lh >= 1.25, `line height ${m.lh} is too tight`);
});

test('energy heading at 84 px stays inside the card padding', async () => {
  const m = await measure(84, () => {
    const root = window.__card.shadowRoot, home = root.querySelector('.home');
    const inner = home.getBoundingClientRect().right - parseFloat(getComputedStyle(home).paddingRight);
    const cap = [...root.querySelectorAll('.home .cap')].find(e => /HERKUNFT|Herkunft/.test(e.textContent));
    const r = document.createRange(); r.selectNodeContents(cap);
    return { inner, textRight: r.getBoundingClientRect().right };
  });
  assert.ok(m.textRight <= m.inner + 0.5, `heading text ends at ${m.textRight}, inner edge is ${m.inner}`);
});

test('scene key in a 3 column section cell: the name keeps whole words (the tile form, not a 24 px name box)', async () => {
  const c = cases().find(x => x.key === 'family|ha-desktop#0:light|grid-3x6');
  const page = await openPage(browser, c.target, bundle);
  try {
    await mount(page, c);
    await settle(page);
    const m = await page.evaluate(() => [...window.__card.shadowRoot.querySelectorAll('.homekeys .key .kn')].map(kn => {
      const out = [];
      const walk = document.createTreeWalker(kn, NodeFilter.SHOW_TEXT);
      for (let n = walk.nextNode(); n; n = walk.nextNode()) for (const w of n.textContent.matchAll(/\S+/g)) {
        const r = document.createRange(); r.setStart(n, w.index); r.setEnd(n, w.index + w[0].length);
        if (new Set([...r.getClientRects()].map(q => Math.round(q.top))).size > 1) out.push(w[0]);
      }
      return { text: kn.textContent, width: kn.getBoundingClientRect().width, broken: out };
    }));
    assert.ok(m.length, 'the home card has scene keys');
    for (const k of m) assert.deepEqual(k.broken, [], `"${k.text}" breaks a word inside its ${Math.round(k.width)} px box`);
  } finally { await page.context().close(); }
});
