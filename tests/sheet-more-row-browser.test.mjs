// Sheet details measured in a real browser: the chevron of the more row is the cards' chevron, a nearly full rail
// leaves no grey stub, control groups keep one rhythm, the scroll area runs to the dialog edge and ends with air, an open
// lock warns in the head tile and the current option of a long list is in view.
// Run: node --test tests/sheet-more-row-browser.test.mjs   (needs headless Chromium, builds the card)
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
  bundle = join(mkdtempSync(join(tmpdir(), 'gc-sheetw22-')), 'grafit-card.js');
  execFileSync('python3', [`${ROOT}tools/build-card.py`, '--out', bundle, '--code-gzip-kb', '999'], { stdio: 'ignore' });
  browser = await (await loadChromium()).launch({ headless: true });
});
after(async () => { if (browser) await browser.close(); });

const rail = (id, label, value, extra = {}) => ({ id, attr: label, kind: label, label, min: 0, max: 100, step: 1, value, text: `${value} %`, action: 'noop', ...extra });
const OPTS = Array.from({ length: 14 }, (_, i) => `Sender ${i + 1}`);
const MODEL = {
  id: 'x.y', title: 'Wohnzimmer Lampe', cap: 'An', moreInfo: 'x.y', warn: true,
  glyph: '<svg viewBox="0 0 24 24"><path d="M3 3h18v18H3z"/></svg>',
  lead: [{ label: 'Schalter', action: 'noop', options: [{ value: 'on', text: 'An', on: true }, { value: 'off', text: 'Aus', on: false }] }],
  rails: [rail('x.y', 'Helligkeit', 99), rail('x.y', 'Farbtemperatur', 40, { ct: true })],
  words: [{ label: 'Schloss', action: 'noop', options: [{ value: 'lock', text: 'Zuschließen', on: true }, { value: 'unlock', text: 'Aufschließen', on: false, disabled: true }] },
    { label: 'Quelle', action: 'noop', current: 'Sender 12', options: OPTS.map(v => ({ value: v, text: v, on: v === 'Sender 12' })) }],
};

async function open(w, h, model = MODEL) {
  const target = { key: `sh22-${w}`, id: 'sh', host: 'ha', screen: 'ha', theme: 'light', w, h, columns: 1, sections: 1, sidebar: 'none' };
  const page = await openPage(browser, target, bundle);
  await mount(page, { household: 'family', target, palette: 'grafit', phase: 'day', key: target.key });
  await settle(page);
  await page.evaluate(m => window.__card.open(m), model);
  await page.waitForTimeout(600);
  return page;
}

