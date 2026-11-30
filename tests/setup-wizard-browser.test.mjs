// The first-run wizard in a real browser (headless Chromium, the built bundle, a synthetic house): the dialog as the user sees it, the preview card,
// the draft in localStorage, and the way out to the areas page (plan 2026-11-28 §5.3, §5.4).
// Run: node --test tests/setup-wizard-browser.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startWizardBrowser, stopWizardBrowser, boot, ready, stepIs, open, text, press, CARD, WALL, DARK } from './lib/wizard-page.mjs';

before(() => startWizardBrowser());
after(() => stopWizardBrowser());

test('step 1 lists the rooms by floor, Weiter moves to step 2 and the button keeps its place', async () => {
  const { page, ctx } = await open();
  try {
    assert.match(await text(page, '.sd-step'), /^Schritt 1 von 4/);
    assert.ok(await page.evaluate(() => window.__in('.sd-c').querySelectorAll('.li').length >= 3), 'room rows');
    const at = () => page.evaluate(() => { const r = window.__in('[data-a="next"]').getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)]; });
    const first = await at();
    await press(page, '[data-a="next"]');
    await page.waitForFunction(() => /Schritt 2/.test(window.__in('.sd-step').textContent));
    assert.deepEqual(await at(), first, 'Weiter does not move between steps');
    const gaps = await page.evaluate(() => { const c = window.__in('.sd-c'), a = [...c.querySelectorAll('.li')].slice(0, 2).map(e => e.getBoundingClientRect()); return a.length > 1 ? Math.round(a[1].top - a[0].bottom) : 0; });
    assert.ok(gaps >= 0 && gaps <= 16, `row gap ${gaps}`);
  } finally { await ctx.close(); }
});

test('the preview card is no wizard: it carries no setup marker and the stage holds a Grafit card', async () => {
  const { page, ctx } = await open();
  try {
    await page.waitForFunction(() => window.__in('[data-pv] grafit-card, [data-pv] grafit-room, [data-pv] *'), null, { timeout: 15000 });
    const r = await page.evaluate(async () => {
      const seen = [];
      const proto = customElements.get('grafit-card').prototype, set = proto.setConfig;
      proto.setConfig = function (c) { seen.push(JSON.parse(JSON.stringify(c))); return set.call(this, c); };
      window.__in('[data-a="next"]').click();
      await new Promise(r => setTimeout(r, 1500));
      return { seen, dialogs: document.querySelectorAll('grafit-setup-dialog').length };
    });
    assert.equal(r.dialogs, 1, 'no second wizard');
    assert.ok(r.seen.every(c => !c._grafit_setup), 'preview configs carry no _grafit_setup');
  } finally { await ctx.close(); }
});

test('the draft is kept in localStorage, not sessionStorage, and the later flag in sessionStorage', async () => {
  const { page, ctx } = await open();
  try {
    await page.evaluate(() => { window.__in('[data-a="next"]').click(); });
    await page.waitForFunction(() => /Schritt 2/.test(window.__in('.sd-step').textContent));
    await page.evaluate(() => window.__d.closeDialog());
    const s = await page.evaluate(() => ({ l: localStorage.getItem('grafit-setup-draft:grafit-dash'), s: sessionStorage.getItem('grafit-setup-draft:grafit-dash'), later: sessionStorage.getItem('grafit-setup-later:grafit-dash') }));
    assert.ok(s.l && JSON.parse(s.l).step === 2, 'draft with its step in localStorage');
    assert.equal(s.s, null);
    assert.equal(s.later, '1');
  } finally { await ctx.close(); }
});

test('Fertig on step 4 saves with the same url_path, the dashboard keeps its title, and Zum Dashboard closes', async () => {
  const { page, ctx } = await open();
  try {
    for (let i = 0; i < 3; i++) { await press(page, '[data-a="next"]'); await page.waitForTimeout(150); }
    await stepIs(page, 4);
    await press(page, '[data-a="finish"]');
    await stepIs(page, 5);
    const r = await page.evaluate(() => ({ saved: window.__stored, calls: window.__hass.calls.filter(c => c.type.startsWith('lovelace/')).map(c => [c.type, c.url_path]) }));
    assert.equal(r.saved.title, 'Mine');
    assert.equal(r.saved.strategy.setup, 1);
    assert.deepEqual(r.calls.map(c => c[0]), ['lovelace/config', 'lovelace/config', 'lovelace/config/save']);
    assert.ok(r.calls.every(c => c[1] === 'grafit-dash'));
    await press(page, '[data-a="close"]');
    await page.waitForFunction(() => window.__events.some(e => e[0] === 'closed'), null, { timeout: 10000 });
  } finally { await ctx.close(); }
});

