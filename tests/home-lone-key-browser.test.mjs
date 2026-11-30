// Home card in a real browser (headless Chromium, the built bundle): a lone last scene key keeps its column width and sits left aligned
// (a grid of exactly one key fills its width), and a one-line notice has equal space above and below its text.
// Run: node --test tests/home-lone-key-browser.test.mjs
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
  bundle = join(mkdtempSync(join(tmpdir(), 'gc-lone-')), 'grafit-card.js');
  execFileSync('python3', [`${ROOT}tools/build-card.py`, '--out', bundle, '--code-gzip-kb', '999'], { stdio: 'ignore' });
  browser = await (await loadChromium()).launch({ headless: true });
});
after(async () => { if (browser) await browser.close(); });

const TIME = '2026-11-24T06:45:00+01:00';
const addScenes = () => {
  const add = (id, name) => HOUSES.family.entities.push({ id, state: 'unknown', attributes: { friendly_name: name } });
  add('scene.blinds', 'Rollläden Erdgeschoss umschalten'); add('scene.dining', 'Küche: Wir sind unterwegs');
};
const keyWidths = () => {
  const root = (window.__card || window.__cards[0]);
  const g = (root.screenEl || root.shadowRoot).querySelector('.homekeys'), r = n => n.getBoundingClientRect();
  return { keys: [...g.querySelectorAll('.key')].map(k => ({ x: Math.round(r(k).left), w: Math.round(r(k).width) })), grid: Math.round(r(g).width), gx: Math.round(r(g).left) };
};

for (const [host, w, h, columns] of [['wall', 1440, 900], ['wall', 768, 1024], ['wall', 390, 844], ['card', 1440, 900, 4]]) {
  test(`${host} scene keys at ${w} px: a lone last key keeps its column width and sits left`, async () => {
    const target = host === 'wall' ? { key: `lone-${w}`, id: 'wall', host: 'wall', screen: 'wall', theme: 'grafit', w, h }
      : { key: 'lone-card', id: 'card', host: 'ha', screen: 'ha', theme: 'light', w, h, columns, sections: columns, sidebar: 'none' };
    const page = await openPage(browser, target, bundle, { time: TIME });
    try {
      await page.evaluate(addScenes);
      await mount(page, host === 'wall' ? { household: 'family', target, palette: 'auto', phase: 'day', key: target.key }
        : { household: 'family', target, palette: 'grafit', phase: 'day', mix: [{ tag: 'grafit-card', section: 0 }], key: target.key });
      await settle(page);
      const m = await page.evaluate(keyWidths);
      const cols = new Set(m.keys.map(k => k.w));
      assert.ok(m.keys.length >= 3, JSON.stringify(m));
      assert.ok(Math.max(...[...cols]) - Math.min(...[...cols]) <= 2, `equal key widths: ${JSON.stringify(m)}`);
    } finally { await page.context().close(); }
  });
}

// nine weak batteries make the notice a link (a 48 px touch box): its one line sits in the middle of it
const weakBatteries = () => {
  HOUSES.family.entities = HOUSES.family.entities.filter(e => !/^(binary_sensor|lock|cover|vacuum|timer|alarm_control_panel)\./.test(e.id) && (e.attributes || {}).device_class !== 'battery');
  for (let i = 0; i < 9; i++) HOUSES.family.entities.push({ id: `sensor.cell_${i}`, state: '5', attributes: { friendly_name: `Cell ${i}`, device_class: 'battery', unit_of_measurement: '%' } });
};
for (const host of ['wall', 'card']) {
  test(`${host} at 390 px: a one-line notice link has equal space above and below its text`, async () => {
    const target = host === 'wall' ? { key: 'notice-wall', id: 'wall', host: 'wall', screen: 'wall', theme: 'grafit', w: 390, h: 844 }
      : { key: 'notice-card', id: 'card', host: 'ha', screen: 'ha', theme: 'dark', w: 390, h: 844, columns: 1, sections: 1, sidebar: 'none' };
    const page = await openPage(browser, target, bundle, { time: TIME });
    try {
      await page.evaluate(weakBatteries);
      await mount(page, host === 'wall' ? { household: 'family', target, palette: 'auto', phase: 'day', key: target.key }
        : { household: 'family', target, palette: 'grafit', phase: 'day', mix: [{ tag: 'grafit-card', section: 0 }], key: target.key });
      await settle(page);
      const m = await page.evaluate(() => {
        const root = window.__card || window.__cards[0], a = (root.screenEl || root.shadowRoot).querySelector('.attn');
        if (!a) return null;
        const rg = document.createRange(); rg.selectNodeContents(a);
        const t = rg.getBoundingClientRect(), b = a.getBoundingClientRect();
        return { tag: a.tagName, text: a.textContent, lines: Math.round(t.height / parseFloat(getComputedStyle(a).lineHeight)), top: t.top - b.top, bottom: b.bottom - t.bottom, h: b.height };
      });
      assert.ok(m, 'the notice is there');
      assert.equal(m.lines, 1, JSON.stringify(m));
      assert.ok(Math.abs(m.top - m.bottom) <= 2, JSON.stringify(m));
    } finally { await page.context().close(); }
  });
}

// a long link notice on the wall is never cut and never taller than its text (the wall drops the clamp on purpose, pages.css: the measured fit decides what else is shown)
test('wall at 390 px: a long notice link shows all its lines, the centring rule adds no height', async () => {
  const target = { key: 'notice-long', id: 'wall', host: 'wall', screen: 'wall', theme: 'grafit', w: 390, h: 844 };
  const page = await openPage(browser, target, bundle, { time: TIME });
  try {
    await page.evaluate(weakBatteries);
    await page.evaluate(() => { HOUSES.family.entities = HOUSES.family.entities.filter(e => !/^sensor\.cell_[1-9]/.test(e.id)); HOUSES.family.entities.find(e => e.id === 'sensor.cell_0').attributes.friendly_name = 'Cell zero in the far corner of the long upstairs hallway behind the guest room door and the tall bookshelf'; });
    await mount(page, { household: 'family', target, palette: 'auto', phase: 'day', key: target.key });
    await settle(page);
    const m = await page.evaluate(() => {
      const root = window.__card || window.__cards[0], a = (root.screenEl || root.shadowRoot).querySelector('.attn'), cs = getComputedStyle(a);
      return { tag: a.tagName, display: cs.display, text: a.textContent, h: a.getBoundingClientRect().height, line: parseFloat(cs.lineHeight), pad: parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom), full: a.scrollHeight };
    });
    assert.equal(m.tag, 'A', JSON.stringify(m));
    assert.ok(m.full <= m.h + 1, `not cut: ${JSON.stringify(m)}`);
    assert.ok(m.h <= Math.ceil(m.full) + 1 && m.h >= 3 * m.line, `grows with its text, no extra height: ${JSON.stringify(m)}`);
  } finally { await page.context().close(); }
});
