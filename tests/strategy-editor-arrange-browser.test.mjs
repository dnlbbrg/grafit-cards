// The editor side of arrange mode (arrange spec 12.6): the Aktionen block inside the strategy editor dialog, the dirty
// refusal, drags and keyboard moves writing the order, favourites keeping layout.favorites in step.
// Run: node --test tests/strategy-editor-arrange-browser.test.mjs   (needs headless Chromium, builds the card)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startBrowser, withEditor, drive } from './lib/editor-page.mjs';

let B;
before(async () => { B = await startBrowser('star'); });
after(async () => { if (B) await B.close(); });

const STUB = `window.__started = 0; Arrange.start = async () => { window.__started++; return { ok: true }; };`;
const BARE = { type: 'custom:grafit' };   // demo mode hides the arrange block
const at = (o, fn) => withEditor(B, { init: STUB, config: BARE, ...o }, fn);
const q = s => `window.__ed.shadowRoot.querySelector(${JSON.stringify(s)})`;

test('inside the strategy editor dialog the block is there, the button closes the dialog once and starts arrange mode', async () => {
  const r = await at({ ancestor: 'dialog-dashboard-strategy-editor' }, async () => {
    const b = window.__ed.shadowRoot.querySelector('[data-a="arrange"]');
    const row = b && b.closest('.li');
    const out = { has: !!b, disabled: b && b.disabled, text: row && row.textContent };
    b.click();
    await new Promise(r => setTimeout(r, 300));
    out.closed = window.__closed; out.started = window.__started; out.again = (b.click(), await new Promise(r => setTimeout(r, 100)), window.__started);
    return out;
  });
  assert.ok(r.has);
  assert.equal(r.disabled, false);
  assert.match(r.text, /Anordnen/);
  assert.equal(r.closed, 1);
  assert.equal(r.started, 1);
});

test('inside the create dialog, outside any dialog and for a non-admin there is no arrange block', async () => {
  for (const o of [{ ancestor: 'dialog-lovelace-dashboard-configure-strategy' }, {}, { ancestor: 'dialog-dashboard-strategy-editor', user: { is_admin: false } }, { ancestor: 'dialog-dashboard-strategy-editor', path: '/config/lovelace/dashboards' }]) {
    const n = await at(o, () => window.__ed.shadowRoot.querySelectorAll('[data-a="arrange"]').length);
    assert.equal(n, 0, JSON.stringify(o));
  }
});

test('a dirty editor disables the button and says why', async () => {
  const r = await at({ ancestor: 'dialog-dashboard-strategy-editor', lang: 'de' }, async () => {
    const root = window.__ed.shadowRoot;
    root.querySelector('[data-form="look_palette"]').dispatchEvent(new CustomEvent('value-changed', { detail: { value: { palette: 'ha' } }, bubbles: true, composed: true }));
    await new Promise(r => setTimeout(r, 200));
    const b = root.querySelector('[data-a="arrange"]');
    b.click();
    await new Promise(r => setTimeout(r, 100));
    return { disabled: b.disabled, started: window.__started, row: b.closest('.li').textContent };
  });
  assert.equal(r.disabled, true);
  assert.equal(r.started, 0);
  assert.match(r.row, /Speichere zuerst|speicher/i);
});

test('no list has an up or down button, every sortable row has one handle', async () => {
  const r = await at({ config: { type: 'custom:grafit', demo: 'family', favorites: ['scene.a', 'scene.b'] } }, async () => {
    const root = window.__ed.shadowRoot;
    for (const d of root.querySelectorAll('details.pn')) d.open = true;
    await new Promise(r => setTimeout(r, 250));
    return { arrows: root.querySelectorAll('[data-a$="-move"], [disabled] .hd').length, text: [...root.querySelectorAll('button')].filter(b => /^[↑↓]$/.test(b.textContent.trim())).length,
      handles: [...root.querySelectorAll('.ls[data-list] .li[data-k]:not(.off) ')].map(r => r.querySelectorAll('.hd').length) };
  });
  assert.equal(r.arrows, 0);
  assert.equal(r.text, 0);
  assert.ok(r.handles.length >= 10 && r.handles.every(n => n <= 1));
});

