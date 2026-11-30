// Audit 4: in HA's card picker every Grafit preview starts at the same top as the Home card's, never centred in the stretched tile.
// Real structure: the built bundle, the three real cards (grafit-card, grafit-key, grafit-media) in a hui-card-picker grid whose rows stretch.
// HA's own tile is stood in by the same box model: a flex column tile with a title, a .preview that centres its child (tried with the main
// axis vertical and with a row direction), and a block hui-card-preview around the card. Run: node --test tests/picker-top-browser.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadChromium, ROOT } from '../tools/demo-lib.mjs';

let browser, code;
before(async () => {
  const bundle = join(mkdtempSync(join(tmpdir(), 'gc-ptop-')), 'grafit-card.js');
  execFileSync('python3', [`${ROOT}tools/build-card.py`, '--out', bundle, '--code-gzip-kb', '999'], { stdio: 'ignore' });
  code = readFileSync(bundle, 'utf8');
  browser = await (await loadChromium()).launch({ headless: true });
});
after(async () => { if (browser) await browser.close(); });

for (const dir of ['column', 'row']) {
  test(`picker: Key and Music previews start at the top in stretched tiles (preview ${dir})`, async () => {
    const page = await browser.newPage({ viewport: { width: 1300, height: 1400 }, timezoneId: 'Europe/Berlin', locale: 'de-DE' });
    await page.setContent('<!doctype html><meta charset="utf-8"><body style="margin:0;background:#fafafa"></body>');
    await page.addScriptTag({ content: code });
    const r = await page.evaluate(async dir => {
      customElements.define('hui-card-preview', class extends HTMLElement { connectedCallback() { this.style.display = 'block'; } });
      const world = new HouseWorld('flat', { now: new Date() });
      const hass = { ...world.snapshot(), themes: { darkMode: false }, callService() {}, callApi: async () => [], callWS: async () => [],
        connection: { subscribeMessage: async () => () => {} }, language: 'de', locale: { language: 'de' } };
      const grid = document.createElement('hui-card-picker');
      grid.style.cssText = 'display:grid;grid-template-columns:repeat(3,390px);gap:8px;grid-auto-rows:640px';
      document.body.append(grid);
      const out = {};
      for (const tag of ['grafit-card', 'grafit-key', 'grafit-media']) {
        const tile = document.createElement('div'), pv = document.createElement('div'), hp = document.createElement('hui-card-preview'), c = document.createElement(tag);
        tile.style.cssText = 'display:flex;flex-direction:column;border:1px solid #ccc';
        tile.innerHTML = '<div style="height:40px">title</div>';
        pv.style.cssText = `display:flex;flex-direction:${dir};justify-content:center;align-items:center;flex:1;margin:20px`;
        c.style.cssText = 'display:block;width:340px';
        hp.append(c); pv.append(hp); tile.append(pv); grid.append(tile);
        c.setConfig(customElements.get(tag).getStubConfig(hass)); c.preview = true; c.hass = hass;
        out[tag] = { c, pv };
      }
      await new Promise(r => setTimeout(r, 1800));
      const res = {};
      for (const [t, { c, pv }] of Object.entries(out)) res[t] = { top: Math.round(c.getBoundingClientRect().top - pv.getBoundingClientRect().top), h: Math.round(c.getBoundingClientRect().height), pvh: Math.round(pv.getBoundingClientRect().height) };
      return res;
    }, dir);
    await page.close();
    assert.ok(r['grafit-card'].pvh > r['grafit-key'].h + 100, `rows stretch: ${JSON.stringify(r)}`);
    for (const t of ['grafit-key', 'grafit-media']) assert.ok(r[t].top <= 1, `${t} starts ${r[t].top} px below the top of its preview (the Home card fills its tile in HA): ${JSON.stringify(r)}`);
  });
}
