// Arrange state of the base card (plan 4.7) in a real browser (headless Chromium, the built bundle): while an Arrange
// controller is on, a card of a Grafit view is inert. A click, a 600 ms hold, Enter on a key, ArrowUp on a rail and a pointer
// drag on a rail call no service and open no sheet. The same gestures act with arrange off (proves the spy works).
// The real Arrange of the bundle is used as a bare switch (on, seg, subscribers).
// Run: node --test tests/arrange-inert-browser.test.mjs   (builds the card)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadChromium, ROOT } from '../tools/demo-lib.mjs';

let browser, code;
before(async () => {
  const bundle = join(mkdtempSync(join(tmpdir(), 'gc-arrinert-')), 'grafit-card.js');
  execFileSync('python3', [`${ROOT}tools/build-card.py`, '--out', bundle, '--code-gzip-kb', '999'], { stdio: 'ignore' });
  code = readFileSync(bundle, 'utf8');
  browser = await (await loadChromium()).launch({ headless: true });
});
after(async () => { if (browser) await browser.close(); });

// one room card of the demo household with a spy on hass.callService, a rail beside it, the stub Arrange on or off
async function withCard(on, extra, fn) {
  const ctx = await browser.newContext({ viewport: { width: 700, height: 900 }, locale: 'de-DE', timezoneId: 'Europe/Berlin' });
  const page = await ctx.newPage();
  try {
    await page.setContent('<!doctype html><meta charset="utf-8"><body style="margin:0"></body>');
    await page.addScriptTag({ content: code });
    // the bundle defines the real `Arrange` (87b-arrange.js); the test drives it as a bare switch: on, seg and a notifier
    await page.evaluate(({ on }) => {
      Object.assign(Arrange, { on, seg: location.pathname.split('/')[1], subs: new Set(), set(v) { this.on = v; this.subs.forEach(f => f()); } });
    }, { on });
    await page.evaluate(async ({ extra }) => {
      window.__calls = [];
      const hass = { ...demoWorld('family', {}).sync({ themes: { darkMode: false } }), callService: async (...a) => { window.__calls.push(a); } };
      const el = document.createElement('grafit-room');
      el.setConfig({ type: 'custom:grafit-room', area: 'living', _grafit_origin: 'section', ...extra });
      document.body.append(el);
      el.hass = hass;
      window.__el = el;
      // a rail the card answers for: the model only has to carry the service call
      const m = { id: 'light.rail_test', label: 'Helligkeit', attr: 'brightness', min: 0, max: 100, step: 1, value: 40, text: '40 %',
        call: { domain: 'light', service: 'turn_on', field: 'brightness_pct' } };
      el.railModel = () => m;
      const box = document.createElement('div');
      box.style.cssText = 'width:300px;padding:20px';
      box.innerHTML = railHtml(m, true);
      el.root.append(box);
      await new Promise(r => setTimeout(r, 800));
    }, { extra });
    return await fn(page);
  } finally { await ctx.close(); }
}

const key = page => page.evaluate(() => {
  return [...window.__el.root.querySelectorAll('.key[data-a=key]')].find(e => /^light\./.test(e.dataset.p)).dataset.p;
});
const state = page => page.evaluate(() => ({ calls: window.__calls.length, sheet: Sheet.isOpen(), holding: !!(window.__el._holdOff || window.__el._swallow), arr: window.__el._arr, attr: window.__el.getAttribute('data-arr') }));

async function gestures(page) {
  const k = page.locator('grafit-room').locator(`.key[data-a=key][data-p="${await key(page)}"]`);
  const r = page.locator('grafit-room').locator('.rail');
  const out = {};
  await k.click(); out.click = await state(page);
  await k.hover(); await page.mouse.down(); await page.waitForTimeout(650); out.holdDuring = await state(page); await page.mouse.up(); await page.waitForTimeout(450); out.hold = await state(page);
  await page.evaluate(() => { if (Sheet.isOpen()) Sheet.close(); window.__calls.length = 0; });
  await k.focus(); await page.keyboard.press('Enter'); out.enter = await state(page);
  await r.focus(); await page.keyboard.press('ArrowUp'); out.arrowUp = await state(page);
  const b = await r.boundingBox();
  await page.mouse.move(b.x + 10, b.y + b.height / 2); await page.mouse.down(); await page.mouse.move(b.x + b.width - 10, b.y + b.height / 2, { steps: 6 }); await page.mouse.up();
  out.drag = await state(page);
  return out;
}

test('on: click, 600 ms hold, Enter on a key, ArrowUp on a rail and a rail drag call no service and open no sheet', async () => {
  const out = await withCard(true, {}, gestures);
  for (const [name, s] of Object.entries(out)) {
    assert.equal(s.arr, true, `${name}: card in arrange state`);
    assert.equal(s.calls, 0, `${name}: no service call`);
    assert.equal(s.sheet, false, `${name}: no sheet`);
  }
  assert.equal(out.holdDuring.holding, false, 'no hold timer was set or fired');
  assert.equal(out.click.attr, 'on', 'host attribute data-arr=on');
});

test('off: the same gestures act (the click calls the service once), so the spy works', async () => {
  const out = await withCard(false, {}, gestures);
  assert.equal(out.click.arr, false);
  assert.equal(out.click.calls, 1, 'click calls the service once');
  assert.equal(out.click.attr, null);
  assert.ok(out.hold.sheet, 'the hold opens the sheet');
  assert.ok(out.arrowUp.calls >= 1 && out.drag.calls >= 2, `rail key and drag call: ${JSON.stringify([out.arrowUp.calls, out.drag.calls])}`);
});

test('call() is the last line of defence: no service call while arranging, one after Arrange turns off', async () => {
  await withCard(true, {}, async page => {
    const n = () => page.evaluate(() => window.__calls.length);
    await page.evaluate(() => window.__el.call('light', 'toggle', { entity_id: 'light.x' }));
    assert.equal(await n(), 0);
    await page.evaluate(() => Arrange.set(false));
    assert.equal(await page.evaluate(() => window.__el._arr), false);
    assert.equal(await page.evaluate(() => window.__el.getAttribute('data-arr')), null);
    await page.evaluate(() => window.__el.call('light', 'toggle', { entity_id: 'light.x' }));
    assert.equal(await n(), 1);
  });
});

test('the subscription turns the state on and off; a card without origin and a preview card never enter it', async () => {
  await withCard(false, {}, async page => {
    await page.evaluate(() => Arrange.set(true));
    assert.equal(await page.evaluate(() => window.__el._arr), true);
    // the reorder primitive deletes the attribute of a host it lifted: the state puts it back
    await page.evaluate(() => { window.__el.removeAttribute('data-arr'); });
    await page.waitForTimeout(50);
    assert.equal(await page.evaluate(() => window.__el.getAttribute('data-arr')), 'on');
  });
  await withCard(true, { _grafit_origin: undefined }, async page => {
    assert.equal(await page.evaluate(() => window.__el._arr), false, 'no _grafit_origin');
  });
  await withCard(true, { _grafit_preview: 1 }, async page => {
        assert.equal(await page.evaluate(() => window.__el._arr), false, 'preview card');
    assert.equal(await page.evaluate(() => window.__el.getAttribute('data-arr')), null);
  });
});
