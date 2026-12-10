// The first-run wizard as a person takes it (headless Chromium, the built bundle, a synthetic house, a dialog manager that behaves like HA's):
// leaving it, finishing it, the preview that is never an empty box, the look the preview follows, the start page and the rooms by floor (wizard spec 12.2).
// Run: node --test tests/setup-wizard-flow-browser.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startWizardBrowser, stopWizardBrowser, boot, ready, stepIs, open, text, press } from './lib/wizard-page.mjs';

before(() => startWizardBrowser());
after(() => stopWizardBrowser());

const NOSETUP = { type: 'custom:grafit-card', _grafit_origin: 'home', view: 'now', display: 'card' };   // a dashboard that needs no setup
const ASKING = { ...NOSETUP, _grafit_setup: 1 };               // a dashboard whose strategy has no setup version yet: its Home card asks
const PURPLE = '--primary-color:#7b1fa2;--card-background-color:#f3e5f5;--primary-text-color:#212121;--secondary-text-color:#616161;--divider-color:#d1c4e9;--secondary-background-color:#ede7f6;--ha-font-family-body:Georgia,serif';
// the strategy of the page the preview builds from can be made to fail, hang or draw nothing (window.__gen)
const GEN = `(() => { const g = GrafitViewStrategy.generate; GrafitViewStrategy.generate = function (...a) {
  if (window.__gen === 'throw') throw new Error('generate failed');
  if (window.__gen === 'hang') return new Promise(() => {});
  if (window.__gen === 'empty') return Promise.resolve({ type: 'sections', sections: [{ cards: [] }] });
  return g.apply(this, a); }; })();`;
const choose = (page, g, v) => page.evaluate(([g, v]) => window.__in(`.ch[data-g="${g}"][data-v="${v}"]`).click(), [g, v]);
// a switch the way HA's ha-switch reports it: checked, then change
const flip = (page, sel, want) => page.evaluate(([sel, want]) => {
  const el = window.__in(sel);
  if (el.localName === 'ha-switch') { el.checked = want; el.dispatchEvent(new Event('change', { bubbles: true })); } else if ((el.getAttribute('aria-checked') === 'true') !== want) el.click();
}, [sel, want]);
const gone = (page, tag = 'grafit-setup-dialog') => page.evaluate(tag => {
  const d = document.querySelector(tag), cs = getComputedStyle(d), r = innerWidth / 2, b = innerHeight / 2, hit = document.elementFromPoint(r, b);
  return { hidden: d.hidden, display: cs.display, hit: !!hit && (hit === d || d.contains(hit)), closed: window.__events.filter(e => e[0] === 'closed').length };
}, tag);
const stage = page => page.evaluate(() => {
  const st = window.__in('.sd-st'), f = st && st.querySelector('.pvf');
  const deep = (root, out = []) => { for (const e of root.querySelectorAll('*')) { if (e.localName.startsWith('grafit-') && e.shadowRoot && e.shadowRoot.textContent.trim()) out.push(e); if (e.shadowRoot) deep(e.shadowRoot, out); } return out; };
  return { state: st && st.dataset.state, frameH: f ? f.getBoundingClientRect().height : 0, cards: f ? deep(f).length : 0, msg: st ? [...st.children].map(c => c.textContent.trim()).join('') : '' };
});
const contentIn = (page, ms = 3000) => page.waitForFunction(() => { const st = window.__in('.sd-st'); return st && st.dataset.state === 'content'; }, null, { timeout: ms });
const reopen = page => page.evaluate(() => window.dispatchEvent(new CustomEvent('show-dialog', { detail: { dialogTag: 'grafit-setup-dialog', dialogParams: { urlPath: 'grafit-dash' } } })));

