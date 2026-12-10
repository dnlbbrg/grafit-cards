// The room header as the way into the room (issue #5): roomOpenKind, the link or button the header renders, and what it must not do.
// Run: node --test tests/roomnav.test.mjs
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const root = new URL('..', import.meta.url).pathname;
const hasJsdom = existsSync(`${root}node_modules/jsdom`);
const { JSDOM } = hasJsdom ? require(require.resolve('jsdom', { paths: [root] })) : {};
const dir = new URL('../card/src/', import.meta.url);
const names = readdirSync(dir).filter(f => f.endsWith('.js') && !/^(99|92|90)-/.test(f)).sort().map(f => f.slice(0, -3));
const SRC = names.map(f => readFileSync(new URL(`${f}.js`, dir), 'utf8')).join('\n');
const PRELUDE = `
const CSS_TEXT = ''; function injectFont() {}
customElements.define('grafit-room', GrafitRoom);
globalThis.X = { roomViewPath, roomOpenKind, HouseWorld, Sheet, Arrange, STRINGS };
`;
const NOW = new Date('2026-11-24T10:00:00Z');
const windows = [];
after(() => windows.forEach(w => w.close()));
const frame = w => new Promise(r => w.requestAnimationFrame(() => setTimeout(r, 0)));

function boot(url = 'http://x.test/grafit/rooms') {
  const w = new JSDOM('<!doctype html><body></body>', { url, runScripts: 'outside-only', pretendToBeVisual: true }).window;
  windows.push(w);
  w.Element.prototype.animate = () => ({});
  w.eval(SRC + PRELUDE);
  return w;
}

// mounts one room card of the family household; `pick` is 'small' (fewest keys, at least 1), 'full' (most keys) or an area id
async function mount(w, pick, extra, { width = 400, lang = 'en', preview = false, house = 'family' } = {}) {
  const world = new w.X.HouseWorld(house, { now: NOW });
  const hass = { ...world.api, locale: { language: lang }, themes: { darkMode: false }, callService: async () => {}, callWS: async () => null, connection: {} };
  const probe = w.document.createElement('grafit-room');
  probe.setConfig({ area: 'x' });
  probe.hass = hass;
  const plan = probe.plan, ids = plan.roomOrder.filter(i => i !== '_unassigned' && plan.rooms[i].keys.length > 0);
  const by = ids.slice().sort((a, b) => plan.rooms[a].keys.length - plan.rooms[b].keys.length);
  const id = pick === 'small' ? by[0] : pick === 'full' ? by[by.length - 1] : pick;
  const el = w.document.createElement('grafit-room');
  el.setConfig({ area: id, ...extra });
  if (preview) el.preview = true;
  el.hass = hass;
  w.document.body.appendChild(el);
  await frame(w);
  el._lay({ w: width, h: null });
  el.invalidate();
  await frame(w);
  const q = s => el.shadowRoot.querySelector(s);
  return { el, id, q, name: plan.rooms[id].name, rootEl: el.shadowRoot };
}
const plain = s => s.replace(/­/g, '');

const plan = { tier: 'small', synthetic: false }, room = { area_id: 'kitchen', name: 'Kitchen' };

test('roomOpenKind: view, sheet or nowhere', { skip: !hasJsdom }, () => {
  const { roomOpenKind: k } = boot().X;
  for (const o of ['rooms', 'home', 'media', 'lights']) assert.equal(k(plan, room, o, undefined, 0), 'view', o);
  for (const rest of [0, 5]) {
    assert.equal(k(plan, room, 'room-kitchen', undefined, rest), null);
    assert.equal(k(plan, room, null, undefined, rest), null);
    assert.equal(k(plan, room, '', undefined, rest), null);
  }
  assert.equal(k(plan, room, 'section', undefined, 0), null);
  assert.equal(k(plan, room, 'section', undefined, 3), 'sheet');
  assert.equal(k(plan, room, 'rooms', 'sheet', 0), null);
  assert.equal(k(plan, room, 'rooms', 'sheet', 2), 'sheet');
  for (const p of [{ ...plan, tier: 'tiny' }, { ...plan, synthetic: true }]) {
    assert.equal(k(p, room, 'rooms', undefined, 0), null);
    assert.equal(k(p, room, 'rooms', undefined, 2), 'sheet');
  }
  assert.equal(k(plan, { area_id: '_unassigned' }, 'rooms', undefined, 5), null);
  assert.equal(k(plan, null, 'rooms', undefined, 5), null);
});

