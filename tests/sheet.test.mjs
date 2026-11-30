// Sheet (contracts 10.3): history entry, back, Escape, focus trap and return, swipe, update in place, more-info bridge.
// Real DOM through jsdom. Run: node --test tests/sheet.test.mjs
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const root = new URL('..', import.meta.url).pathname;
const hasJsdom = existsSync(`${root}node_modules/jsdom`);
const { JSDOM } = hasJsdom ? require(require.resolve('jsdom', { paths: [root] })) : {};
const dir = new URL('../card/src/', import.meta.url);
const read = f => readFileSync(new URL(`${f}.js`, dir), 'utf8');
const names = ['00-util', '03-i18n', ...readdirSync(dir).filter(f => /^04-strings-/.test(f)).sort().map(f => f.slice(0, -3)), '05-motion', '42-sheet'];

// stand-ins for the renderers of the key and the rail
const PRELUDE = `
const railHtml = m => '<div class="rail" role="slider" tabindex="0" data-id="' + m.id + '"></div>';
const dialHtml = m => '<div class="dial" data-lang="' + m.lang + '">' + m.text + '</div>';
const wordRowHtml = m => '<div class="words"><button type="button">' + m.label + '</button></div>';
const keyHtml = m => '<button type="button" class="key">' + m.id + '</button>';
globalThis.X = { Sheet, moreInfo, STRINGS, t };
`;

const windows = [];
after(() => windows.forEach(w => w.close()));
const tick = w => new Promise(r => w.setTimeout(r, 20));
// jsdom delivers history.back() as an async popstate; under a loaded parallel run 20 ms is not always enough
const until = async (w, ok) => { for (let i = 0; i < 100 && !ok(); i++) await tick(w); };

function boot() {
  const w = new JSDOM('<!doctype html><body></body>', { url: 'http://x.test/', runScripts: 'outside-only', pretendToBeVisual: true }).window;
  windows.push(w);
  w.Element.prototype.animate = () => ({});
  w.eval(names.map(read).join('\n') + PRELUDE);
  const calls = { push: 0, back: 0 };
  const push = w.history.pushState.bind(w.history), back = w.history.back.bind(w.history);
  w.history.pushState = (...a) => { calls.push++; push(...a); };
  w.history.back = () => { calls.back++; back(); };
  return { w, calls, ...w.X };
}

// an owner the way GrafitElement shows it to the sheet: a host with a shadow root, a screen and the ov layer
function owner(w, lng = 'en') {
  const host = w.document.createElement('div');
  w.document.body.appendChild(host);
  host.root = host.attachShadow({ mode: 'open' });
  host.screenEl = w.document.createElement('div');
  host.screenEl.innerHTML = '<div class="rg" data-r="ov"></div>';
  host.root.appendChild(host.screenEl);
  host.lng = lng;
  host.t = (k, v) => w.X.t(k, v, lng);
  const opener = w.document.createElement('button');
  opener.textContent = 'opener';
  host.root.appendChild(opener);
  host.opener = opener;
  return host;
}

const model = (extra = {}) => ({ id: 'light.kitchen', title: 'Kitchen', cap: 'Light', moreInfo: 'light.kitchen', ...extra });
const sec = o => o.root.querySelector('.sheet');
const key = (w, el, k, extra = {}) => el.dispatchEvent(new w.KeyboardEvent('keydown', { key: k, bubbles: true, composed: true, cancelable: true, ...extra }));

test('the dial gets the owner language in its model', { skip: !hasJsdom }, () => {
  const { w, Sheet } = boot();
  const o = owner(w, 'de');
  Sheet.open(o, model({ dial: { text: '21' }, moreInfo: null }));
  assert.equal(sec(o).querySelector('.dial').getAttribute('data-lang'), 'de');
});

test('open renders a modal dialog named by its title, into the ov layer, and pushes one history entry', { skip: !hasJsdom }, () => {
  const { w, Sheet, calls } = boot(), o = owner(w);
  Sheet.open(o, model({ rows: [{ fig: '18:30', text: 'Dinner', mark: '*' }] }));
  const s = sec(o);
  assert.equal(s.getAttribute('role'), 'dialog');
  assert.equal(s.getAttribute('aria-modal'), 'true');
  assert.equal(o.root.getElementById('sheet-title').textContent, 'Kitchen');
  assert.equal(s.getAttribute('aria-labelledby'), 'sheet-title');
  assert.ok(o.screenEl.querySelector('[data-r="ov"] .sheet'));
  assert.match(s.textContent, /18:30/);
  assert.equal(calls.push, 1);
  assert.equal(Sheet.isOpen(), true);
  assert.equal(w.history.state.grafitSheet, true);
});