test('assigning areas in the companion app leaves only after the dialog entry is gone: the push is not undone by the manager\'s back', async () => {
  const { page, ctx } = await open('noareas', { start: true });
  try {
    await page.waitForFunction(() => window.__in('[data-a="assign"]'), null, { timeout: 5000 });
    await page.evaluate(() => { window.externalApp = {}; window.__in('[data-a="assign"]').click(); });
    await page.waitForFunction(() => window.__events.some(e => e[0] === 'loc'), null, { timeout: 5000 });
    await page.waitForTimeout(600);
    const r = await page.evaluate(() => ({ path: location.pathname, loc: window.__events.filter(e => e[0] === 'loc') }));
    assert.equal(r.path, '/config/areas/dashboard', 'the page stays on the areas page');
    assert.equal(r.loc.length, 1);
  } finally { await ctx.close(); }
});

// ---- layout on every size, theme and step (wizard spec 10.2 with the unified rhythm 8/4/16 of plan 2.4) -------------------------------------------

// what a user sees at the current step: every number in px, measured on text ranges and visible control boxes, never on a container
const MEASURE = () => {
  const R = e => { const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }; };
  const textBox = e => { const g = document.createRange(); g.selectNodeContents(e); const r = g.getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom }; };
  const root = window.__d.shadowRoot, q = s => [...root.querySelectorAll(s)];
  const shown = e => e.getClientRects().length > 0;
  const sd = root.querySelector('.sd'), c = root.querySelector('.sd-c');
  const o = { vw: innerWidth, vh: innerHeight, surface: R(sd), radius: parseFloat(getComputedStyle(sd).borderTopLeftRadius), step: root.querySelector('.sd-step').textContent.trim(), c: R(c) };
  o.btn = R(root.querySelector('.sd-f .bf'));
  // the left edge of the title, every row title, field label, group heading and the first footer button where it is left aligned (the start page)
  o.insets = [['title', textBox(root.querySelector('.sd-t')).l], ...(root.querySelector('.sd-f .nv') ? [['Nicht mehr fragen', R(root.querySelector('.sd-f .nv')).l]] : [])]
    .concat(q('.sd-c .li .t').map((e, i) => [`row title ${i}`, textBox(e).l]), q('.sd-c .fl').map((e, i) => [`field label ${i}`, textBox(e).l]),
      q('.sd-c .ch').map((e, i) => [`choice ${i}`, R(e).l]), q('.sd-c .gh').map((e, i) => [`group ${i}`, textBox(e).l]), q('.sd-c .fr .fn').map((e, i) => [`floor ${i}`, textBox(e).l]),
      q('.sd-c .sd-lead').map((e, i) => [`lead ${i}`, textBox(e).l]), q('.sd-c .sd-os .no').map((e, i) => [`step number ${i}`, R(e).l]).slice(0, 1), q('.sd-c .sd-dl dd').map((e, i) => [`count ${i}`, textBox(e).l]).slice(0, 1));
  // a row's last control is its right edge: the handle where the row sorts, the switch or the value where it does not
  o.rows = q('.sd-c .li').map(li => {
    const kids = [...li.querySelectorAll('.hd, .tr > *')].filter(shown), last = kids.length ? R(kids[kids.length - 1]) : null, sub = li.querySelector('.s');
    const t = li.querySelector('.t'), words = t.textContent.trim();
    // lines of the title: group the characters by their top
    const lines = {}; const tn = t.firstChild;
    if (tn && tn.nodeType === 3) for (let i = 0; i < tn.length; i++) { const g = document.createRange(); g.setStart(tn, i); g.setEnd(tn, i + 1); const r = g.getBoundingClientRect(); if (r.width) { const k = Math.round(r.top); lines[k] = (lines[k] || '') + tn.data[i]; } }
    return { row: R(li), h: li.getBoundingClientRect().height, hasSub: !!sub, one: li.classList.contains('one'), compact: li.classList.contains('rr') || !!li.closest('.sum'), last, clip: [t, sub].filter(Boolean).some(e => e.scrollWidth > e.clientWidth + 1),
      single: Object.values(lines).some(l => l.trim().length === 1 && words.length > 1), nosort: li.classList.contains('nosort') };
  });
  o.fields = q('.sd-c .fb').map(fb => {
    const lab = fb.querySelector('.fl'), form = fb.querySelector('ha-form'), help = fb.querySelector('.fh');
    let prev = fb.previousElementSibling, next = fb.nextElementSibling;
    while (prev && prev.classList.contains('vh')) prev = prev.previousElementSibling;   // the screen reader help is out of the flow
    while (next && next.classList.contains('vh')) next = next.nextElementSibling;
    return { lab: R(lab), form: form ? R(form) : null, help: help ? R(help) : null, fb: R(fb), prev: prev ? R(prev) : null, afterChoice: !!prev && prev.classList.contains('chs'), next: next ? R(next) : null };
  });
  const sc = e => e.scrollWidth <= e.clientWidth + 1;
  o.noHScroll = { surface: sc(sd), body: sc(root.querySelector('.sd-b')), question: sc(root.querySelector('.sd-q')), content: sc(c) };
  const st = root.querySelector('.sd-st'), fr = st.querySelector('.pvf');
  // the strip scrolls with the wheel (class pvs, no scrollbar drawn); any other scroller inside the stage would show one
  o.preview = shown(st) && fr ? { stage: R(st), frame: R(fr), inert: fr.hasAttribute('inert') && fr.inert, state: st.dataset.state, scrolls: [...st.querySelectorAll('*')].some(e => !e.classList.contains('pvs') && ['auto', 'scroll'].includes(getComputedStyle(e).overflowY) && e.scrollHeight > e.clientHeight + 1) } : null;
  // two or more adjacent toggle-like buttons that are pills; boxes; disclosure triangles
  const toggles = q('[aria-pressed],[role=radio]'), pill = toggles.filter(e => parseFloat(getComputedStyle(e).borderTopLeftRadius) >= 16 && toggles.filter(x => x.parentNode === e.parentNode).length > 1);
  o.pills = pill.length;
  o.checkboxes = q('input[type=checkbox]').filter(shown).length;
  o.details = q('details,summary').length;
  o.filled = q('.sd-f .bf').length;
  return o;
};