test('roomViewPath: the section strategy has no room views', { skip: !hasJsdom }, () => {
  const { roomViewPath: p } = boot().X;
  assert.equal(p(plan, room, 'section', '/lovelace/0'), null);
  assert.equal(p(plan, room, 'rooms', '/d/rooms'), '/d/room-kitchen');
});

test('a small room has a link to its view and no "+N"', { skip: !hasJsdom }, async () => {
  for (const [lang, label] of [['en', n => `Open ${n}`], ['de', n => `${n} öffnen`]]) {
    const w = boot();
    const { id, q, name } = await mount(w, 'small', { _grafit_origin: 'rooms' }, { lang });
    const a = q('.rm-head > a.rm-open');
    assert.ok(a, 'link in the head');
    assert.equal(a.getAttribute('href'), `/grafit/room-${id}`);
    assert.equal(a.dataset.a, 'room-more');
    assert.equal(a.dataset.p, id);
    assert.equal(a.getAttribute('aria-label'), label(name));
    assert.equal(plain(q('.rm-open .rm-title').textContent), name);
    const chev = q('.rm-title .rm-chev');
    assert.ok(chev && chev.childNodes.length === 0, 'empty chevron span');
    if (q('.rm-read')) assert.ok(q('.rm-open .rm-read'));
    assert.equal(w.document.body.firstChild.shadowRoot.querySelectorAll('.rm-more').length, 0);
  }
});

test('a tap on the name navigates like HA and opens no sheet', { skip: !hasJsdom }, async () => {
  const w = boot();
  const { id, q } = await mount(w, 'small', { _grafit_origin: 'rooms' });
  const seen = [];
  w.addEventListener('location-changed', e => seen.push(e.detail));
  q('.rm-open .rm-title').click();
  assert.equal(w.location.pathname, `/grafit/room-${id}`);
  assert.equal(JSON.stringify(seen), '[{"replace":false}]');
  assert.equal(w.X.Sheet.isOpen(), false);
});

test('a modified or middle click is left to the browser', { skip: !hasJsdom }, async () => {
  const w = boot();
  const { q } = await mount(w, 'small', { _grafit_origin: 'rooms' });
  for (const init of [{ ctrlKey: true }, { button: 1 }]) {
    q('a.rm-open').dispatchEvent(new w.MouseEvent('click', { bubbles: true, composed: true, ...init }));
    assert.equal(w.location.pathname, '/grafit/rooms');
    assert.equal(w.X.Sheet.isOpen(), false);
  }
});

test('"+N" keeps working next to the header link', { skip: !hasJsdom }, async () => {
  const w = boot();
  const { q } = await mount(w, 'full', { _grafit_origin: 'rooms' }, { width: 300 });
  const a = q('a.rm-open'), more = q('.rm-more');
  assert.ok(a && more);
  more.click();
  assert.equal(w.location.pathname, a.getAttribute('href'));
});

test('no target where there is nowhere to go', { skip: !hasJsdom }, async () => {
  const cases = [
    ['a hand-built card, small room', 'small', {}, {}],
    ['a hand-built card, full room', 'full', {}, { width: 300 }],
    ['inside a room view', 'small', { _grafit_origin: 'room-x' }, {}],
    ['the micro form', 'small', { _grafit_origin: 'rooms' }, { width: 120 }],
    ['a dashboard without room views, nothing hidden', 'small', { _grafit_origin: 'rooms', more: 'sheet' }, {}],
    ['the loose devices (longnames has them)', '_unassigned', { _grafit_origin: 'rooms' }, { house: 'longnames' }],
  ];
  for (const [name, pick, extra, opts] of cases) {
    const w = boot();
    const { q } = await mount(w, pick, extra, opts);
    assert.equal(q('.rm-open'), null, name);
    assert.equal(q('.rm-chev'), null, name);
    assert.ok(q('.rm-head > h3.rm-title'), name);
  }
});

test('arranging removes the target and it returns afterwards', { skip: !hasJsdom }, async () => {
  const w = boot();
  const { id, q } = await mount(w, 'small', { _grafit_origin: 'rooms' });
  assert.ok(q('a.rm-open'));
  const A = w.X.Arrange, set = on => { A.on = on; A.seg = null; A.subs.forEach(f => f()); };
  set(true);
  await frame(w);
  assert.equal(q('.rm-open'), null);
  assert.ok(q('.rm-head > h3.rm-title'));
  q('.rm-title').click();
  assert.equal(w.location.pathname, '/grafit/rooms');
  set(false);
  await frame(w);
  assert.equal(q('a.rm-open').getAttribute('href'), `/grafit/room-${id}`);
});

