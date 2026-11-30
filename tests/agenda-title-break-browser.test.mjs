// Agenda in a real browser (headless Chromium, the built bundle, the real Glance card of the agenda topic):
// a title never breaks right after the hyphen of a short token ("2-wö.", "E-Mail"), and the time keeps 16 px from the title.
// Run: node --test tests/agenda-title-break-browser.test.mjs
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
  bundle = join(mkdtempSync(join(tmpdir(), 'gc-agenda37-')), 'grafit-card.js');
  execFileSync('python3', [`${ROOT}tools/build-card.py`, '--out', bundle, '--code-gzip-kb', '999'], { stdio: 'ignore' });
  browser = await (await loadChromium()).launch({ headless: true });
});
after(async () => { if (browser) await browser.close(); });

// runs in the page: the agenda gets one all-day event per prefix length, each ending in a short hyphenated token; every
// title is measured where it really wraps (the token must sit on one line) and against its time
async function sweep() {
  const card = window.__cards[0], sleep = ms => new Promise(r => setTimeout(r, ms));
  const cal = Object.keys(card._gl.events || {})[0] || Object.keys(card._hass.states).find(id => id.startsWith('calendar.'));
  const day = new Date(), pad = n => String(n).padStart(2, '0');
  const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const next = new Date(day); next.setDate(next.getDate() + 1);
  const out = [];
  for (const tail of ['4-wl.', 'E-Mail', 'Kita-Opa-Tag']) {
    for (let k = 4; k <= 60; k += 1) {
      const title = `${'Gartenarbeit '.repeat(6).slice(0, k).trim()} ${tail}`;
      const ev = summary => ({ summary, start: { date: ymd(day) }, end: { date: ymd(next) } });
      card._gl.events = { [cal]: [ev(title), ...[1, 2, 3, 4, 5, 6].map(i => ev(`Filler ${'abcdefg'[i]}${i}x`))] };   // seven rows flow into columns
      card.invalidate();
      await sleep(40);
      const root = card.shadowRoot, li = [...root.querySelectorAll('.gr li')].find(x => x.textContent.includes(tail.slice(-3)));
      if (!li) continue;
      const name = li.querySelector('.gn'), value = li.querySelector('.gv, .gs') || li.querySelector('.gi').lastElementChild;
      const rg = document.createRange(); rg.selectNodeContents(name);
      const tokens = [];
      const walker = document.createTreeWalker(name, NodeFilter.SHOW_TEXT);
      for (let n; (n = walker.nextNode());) for (const m of n.nodeValue.matchAll(/\S*[\p{L}\d]{1,3}-⁠?[\p{L}\d]{1,3}\.?\S*/gu)) {
        const t = document.createRange(); t.setStart(n, m.index); t.setEnd(n, m.index + m[0].length);
        tokens.push(new Set([...t.getClientRects()].map(x => Math.round(x.top))).size);
      }
      const vr = value.getBoundingClientRect(), nr = name.getBoundingClientRect();
      out.push({ title, nl: Math.round(nr.height / parseFloat(getComputedStyle(name).lineHeight)), nw: Math.round(nr.width), lines: tokens, gap: vr.top < nr.bottom ? vr.left - nr.right : null });
    }
  }
  return out;
}

for (const w of [1280, 1440]) {
  test(`a short hyphenated token of an agenda title stays whole and the time keeps 16 px: wall ${w}`, async () => {
    const target = { key: `tile-${w}`, id: 'agenda-title', host: 'ha', screen: 'ha', theme: 'dark', w, h: 800, columns: 1, sections: 1, sidebar: 'none' };
    const page = await openPage(browser, target, bundle);
    try {
      await mount(page, { household: 'family', target, palette: 'grafit', phase: 'day', mix: [{ tag: 'grafit-glance', section: 0, conf: { topic: 'agenda' } }], key: target.key });
      await settle(page);
      const r = await page.evaluate(sweep);
      assert.ok(r.length >= 100, `the swept titles show: ${r.length}`);
      const wrapped = r.filter(x => x.nl > 1);
      assert.ok(wrapped.length > 20, 'the sweep reaches titles that wrap');
      for (const x of r) for (const lines of x.lines) assert.equal(lines, 1, `the token of "${x.title}" stays on one line`);
      for (const x of r) if (x.gap !== null) assert.ok(x.gap >= 16, `the time keeps 16 px from "${x.title}": ${x.gap}`);
    } finally { await page.context().close(); }
  });
}
