// The Music card's tile in HA's card picker, in a real browser (headless Chromium, the built bundle): compact (art, title, artist and
// the transport row; no player list, no volume block, at most 480 px at 358 px wide) while the same card outside the picker keeps
// its full content. Run: node --test tests/media-picker-browser.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadChromium, ROOT } from '../tools/demo-lib.mjs';

let browser, code;
before(async () => {
  const bundle = join(mkdtempSync(join(tmpdir(), 'gc-mpick-')), 'grafit-card.js');
  execFileSync('python3', [`${ROOT}tools/build-card.py`, '--out', bundle, '--code-gzip-kb', '999'], { stdio: 'ignore' });
  code = readFileSync(bundle, 'utf8');
  browser = await (await loadChromium()).launch({ headless: true });
});
after(async () => { if (browser) await browser.close(); });

async function mount(inPicker) {
  const page = await browser.newPage({ viewport: { width: 390, height: 900 }, timezoneId: 'Europe/Berlin', locale: 'de-DE' });
  await page.setContent('<!doctype html><meta charset="utf-8"><body style="margin:0;background:#fff"></body>');
  await page.addScriptTag({ content: code });
  const r = await page.evaluate(async inPicker => {
    const world = new HouseWorld('flat', { now: new Date() });
    const hass = { ...world.snapshot(), themes: { darkMode: false }, callService() {}, callApi: async () => [], callWS: async () => [],
      connection: { subscribeMessage: async () => () => {} }, language: 'de', locale: { language: 'de' } };
    const wrap = document.createElement(inPicker ? 'hui-card-picker' : 'div'), c = document.createElement('grafit-media');
    c.style.cssText = 'display:block;width:358px';
    wrap.append(c); document.body.append(wrap);
    c.setConfig(customElements.get('grafit-media').getStubConfig(hass)); c.preview = true;
    c.hass = hass;
    await new Promise(r => setTimeout(r, 1800));
    const has = s => !!c.root.querySelector(s);
    return { np: has('.np'), keys: has('.np .keys'), players: has('.pl, .pcol'), volume: has('.slider'), height: Math.round(c.getBoundingClientRect().height) };
  }, inPicker);
  await page.close();
  return r;
}

test('Music card in the picker: art block, transport row, no player list, no volume, at most 480 px', async () => {
  const r = await mount(true);
  assert.ok(r.np && r.keys, 'the now playing block with its transport row stays');
  assert.equal(r.players, false, 'no player list');
  assert.equal(r.volume, false, 'no volume block');
  assert.ok(r.height > 0 && r.height <= 480, `height ${r.height}`);
});

test('Music card outside the picker keeps its full content', async () => {
  const r = await mount(false);
  assert.ok(r.np && r.volume, 'now playing and volume are there');
});
