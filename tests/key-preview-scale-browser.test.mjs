// The key card editor preview draws the tile like the real key: name and state centred against glyph and LED. HA's edit dialog
// opens scaled (a transform), so a width read from getBoundingClientRect looked under 160 px and stacked the key for good (text at the top).
// Run: node --test tests/key-preview-scale-browser.test.mjs   (needs headless Chromium, builds the card)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadChromium, ROOT } from '../tools/demo-lib.mjs';

let browser, code;
before(async () => {
  const bundle = join(mkdtempSync(join(tmpdir(), 'gc-keyprev-')), 'grafit-card.js');
  execFileSync('python3', [`${ROOT}tools/build-card.py`, '--out', bundle, '--code-gzip-kb', '999'], { stdio: 'ignore' });
  code = readFileSync(bundle, 'utf8');
  browser = await (await loadChromium()).launch({ headless: true });
});
after(async () => { if (browser) await browser.close(); });

test('the editor preview tile centres name and state like a real tile, also when the dialog opened scaled', async () => {
  const page = await browser.newPage({ viewport: { width: 900, height: 700 } });
  await page.setContent('<!doctype html><body style="margin:0"></body>');
  await page.addScriptTag({ content: code });
  const r = await page.evaluate(async () => {
    const world = new HouseWorld('flat', { now: new Date() });
    const hass = { ...world.snapshot(), themes: {}, callService() {}, callApi: async () => [], callWS: async () => [], connection: { subscribeMessage: async () => () => {} }, language: 'de', locale: { language: 'de' } };
    const dlg = document.createElement('hui-dialog-edit-card'), pv = document.createElement('hui-card-preview'), c = document.createElement('grafit-key');
    dlg.style.cssText = 'display:flex;width:500px;transform:scale(.7);transform-origin:top left';   // the opening animation of HA's dialog
    pv.style.cssText = 'display:flex;flex-direction:column;justify-content:center;flex:1';
    pv.append(c); dlg.append(pv); document.body.append(dlg);
    c.setConfig({ type: 'custom:grafit-key', entity: Object.keys(hass.states).find(i => i.startsWith('light.')) });
    c.preview = true; c.hass = hass;
    await new Promise(r => setTimeout(r, 800));
    dlg.style.transform = '';   // the animation ends: no layout size changes, so nothing re-measures on its own
    await new Promise(r => setTimeout(r, 1200));
    const k = c.root.querySelector('.key'), R = e => e.getBoundingClientRect(), kr = R(k), n = R(k.querySelector('.kn')), s = R(k.querySelector('.ks'));
    return { stacked: k.hasAttribute('data-st'), width: kr.width, above: n.top - kr.top, below: kr.bottom - s.bottom };
  });
  await page.close();
  assert.ok(r.width > 160, `the preview key is a tile wide (${r.width})`);
  assert.equal(r.stacked, false, 'not the stacked form');
  assert.ok(Math.abs(r.above - r.below) <= 1, `text block centred: ${r.above} above, ${r.below} below`);
});