// ---- 1 lifecycle: every way out hides the element, and the next show-dialog starts fresh ----
for (const exit of ['x', 'esc', 'backdrop', 'later', 'never', 'dashboard', 'back']) {
  test(`lifecycle: leaving by ${exit} hides the kept element, fires dialog-closed once, and the next show-dialog shows a filled start page`, async () => {
    const { page, ctx } = await boot({ w: 1440, h: 900, start: true });
    try {
      await contentIn(page, 8000);
      if (exit === 'dashboard') {
        for (let n = 1; n <= 5; n++) { await press(page, n === 5 ? '[data-a="finish"]' : '[data-a="next"]'); await stepIs(page, n); }
        await press(page, '[data-a="close"]');
      } else if (exit === 'x') await press(page, '[data-a="dismiss"]');
      else if (exit === 'later') await press(page, '.sd-f [data-a="dismiss"]');
      else if (exit === 'never') await press(page, '[data-a="never"]');
      else if (exit === 'esc') await page.keyboard.press('Escape');
      else if (exit === 'backdrop') await page.mouse.click(4, 4);
      else await page.evaluate(() => history.back());
      await page.waitForFunction(() => window.__events.some(e => e[0] === 'closed'), null, { timeout: 8000 });
      await page.waitForTimeout(400);   // the manager's history.back() 50 ms after the close must not bring it back
      const g = await gone(page);
      assert.deepEqual(g, { hidden: true, display: 'none', hit: false, closed: 1 });
      await reopen(page);
      await page.waitForFunction(() => window.__d && !window.__d.hidden && window.__in('.sd-t') && window.__in('.sd-t').textContent === 'Grafit einrichten', null, { timeout: 5000 });
      await contentIn(page, 3000);
      assert.equal((await stage(page)).state, 'content');
    } finally { await ctx.close(); }
  });
}

// ---- 2 the whole way, card mode ----
test('finish end to end: the Home card asks once, the five steps save one config with the dashboard\'s url_path, Zum Dashboard hides, the card stays quiet', async () => {
  const stored = { strategy: { type: 'custom:grafit', wall: { view: false } }, title: 'Mine' };   // the wall tablet starts off, so "Ja" is a change the save carries
  const { page, ctx } = await boot({ mode: 'card', card: ASKING, stored, w: 1440, h: 900 });
  try {
    await page.waitForFunction(() => window.__shows.length === 1 && window.__d && window.__d.shadowRoot && window.__in('.sd-c') && window.__in('.sd-c').children.length, null, { timeout: 15000 });
    assert.equal(await text(page, '.sd-t'), 'Grafit einrichten');
    await press(page, '[data-a="next"]'); await stepIs(page, 1);
    const room = await page.evaluate(() => { const el = [...window.__in('.sd-c').querySelectorAll('[data-a="room"]')].find(e => e.getAttribute('aria-checked') === 'true'); return el.dataset.k; });
    await flip(page, `[data-a="room"][data-k="${room}"]`, false);
    await press(page, '[data-a="next"]'); await stepIs(page, 2);
    await press(page, '[data-a="next"]'); await stepIs(page, 3);
    await choose(page, 'wall', 'yes');
    await press(page, '[data-a="next"]'); await stepIs(page, 4);
    await choose(page, 'palette', 'ha'); await choose(page, 'font', 'ha');
    assert.equal(await text(page, '.sd-f .bf'), 'Fertig');
    await press(page, '[data-a="finish"]'); await stepIs(page, 5);
    const r = await page.evaluate(() => ({ s: window.__stored, calls: window.__hass.calls.filter(c => c.type === 'lovelace/config/save').map(c => c.url_path), draft: localStorage.getItem('grafit-setup-draft:grafit-dash'),
      rows: [...window.__in('.sd-c .sum').querySelectorAll('.li')].map(li => li.textContent.replace(/\s+/g, ' ').trim()) }));
    assert.deepEqual(r.calls, ['grafit-dash'], 'one save, to this dashboard');
    assert.equal(r.s.title, 'Mine');
    assert.equal(r.s.strategy.setup, 1);
    assert.equal(r.s.strategy.palette, 'ha'); assert.equal(r.s.strategy.font, 'ha');
    assert.ok(!r.s.strategy.wall || r.s.strategy.wall.view !== false, 'the wall tablet is on again (the default is stored as no key): ' + JSON.stringify(r.s));
    assert.ok(r.s.strategy.areas.hide.includes(room), 'the room is hidden');
    assert.equal(r.draft, null, 'no draft is left');
    assert.equal(await text(page, '.sd-t'), 'Grafit ist eingerichtet');
    assert.equal(r.rows.length, 5);
    assert.match(r.rows.join('|'), /Farben.*Wie Home Assistant.*Schrift.*Wie Home Assistant/);
    await press(page, '[data-a="close"]');
    await page.waitForFunction(() => window.__events.some(e => e[0] === 'closed'));
    await page.waitForTimeout(300);
    assert.equal((await gone(page)).hidden, true);
    await page.evaluate(conf => window.__mount(conf), NOSETUP);
    await page.waitForTimeout(500);
    assert.equal(await page.evaluate(() => window.__shows.length), 1, 'a card of the saved dashboard asks no more');
  } finally { await ctx.close(); }
});