for (const [w, h] of [[390, 844], [1440, 900]]) {
  test(`the more row ends in the HA chevron at ${w}`, async () => {
    const page = await open(w, h);
    try {
      const r = await page.evaluate(() => { const v = window.__card.shadowRoot.querySelector('.sheet .sh-more svg'); return { d: v.querySelector('path').getAttribute('d'), w: v.getBoundingClientRect().width }; });
      assert.equal(r.d, 'M8.59 16.58 13.17 12 8.59 7.41 10 6l6 6-6 6z');   // HA's chevron-right
      assert.equal(r.w, 24);
    } finally { await page.context().close(); }
  });

  test(`a rail at 99 % leaves no grey beyond the thumb at ${w}`, async () => {
    const page = await open(w, h);
    try {
      const r = await page.evaluate(() => {
        const rl = window.__card.shadowRoot.querySelector('.sheet .rail'), b = rl.getBoundingClientRect();
        const th = rl.querySelector('.rail-thumb').getBoundingClientRect(), fill = rl.querySelector('.rail-fill').getBoundingClientRect();
        const cs = getComputedStyle(rl, '::before');
        const trackRight = b.right - parseFloat(cs.right), trackLeft = b.left + parseFloat(cs.left);
        // The track runs the full width; at 99 % the thumb leaves the 1 % of its travel (b.width - thumb) to the edge, nothing more
        return { stub: trackRight - th.right - 0.01 * (b.width - th.width), fillEnd: fill.right, centre: th.left + th.width / 2, trackLeft, fillLeft: fill.left };
      });
      assert.ok(r.stub <= 0.5, `grey track right of the thumb ${r.stub}px`);
      assert.ok(Math.abs(r.fillEnd - r.centre) <= 1, `fill ends at the thumb centre (${r.fillEnd} vs ${r.centre})`);
      assert.ok(Math.abs(r.fillLeft - r.trackLeft) <= 0.5, 'fill and track start together');
    } finally { await page.context().close(); }
  });

  test(`control groups share one gap at ${w}`, async () => {
    const page = await open(w, h);
    try {
      const g = await page.evaluate(() => {
        const root = window.__card.shadowRoot, body = root.querySelector('.sheet .sh-body');
        const kids = [...body.children].filter(e => e.matches('.words,.rail-w'));
        const visBottom = e => (e.matches('.rail-w') ? e.querySelector('.rail-thumb').getBoundingClientRect().bottom : e.getBoundingClientRect().bottom);
        const gaps = [];
        for (let i = 1; i < kids.length; i++) gaps.push(kids[i].getBoundingClientRect().top - visBottom(kids[i - 1]));
        return { gaps, names: kids.map(k => k.className) };
      });
      const [a, ...rest] = g.gaps;
      for (const x of rest) assert.ok(Math.abs(x - a) <= 2, `gaps ${g.gaps.map(v => v.toFixed(1))} (${g.names})`);
    } finally { await page.context().close(); }
  });

  test(`the scroll area reaches the dialog edge and ends with air at ${w}`, async () => {
    const page = await open(w, 520, { ...MODEL, moreInfo: null });
    try {
      const r = await page.evaluate(() => {
        const root = window.__card.shadowRoot, sheet = root.querySelector('.sheet'), body = sheet.querySelector('.sh-body');
        body.scrollTop = body.scrollHeight;
        const sb = sheet.getBoundingClientRect(), bb = body.getBoundingClientRect(), last = body.lastElementChild.getBoundingClientRect();
        return { scrolls: body.scrollHeight > body.clientHeight, edge: sb.bottom - bb.bottom, air: bb.bottom - last.bottom };
      });
      assert.ok(r.scrolls, 'the body scrolls');
      assert.ok(r.edge <= 2, `the scroll area ends ${r.edge}px above the dialog edge`);
      assert.ok(r.air >= 8, `air under the last block ${r.air}`);
    } finally { await page.context().close(); }
  });

  test(`the current option is in view in the long list at ${w}`, async () => {
    const page = await open(w, h);
    try {
      const r = await page.evaluate(() => {
        const list = window.__card.shadowRoot.querySelector('.sheet .opt-list'), on = list.querySelector('.opt.on'), lb = list.getBoundingClientRect(), ob = on.getBoundingClientRect();
        return { inside: ob.top >= lb.top - 1 && ob.bottom <= lb.bottom + 1, mark: on.querySelector('.opt-ck').textContent };
      });
      assert.ok(r.inside, 'the current option is scrolled into the list window');
      assert.equal(r.mark, '✓');
    } finally { await page.context().close(); }
  });
}

test('a disabled word looks inactive and an open lock tints the head tile', async () => {
  const page = await open(390, 844);
  try {
    const r = await page.evaluate(() => {
      const root = window.__card.shadowRoot, d = root.querySelector('.sheet .word:disabled'), tile = root.querySelector('.sheet .sh-tile');
      const ink = getComputedStyle(root.querySelector('.sheet')).color;
      return { dis: !!d, dcolor: d && getComputedStyle(d).color, dcursor: d && getComputedStyle(d).cursor, tile: getComputedStyle(tile).color, ink, bg: d && getComputedStyle(d).backgroundColor };
    });
    assert.ok(r.dis, 'the current state button is disabled');
    assert.notEqual(r.dcolor, r.ink, 'muted ink');
    assert.equal(r.dcursor, 'default');
    assert.notEqual(r.tile, r.ink, 'the warning tile is not neutral ink');
  } finally { await page.context().close(); }
});
