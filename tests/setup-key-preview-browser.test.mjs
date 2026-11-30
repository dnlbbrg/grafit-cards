// Setup findings in a real browser: key preview at the top of the picker column, text fields with their own label and one helper indent.
// Run: node --test tests/setup-key-preview-browser.test.mjs   (needs headless Chromium, builds the card)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadChromium, ROOT } from '../tools/demo-lib.mjs';

let browser, bundle;
before(async () => {
  bundle = join(mkdtempSync(join(tmpdir(), 'gc-setup-key-')), 'grafit-card.js');
  execFileSync('python3', [`${ROOT}tools/build-card.py`, '--out', bundle, '--code-gzip-kb', '999'], { stdio: 'ignore' });
  browser = await (await loadChromium()).launch({ headless: true });
});
after(async () => { if (browser) await browser.close(); });

async function page(fn) {
  const ctx = await browser.newContext({ viewport: { width: 1000, height: 900 }, locale: 'de-DE' });
  const p = await ctx.newPage();
  try {
    await p.route('http://x.test/**', r => r.fulfill({ contentType: 'text/html', body: '<!doctype html><meta charset="utf-8"><body style="margin:0"></body>' }));
    await p.goto('http://x.test/home');
    await p.addScriptTag({ content: readFileSync(bundle, 'utf8') });
    return await p.evaluate(fn);
  } finally { await ctx.close(); }
}

test('picker: the key preview sits at the top of its column, like its neighbours, not centred in the tall row', async () => {
  const r = await page(async () => {
    // the picker as HA builds it: columns as tall as the tallest card, the preview area centres its card, hui-card-preview is the flex child
    const picker = document.createElement('hui-card-picker');
    document.body.append(picker);
    const sr = picker.attachShadow({ mode: 'open' });
    sr.innerHTML = '<style>.cols{display:flex;height:900px}.card{flex:1;display:flex;flex-direction:column}.preview{flex-grow:1;display:flex;justify-content:center;align-items:center;margin:20px}.preview>*{display:block;width:100%}</style>'
      + '<div class="cols"><div class="card"><div style="height:800px">tall</div></div><div class="card"><b>Title</b><div class="preview"></div></div></div>';
    const wrap = document.createElement('hui-card-preview');
    sr.querySelector('.preview').append(wrap);
    const el = document.createElement('grafit-key');
    el.setConfig({ type: 'custom:grafit-key', entity: 'light.a' });
    el.hass = { states: { 'light.a': { entity_id: 'light.a', state: 'on', attributes: { friendly_name: 'Highboard' } } }, locale: { language: 'de' }, entities: {}, devices: {}, areas: {} };
    wrap.append(el);
    await new Promise(r => setTimeout(r, 600));
    const pv = sr.querySelector('.preview').getBoundingClientRect(), k = el.getBoundingClientRect();
    return { gap: k.top - pv.top, height: k.height, area: pv.height };
  });
  assert.ok(r.height > 20 && r.area > 400, JSON.stringify(r));
  assert.ok(r.gap < 5, `key ${r.gap}px below the top of the preview area`);
});

test('text fields: HA draws the label inside the field, the helper is a line right below with the helper indent', async () => {
  const r = await page(() => {
    const out = {};
    for (const [type, names] of [['grafit-card', ['media_name']], ['grafit-key', ['confirm']]]) {
      const cls = { 'grafit-card': GrafitCard, 'grafit-key': GrafitKey }[type];
      const form = cls.getConfigForm({ language: 'de', states: {} });
      const flat = [];
      const walk = l => l.forEach(f => { flat.push(f); if (f.schema) walk(f.schema); });
      walk(form.schema);
      for (const n of names) {
        const i = flat.findIndex(f => f.name === n), f = flat[i];
        out[n] = { before: flat[i - 1] && flat[i - 1].name, after: flat[i + 1] && flat[i + 1].name, label: form.computeLabel(f) || '', helper: form.computeHelper(f) || '',
          line: form.computeLabel(flat[i + 1]), head: flat[i - 1] ? form.computeLabel(flat[i - 1]) : '' };
      }
    }
    return out;
  });
  // The label is HA's own in-field label (the field is never an empty grey block), only the helper is our line right under it
  assert.equal(r.media_name.before === 'media_name_label', false);
  assert.equal(r.media_name.label, 'Raumname');
  assert.equal(r.media_name.helper, '');
  assert.equal(r.media_name.after, 'media_name_helper');
  assert.match(r.media_name.line, /Der Name über der Musiksteuerung/);
  assert.equal(r.confirm.before === 'confirm_label', false);
  assert.equal(r.confirm.label, 'Bestätigung vor dem Ausführen');
  assert.equal(r.confirm.after, 'confirm_helper');
});

test('key editor preview: the key keeps its real size with name and state, centred, even where its wrapper shrinks to content', async () => {
  const r = await page(async () => {
    const out = {};
    for (const [mode, css] of [['flex', 'display:flex;justify-content:center;align-items:flex-start'], ['block', 'display:block']]) {
      // the edit dialog as HA builds it: the preview column holds hui-card-preview, which is only as wide as its content
      const dlg = document.createElement('hui-dialog-edit-card');
      dlg.style.cssText = 'display:block;width:400px';
      document.body.append(dlg);
      const sr = dlg.attachShadow({ mode: 'open' });
      sr.innerHTML = `<div class="col" style="${css};padding:0 20px;width:360px"></div>`;
      const wrap = document.createElement('hui-card-preview');
      wrap.style.cssText = 'display:block';
      sr.querySelector('.col').append(wrap);
      const el = document.createElement('grafit-key');
      el.setConfig({ type: 'custom:grafit-key', entity: 'light.a' });
      el.hass = { states: { 'light.a': { entity_id: 'light.a', state: 'on', attributes: { friendly_name: 'Highboard' } } }, locale: { language: 'de' }, entities: {}, devices: {}, areas: {} };
      wrap.append(el);
      await new Promise(res => setTimeout(res, 600));
      const col = sr.querySelector('.col').getBoundingClientRect(), k = el.getBoundingClientRect(), n = el.shadowRoot.querySelector('.kn').getBoundingClientRect();
      out[mode] = { width: k.width, nameW: n.width, offset: Math.abs((k.left + k.width / 2) - (col.left + col.width / 2)) };
    }
    return out;
  });
  for (const [mode, g] of Object.entries(r)) {
    assert.ok(g.width >= 160, `${mode}: key is ${g.width}px wide`);
    assert.ok(g.nameW > 30, `${mode}: the name is visible (${g.nameW}px)`);
    assert.ok(g.offset < 3, `${mode}: centred, ${g.offset}px off`);
  }
});