// ---- 3 finish fails ----
test('finish fails: the step stays, the alert names the reason, the button reads "Noch einmal versuchen", and it finishes once HA answers', async () => {
  const { page, ctx } = await open('family', { w: 1440, h: 900 });
  try {
    for (let i = 0; i < 3; i++) { await press(page, '[data-a="next"]'); await stepIs(page, i + 2); }
    await page.evaluate(() => { window.__save = async () => { throw new Error('boom'); }; });
    await press(page, '[data-a="finish"]');
    await page.waitForFunction(() => window.__in('.sd-f [role="alert"]'), null, { timeout: 5000 });
    assert.match(await text(page, '.sd-f [role="alert"]'), /^Speichern hat nicht geklappt: boom\.$/);
    assert.equal(await text(page, '.sd-f .bf'), 'Noch einmal versuchen');
    assert.equal(await page.evaluate(() => window.__in('.sd').dataset.step), '4');
    await page.evaluate(() => { window.__save = null; });
    await press(page, '.sd-f .bf');
    await stepIs(page, 5);
    assert.equal(await text(page, '.sd-t'), 'Grafit ist eingerichtet');
  } finally { await ctx.close(); }
});

test('finish times out: the same alert with the timeout reason after ten seconds', async () => {
  const { page, ctx } = await open('family', { w: 1440, h: 900 });
  try {
    for (let i = 0; i < 3; i++) { await press(page, '[data-a="next"]'); await stepIs(page, i + 2); }
    await page.evaluate(() => { window.__save = () => new Promise(() => {}); });
    await press(page, '[data-a="finish"]');
    await page.waitForFunction(() => window.__in('.sd-f [role="alert"]'), null, { timeout: 14000 });
    assert.match(await text(page, '.sd-f [role="alert"]'), /keine Antwort von Home Assistant/);
    assert.equal(await text(page, '.sd-f .bf'), 'Noch einmal versuchen');
  } finally { await ctx.close(); }
});

// ---- 4 the last counted step ends the wizard ----
test('the eyebrow counts 1 to 4, Weiter on 1 to 3 and Fertig on 4, no eyebrow on start and done, never two filled buttons', async () => {
  const { page, ctx } = await boot({ w: 1280, h: 800, start: true });
  try {
    const seen = [];
    for (let n = 0; n <= 5; n++) {
      if (n > 0) { await press(page, n === 5 ? '[data-a="finish"]' : '[data-a="next"]'); await stepIs(page, n); }
      seen.push(await page.evaluate(() => [window.__in('.sd-step').textContent.trim(), window.__in('.sd-f .bf').textContent.trim(), window.__in('.sd-f').querySelectorAll('.bf').length]));
    }
    assert.deepEqual(seen, [['', 'Los geht\'s', 1], ['Schritt 1 von 4', 'Weiter', 1], ['Schritt 2 von 4', 'Weiter', 1], ['Schritt 3 von 4', 'Weiter', 1], ['Schritt 4 von 4', 'Fertig', 1], ['', 'Zum Dashboard', 1]]);
  } finally { await ctx.close(); }
});

// ---- 5 the preview is never an empty box ----
test('the preview holds cards on the start page and every step within three seconds, never a content state with an empty frame', async () => {
  const { page, ctx } = await boot({ w: 1440, h: 900, start: true });
  try {
    for (let n = 0; n <= 5; n++) {
      if (n > 0) { await press(page, n === 5 ? '[data-a="finish"]' : '[data-a="next"]'); await stepIs(page, n); }
      await contentIn(page, 3000);
      const s = await stage(page);
      assert.ok(s.frameH > 100 && s.cards >= 1, `step ${n}: ${JSON.stringify(s)}`);
    }
  } finally { await ctx.close(); }
});