for (const w of [976, 342]) {
  test(`${w} px: dragging a room by its handle below the next row writes areas.order, a drop on the same place writes nothing`, async () => {
    const out = await withEditor(B, { w, init: STUB, h: 1600, config: BARE }, drive(async page => {
      await page.evaluate(async () => { const d = window.__ed.shadowRoot.querySelector('details[data-r="rooms"]'); d.open = true; await new Promise(r => setTimeout(r, 250)); });
      const rows = await page.evaluate(() => [...window.__ed.shadowRoot.querySelectorAll('.ls[data-list^="rooms:"]')[0].querySelectorAll('.li[data-k]:not(.off)')].map(r => r.dataset.k));
      const box = (k, sel) => page.evaluate(([k, sel]) => { const e = window.__ed.shadowRoot.querySelector(`.li[data-k="${k}"] ${sel}`).getBoundingClientRect(); return { x: e.x + e.width / 2, y: e.y + e.height / 2 }; }, [k, sel]);
      const a = await box(rows[0], '.hd'), c = await box(rows[1], '.hd');
      await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(a.x, a.y + 12, { steps: 3 });
      await page.mouse.move(c.x, c.y + 30, { steps: 8 }); await page.mouse.up();
      await page.waitForTimeout(400);
      const drag = await page.evaluate(() => window.__changes.at(-1));
      // a drop on the same place writes nothing
      await page.evaluate(() => { window.__changes.length = 0; });
      const b = await box(rows[2], '.hd');
      await page.mouse.move(b.x, b.y); await page.mouse.down(); await page.mouse.move(b.x, b.y + 12, { steps: 3 }); await page.mouse.move(b.x, b.y + 1, { steps: 3 }); await page.mouse.up();
      await page.waitForTimeout(300);
      return { rows, drag, same: await page.evaluate(() => window.__changes.length) };
    }));
    assert.ok(out.rows.length >= 3);
    assert.ok(out.drag && out.drag.areas && Array.isArray(out.drag.areas.order), JSON.stringify(out.drag));
    assert.equal(out.same, 0, 'same-place drop wrote');
    const o = out.drag.areas.order;
    assert.ok(o.indexOf(out.rows[0]) > o.indexOf(out.rows[1]), `${out.rows[0]} should now stand below ${out.rows[1]}: ${o.join()}`);
  });
}

test('keyboard: Space, ArrowDown, Space moves a room like the pointer, Escape writes nothing, Alt+ArrowDown moves one', async () => {
  const r = await withEditor(B, { init: STUB, h: 1600, config: BARE }, drive(async page => {
    await page.evaluate(async () => { window.__ed.shadowRoot.querySelector('details[data-r="rooms"]').open = true; await new Promise(r => setTimeout(r, 250)); });
    const first = await page.evaluate(() => window.__ed.shadowRoot.querySelector('.ls[data-list^="rooms:"] .li[data-k]:not(.off) .hd').closest('.li').dataset.k);
    const focus = () => page.evaluate(k => window.__ed.shadowRoot.querySelector(`.li[data-k="${k}"] .hd`).focus(), first);
    await focus();
    await page.keyboard.press('Space'); await page.keyboard.press('ArrowDown'); await page.keyboard.press('Space');
    await page.waitForTimeout(250);
    const kb = await page.evaluate(() => window.__changes.at(-1));
    await page.evaluate(() => { window.__changes.length = 0; });
    await focus();
    await page.keyboard.press('Space'); await page.keyboard.press('ArrowDown'); await page.keyboard.press('Escape');
    await page.waitForTimeout(250);
    const esc = await page.evaluate(() => window.__changes.length);
    await focus();
    await page.keyboard.press('Alt+ArrowDown');
    await page.waitForTimeout(250);
    const alt = await page.evaluate(() => window.__changes.at(-1));
    await focus();
    await page.keyboard.press('Alt+ArrowUp');
    await page.waitForTimeout(250);
    const up = await page.evaluate(() => window.__changes.at(-1));
    return { first, kb, esc, alt, up };
  }));
  assert.ok(r.kb && r.kb.areas, JSON.stringify(r.kb));
  assert.ok(r.esc === 0, 'Escape wrote something');
  const idx = x => x.areas.order.indexOf(r.first);
  assert.equal(idx(r.alt), idx(r.kb) + 1, 'Alt+ArrowDown moved the same row one further down');
  assert.equal(idx(r.up), idx(r.alt) - 1, 'Alt+ArrowUp moved it one back up');
});

