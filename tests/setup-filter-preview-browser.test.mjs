// Setup findings in a real browser: typographic room filter, merge sentence, phone preview first, list helper style.
// Run: node --test tests/setup-filter-preview-browser.test.mjs   (needs headless Chromium, builds the card)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadChromium, ROOT } from '../tools/demo-lib.mjs';
import { HA_STANDIN } from './lib/ha-standin.mjs';

let browser, bundle;
before(async () => {
  bundle = join(mkdtempSync(join(tmpdir(), 'gc-setup-filter-')), 'grafit-card.js');
  execFileSync('python3', [`${ROOT}tools/build-card.py`, '--out', bundle, '--code-gzip-kb', '999'], { stdio: 'ignore' });
  browser = await (await loadChromium()).launch({ headless: true });
});
after(async () => { if (browser) await browser.close(); });

async function page(w, setup, fn) {
  const ctx = await browser.newContext({ viewport: { width: w, height: 900 }, locale: 'de-DE' });
  const p = await ctx.newPage();
  try {
    await p.route('http://x.test/**', r => r.fulfill({ contentType: 'text/html', body: '<!doctype html><meta charset="utf-8"><body style="margin:0"><div id="host" style="width:' + w + 'px"></div></body>' }));
    await p.goto('http://x.test/grafit-dash/home');
    if (setup) await p.addScriptTag({ content: setup });
    await p.addScriptTag({ content: readFileSync(bundle, 'utf8') });
    return await p.evaluate(fn);
  } finally { await ctx.close(); }
}

// mounts the strategy editor on a demo house; the page function gets it as window.__ed
const MOUNT = `window.__mount = async (demo = 'family') => {
  const el = document.createElement('grafit-strategy-editor');
  el.setConfig({ type: 'custom:grafit', demo });
  el.hass = { states: {}, locale: { language: 'de' }, user: { is_admin: true }, callWS: async () => [], callService: async () => {} };
  document.getElementById('host').append(el);
  window.__ed = el;
  await new Promise(r => setTimeout(r, 500));
  return el;
};`;

const SETUP = HA_STANDIN + MOUNT;

test('phone: the preview is a closed panel right under the intro and the actions, before the settings', async () => {
  const r = await page(390, SETUP, async () => {
    await window.__mount();
    const root = window.__ed.shadowRoot, d = root.querySelector('details[data-r="preview"]');
    const acts = root.querySelector('.acts').getBoundingClientRect(), views = root.querySelector('details[data-r="views"]').getBoundingClientRect();
    return { open: d && d.open, top: d.getBoundingClientRect().top, actsBottom: acts.bottom, viewsTop: views.top, bottom: d.getBoundingClientRect().bottom };
  });
  assert.equal(r.open, false, 'the preview panel starts closed on a phone');
  assert.ok(r.top >= r.actsBottom - 1 && r.top - r.actsBottom < 40, `preview ${r.top} right under the actions ${r.actsBottom}`);
  assert.ok(r.bottom <= r.viewsTop + 1, 'settings come after the preview');
});

test('the intro does not promise a save the disabled button refuses', async () => {
  const r = await page(1000, SETUP, async () => {
    await window.__mount();
    return window.__ed.shadowRoot.querySelector('.intro').textContent;
  });
  assert.doesNotMatch(r, /speichern/i);
});

test('hidden list: grouped by reason with a search field, no room register and no pill button', async () => {
  const r = await page(1000, SETUP, async () => {
    const el = await window.__mount('messy');
    const root = el.shadowRoot;
    root.querySelector('details[data-r="hidden"]').open = true;
    await new Promise(r => setTimeout(r, 100));
    const btns = [...root.querySelectorAll('details[data-r="hidden"] button')];
    return { reg: root.querySelectorAll('.reg').length, groups: root.querySelectorAll('details[data-r="hidden"] details.sub').length, search: !!root.querySelector('[data-form="hsearch"]'),
      radius: btns.map(b => parseFloat(getComputedStyle(b).borderTopLeftRadius) || 0), border: btns.map(b => parseFloat(getComputedStyle(b).borderTopWidth) || 0) };
  });
  assert.equal(r.reg, 0);
  assert.ok(r.groups >= 1, 'the demo house has hidden devices');
  assert.ok(r.search);
  assert.ok(r.radius.every((x, i) => x < 14 || r.border[i] === 0), JSON.stringify(r));
});