test('the preview says what it is doing: an error with a button that recovers, a watchdog on a hanging build, and an empty line for zero cards', async () => {
  const { page, ctx } = await boot({ w: 1440, h: 900, start: true, init: GEN });
  try {
    await contentIn(page, 8000);
    await press(page, '[data-a="next"]'); await stepIs(page, 1); await contentIn(page);
    // a build that throws: the old frame goes and the error line has a button
    await page.evaluate(() => { window.__gen = 'throw'; });
    await flip(page, '[data-a="room"]', false);
    await page.waitForFunction(() => window.__in('.sd-st').dataset.state === 'error', null, { timeout: 3000 });
    let s = await stage(page);
    assert.equal(s.frameH, 0, 'no stale picture under the error');
    assert.match(s.msg, /Noch einmal versuchen|Neu laden|erneut/i);
    // a build that never answers: the loading line, then the error line after the watchdog, and the button builds again
    await page.evaluate(() => { window.__gen = 'hang'; });
    await page.evaluate(() => window.__in('.sd-st .pvr').click());
    await page.waitForFunction(() => window.__in('.sd-st').dataset.state === 'loading', null, { timeout: 2000 });
    await page.waitForFunction(() => window.__in('.sd-st').dataset.state === 'error', null, { timeout: 9000 });
    await page.evaluate(() => { window.__gen = null; });
    await page.evaluate(() => window.__in('.sd-st .pvr').click());
    await contentIn(page, 3000);
    // zero cards
    await page.evaluate(() => { window.__gen = 'empty'; });
    await flip(page, '[data-a="room"][aria-checked="false"]', true);   // the room the first step turned off comes back: a new draft, a new build
    await page.waitForFunction(() => window.__in('.sd-st').dataset.state === 'empty', null, { timeout: 5000 });
    s = await stage(page);
    assert.ok(s.msg.length > 0, 'the line has text');
  } finally { await ctx.close(); }
});

// ---- 6 the preview follows the look ----
const screenOf = page => page.evaluate(() => {
  const find = root => { for (const e of root.querySelectorAll('*')) { if (e.matches && e.matches('[data-palette]') && e.classList.contains('screen')) return e; if (e.shadowRoot) { const f = find(e.shadowRoot); if (f) return f; } } return null; };
  const sc = find(window.__in('.sd-st')), cs = getComputedStyle(sc);
  const title = (() => { const f = r => { for (const e of r.querySelectorAll('*')) { if (e.classList && e.classList.contains('t') && e.textContent.trim()) return e; if (e.shadowRoot) { const x = f(e.shadowRoot); if (x) return x; } } return null; }; return f(window.__in('.sd-st')); })();
  return { palette: sc.getAttribute('data-palette'), accent: cs.getPropertyValue('--accent').trim().toLowerCase(), bg: cs.getPropertyValue('--bg').trim().toLowerCase(), phase: sc.getAttribute('data-phase'), family: title ? getComputedStyle(title).fontFamily : '' };
});
test('the preview follows the palette, the font and the phase of the look step', async () => {
  const { page, ctx } = await open('family', { w: 1440, h: 900 });
  try {
    await page.evaluate(vars => { document.documentElement.style.cssText = vars; }, PURPLE);
    for (let i = 0; i < 3; i++) { await press(page, '[data-a="next"]'); await stepIs(page, i + 2); }
    await choose(page, 'palette', 'ha'); await choose(page, 'font', 'ha');
    await page.waitForTimeout(700); await contentIn(page);
    let o = await screenOf(page);
    assert.equal(o.palette, 'ha'); assert.equal(o.accent, '#7b1fa2'); assert.match(o.family, /^Georgia/);
    await choose(page, 'palette', 'grafit'); await choose(page, 'font', 'archivo');
    await page.waitForTimeout(700); await contentIn(page);
    o = await screenOf(page);
    assert.equal(o.palette.startsWith('grafit'), true); assert.equal(o.accent, '#2a5bd7'); assert.match(o.family, /^Archivo/);
    await choose(page, 'palette', 'phases');
    await page.waitForFunction(() => window.__in('[data-a="phase"][data-k="evening"]'), null, { timeout: 3000 });
    await press(page, '[data-a="phase"][data-k="evening"]');
    await page.waitForTimeout(700); await contentIn(page);
    o = await screenOf(page);
    const want = await page.evaluate(() => THEME_VALUES['grafit-evening']['--bg'].toLowerCase());
    assert.equal(o.phase, 'evening'); assert.equal(o.bg, want);
  } finally { await ctx.close(); }
});