test('a popstate closes the sheet without a second pop and leaves the page alone', { skip: !hasJsdom }, async () => {
  const { w, Sheet, calls } = boot(), o = owner(w);
  w.history.pushState(null, '', '/view');
  const path = w.location.pathname;
  Sheet.open(o, model());
  w.history.back();                       // the browser back button
  await until(w, () => !Sheet.isOpen());  // jsdom traverses history asynchronously, one tick is not enough under load
  assert.equal(Sheet.isOpen(), false);
  assert.equal(sec(o), null);
  assert.equal(calls.back, 1);                        // the test's own back, the sheet added none
  assert.equal(w.location.pathname, path);
});

test('closing by tap pops its own entry once; ten open and close cycles leave no entry behind', { skip: !hasJsdom }, async () => {
  const { w, Sheet, calls } = boot(), o = owner(w);
  for (let i = 0; i < 10; i++) {
    Sheet.open(o, model());
    Sheet.close(o);
    await until(w, () => w.history.state === null);
  }
  assert.equal(calls.push, 10);
  assert.equal(calls.back, 10);
  assert.equal(w.history.state, null);
  assert.equal(Sheet.isOpen(), false);
});

test('a popstate onto the sheet own entry (HA more-info closed on top of it) keeps it open', { skip: !hasJsdom }, async () => {
  const { w, Sheet } = boot(), o = owner(w);
  Sheet.open(o, model());
  w.history.pushState({ dialog: 'more-info' }, '');   // HA pushes its dialog entry
  w.history.back();
  await tick(w);
  assert.equal(Sheet.isOpen(), true);
  w.history.back();                                    // now the sheet entry itself
  await tick(w);
  assert.equal(Sheet.isOpen(), false);
});

test('close with fromPop does not call history.back', { skip: !hasJsdom }, () => {
  const { w, Sheet, calls } = boot(), o = owner(w);
  Sheet.open(o, model());
  Sheet.close(o, { fromPop: true });
  assert.equal(calls.back, 0);
  assert.equal(Sheet.isOpen(), false);
});

test('Escape closes the sheet and focus returns to the opener', { skip: !hasJsdom }, async () => {
  const { w, Sheet } = boot(), o = owner(w);
  o.opener.focus();
  Sheet.open(o, model());
  assert.equal(o.root.activeElement, sec(o));
  key(w, sec(o), 'Escape');
  await tick(w);
  assert.equal(Sheet.isOpen(), false);
  assert.equal(o.root.activeElement, o.opener);
});

test('Tab wraps inside the sheet in both directions', { skip: !hasJsdom }, () => {
  const { w, Sheet } = boot(), o = owner(w);
  Sheet.open(o, model({ rails: [{ id: 'r1' }] }));
  const x = sec(o).querySelector('.sh-x'), more = sec(o).querySelector('.sh-more');
  more.focus();
  key(w, more, 'Tab');
  assert.equal(o.root.activeElement, x);
  key(w, x, 'Tab', { shiftKey: true });
  assert.equal(o.root.activeElement, more);
  sec(o).focus();                                       // the dialog itself: shift+Tab goes to the last
  key(w, sec(o), 'Tab', { shiftKey: true });
  assert.equal(o.root.activeElement, more);
});

test('body parts come from the renderers of the model; more-info line hides on null', { skip: !hasJsdom }, () => {
  const { w, Sheet } = boot(), o = owner(w);
  Sheet.open(o, model({ rails: [{ id: 'r1' }], dial: { text: '21,5' }, words: [{ label: 'Mode' }], keys: [{ id: 'k1' }], html: '<p class="raw">x</p>', moreInfo: null }));
  const s = sec(o);
  for (const q of ['.rail', '.dial', '.words', '.key', '.raw']) assert.ok(s.querySelector(q), q);
  assert.equal(s.querySelector('.sh-more'), null);
  Sheet.update(o, model({ moreInfo: 'light.kitchen' }));
  assert.equal(s.querySelector('.sh-more').dataset.p, 'light.kitchen');
});

test('the more line reads its text from the sheet strings in both languages', { skip: !hasJsdom }, () => {
  const { w, Sheet } = boot();
  const de = owner(w, 'de'), en = owner(w, 'en');
  Sheet.open(de, model());
  assert.equal(sec(de).querySelector('.sh-more').textContent, 'Mehr in Home Assistant');
  Sheet.open(en, model());
  assert.equal(sec(de), null);                           // one sheet per page
  assert.equal(sec(en).querySelector('.sh-more').textContent, 'More in Home Assistant');
});