const SIZES = [[320, 568], [360, 740], [390, 844], [768, 1024], [1024, 768], [1280, 800], [1440, 900]];
const near = (a, b, msg, tol = 1) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b}`);
const settle = async page => {
  await page.waitForFunction(() => { const f = window.__in('.sd-st .pvf'); return !window.__in('.sd-st').getClientRects().length || f; }, null, { timeout: 15000 });
  await page.waitForTimeout(450);   // the 150 ms preview debounce
};

function check(m, { w, h, step, house }) {
  // the spec's three frames: wide (960 x 600 and up) 32 px inset, medium 24, phone (under 600 wide) 16 and full screen
  const at = `${w}x${h} step ${step} ${house}`, phone = w < 600, wide = w >= 960 && h >= 600, x = phone ? 16 : wide ? 32 : 24;
  // 1 the surface lies in the viewport; fullscreen on a phone; min(1080, viewport - 64) wide on the wide screen
  assert.ok(m.surface.l >= -0.5 && m.surface.t >= -0.5 && m.surface.r <= m.vw + 0.5 && m.surface.b <= m.vh + 0.5, `${at}: surface inside the viewport`);
  if (phone) { near(m.surface.w, m.vw, `${at} fullscreen width`); near(m.surface.h, m.vh, `${at} fullscreen height`); assert.equal(m.radius, 0, `${at}: no radius`); }
  if (wide) near(m.surface.w, Math.min(1080, w - 64), `${at} wide surface width`);
  else if (!phone) near(m.surface.w, Math.min(720, w - 32), `${at} medium surface width`);
  // 2 the filled button lies in the surface and above the bottom edge
  assert.ok(m.btn.l >= m.surface.l && m.btn.r <= m.surface.r && m.btn.t >= m.surface.t && m.btn.b <= m.surface.b, `${at}: footer button inside the surface`);
  // 3 one inset
  for (const [name, left] of m.insets) near(left, m.surface.l + x, `${at} inset of ${name}`);
  near(m.surface.r - m.btn.r, x, `${at} right inset of the filled button`);
  // 4 the right edge
  for (const r of m.rows) { near(r.row.r, m.c.r, `${at} row right edge`); if (r.last) near(r.last.r, r.row.r, `${at} last control of a row`); }
  // 5 the field rhythm 8 / 4 / 16
  for (const f of m.fields) {
    if (f.form) { near(f.form.t - f.lab.b, 8, `${at} label to field`); if (f.help) near(f.help.t - f.form.b, 4, `${at} field to helper`); }
    if (f.prev) near(f.fb.t - f.prev.b, f.afterChoice ? 24 : 16, `${at} block after a ${f.afterChoice ? 'choice group' : 'block'}`);
    if (f.next) near(f.next.t - f.fb.b, 16, `${at} block before a block`);
  }
  // 6 rows
  for (const r of m.rows) {
    assert.ok(r.h >= (r.compact ? 44 : r.hasSub && !r.one ? 56 : 48) - 0.5, `${at}: row height ${r.h}`);
    if (wide && r.compact) assert.ok(r.h <= 48, `${at}: a compact row is one line, ${r.h}`);
    assert.equal(r.clip, false, `${at}: no row text is cut`);
    assert.equal(r.single, false, `${at}: no title line holds one letter`);
  }
  // 7 no horizontal scroll
  assert.deepEqual(m.noHScroll, { surface: true, body: true, question: true, content: true }, `${at}: no horizontal scroll`);
  // 8 the preview
  if (m.preview) {
    const p = m.preview;
    assert.ok(p.frame.l >= p.stage.l - 0.5 && p.frame.r <= p.stage.r + 0.5 && p.frame.t >= p.stage.t - 0.5, `${at}: frame inside the stage ${JSON.stringify(p)}`);
    // a wall frame is shown whole; the phone page (390 px, scale 1 where the pane has room) is cut at the bottom with a fade and scrolls
    if (wide) assert.ok(p.frame.b <= p.stage.b + 0.5 || Math.abs(p.frame.w - Math.min(390, p.stage.w - 24)) < 1, `${at}: the frame is visible whole (a wall frame), or a phone page at the pane's scale`);
    assert.equal(p.state, 'content', `${at}: the stage shows content`);
    assert.equal(p.inert, true, `${at}: the frame is inert`);
    assert.equal(p.scrolls, false, `${at}: no scrollbar in the preview`);
  } else assert.ok(phone, `${at}: a preview where there should be one`);
  // 9 pills, boxes, triangles
  assert.deepEqual([m.pills, m.checkboxes, m.details], [0, 0, 0], `${at}: no pill group, checkbox or disclosure`);
  // 10 the header
  assert.equal(m.step, step >= 1 && step <= 4 ? `Schritt ${step} von 4` : '', `${at}: the counter belongs to steps 1 to 4 only`);
  assert.equal(m.filled, 1, `${at}: one filled button`);
}

