// Shared harness of the editor browser tests: builds the card once, opens grafit-strategy-editor in a dialog-like scroll
// box on the demo family house, with the HA stand-in (ha-form, ha-switch) defined. fn runs in the page with window.__ed.
import { mkdtempSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadChromium, ROOT } from '../../tools/demo-lib.mjs';
import { HA_STANDIN } from './ha-standin.mjs';

export async function startBrowser(tag) {
  const bundle = join(mkdtempSync(join(tmpdir(), `gc-${tag}-`)), 'grafit-card.js');
  execFileSync('python3', [`${ROOT}tools/build-card.py`, '--out', bundle, '--code-gzip-kb', '999'], { stdio: 'ignore' });
  const browser = await (await loadChromium()).launch({ headless: true });
  return { browser, bundle, close: () => browser.close() };
}

// opts: w, h, house (demo household of hass), config, lang, path (page url path), box ('plain' | 'dialog': header 64, footer 72, body scrolls), user, tweak (page fn source run on the hass),
// ancestor (tag of a wrapper element the editor sits in, for the fake HA dialogs), init (script source added before the editor exists)
export async function withEditor({ browser, bundle }, opts, fn) {
  const { w = 976, h = 900, config = { type: 'custom:grafit', demo: 'family' }, lang = 'de', path = '/grafit-dash/home', box = 'plain', user = { is_admin: true }, ancestor = '', init = '', house = 'family' } = opts;
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, locale: 'de-DE', timezoneId: 'Europe/Berlin' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  try {
    const dlg = box === 'dialog'
      ? `<div id="dlg" style="width:${w}px;height:${h}px;display:flex;flex-direction:column"><div style="flex:none;height:64px">head</div><div id="body" style="flex:1;overflow:auto"><div id="host"></div></div><div id="foot" style="flex:none;height:72px">foot</div></div>`
      : `<div id="host" style="width:${w}px"></div>`;
    await page.route('http://x.test/**', r => r.fulfill({ contentType: 'text/html', body: `<!doctype html><meta charset="utf-8"><body style="margin:0;background:#fff">${dlg}</body>` }));
    await page.goto(`http://x.test${path}`);
    await page.addScriptTag({ content: HA_STANDIN });
    await page.addScriptTag({ content: readFileSync(bundle, 'utf8') });
    if (init) await page.addScriptTag({ content: init });
    await page.evaluate(async ({ config, lang, user, ancestor, house }) => {
      const probe = document.createElement('grafit-card');
      probe.setConfig({ type: 'custom:grafit-card', demo: house });
      probe.hass = { states: {}, locale: { language: lang } };
      const demo = probe._demo && probe._demo.hass;
      const el = document.createElement('grafit-strategy-editor');
      window.__changes = [];
      el.addEventListener('config-changed', e => window.__changes.push(JSON.parse(JSON.stringify(e.detail.config))));
      el.setConfig(config);
      el.hass = { ...(demo || { states: {} }), locale: { language: lang }, user, callWS: async () => [], callService: async () => {} };
      let host = document.getElementById('host');
      // a fake HA dialog: the editor lives in the shadow root of an element with this tag, whose closeDialog is spied on
      if (ancestor) {
        const a = document.createElement(ancestor);
        window.__closed = 0; a.closeDialog = () => { window.__closed++; };
        host.append(a);
        host = a.attachShadow({ mode: 'open' });
      }
      host.append(el);
      window.__ed = el;
      await new Promise(r => setTimeout(r, 700));
    }, { config, lang, user, ancestor, house });
    const out = typeof fn === 'function' && fn.drive ? await fn(page) : await page.evaluate(fn);
    if (errors.length) throw new Error(`page errors: ${errors.join(' | ')}`);
    return out;
  } finally { await ctx.close(); }
}

// a driver gets the playwright page (real mouse and keyboard); mark it with drive(fn) and pass it as fn of withEditor
export const drive = fn => Object.assign(fn, { drive: true });