// ---- 7 the preview at real size ----
test('on a wide screen the phone page of steps 1, 2 and 4 is drawn at scale 1 and a title in it is at least 14 px high', async () => {
  const { page, ctx } = await open('family', { w: 1440, h: 900 });
  try {
    for (let step = 1; step <= 4; step++) {
      if (step > 1) { await press(page, '[data-a="next"]'); await stepIs(page, step); }
      if (step === 3) continue;   // the wall frame is a 3/4 sheet of a wall tablet on purpose
      await page.waitForTimeout(500); await contentIn(page);
      const r = await page.evaluate(() => {
        const f = window.__in('.sd-st .pvf'), sc = new DOMMatrix(getComputedStyle(f).transform).a;
        const names = Object.values(window.__d._model().full.rooms).map(x => x.name);
        let h = 0;
        const walk = root => { for (const e of root.querySelectorAll('*')) { if ([...e.childNodes].some(n => n.nodeType === 3 && n.nodeValue.trim()) && names.includes(e.textContent.trim())) h = Math.max(h, e.getBoundingClientRect().height); if (e.shadowRoot) walk(e.shadowRoot); } };
        walk(f);
        return { scale: sc, h };
      });
      assert.equal(r.scale, 1, `step ${step} scale`);
      assert.ok(r.h >= 14, `step ${step}: a room title ${r.h}px high`);
    }
  } finally { await ctx.close(); }
});