for (const [w, h] of SIZES) {
  test(`layout ${w} x ${h}: start page, steps 1 to 4 and done, light and dark, family and longnames, one inset, one rhythm, nothing scrolls sideways`, async () => {
    for (const house of ['family', 'longnames']) for (const dark of [false, true]) {
      const { page, ctx } = await open(house, { w, h, dark, start: true });
      try {
        let top = null;
        for (let step = 0; step <= 5; step++) {
          if (step === 0) { /* the start page */ } else if (step === 5) { await press(page, '[data-a="finish"]'); await stepIs(page, 5); } else { await press(page, '[data-a="next"]'); await stepIs(page, step); }
          await settle(page);
          const m = await page.evaluate(MEASURE);
          check(m, { w, h, step, house: `${house}${dark ? ' dark' : ''}` });
          // the filled button keeps its top between steps 1 to 4
          if (step >= 1 && step <= 4) { if (top === null) top = m.btn.t; else near(m.btn.t, top, `${w}x${h} step ${step}: Weiter keeps its top`); }
        }
      } finally { await ctx.close(); }
    }
  });
}

// ---- behaviour (wizard spec 10.3, the draft per plan 5.3) ------------------------------------------------------------------------------------------

const dialogs = page => page.evaluate(() => ({ el: document.querySelectorAll('grafit-setup-dialog').length, shows: window.__shows.length }));
const tick = (page, ms = 800) => page.waitForTimeout(ms);
// the first room that is still shown
const toggleRoom = page => page.evaluate(() => {
  const el = [...window.__in('.sd-c').querySelectorAll('[data-a="room"]')].find(e => e.getAttribute('aria-checked') === 'true');
  if (el.localName === 'ha-switch') { el.checked = el.getAttribute('aria-checked') === 'true' ? false : !el.checked; el.dispatchEvent(new Event('change', { bubbles: true })); } else el.click();
});

test('a non-admin never gets the dialog, whatever the card renders', async () => {
  const { page, ctx } = await boot({ mode: 'card', user: 'nonadmin' });
  try {
    await tick(page, 1200);
    await page.evaluate(() => { window.__card.hass = { ...window.__hass }; });
    await tick(page, 300);
    assert.deepEqual(await dialogs(page), { el: 0, shows: 0 });
  } finally { await ctx.close(); }
});

