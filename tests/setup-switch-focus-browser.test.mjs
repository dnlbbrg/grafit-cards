// The wizard with a switch that behaves like Home Assistant's ha-switch: its inner input exists only after its first update (a microtask after
// it is connected), and focus() goes to that input, so a focus right after the element was created throws. A room switch flipped on step 1 makes
// the wizard draw the list again and give the focus back to the new switch; that must neither throw nor end the render before the preview follows.
// Run: node --test tests/setup-switch-focus-browser.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startWizardBrowser, stopWizardBrowser, open, press, stepIs } from './lib/wizard-page.mjs';
import { HA_STANDIN } from './lib/ha-standin.mjs';

before(() => startWizardBrowser());
after(() => stopWizardBrowser());

const LIT_SWITCH = `customElements.define('ha-switch', class extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
    this.updateComplete = new Promise(r => queueMicrotask(() => { this.shadowRoot.innerHTML = '<input type="checkbox" role="switch">'; r(true); }));
    this.addEventListener('click', () => { this.checked = !this.checked; this.dispatchEvent(new Event('change', { bubbles: true })); });
  }
  connectedCallback() { if (this.checked === undefined) this.checked = this.hasAttribute('checked'); }
  focus(o) { this.shadowRoot.querySelector('input').focus(o); }
});`;

test('a room switch flipped on step 1: no page error, the new switch has the focus, the preview draws the change', async () => {
  const { page, ctx } = await open('family', { w: 1440, h: 900, standin: false, init: LIT_SWITCH + '\n' + HA_STANDIN });
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  try {
    await stepIs(page, 1);
    const k = await page.evaluate(() => window.__in('[data-a="room"][aria-checked="true"]').dataset.k);
    await page.evaluate(() => { window.__fits = 0; const d = window.__d, f = d._fit; d._fit = function (...a) { window.__fits++; return f.apply(this, a); }; });
    await page.evaluate(k => { const s = window.__in(`[data-a="room"][data-k="${k}"]`); s.focus(); s.click(); }, k);
    await page.waitForTimeout(300);
    assert.deepEqual(errors, []);
    const r = await page.evaluate(k => ({ focused: window.__d.shadowRoot.activeElement && window.__d.shadowRoot.activeElement.dataset.k, checked: window.__in(`[data-a="room"][data-k="${k}"]`).checked, fits: window.__fits }), k);
    assert.equal(r.checked, false, 'the room is off');
    assert.equal(r.focused, k, 'the focus is back on the switch of that room');
    assert.ok(r.fits > 0, 'the render ran to its end (fit and preview)');
    await press(page, '[data-a="next"]'); await stepIs(page, 2);
  } finally { await ctx.close(); }
});