test('update with the same id patches in place and keeps the node and its focus', { skip: !hasJsdom }, () => {
  const { w, Sheet, calls } = boot(), o = owner(w);
  Sheet.open(o, model({ rows: [{ fig: '1', text: 'a' }] }));
  const s = sec(o), h2 = s.querySelector('h2');
  s.querySelector('.sh-x').focus();
  Sheet.update(o, model({ title: 'Kitchen 2', rows: [{ fig: '2', text: 'b' }] }));
  assert.equal(sec(o), s);
  assert.equal(s.querySelector('h2'), h2);
  assert.equal(h2.textContent, 'Kitchen 2');
  assert.match(s.textContent, /b/);
  assert.equal(o.root.activeElement, s.querySelector('.sh-x'));
  Sheet.update(o, model({ id: 'other', title: 'No' }));    // another id: ignored
  assert.equal(h2.textContent, 'Kitchen 2');
  assert.equal(calls.push, 1);
});

test('a second open replaces the first and reuses its history entry', { skip: !hasJsdom }, () => {
  const { w, Sheet, calls } = boot(), o = owner(w);
  Sheet.open(o, model());
  Sheet.open(o, model({ id: 'cover.a', title: 'Blind' }));
  assert.equal(o.root.querySelectorAll('.sheet').length, 1);
  assert.equal(sec(o).dataset.sheet, 'cover.a');
  assert.equal(calls.push, 1);
});

test('the scrim and the close button carry the sheet-close action; the scrim only on a tap of itself', { skip: !hasJsdom }, () => {
  const { w, Sheet } = boot(), o = owner(w);
  Sheet.open(o, model());
  const scrim = o.root.querySelector('.sheet-scrim');
  assert.equal(scrim.dataset.a, 'sheet-close');
  assert.equal(scrim.dataset.self, '1');
  assert.equal(sec(o).querySelector('.sh-x').dataset.a, 'sheet-close');
  assert.equal(sec(o).querySelector('.sh-x').getAttribute('aria-label'), 'Close');
});

test('a swipe down on the head closes, a short drag springs back', { skip: !hasJsdom }, async () => {
  const { w, Sheet } = boot(), o = owner(w);
  const ptr = (el, type, x, y) => el.dispatchEvent(Object.assign(new w.Event(type, { bubbles: true }), { clientX: x, clientY: y, button: 0, pointerId: 1 }));
  Sheet.open(o, model());
  let head = sec(o).querySelector('.sh-head');
  ptr(head, 'pointerdown', 10, 10); ptr(sec(o), 'pointermove', 10, 40); ptr(sec(o), 'pointerup', 10, 40);
  assert.equal(Sheet.isOpen(), true);
  assert.equal(sec(o).style.transform, '');
  head = sec(o).querySelector('.sh-head');
  const s = sec(o);
  ptr(head, 'pointerdown', 10, 10); ptr(s, 'pointermove', 10, 60);
  assert.equal(s.style.transform, 'translateY(50px)');
  ptr(s, 'pointermove', 10, 140); ptr(s, 'pointerup', 10, 140);
  await tick(w);
  assert.equal(Sheet.isOpen(), false);
});

test('moreInfo fires hass-more-info with the entity id, bubbling and composed', { skip: !hasJsdom }, () => {
  const { w, moreInfo } = boot(), o = owner(w);
  let got = null;
  w.document.addEventListener('hass-more-info', e => { got = e; });
  moreInfo(o.opener, 'light.kitchen');
  assert.equal(got.detail.entityId, 'light.kitchen');
  assert.equal(got.bubbles, true);
  assert.equal(got.composed, true);
});

test('close when nothing is open does nothing', { skip: !hasJsdom }, () => {
  const { w, Sheet, calls } = boot(), o = owner(w);
  Sheet.close(o);
  assert.equal(calls.back, 0);
});

test('strings: both languages carry the sheet keys', () => {
  const src = names.slice(0, -2).map(read).join('\n') + '\n({ missingKeys })';
  const vm = require('node:vm');
  const { missingKeys } = vm.runInNewContext(src);
  assert.deepEqual([...missingKeys('de')], []);
  assert.deepEqual([...missingKeys('en')], []);
});

test('the popstate listener is removed on close, so no listener stays on the page', { skip: !hasJsdom }, () => {
  const { w, Sheet } = boot(), o = owner(w);
  const live = new Set(), add = w.addEventListener.bind(w), rem = w.removeEventListener.bind(w);
  w.addEventListener = (n, f, ...r) => { if (n === 'popstate') live.add(f); add(n, f, ...r); };
  w.removeEventListener = (n, f, ...r) => { if (n === 'popstate') live.delete(f); rem(n, f, ...r); };
  Sheet.open(o, model());
  assert.equal(live.size, 1);
  Sheet.close(o, { fromPop: true });
  assert.equal(live.size, 0);
});