test('merge: labelled fields and an explicit add action that stays disabled until both are set', async () => {
  const r = await page(1000, SETUP, async () => {
    await window.__mount();
    const root = window.__ed.shadowRoot;
    root.querySelector('details[data-r="rooms"]').open = true;
    root.querySelector('[data-a="merge-open"]').click();
    await new Promise(r => setTimeout(r, 100));
    const fs = ['merge_from', 'merge_into'].map(n => root.querySelector(`[data-form="${n}"]`)), b = root.querySelector('[data-a="merge-add"]');
    return { labels: fs.map(f => f.closest('.fb').firstElementChild.textContent), order: fs.map(f => f.schema[0].name), disabled: b && b.disabled, text: b && b.textContent };
  });
  assert.deepEqual(r.order, ['merge_from', 'merge_into']);
  assert.deepEqual(r.labels, ['Kleiner Raum', 'erscheint in']);
  assert.equal(r.text, 'Zusammenlegen');
  assert.equal(r.disabled, true);
});

// HA stand-ins: ha-form-constant is defined late (HA lazy-loads it) and draws a bold .label; an expandable renders its form on open
const FAKE_HA = `
class FF extends HTMLElement { constructor(){ super(); this.attachShadow({mode:'open'}); this.updateComplete = Promise.resolve(); }
  set schema(s){ this._s = s; this.shadowRoot.innerHTML=''; for (const f of s) { const c = document.createElement(f.type === 'expandable' ? 'ha-form-expandable' : 'ha-form-constant'); c.schema = f; c.id = f.name; this.shadowRoot.append(c); } }
  get schema(){ return this._s; } set data(v){} set hass(v){} set computeLabel(v){} set computeHelper(v){} }
class FC extends HTMLElement { constructor(){ super(); this.attachShadow({mode:'open'}).innerHTML='<style>.label{font-weight:700;color:#000}</style><span class="label">h</span>'; } }
class FE extends HTMLElement { constructor(){ super(); this.attachShadow({mode:'open'}); }
  set schema(s){ this._s = s; setTimeout(() => { const f = document.createElement('ha-form'); this.shadowRoot.append(f); f.schema = s.schema; }, 250); } get schema(){ return this._s; } }
customElements.define('ha-form', FF); customElements.define('ha-form-expandable', FE);
setTimeout(() => customElements.define('ha-form-constant', FC), 150);`;

test('list helper lines are helper style (small, grey, regular) even when HA defines or renders them late', async () => {
  const r = await page(600, FAKE_HA, async () => {
    const el = document.createElement('grafit-form-editor');
    el.cardType = 'grafit-media';
    el.hass = { language: 'de', locale: { language: 'de' }, states: {}, entities: {}, areas: {}, devices: {} };
    el.setConfig({ type: 'custom:grafit-media' });
    document.getElementById('host').append(el);
    await new Promise(r => setTimeout(r, 900));
    const out = [];
    const walk = root => { for (const c of root.querySelectorAll('*')) { if (c.localName === 'ha-form-constant' && /helper/.test(c.schema.name)) { const l = c.shadowRoot.querySelector('.label'); out.push([getComputedStyle(l).fontWeight, getComputedStyle(l).fontSize]); } if (c.shadowRoot) walk(c.shadowRoot); } };
    walk(el.shadowRoot);
    return out;
  });
  assert.ok(r.length >= 1, 'at least one list helper rendered');
  for (const [wt, size] of r) { assert.equal(wt, '400'); assert.equal(size, '12px'); }
});
