// The arrange bar and the save path of the real controller in a real browser (headless Chromium, the built bundle, HA's sections view from
// tests/lib/ha-sections.mjs, a synthetic house). The websocket is a recording stand-in. What is asserted is what the user sees: the bar rect
// against the window, the content width of the view and the last card, the help text, the error colour, the restored card rects.
// Run: node --test tests/arrange-bar-browser.test.mjs
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadChromium, ROOT } from '../tools/demo-lib.mjs';
import { openHa, generate, mountView } from './lib/ha-sections.mjs';

let browser, bundle;
before(async () => {
  bundle = join(mkdtempSync(join(tmpdir(), 'gc-bar-')), 'grafit-card.js');
  execFileSync('python3', [`${ROOT}tools/build-card.py`, '--out', bundle, '--code-gzip-kb', '999'], { stdio: 'ignore' });
  browser = await (await loadChromium()).launch({ headless: true });
});
after(async () => { if (browser) await browser.close(); });

// runs in the page: panels, a user, a websocket that records and answers like HA, the bar element (99-register.js defines it in the finished bundle)
function setup(path) {
  history.replaceState(null, '', path);
  const h = window.__hass;
  h.panels = { lovelace: { component_name: 'lovelace' }, 'dash-x': { component_name: 'lovelace' } };
  h.user = { is_admin: true, name: 'T' };
  h.calls = [];
  window.__stored = { strategy: { type: 'custom:grafit', palette: 'light', setup: 1 }, title: 'Mine' };
  window.__fail = null;
  h.callWS = async msg => {
    h.calls.push(JSON.parse(JSON.stringify(msg)));
    if (msg.type === 'lovelace/config') return JSON.parse(JSON.stringify(window.__stored));
    if (msg.type === 'lovelace/config/save') { if (window.__fail) throw { message: window.__fail }; window.__stored = JSON.parse(JSON.stringify(msg.config)); return null; }
    return {};
  };
  if (!customElements.get('grafit-arrange-bar')) customElements.define('grafit-arrange-bar', GrafitArrangeBar);
  document.documentElement.style.setProperty('--error-color', 'rgb(176, 0, 32)');
  window.__bar = () => document.querySelector('grafit-arrange-bar');
  window.__in = sel => window.__bar().shadowRoot.querySelector(sel);
  window.__cont = () => window.__ha.cards.find(e => e.tagName === 'GRAFIT-COLUMNS');
  window.__rects = () => [...window.__cont().shadowRoot.querySelectorAll('.it')].map(b => { const r = b.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)]; });
  Arrange.cards = () => [{ _cfg: {} }];   // the panel of a test page never regenerates: pretend it did, so no reload cuts the test off
}

async function open(w, h, { sidebar = 'none', path = '/lovelace/home' } = {}) {
  const page = await openHa(browser, { w, h, sidebar, bundle });
  const view = await generate(page, { rooms: 8, view: 'home' });
  await page.evaluate(setup, path);
  await mountView(page, view, 2200);
  return page;
}
const start = async page => { const r = await page.evaluate(() => Arrange.start({ hass: window.__hass })); await page.waitForTimeout(700); return r; };
const bar = (page, sel) => page.evaluate(s => { const e = window.__in(s); return e ? e.textContent.trim() : null; }, sel);
const rid = page => page.evaluate(() => Arrange.base.rooms.slice());