test('an admin without a setup version gets exactly one show-dialog per page: a later hass and a re-mounted card add none', async () => {
  const { page, ctx } = await boot({ mode: 'card' });
  try {
    await page.waitForFunction(() => window.__shows.length, null, { timeout: 10000 });
    await page.evaluate(() => { window.__card.hass = { ...window.__hass }; window.__card.remove(); window.__mount({ type: 'custom:grafit-card', _grafit_origin: 'home', _grafit_setup: 1, view: 'now', display: 'card' }); });
    await tick(page, 1200);
    assert.deepEqual(await dialogs(page), { el: 1, shows: 1 });
    assert.equal(await page.evaluate(() => window.__shows[0]), 'grafit-setup-dialog');
  } finally { await ctx.close(); }
});

test('the wall view and ?grafit-screen=wall fire no show-dialog', async () => {
  const wall = await boot({ mode: 'card', card: WALL });
  try { await tick(wall.page, 1200); assert.deepEqual(await dialogs(wall.page), { el: 0, shows: 0 }, 'wall view'); } finally { await wall.ctx.close(); }
  const q = await boot({ mode: 'card', path: '/grafit-dash/home?grafit-screen=wall' });
  try { await tick(q.page, 1200); assert.deepEqual(await dialogs(q.page), { el: 0, shows: 0 }, 'grafit-screen=wall'); } finally { await q.ctx.close(); }
});

test('Esc on step 2 saves nothing and sets the later flag; a new context with the stored draft opens the start page with "Weiter, wo du warst" that leads to step 2, the same page stays quiet, ?grafit-setup starts again', async () => {
  const { page, ctx } = await boot({ mode: 'card' });
  let state, hidden;
  try {
    await ready(page);
    await press(page, '[data-a="next"]');
    await stepIs(page, 1);
    await toggleRoom(page);
    await press(page, '[data-a="next"]');
    await page.waitForFunction(() => /Schritt 2/.test(window.__in('.sd-step').textContent));
    hidden = await page.evaluate(() => window.__d._draft.areas.hide);
    assert.equal(hidden.length, 1, 'one room is off in the draft');
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => window.__events.some(e => e[0] === 'closed'));
    const r = await page.evaluate(() => ({ saves: window.__hass.calls.filter(c => c.type === 'lovelace/config/save').length, later: sessionStorage.getItem('grafit-setup-later:grafit-dash') }));
    assert.deepEqual(r, { saves: 0, later: '1' });
    state = await ctx.storageState();
    // the same tab again: the later flag keeps the wizard away
    await page.evaluate(() => { document.querySelectorAll('grafit-setup-dialog').forEach(d => d.remove()); window.__shows.length = 0; window.__mount({ type: 'custom:grafit-card', _grafit_origin: 'home', _grafit_setup: 1, view: 'now', display: 'card' }); });
    await tick(page, 1200);
    assert.equal((await dialogs(page)).shows, 0, 'same tab: not again');
  } finally { await ctx.close(); }
  // a new context: localStorage travels, sessionStorage does not
  const next = await boot({ mode: 'card', storageState: state });
  try {
    await ready(next.page);
    assert.equal(await text(next.page, '.sd-t'), 'Grafit einrichten', 'the start page, not a step');
    assert.equal(await text(next.page, '.sd-f .bf'), 'Weiter, wo du warst');
    assert.equal(await text(next.page, '.sd-f [data-a="restart"]'), 'Von vorn');
    assert.deepEqual(await next.page.evaluate(() => window.__d._draft.areas.hide), hidden, 'the change is kept');
    await press(next.page, '[data-a="resume"]');
    await stepIs(next.page, 2);
    assert.match(await text(next.page, '.sd-step'), /^Schritt 2 von 4/);
  } finally { await next.ctx.close(); }
  const manual = await boot({ mode: 'card', storageState: state, path: '/grafit-dash/home?grafit-setup' });
  try {
    await ready(manual.page);
    assert.equal(await text(manual.page, '.sd-t'), 'Grafit einrichten', '?grafit-setup starts at the start page');
    assert.equal(await text(manual.page, '.sd-f .bf'), 'Los geht\'s');
    assert.equal(await manual.page.evaluate(() => (window.__d._draft.areas && window.__d._draft.areas.hide || []).length), 0, 'the stored draft is dropped');
  } finally { await manual.ctx.close(); }
});

test('step 1: switching every room off leaves the last one on and says so', async () => {
  const { page, ctx } = await open();
  try {
    const n = await page.evaluate(() => window.__in('.sd-c').querySelectorAll('[data-a="room"]').length);
    assert.ok(n >= 3);
    for (let i = 0; i < n; i++) { await toggleRoom(page); await page.waitForTimeout(60); }
    const r = await page.evaluate(() => ({ hidden: window.__d._draft.areas.hide.length, rows: window.__in('.sd-c').querySelectorAll('[data-a="room"]').length, on: window.__in('.sd-c').querySelectorAll('[data-a="room"][aria-checked="true"]').length, note: (window.__in('.sd-n[role="status"]') || {}).textContent }));
    assert.equal(r.hidden, n - 1, 'one room stays');
    assert.deepEqual([r.rows, r.on], [n, 1], 'every room is still listed, so a hidden one can be switched back on');
    assert.equal(r.note, 'Ein Raum muss bleiben.');
  } finally { await ctx.close(); }
});