test('without room views the header is a button to the sheet', { skip: !hasJsdom }, async () => {
  for (const [extra, url] of [[{ _grafit_origin: 'rooms', more: 'sheet' }, 'http://x.test/grafit/rooms'], [{ _grafit_origin: 'section' }, 'http://x.test/lovelace/0']]) {
    const w = boot(url);
    const { el, q, name } = await mount(w, 'full', extra, { width: 300 });
    const b = q('.rm-open');
    assert.equal(b.tagName, 'DIV');
    assert.equal(b.getAttribute('role'), 'button');
    assert.equal(b.getAttribute('tabindex'), '0');
    assert.equal(b.hasAttribute('href'), false);
    assert.equal(b.getAttribute('aria-label'), `${name}: show all`);
    const path = w.location.pathname;
    b.click();
    assert.equal(w.X.Sheet.isOpen(), true);
    assert.equal(plain(w.document.querySelector('#sheet-title, .sheet h2') ? w.document.querySelector('#sheet-title, .sheet h2').textContent : q('.sheet h2') ? q('.sheet h2').textContent : '').trim(), name);
    el.closeSheet();
    q('.rm-open').dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, composed: true }));
    assert.equal(w.X.Sheet.isOpen(), true, 'Enter opens the sheet');
    el.closeSheet();
    q('.rm-more').click();
    assert.equal(w.X.Sheet.isOpen(), true, '"+N" opens the sheet');
    assert.equal(w.location.pathname, path);
    el.closeSheet();
  }
});

test('previews: the HA editor stays plain, the strategy preview keeps the look', { skip: !hasJsdom }, async () => {
  let w = boot();
  let m = await mount(w, 'small', { _grafit_origin: 'rooms' }, { preview: true });
  assert.equal(m.q('a.rm-open').getAttribute('href'), `/grafit/room-${m.id}`);
  m.q('.rm-title').click();
  assert.equal(w.location.pathname, '/grafit/rooms');
  assert.equal(w.X.Sheet.isOpen(), true);
  m.el.closeSheet();
  w = boot();
  m = await mount(w, 'small', { _grafit_origin: 'rooms', _grafit_preview: 1 });
  assert.equal(m.q('a.rm-open').hasAttribute('href'), false);
  assert.ok(m.q('.rm-chev'));
  w = boot();
  m = await mount(w, 'small', {}, { preview: true });
  assert.equal(m.q('.rm-open'), null);
});

test('a press on the header arms no key hold', { skip: !hasJsdom }, async () => {
  const w = boot();
  const { el, q } = await mount(w, 'small', { _grafit_origin: 'rooms' });
  q('.rm-open .rm-title').dispatchEvent(new w.MouseEvent('pointerdown', { bubbles: true, composed: true, button: 0 }));
  assert.ok(!el._holdOff);
  assert.notEqual(el._swallow, true);
});

test('the aria strings exist in both languages without dashes', { skip: !hasJsdom }, () => {
  const { STRINGS } = boot().X;
  for (const lang of ['de', 'en']) for (const k of ['roomnav.open_aria', 'roomnav.sheet_aria']) {
    assert.ok(STRINGS[lang][k], `${lang} ${k}`);
    assert.ok(!/[—–]/.test(STRINGS[lang][k]));
  }
  assert.ok(STRINGS.de['roomnav.open_aria'].includes('ö'));
});

test('room.css: the target reaches into the padding and the chevron takes no width', () => {
  const css = readFileSync(`${root}card/room.css`, 'utf8');
  const rule = sel => { const i = css.indexOf(sel + '{'); assert.ok(i >= 0, sel); return css.slice(i, css.indexOf('}', i)); };
  const open = rule('.room .rm-open');
  for (const s of ['margin-block-start:calc(-1 * var(--rm-pad))', 'padding-block-start:var(--rm-pad)', 'min-block-size:calc(32px + var(--rm-pad))']) assert.ok(open.includes(s), s);
  assert.ok(rule('.room .rm-chev').includes('inline-size:0'));
  assert.ok(rule('.room .rm-chev::before').includes('position:absolute'));
  assert.ok(rule('.room .rm-open:focus-visible').includes('outline:2px solid'));
  assert.ok(!css.includes('999px'));
});