describe('arrange bar', () => {
  test('at 390 the bar lines up with the card edges, its three buttons share one row, its buttons are whole and the last card scrolls above it', async () => {
    const page = await open(390, 800);
    try {
      assert.deepEqual(await start(page), { ok: true });
      await page.evaluate(() => window.scrollTo(0, 1e6));
      await page.waitForTimeout(400);
      const m = await page.evaluate(() => {
        const r = window.__in('.bar').getBoundingClientRect(), vw = document.documentElement.clientWidth, vh = window.innerHeight;
        const btns = [...window.__bar().shadowRoot.querySelectorAll('button')].map(b => { const q = b.getBoundingClientRect(); return { l: q.left, r: q.right, t: q.top, b: q.bottom, clip: b.scrollWidth > b.clientWidth }; });
        const boxes = [...window.__cont().shadowRoot.querySelectorAll('.it')].map(b => b.getBoundingClientRect());
        const c = window.__cont().getBoundingClientRect();
        return { card: { l: c.left, r: vw - c.right }, l: r.left, r: vw - r.right, b: vh - r.bottom, top: r.top, bar: { l: r.left, r: r.right, t: r.top, b: r.bottom }, btns, last: Math.max(...boxes.map(x => x.bottom)) };
      });
      assert.ok(m.l >= 8 - 0.5 && m.r >= 8 - 0.5 && m.b >= 16 - 0.5, `inside the window: ${m.l} ${m.r} ${m.b}`);
      assert.ok(Math.abs(m.l - m.card.l) <= 1 && Math.abs(m.r - m.card.r) <= 1, `bar edges ${m.l} ${m.r} against the card edges ${m.card.l} ${m.card.r}`);
      assert.equal(m.btns.length, 3);
      assert.ok(m.btns.every(b => Math.abs((b.t + b.b) / 2 - (m.btns[0].t + m.btns[0].b) / 2) <= 1), `the three buttons share one row ${JSON.stringify(m.btns)} ${JSON.stringify(m.bar)}`);
      for (const b of m.btns) { assert.ok(!b.clip, 'label whole'); assert.ok(b.l >= m.bar.l && b.r <= m.bar.r && b.t >= m.bar.t && b.b <= m.bar.b, 'button inside the bar'); }
      assert.ok(m.last <= m.top + 1, `the last card ends at ${m.last}, the bar starts at ${m.top}`);
    } finally { await page.context().close(); }
  });

  test('at 1440 with the sidebar the bar is centred over the first container', async () => {
    const page = await open(1440, 900, { sidebar: 'full' });
    try {
      await start(page);
      const c = await page.evaluate(() => { const a = window.__in('.bar').getBoundingClientRect(), b = window.__cont().getBoundingClientRect(); return { bar: a.left + a.width / 2, cont: b.left + b.width / 2, w: a.width }; });
      assert.ok(Math.abs(c.bar - c.cont) <= 1, `bar centre ${c.bar}, container centre ${c.cont}`);
      assert.ok(c.w <= 720.5);
    } finally { await page.context().close(); }
  });

  test('the help is one line at 390 and names no keyboard until a handle has keyboard focus', async () => {
    const page = await open(390, 800);
    try {
      await start(page);
      const h = await page.evaluate(() => { const p = window.__in('.hp'), r = p.getBoundingClientRect(); return { text: p.textContent, h: r.height, shown: window.__in('.bar').innerText }; });
      assert.equal(h.text, 'Ziehe Räume und Tasten an ihren Platz.');
      assert.ok(h.h <= 18 * 1.5, `one line, ${h.h}px`);
      assert.ok(!/Tastatur|Griff/.test(h.shown));
      await page.keyboard.press('Shift');   // the last input was a key, so a script focus counts as keyboard focus (:focus-visible)
      await page.evaluate(() => window.__cont().shadowRoot.querySelector('.arr-h').focus());
      await page.waitForTimeout(200);
      assert.ok(await page.evaluate(() => !!window.__in('.hk')), 'a focused handle shows the keyboard line');
      assert.equal(await bar(page, '.hk'), 'Tastatur: Pfeiltasten verschieben, Leertaste legt ab.');
      await page.evaluate(() => window.__in('#ttl').focus());
      await page.waitForTimeout(200);
      assert.ok(await page.evaluate(() => !window.__in('.hk')), 'and hides it again');
    } finally { await page.context().close(); }
  });

  test('Speichern reads then writes: url_path null on /lovelace, the segment elsewhere, every other key kept', async () => {
    for (const [path, want] of [['/lovelace/home', null], ['/dash-x/home', 'dash-x']]) {
      const page = await open(1024, 800, { path });
      try {
        await start(page);
        const ids = await rid(page);
        const moved = [ids[1], ids[0], ...ids.slice(2)];
        await page.evaluate(m => Arrange.commit('rooms', null, m), moved);
        assert.equal(await bar(page, '[data-k=save]'), 'Speichern');
        await page.evaluate(() => { window.__hass.calls.length = 0; });
        await page.click('grafit-arrange-bar [data-k=save]');
        await page.waitForTimeout(500);
        const r = await page.evaluate(() => ({ calls: window.__hass.calls, stored: window.__stored, phase: Arrange.phase }));
        assert.deepEqual(r.calls.map(c => c.type), ['lovelace/config', 'lovelace/config/save']);
        assert.ok(r.calls.every(c => c.url_path === want), `url_path ${want}`);
        assert.deepEqual(r.stored, { strategy: { type: 'custom:grafit', palette: 'light', setup: 1, areas: { order: moved }, layout: { flow: true } }, title: 'Mine' });
        assert.equal(r.phase, 'saved');
        assert.equal(await bar(page, '.ttl'), 'Gespeichert.');
      } finally { await page.context().close(); }
    }
  });

  test('a rejected save shows the error in the error colour, keeps the order and enables Speichern again', async () => {
    const page = await open(1024, 800);
    try {
      await start(page);
      const ids = await rid(page);
      await page.evaluate(m => { Arrange.commit('rooms', null, m); window.__fail = 'unauthorized'; }, [ids[1], ids[0], ...ids.slice(2)]);
      await page.click('grafit-arrange-bar [data-k=save]');
      await page.waitForTimeout(500);
      const e = await page.evaluate(() => ({ text: window.__in('.ttl').textContent, color: getComputedStyle(window.__in('.ttl')).color, dis: window.__in('[data-k=save]').disabled, pending: Arrange.changed(), label: window.__in('[data-k=save]').textContent }));
      assert.match(e.text, /^Speichern hat nicht geklappt: unauthorized\. Deine Anordnung ist noch da\.$/);
      assert.equal(e.color, 'rgb(176, 0, 32)');
      assert.equal(e.dis, false);
      assert.equal(e.label, 'Noch einmal');
      assert.equal(e.pending, 1);
    } finally { await page.context().close(); }
  });

  test('a dashboard that is no Grafit strategy at save time is not written', async () => {
    const page = await open(1024, 800);
    try {
      await start(page);
      const ids = await rid(page);
      await page.evaluate(m => { Arrange.commit('rooms', null, m); window.__stored = { views: [] }; window.__hass.calls.length = 0; }, [ids[1], ids[0], ...ids.slice(2)]);
      await page.click('grafit-arrange-bar [data-k=save]');
      await page.waitForTimeout(500);
      assert.deepEqual(await page.evaluate(() => window.__hass.calls.map(c => c.type)), ['lovelace/config']);
      assert.match(await bar(page, '.ttl'), /dieses Dashboard ist kein Grafit-Dashboard/);
    } finally { await page.context().close(); }
  });

  test('Rückgängig steps back one move and is disabled when there is nothing to undo', async () => {
    const page = await open(1024, 800);
    try {
      await start(page);
      assert.equal(await page.evaluate(() => window.__in('[data-k=undoLast]').disabled), true);
      const ids = await rid(page), one = [ids[1], ids[0], ...ids.slice(2)], two = [ids[2], ids[1], ids[0], ...ids.slice(3)];
      await page.evaluate(([a, b]) => { Arrange.commit('rooms', null, a); Arrange.commit('rooms', null, b); }, [one, two]);
      await page.click('grafit-arrange-bar [data-k=undoLast]');
      assert.deepEqual(await page.evaluate(() => Arrange.pending.rooms), one);
      await page.click('grafit-arrange-bar [data-k=undoLast]');
      assert.equal(await page.evaluate(() => Arrange.pending.rooms), null);
      assert.equal(await page.evaluate(() => window.__in('[data-k=undoLast]').disabled), true);
      assert.equal(await page.evaluate(() => window.__in('[data-k=save]').disabled), true);
    } finally { await page.context().close(); }
  });

  test('Abbrechen with changes asks first: Weiter anordnen keeps them, Verwerfen puts every card back', async () => {
    const page = await open(1024, 900);
    try {
      const before = await page.evaluate(() => window.__rects());
      await start(page);
      const ids = await rid(page);
      await page.evaluate(m => Arrange.commit('rooms', null, m), [ids[2], ...ids.filter(x => x !== ids[2])]);
      await page.click('grafit-arrange-bar [data-k=cancel]');
      assert.equal(await bar(page, '.ttl'), 'Änderungen verwerfen?');
      await page.click('grafit-arrange-bar [data-k=keep]');
      assert.equal(await page.evaluate(() => Arrange.changed()), 1);
      assert.match(await bar(page, '.ttl'), /^Anordnen · Zuhause · 1 geändert$/);
      await page.click('grafit-arrange-bar [data-k=cancel]');
      await page.click('grafit-arrange-bar [data-k=discard]');
      await page.waitForTimeout(900);
      assert.equal(await page.evaluate(() => !!window.__bar()), false, 'the bar is gone');
      const after = await page.evaluate(() => window.__rects());
      assert.equal(after.length, before.length);
      after.forEach((r, i) => r.forEach((v, k) => assert.ok(Math.abs(v - before[i][k]) <= 1, `card ${i}: ${r} against ${before[i]}`)));
    } finally { await page.context().close(); }
  });

  test('the post-save undo within 8 s writes the previous strategy back', async () => {
    const page = await open(1024, 800);
    try {
      await start(page);
      const ids = await rid(page), orig = await page.evaluate(() => window.__stored);
      await page.evaluate(m => Arrange.commit('rooms', null, m), [ids[1], ids[0], ...ids.slice(2)]);
      await page.click('grafit-arrange-bar [data-k=save]');
      await page.waitForTimeout(500);
      assert.equal(await bar(page, '[data-k=undoSaved]'), 'Rückgängig');
      await page.click('grafit-arrange-bar [data-k=undoSaved]');
      await page.waitForTimeout(500);
      assert.deepEqual(await page.evaluate(() => window.__stored), orig);
      assert.equal(await page.evaluate(() => !window.__in('[data-k=undoSaved]')), true, 'no second undo');
    } finally { await page.context().close(); }
  });

  test('a non-admin cannot start and the bar stays away', async () => {
    const page = await open(1024, 800);
    try {
      const r = await page.evaluate(() => { window.__hass.user.is_admin = false; return Arrange.start({ hass: window.__hass }); });
      assert.equal(r.ok, false);
      assert.match(r.reason, /nur Administratoren/);
      assert.equal(await page.evaluate(() => !!window.__bar()), false);
    } finally { await page.context().close(); }
  });

  test('leaving the dashboard hides the bar, coming back shows it with the pending order', async () => {
    const page = await open(1024, 800);
    try {
      await start(page);
      const ids = await rid(page);
      await page.evaluate(m => Arrange.commit('rooms', null, m), [ids[1], ids[0], ...ids.slice(2)]);
      await page.evaluate(() => { history.pushState(null, '', '/config/dashboard'); window.dispatchEvent(new Event('location-changed')); });
      assert.equal(await page.evaluate(() => window.__bar().hidden), true);
      await page.evaluate(() => { history.pushState(null, '', '/lovelace/rooms'); window.dispatchEvent(new Event('location-changed')); });
      assert.equal(await page.evaluate(() => window.__bar().hidden), false);
      assert.equal(await page.evaluate(() => Arrange.changed()), 1);
      assert.match(await bar(page, '.ttl'), /^Anordnen · Räume · 1 geändert$/);
    } finally { await page.context().close(); }
  });
});