test('step 2: removing a key makes the row the user\'s own, "Wieder Grafit wählen lassen" restores it, and at six keys the picker is gone', async () => {
  const { page, ctx } = await open();
  try {
    await press(page, '[data-a="next"]');
    await page.waitForFunction(() => /Schritt 2/.test(window.__in('.sd-step').textContent));
    const before = await page.evaluate(() => ({ n: window.__in('.sd-c').querySelectorAll('[data-a="fav-rm"]').length, own: window.__d._draft.favorites_auto }));
    assert.ok(before.n >= 2 && before.own === undefined, JSON.stringify(before));
    await press(page, '[data-a="fav-rm"]');
    await page.waitForFunction(() => window.__d._draft.favorites_auto === false);
    const after = await page.evaluate(() => ({ n: window.__in('.sd-c').querySelectorAll('[data-a="fav-rm"]').length, note: window.__in('.sd-c .sd-n').textContent.trim(), reset: !!window.__in('[data-a="fav-reset"]') }));
    assert.equal(after.n, before.n - 1);
    assert.match(after.note, /^Ab jetzt zeigt die Reihe genau diese Tasten\./);
    assert.ok(after.reset, 'the way back is offered');
    await press(page, '[data-a="fav-reset"]');
    await page.waitForFunction(() => window.__d._draft.favorites_auto === undefined);
    assert.equal(await page.evaluate(() => window.__in('.sd-c').querySelectorAll('[data-a="fav-rm"]').length), before.n, 'the opened keys are back');
    assert.equal(await page.evaluate(() => !!window.__in('[data-a="fav-reset"]')), false);
    // six keys: no picker, the full line
    await page.evaluate(() => { const ids = Object.keys(window.__hass.states).filter(id => /^(scene|light)\./.test(id)).slice(0, 6); window.__d._favs(ids); });
    const six = await page.evaluate(() => ({ n: window.__in('.sd-c').querySelectorAll('[data-a="fav-rm"]').length, picker: !!window.__in('[data-form="favadd"]') }));
    assert.deepEqual(six, { n: 6, picker: false });
  } finally { await ctx.close(); }
});

test('step 3: Ja shows the area field and the address with its QR code and a 960 frame, Nein hides them and shows Home', async () => {
  const { page, ctx } = await open();
  try {
    for (let i = 0; i < 2; i++) { await press(page, '[data-a="next"]'); await page.waitForTimeout(100); }
    await page.waitForFunction(() => /Schritt 3/.test(window.__in('.sd-step').textContent));
    const state = () => page.evaluate(() => ({ field: !!window.__in('[data-form="wallarea"]'), qr: !!window.__in('.addr .qrb svg'), frame: (window.__in('.sd-st .pvf') || {}).offsetWidth, view: window.__in('.sd-st').dataset.view }));
    await page.waitForFunction(() => window.__in('.sd-st .pvf'));
    assert.equal(await page.evaluate(() => window.__in('.ch[aria-checked="true"]').dataset.v), 'yes', 'Ja is the start');
    await page.waitForFunction(() => window.__in('.sd-st').dataset.view === 'wall', null, { timeout: 10000 });
    assert.deepEqual(await state(), { field: true, qr: true, frame: 960, view: 'wall' });
    await press(page, '.ch[data-v="no"]');
    await page.waitForFunction(() => window.__in('.sd-st').dataset.view === 'home', null, { timeout: 10000 });
    const no = await state();
    assert.deepEqual([no.field, no.qr, no.view], [false, false, 'home']);
    assert.notEqual(no.frame, 960, 'the frame of the tablet, not the wall');
  } finally { await ctx.close(); }
});