test('favourites: a move keeps layout.favorites in step (arrange spec 4.5)', async () => {
  const r = await at({ config: { type: 'custom:grafit', demo: 'family', favorites: ['scene.a', 'scene.b', 'scene.c'], layout: { favorites: ['scene.c', 'scene.a', 'scene.b'] } } }, async () => {
    const root = window.__ed.shadowRoot;
    root.querySelector('details[data-r="favs"]').open = true;
    await new Promise(r => setTimeout(r, 200));
    root.querySelector('.li[data-k="1"] .hd').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', altKey: true, bubbles: true, composed: true, cancelable: true }));
    await new Promise(r => setTimeout(r, 200));
    return window.__changes.at(-1);
  });
  assert.deepEqual(r.favorites, ['scene.b', 'scene.a', 'scene.c']);
  assert.deepEqual(r.layout.favorites, ['scene.b', 'scene.a', 'scene.c']);
});

// a pointer drag of the first movable row below the second one, in Ansichten and in Favoriten
const LISTS = {
  views: { sel: '.ls[data-list="views"]', config: BARE, key: c => c.views && c.views.order },
  favs: { sel: '.ls[data-list="favs"]', config: { type: 'custom:grafit', demo: 'family', favorites: ['scene.a', 'scene.b', 'scene.c'] }, key: c => c.favorites },
};
for (const [name, L] of Object.entries(LISTS)) {
  test(`dragging a row of ${name} by its handle below the next row writes the new order`, async () => {
    const out = await withEditor(B, { init: STUB, h: 1600, config: L.config }, drive(async page => {
      await page.evaluate(async id => { window.__ed.shadowRoot.querySelector(`details[data-r="${id}"]`).open = true; await new Promise(r => setTimeout(r, 250)); }, name);
      const rows = await page.evaluate(sel => [...window.__ed.shadowRoot.querySelector(sel).querySelectorAll('.li[data-k]:not(.off)')].filter(r => r.querySelector('.hd')).map(r => r.dataset.k), L.sel);
      const box = k => page.evaluate(([sel, k]) => { const e = window.__ed.shadowRoot.querySelector(sel).querySelector(`.li[data-k="${k}"] .hd`).getBoundingClientRect(); return { x: e.x + e.width / 2, y: e.y + e.height / 2 }; }, [L.sel, k]);
      const a = await box(rows[0]), c = await box(rows[1]);
      await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(a.x, a.y + 12, { steps: 3 });
      await page.mouse.move(c.x, c.y + 30, { steps: 8 }); await page.mouse.up();
      await page.waitForTimeout(400);
      return { rows, change: await page.evaluate(() => window.__changes.at(-1)) };
    }));
    assert.ok(out.rows.length >= 2);
    const o = out.change && L.key(out.change);
    assert.ok(Array.isArray(o), JSON.stringify(out.change));
    if (name === 'favs') assert.deepEqual(o, ['scene.b', 'scene.a', 'scene.c']);
    else assert.ok(o.indexOf(out.rows[0]) > o.indexOf(out.rows[1]), `${out.rows[0]} below ${out.rows[1]}: ${o.join()}`);
  });
}

test('a drag held near the bottom edge of a 400 px high scrolling host scrolls it', async () => {
  const r = await withEditor(B, { init: STUB, h: 400, box: 'dialog', config: BARE }, drive(async page => {
    await page.evaluate(async () => { window.__ed.shadowRoot.querySelector('details[data-r="rooms"]').open = true; await new Promise(r => setTimeout(r, 250)); });
    // the first room handle stands in the middle of the host, so a drag down has room above the bottom edge
    const a = await page.evaluate(() => { const h = window.__ed.shadowRoot.querySelector('.ls[data-list^="rooms:"] .li[data-k]:not(.off) .hd'); h.scrollIntoView({ block: 'center' }); const e = h.getBoundingClientRect(); return { x: e.x + e.width / 2, y: e.y + e.height / 2 }; });
    // no text selection, so the browser's own drag scrolling cannot stand in for the primitive's autoscroll
    await page.evaluate(() => { document.body.style.userSelect = 'none'; });
    const body = await page.evaluate(() => { const b = document.getElementById('body').getBoundingClientRect(); return { bottom: b.bottom, scrollable: document.getElementById('body').scrollHeight > document.getElementById('body').clientHeight }; });
    const start = await page.evaluate(() => document.getElementById('body').scrollTop);
    await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(a.x, a.y + 12, { steps: 3 });
    await page.mouse.move(a.x, body.bottom - 8, { steps: 6 });
    await page.waitForTimeout(600);
    const during = await page.evaluate(() => document.getElementById('body').scrollTop);
    await page.mouse.up();
    return { ...body, start, during };
  }));
  assert.ok(r.scrollable, 'the host scrolls');
  assert.ok(r.during > r.start + 20, `scrollTop ${r.start} to ${r.during}`);
});
