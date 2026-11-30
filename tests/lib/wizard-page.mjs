// Shared harness of the wizard browser tests and the evidence render: builds the card once, boots a page with a recording websocket, the HA controls
// stood in for (ha-form, ha-switch) and a dialog manager that behaves like HA's: one element per tag kept in the DOM, show-dialog on it calls
// showDialog() again, dialog-closed leads to history.back() 50 ms later, and a popstate without a dialog state closes the dialog.
//   await startWizardBrowser(); ... boot / open / ready / stepIs / text / press ...; await stopWizardBrowser();
import { mkdtempSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadChromium, ROOT } from '../../tools/demo-lib.mjs';
import { HA_STANDIN } from './ha-standin.mjs';

let browser, bundle;
export async function startWizardBrowser({ bundle: given } = {}) {
  bundle = given || join(mkdtempSync(join(tmpdir(), 'gc-wiz-')), 'grafit-card.js');
  if (!given) execFileSync('python3', [`${ROOT}tools/build-card.py`, '--out', bundle, '--code-gzip-kb', '999'], { stdio: 'ignore' });
  browser = await (await loadChromium()).launch({ headless: true });
  return browser;
}
export const stopWizardBrowser = async () => { if (browser) await browser.close(); browser = null; };

export const DARK = '--primary-text-color:#e1e1e1;--secondary-text-color:#9b9b9b;--primary-color:#03a9f4;--divider-color:#444;--secondary-background-color:#2b2b2b;--card-background-color:#1c1c1c;background:#111';
export const CARD = { type: 'custom:grafit-card', _grafit_origin: 'home', _grafit_setup: 1, view: 'now', display: 'card' };
export const WALL = { type: 'custom:grafit-card', _grafit_origin: 'wall', _grafit_setup: 1, view: 'now', display: 'wall', screen: 'wall' };

// the page: a recording websocket, HA's controls stood in for (ha-form, ha-switch), and either the dialog on its own (mode 'dialog': a host with
// the history entry HA's manager makes) or a Grafit card that asks for it and a manager that answers (mode 'card': the whole way a user takes)
export async function boot({ house = 'family', w = 1024, h = 800, dark = false, reduced = false, user = 'admin', mode = 'dialog', card = CARD, path = '/grafit-dash/home', storageState, ctx, standin = true, stored, init } = {}) {
  ctx = ctx || await browser.newContext({ viewport: { width: w, height: h }, locale: 'de-DE', timezoneId: 'Europe/Berlin', reducedMotion: reduced ? 'reduce' : 'no-preference', ...(storageState ? { storageState } : {}) });
  const page = await ctx.newPage();
  await page.goto('http://localhost/', { waitUntil: 'commit' }).catch(() => {});
  await page.route('**/*', r => r.fulfill({ contentType: 'text/html', body: '<!doctype html><meta charset="utf-8"><body style="margin:0">' }));
  await page.goto('http://wiz.test' + path);
  if (standin) await page.addScriptTag({ content: HA_STANDIN });
  await page.addScriptTag({ content: readFileSync(bundle, 'utf8') });
  if (init) await page.addScriptTag({ content: init });   // runs before the dialog or the card exists: patches of the bundle's globals
  await page.evaluate(({ house, user, dark, mode, card, vars, stored }) => {
    const hass = new HouseWorld(house, { now: new Date('2026-11-24T10:00:00Z'), user }).hass;
    if (user === 'admin') hass.user = { is_admin: true, name: 'T' };
    if (dark) { hass.themes = { ...(hass.themes || {}), darkMode: true }; document.documentElement.style.cssText = vars; }
    hass.calls = [];
    window.__stored = stored || { strategy: { type: 'custom:grafit', palette: 'ha' }, title: 'Mine' };
    hass.callWS = async msg => {
      hass.calls.push(JSON.parse(JSON.stringify(msg)));
      if (msg.type === 'lovelace/config') return JSON.parse(JSON.stringify(window.__stored));
      if (msg.type === 'lovelace/config/save' && window.__save) return window.__save(msg);   // a test makes the save fail or hang
      if (msg.type === 'lovelace/config/save') { window.__stored = JSON.parse(JSON.stringify(msg.config)); return null; }
      return {};
    };
    window.__hass = hass;
    window.__events = [];
    window.__shows = [];
    window.__d = null;
    window.__in = sel => window.__d.shadowRoot.querySelector(sel);
    window.addEventListener('location-changed', () => window.__events.push(['loc', location.pathname]));
    window.addEventListener('dialog-closed', () => window.__events.push(['closed']));
    // HA's dialog manager: the history entry, the element (kept after it closed and reused by the next show-dialog), hass, showDialog; after
    // dialog-closed the entry goes (history.back() 50 ms later) and a popstate without a dialog state closes the dialog
    const open = params => {
      history.pushState({ dialog: 'grafit-setup-dialog' }, '');
      let d = document.querySelector('grafit-setup-dialog');
      if (!d) { d = document.createElement('grafit-setup-dialog'); document.body.appendChild(d); d.hass = hass; }
      d.showDialog(params);
      window.__d = d;
    };
    window.addEventListener('dialog-closed', () => setTimeout(() => { if (history.state && history.state.dialog) history.back(); }, 50));   // only while the entry of the dialog is still the current one
    window.addEventListener('popstate', () => { const d = window.__d; if (d && !d._closed && !(history.state && history.state.dialog)) d.closeDialog(); });
    window.addEventListener('show-dialog', e => { window.__shows.push(e.detail.dialogTag); if (e.detail.dialogTag === 'grafit-setup-dialog') open(e.detail.dialogParams); });
    window.__mount = conf => {
      const c = document.createElement('grafit-card');
      c.setConfig(conf);
      document.body.appendChild(c);
      c.hass = hass;
      window.__card = c;
      return c;
    };
    if (mode === 'dialog') open({ urlPath: 'grafit-dash' });
    else window.__mount(card);
  }, { house, user, dark, mode, card, vars: DARK, stored });
  if (mode === 'dialog') await ready(page);
  return { page, ctx };
}
export const ready = page => page.waitForFunction(() => window.__d && window.__d.shadowRoot && window.__in('.sd-c') && window.__in('.sd-c').children.length, null, { timeout: 15000 });
export const stepIs = (page, n) => page.waitForFunction(n => window.__d && window.__d.shadowRoot && window.__in('.sd') && window.__in('.sd').dataset.step === String(n) && window.__in('.sd-c').children.length, n, { timeout: 15000 });
// the dialog open on step 1 (the start page is passed with "Los geht's"); start: true stays on the start page
export const open = async (house = 'family', o = {}) => {
  const b = await boot({ house, ...o });
  if (!o.start) { await press(b.page, '[data-a="next"]'); await stepIs(b.page, 1); }
  return b;
};
export const text = (page, sel) => page.evaluate(s => window.__in(s).textContent.trim(), sel);
export const press = (page, sel) => page.evaluate(s => window.__in(s).click(), sel);