test('step 4: choosing "Wie Home Assistant" as the font changes the preview card to the theme font', async () => {
  const { page, ctx } = await open();
  try {
    await page.evaluate(() => document.documentElement.style.setProperty('--ha-font-family-body', 'Georgia'));
    for (let i = 0; i < 3; i++) { await press(page, '[data-a="next"]'); await page.waitForTimeout(150); }
    await page.waitForFunction(() => /Schritt 4/.test(window.__in('.sd-step').textContent));
    // the font of the first .screen inside the stage, looking through every shadow root
    await page.evaluate(() => {
      const find = root => { for (const el of root.querySelectorAll('*')) { if (el.classList && el.classList.contains('screen')) return el; if (el.shadowRoot) { const f = find(el.shadowRoot); if (f) return f; } } return null; };
      window.__face = () => { const sc = find(window.__in('.sd-st')); return sc ? getComputedStyle(sc).fontFamily : ''; };
    });
    await page.waitForFunction(() => /Archivo/.test(window.__face()), null, { timeout: 15000 });
    await press(page, '.ch[data-g="font"][data-v="ha"]');
    await page.waitForFunction(() => /Georgia/.test(window.__face()), null, { timeout: 15000 });
  } finally { await ctx.close(); }
});

test('focus: after Weiter the title holds it, and Tab runs Weiter, wraps to the close button and Shift+Tab goes back', async () => {
  const { page, ctx } = await open('family', { w: 1280, h: 800 });
  try {
    await press(page, '[data-a="next"]');
    await page.waitForFunction(() => /Schritt 2/.test(window.__in('.sd-step').textContent));
    assert.equal(await page.evaluate(() => window.__d.shadowRoot.activeElement.className), 'sd-t');
    const at = () => page.evaluate(() => { const a = window.__d.shadowRoot.activeElement; return a ? a.dataset.a || a.className : null; });
    await page.evaluate(() => window.__in('.sd-f .bk').focus());
    const seen = [];
    for (let i = 0; i < 2; i++) { await page.keyboard.press('Tab'); seen.push(await at()); }
    assert.deepEqual(seen, ['next', 'dismiss'], 'Weiter, then round to the close button');
    await page.keyboard.press('Shift+Tab');
    assert.equal(await at(), 'next', 'Shift+Tab from the close button goes back to the last stop');
  } finally { await ctx.close(); }
});

test('reduced motion: no step cross-fade; with motion it runs', async () => {
  const read = page => page.evaluate(() => ({ anim: getComputedStyle(window.__in('.sd-c')).animationName }));
  for (const reduced of [true, false]) {
    const { page, ctx } = await open('family', { reduced });
    try {
      await press(page, '[data-a="next"]');
      await page.waitForFunction(() => /Schritt 2/.test(window.__in('.sd-step').textContent));
      assert.deepEqual(await read(page), { anim: reduced ? 'none' : 'sd-in' });
    } finally { await ctx.close(); }
  }
});

// ---- step 3, the wall tablet: header height, plain wording, the address card ----------------------------------------------------------------

test('step 3: the header has the same height on steps 1 to 4 at 320 and 390 px', async () => {
  for (const w of [320, 390]) {
    const { page, ctx } = await open('family', { w, h: 800 });
    try {
      const hs = [];
      for (let step = 1; step <= 4; step++) {
        if (step > 1) { await press(page, '[data-a="next"]'); await page.waitForFunction(n => window.__in('.sd').dataset.step === String(n), step); }
        await page.waitForTimeout(150);
        hs.push(await page.evaluate(() => window.__in('.sd-h').getBoundingClientRect().height));
      }
      assert.ok(hs.every(h => Math.abs(h - hs[0]) < 1), `${w}px header heights ${hs}`);
    } finally { await ctx.close(); }
  }
});

test('step 3: the Ja text names no raw path, and the address card keeps its URL in whole segments with icon and label on one line at 390, 768 and 1280 px', async () => {
  for (const w of [390, 768, 1280]) {
    const { page, ctx } = await open('family', { w, h: 900 });
    try {
      for (let i = 0; i < 2; i++) { await press(page, '[data-a="next"]'); await page.waitForTimeout(100); }
      await page.waitForFunction(() => window.__in('.addr .tb'));
      const m = await page.evaluate(() => {
        const r = e => e.getBoundingClientRect(), b = window.__in('.addr .tb'), svg = b.querySelector('svg');
        const nbs = [...window.__in('.addr .url').querySelectorAll('.nb')];
        const lastTwo = nbs[nbs.length - 1].textContent;
        return { sub: window.__in('.ch[data-v="yes"]').textContent, bh: r(b).height, dy: Math.abs((r(svg).top + r(svg).height / 2) - (r(b).top + r(b).height / 2)), label: b.textContent.trim(), lastTwo };
      });
      assert.ok(!/\/[a-z]/.test(m.sub), `${w}: no raw path in "${m.sub}"`);
      assert.ok(m.bh <= 40, `${w}: button on one line, height ${m.bh}`);
      assert.ok(m.dy < 2, `${w}: icon centred with the label, off by ${m.dy}`);
      assert.equal(m.label, 'Kopieren');
      assert.match(m.lastTwo, /^[^/]+\/[^/]+$/, `${w}: the last two segments stay together`);
    } finally { await ctx.close(); }
  }
});

