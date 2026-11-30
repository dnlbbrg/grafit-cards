// The rail track runs the full content width, a two-line option is never cut by the list window,
// and a filled and an outlined word button share one label baseline. Real browser.
// Run: node --test tests/sheet-rail-track-browser.test.mjs   (needs headless Chromium, builds the card)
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
  bundle = join(mkdtempSync(join(tmpdir(), 'gc-sheetw23-')), 'grafit-card.js');
  execFileSync('python3', [`${ROOT}tools/build-card.py`, '--out', bundle, '--code-gzip-kb', '999'], { stdio: 'ignore' });
  browser = await (await loadChromium()).launch({ headless: true });
});
after(async () => { if (browser) await browser.close(); });

const OPTS = ['Line-in', '1LIVE', 'diggi', 'Daniels Sender', 'Das große Einschlaf-Hörbuch. Fantasiereisen mit Gutenacht-Garantie', 'Radio sieben', 'Radio acht'];
const model = value => ({
  id: 'x.y', title: 'Wintergarten', cap: 'An', moreInfo: null, glyph: '<svg viewBox="0 0 24 24"><path d="M3 3h18v18H3z"/></svg>', lead: [],
  rails: [{ id: 'x.y', attr: 'v', kind: 'v', label: 'Helligkeit', min: 0, max: 100, step: 1, value, text: value ? `${value} %` : 'Aus', action: 'noop' }],
  words: [{ label: 'Schloss', action: 'noop', options: [{ value: 'lock', text: 'Zuschließen', on: true }, { value: 'unlock', text: 'Aufschließen', on: false, disabled: true }] },
    { label: 'Quelle', action: 'noop', options: OPTS.map(v => ({ value: v, text: v, on: false })) }],
});

async function open(w, value) {
  const target = { key: `sh23-${w}`, id: 'sh', host: 'ha', screen: 'ha', theme: 'light', w, h: 844, columns: 1, sections: 1, sidebar: 'none' };
  const page = await openPage(browser, target, bundle);
  await mount(page, { household: 'family', target, palette: 'grafit', phase: 'day', key: target.key });
  await settle(page);
  await page.evaluate(m => window.__card.open(m), model(value));
  await page.waitForTimeout(600);
  return page;
}

for (const w of [390, 1440]) {
  test(`a list of exactly six rows with a two-line fifth row is not cut at ${w}`, async () => {
    const page = await open(w, 40);   // the card builds a list from seven options up; a six row list is made by dropping one row
    try {
      const r = await page.evaluate(() => {
        const list0 = window.__card.shadowRoot.querySelector('.sheet .opt-list');
        list0.lastElementChild.remove(); list0.style.maxHeight = '';
        sheetShowCurrent(window.__card.shadowRoot.querySelector('.sheet-scrim'));
        const list = window.__card.shadowRoot.querySelector('.sheet .opt-list'), lb = list.getBoundingClientRect();
        const cut = [...list.children].filter(o => { const b = o.getBoundingClientRect(); return b.top < lb.bottom - 1 && b.bottom > lb.bottom + 1 && b.top < lb.bottom - 25; });
        return { cut: cut.map(o => o.textContent), scrolls: list.scrollHeight > list.clientHeight };
      });
      assert.ok(r.scrolls, 'the list scrolls');
      assert.deepEqual(r.cut, [], 'no row is cut by more than the half-row peek');
    } finally { await page.context().close(); }
  });

  test(`the rail track is flush with the content edges at ${w}`, async () => {
    for (const value of [0, 100]) {
      const page = await open(w, value);
      try {
        const r = await page.evaluate(() => {
          const root = window.__card.shadowRoot, rl = root.querySelector('.sheet .rail'), b = rl.getBoundingClientRect(), cs = getComputedStyle(rl, '::before');
          const word = root.querySelector('.sheet .word').getBoundingClientRect(), list = root.querySelector('.sheet .opt-list').getBoundingClientRect();
          return { left: b.left + parseFloat(cs.left) - word.left, right: list.right - (b.right - parseFloat(cs.right)) };
        });
        assert.ok(Math.abs(r.left) <= 1, `track start ${r.left}px off the content edge (value ${value})`);
        assert.ok(Math.abs(r.right) <= 1, `track end ${r.right}px off the content edge (value ${value})`);
      } finally { await page.context().close(); }
    }
  });

  test(`two-line option rows are not cut by the list window at ${w}`, async () => {
    const page = await open(w, 40);
    try {
      const r = await page.evaluate(() => {
        const list = window.__card.shadowRoot.querySelector('.sheet .opt-list'), lb = list.getBoundingClientRect();
        const cut = [...list.children].filter(o => { const b = o.getBoundingClientRect(); return b.top < lb.bottom - 1 && b.bottom > lb.bottom + 1 && b.top < lb.bottom - 25; });
        return { cut: cut.map(o => o.textContent), scrolls: list.scrollHeight > list.clientHeight };
      });
      assert.ok(r.scrolls, 'the list scrolls');
      assert.deepEqual(r.cut, [], 'no row is cut by more than the half-row peek');
    } finally { await page.context().close(); }
  });

  test(`filled and outlined word buttons share one label baseline at ${w}`, async () => {
    const page = await open(w, 40);
    try {
      const t = await page.evaluate(() => [...window.__card.shadowRoot.querySelectorAll('.sheet .word')].map(b => {
        const g = document.createRange(); g.selectNodeContents(b); return g.getBoundingClientRect().top;
      }));
      assert.ok(Math.abs(t[0] - t[1]) <= 0.25, `label tops ${t}`);
    } finally { await page.context().close(); }
  });
}

// the current button of an Auf/Zu pair (disabled) is selected the same way as the chosen button of an Ein/Aus row
test('a selected word looks the same whether its row is a pair of actions or a choice', async () => {
  const page = await open(390, 40);
  try {
    await page.evaluate(() => {
      window.__card.open({ id: 'x.y', title: 'Garagentor', cap: 'Zu', moreInfo: null, glyph: '<svg viewBox="0 0 24 24"><path d="M3 3h18v18H3z"/></svg>', lead: [], rails: [],
        words: [{ label: 'Tor', action: 'noop', options: [{ value: 'open', text: 'Auf', on: false }, { value: 'close', text: 'Zu', on: true, disabled: true }] },
          { label: 'Licht', action: 'noop', options: [{ value: 'on', text: 'Ein', on: true }, { value: 'off', text: 'Aus', on: false }] }] });
    });
    await page.waitForTimeout(600);
    const r = await page.evaluate(() => {
      const [pair, choice] = [...window.__card.shadowRoot.querySelectorAll('.sheet .word.on')].map(b => getComputedStyle(b));
      return { pair: [pair.backgroundColor, pair.color, pair.borderTopColor], choice: [choice.backgroundColor, choice.color, choice.borderTopColor] };
    });
    assert.deepEqual(r.pair, r.choice);
  } finally { await page.context().close(); }
});