// ---- 8 honest swatches ----
test('the four palette swatches differ in resolved colours, the HA one shows the page theme, the two fonts render in two families', async () => {
  const sw = page => page.evaluate(() => {
    const out = {};
    for (const v of ['auto', 'grafit', 'ha', 'phases']) {
      const el = window.__in(`.ch[data-g="palette"][data-v="${v}"] .sd-sw`);
      out[v] = { sig: [el, ...el.querySelectorAll('*')].map(e => getComputedStyle(e).backgroundColor + getComputedStyle(e).color).join('|'), html: el.outerHTML, bar: (el.querySelector('.bar') ? getComputedStyle(el.querySelector('.bar')).backgroundColor : '') };
    }
    const fam = [...window.__in('.sd-c').querySelectorAll('.sd-fs')].map(e => getComputedStyle(e).fontFamily);
    return { out, fam };
  });
  const { page, ctx } = await open('family', { w: 1280, h: 800 });
  try {
    await page.evaluate(vars => { document.documentElement.style.cssText = vars; }, PURPLE);
    for (let i = 0; i < 3; i++) { await press(page, '[data-a="next"]'); await stepIs(page, i + 2); }
    let r = await sw(page);
    const sigs = Object.values(r.out).map(x => x.sig);
    assert.equal(new Set(sigs).size, 4, 'four different swatches');
    assert.ok(Object.values(r.out).every(x => !/var\(/.test(x.html)), 'no unresolved var() in a swatch');
    assert.equal(r.out.ha.bar, 'rgb(123, 31, 162)');
    assert.equal(new Set(r.fam).size, 2, 'two font families');
    await page.evaluate(() => { document.documentElement.style.cssText = ''; });
    await choose(page, 'palette', 'grafit');   // a redraw reads the page again
    r = await sw(page);
    assert.equal(r.out.ha.bar, 'rgb(42, 91, 215)');
  } finally { await ctx.close(); }
});

// ---- 9 the start page counts ----
for (const [w, h] of [[320, 568], [390, 844], [1440, 900]]) {
  test(`start page ${w} x ${h}: the counts are a definition list of single cells, no dot chain`, async () => {
    const { page, ctx } = await boot({ w, h, start: true });
    try {
      const r = await page.evaluate(() => {
        const c = window.__in('.sd-c'), dl = c.querySelector('dl.sd-dl'), texts = [];
        const tw = document.createTreeWalker(window.__d.shadowRoot, NodeFilter.SHOW_TEXT);
        for (let n = tw.nextNode(); n; n = tw.nextNode()) if (n.textContent.trim()) texts.push(n.textContent.trim());
        return { dl: !!dl, cells: dl ? [...dl.children].map(x => [x.children.length, x.querySelector('dt') && x.querySelector('dd') ? 1 : 0]) : [], dot: texts.filter(x => x.startsWith('·')), chain: /\d\s*·\s*\d/.test(c.textContent) };
      });
      assert.equal(r.dl, true);
      assert.ok(r.cells.length >= 4 && r.cells.every(x => x[0] === 2 && x[1] === 1), 'every cell is one dt and one dd');
      assert.deepEqual([r.dot, r.chain], [[], false]);
    } finally { await ctx.close(); }
  });
}

// ---- 10 rooms by floor ----
test('rooms by floor: "n von m" and an Alle switch per floor, a floor off hides its rooms, mixed is announced, the last room stays', async () => {
  const { page, ctx } = await open('family', { w: 1440, h: 900 });
  try {
    const floors = () => page.evaluate(() => [...window.__in('.sd-c').querySelectorAll('.fr')].map(f => ({ n: f.querySelector('.fn').textContent, of: f.querySelector('.fo').textContent, on: f.querySelector('[data-a="floor"]').getAttribute('aria-checked') })));
    let f = await floors();
    assert.ok(f.length >= 2, 'the family house has floors');
    assert.ok(f.every(x => /^\d+ von \d+$/.test(x.of) && x.on === 'true'));
    const heights = await page.evaluate(() => [...window.__in('.sd-c').querySelectorAll('.li')].map(l => l.getBoundingClientRect().height));
    assert.ok(heights.every(x => x <= 48.5), `row heights ${heights}`);
    await flip(page, '[data-a="floor"][data-k="0"]', false);
    f = await floors();
    assert.match(f[0].of, /^0 von \d+$/);
    const hidden = await page.evaluate(() => window.__d._draft.areas.hide.length);
    assert.equal(hidden, Number(f[0].of.split(' ').pop()));
    await flip(page, '[data-a="floor"][data-k="0"]', true);
    await flip(page, '[data-a="room"]', false);
    f = await floors();
    assert.equal(f[0].on, 'mixed');
    await flip(page, '[data-a="room"]', true);
    for (let i = 0; i < f.length; i++) await flip(page, `[data-a="floor"][data-k="${i}"]`, false);
    const rest = await page.evaluate(() => [window.__in('.sd-c').querySelectorAll('[data-a="room"][aria-checked="true"]').length, window.__in('.sd-c').textContent.includes('Ein Raum muss bleiben.')]);
    assert.deepEqual(rest, [1, true]);
  } finally { await ctx.close(); }
});

// ---- 11 leaving for the areas page ----
test('"In Home Assistant zuweisen" opens a new tab in a browser and leaves the dialog and the page alone; a registry change updates the counts', async () => {
  const { page, ctx } = await boot({ house: 'noareas', w: 1280, h: 800, start: true });
  try {
    await page.waitForFunction(() => window.__in('[data-a="assign"]'), null, { timeout: 8000 });
    const a = await page.evaluate(() => { const el = window.__in('[data-a="assign"]'); return [el.localName, el.getAttribute('target'), el.getAttribute('href')]; });
    assert.deepEqual(a, ['a', '_blank', '/config/areas/dashboard']);
    const [pop] = await Promise.all([ctx.waitForEvent('page', { timeout: 5000 }), page.evaluate(() => window.__in('[data-a="assign"]').click())]);
    await pop.close();
    assert.equal(await page.evaluate(() => [location.pathname, window.__d.hidden, window.__events.length].join()), '/grafit-dash/home,false,0');
  } finally { await ctx.close(); }
});

test('a registry change pushed through hass updates the counts of the start page', async () => {
  const { page, ctx } = await boot({ w: 1280, h: 800, start: true });
  try {
    await contentIn(page, 8000);
    const rooms = () => page.evaluate(() => Number([...window.__in('.sd-dl').children].find(x => x.dataset.key === 'rooms').querySelector('dd').textContent));
    const before = await rooms();
    await page.evaluate(() => {
      const h = window.__hass, ids = Object.keys(h.areas), drop = ids[0];
      const devices = Object.fromEntries(Object.entries(h.devices || {}).map(([k, v]) => [k, v.area_id === drop ? { ...v, area_id: null } : v]));
      const entities = Object.fromEntries(Object.entries(h.entities || {}).map(([k, v]) => [k, v.area_id === drop ? { ...v, area_id: null } : v]));
      const areas = { ...h.areas }; delete areas[drop];
      window.__d.hass = { ...h, areas, devices, entities };
    });
    await page.waitForFunction(b => Number([...window.__in('.sd-dl').children].find(x => x.dataset.key === 'rooms').querySelector('dd').textContent) !== b, before, { timeout: 5000 });
    assert.equal(await rooms(), before - 1);
  } finally { await ctx.close(); }
});

test('app mode: leaving for the areas page really goes, stays there after the manager\'s back, and the Home card asks again with "Weiter, wo du warst"', async () => {
  const { page, ctx } = await boot({ house: 'noareas', mode: 'card', card: ASKING, w: 1280, h: 800 });
  try {
    await page.waitForFunction(() => window.__shows.length === 1 && window.__d && window.__d.shadowRoot && window.__in('.sd-c') && window.__in('.sd-c').children.length, null, { timeout: 15000 });
    await press(page, '[data-a="next"]'); await stepIs(page, 1);
    await page.evaluate(() => { window.externalApp = {}; window.__in('[data-a="assign"]').click(); });
    await page.waitForFunction(() => location.pathname === '/config/areas/dashboard', null, { timeout: 5000 });
    await page.waitForTimeout(600);
    const r = await page.evaluate(() => [location.pathname, sessionStorage.getItem('grafit-setup-resume:grafit-dash')]);
    assert.equal(r[0], '/config/areas/dashboard');
    assert.equal(JSON.parse(r[1]).step, 1);
    // back on the dashboard the Home card asks again
    await page.evaluate(conf => { history.pushState(null, '', '/grafit-dash/home'); window.__mount(conf); }, ASKING);
    await page.waitForFunction(() => window.__shows.length === 2 && !window.__d.hidden && window.__in('.sd-f [data-a="resume"]'), null, { timeout: 8000 });
    assert.equal(await text(page, '.sd-f .bf'), 'Weiter, wo du warst');
    await press(page, '[data-a="resume"]'); await stepIs(page, 1);
  } finally { await ctx.close(); }
});

// ---- 13 focus and keys ----
test('the title takes the focus on every screen', async () => {
  const { page, ctx } = await boot({ w: 1280, h: 800, start: true });
  try {
    for (let n = 0; n <= 5; n++) {
      if (n > 0) { await press(page, n === 5 ? '[data-a="finish"]' : '[data-a="next"]'); await stepIs(page, n); }
      await page.waitForTimeout(100);
      assert.equal(await page.evaluate(() => window.__d.shadowRoot.activeElement && window.__d.shadowRoot.activeElement.className), 'sd-t', `screen ${n}`);
    }
  } finally { await ctx.close(); }
});

test('on a phone Esc in the preview layer closes the layer only; the second Esc leaves the wizard', async () => {
  const { page, ctx } = await open('family', { w: 390, h: 844 });
  try {
    await press(page, '[data-a="pv-open"]');
    await page.waitForFunction(() => window.__in('.sd').dataset.layer === '1', null, { timeout: 3000 });
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !window.__in('.sd').dataset.layer, null, { timeout: 3000 });
    assert.equal(await page.evaluate(() => [window.__d.hidden, window.__events.filter(e => e[0] === 'closed').length]).then(x => x.join()), 'false,0');
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => window.__events.some(e => e[0] === 'closed'), null, { timeout: 3000 });
  } finally { await ctx.close(); }
});