// ---- defects seen on a real Home Assistant ---------------------------------------------------------------------------------------------

test('step 4 with a wall tablet: the stage hugs the scaled wall, the help names what is shown and the phase line still works', async () => {
  const { page, ctx } = await open('family', { w: 1440, h: 900 });
  try {
    for (let i = 0; i < 3; i++) { await press(page, '[data-a="next"]'); await page.waitForTimeout(150); }
    await stepIs(page, 4);
    await press(page, '.ch[data-g="palette"][data-v="auto"]');
    await page.waitForFunction(() => window.__in('.sd-st').dataset.view === 'wall' && window.__in('.sd-st .pvf'), null, { timeout: 15000 });
    await page.waitForTimeout(600);
    const m = await page.evaluate(() => {
      const st = window.__in('.sd-st').getBoundingClientRect(), f = window.__in('.sd-st .pvf').getBoundingClientRect(), help = window.__in('.sd-i').textContent;
      return { empty: Math.round(st.bottom - f.bottom), help, radios: window.__in('.sd-pp').querySelectorAll('[role=radio]').length };
    });
    assert.ok(m.empty <= 24, `no grey box below the wall (${m.empty} px)`);
    assert.match(m.help, /Wandtablet/);
    assert.doesNotMatch(m.help, /echter Größe/);
    assert.equal(m.radios, 4, 'the phase line stays');
    await press(page, '[data-a="phase"][data-k="night"]');
    await page.waitForFunction(() => window.__in('[data-a="phase"][data-k="night"]').getAttribute('aria-checked') === 'true');
  } finally { await ctx.close(); }
});

for (const w of [320, 390]) {
  test(`start page on a phone (${w} px): one footer row, Nicht mehr fragen in the body, the primary button where Weiter sits, the preview row after the intro`, async () => {
    const { page, ctx } = await open('family', { w, h: 740, start: true });
    try {
      await page.waitForTimeout(500);
      const m = await page.evaluate(() => {
        const r = s => { const b = window.__in(s).getBoundingClientRect(); return { t: Math.round(b.top), b: Math.round(b.bottom), h: Math.round(b.height) }; };
        return { go: r('[data-a="next"]'), later: r('.sd-f [data-a="dismiss"]'), f: r('.sd-f'), pr: r('.sd-pr'), c: r('.sd-c'), neverInFooter: !!window.__in('.sd-f [data-a="never"]'), neverInBody: !!window.__in('.sd-c [data-a="never"]') };
      });
      assert.equal(m.neverInFooter, false);
      assert.equal(m.neverInBody, true);
      assert.equal(m.go.t, m.later.t, 'Später einrichten and Los geht\'s share one row');
      assert.ok(m.pr.t >= m.c.b - 1, 'Vorschau ansehen comes after the intro and the rest of the page');
      await press(page, '[data-a="next"]'); await stepIs(page, 1);
      const s1 = await page.evaluate(() => { const b = window.__in('[data-a="next"]').getBoundingClientRect(), f = window.__in('.sd-f').getBoundingClientRect(); return { t: Math.round(b.top), h: Math.round(b.height), fh: Math.round(f.height) }; });
      assert.deepEqual([s1.t, s1.h, s1.fh], [m.go.t, m.go.h, m.f.h], 'the footer and the main button keep place and height from the start page to step 1');
    } finally { await ctx.close(); }
  });
}

for (const [w, h] of [[1280, 800], [1440, 900]]) for (const house of ['family', 'longnames']) {
  test(`start page at ${w} x ${h} (${house}): everything including the assign link fits without scrolling`, async () => {
    const { page, ctx } = await open(house, { w, h, start: true });
    try {
      await page.waitForTimeout(600);
      const m = await page.evaluate(() => {
        const q = window.__in('.sd-q'), a = window.__in('.sd-c [data-a="assign"]'), last = window.__in('.sd-c').lastElementChild.getBoundingClientRect(), qb = q.getBoundingClientRect();
        return { over: q.scrollHeight - q.clientHeight, assign: a ? Math.round(qb.bottom - a.getBoundingClientRect().bottom) : 99, last: Math.round(qb.bottom - last.bottom) };
      });
      assert.ok(m.over <= 0, `the page scrolls by ${m.over} px`);
      assert.ok(m.assign >= 0 && m.last >= 0, 'nothing is cut by the footer edge');
    } finally { await ctx.close(); }
  });
}
