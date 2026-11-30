// The host mixin: display mode, fluid boxes for card, panel and wall, one wall overlay, exit gesture, dimming, drift.
// Real DOM through jsdom. Run: node --test tests/host.test.mjs
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { boot, windows } from './lib/host-env.mjs';

after(() => windows.forEach(w => w.close()));
// values made inside the vm have another Object prototype: compare them as plain JSON
const same = (a, b, m) => assert.deepEqual(JSON.parse(JSON.stringify(a)), b, m);
const words = (t, lng) => JSON.parse(t.ev(`JSON.stringify(['host.exit', 'host.stay'].map(k => tt(k, '${lng}')))`));
const down = (w, el, type = 'pointerdown') => el.dispatchEvent(new w.MouseEvent(type, { bubbles: true, composed: true, button: 0 }));

test('displayMode: preview is always a card, display wins, auto follows the panel layout and the URL', () => {
  const { ev } = boot();
  const m = ev('(display, card, search) => displayMode({ display }, card, search)');
  const table = [['auto', { layout: 'panel' }, '', 'panel'], ['auto', { layout: 'panel', preview: true }, '', 'card'], ['auto', {}, '', 'card'],
    ['auto', { layout: undefined, preview: false }, '', 'card'], ['auto', { layout: 'grid' }, '', 'card'],
    ['wall', {}, '', 'wall'], ['wall', { preview: true }, '', 'card'], ['card', { layout: 'panel' }, '', 'card'], ['panel', {}, '', 'panel'],
    ['auto', {}, '?grafit-wall', 'wall'], ['auto', {}, '?x=1&kiosk', 'wall'], ['auto', { preview: true }, '?kiosk', 'card'], ['card', {}, '?kiosk', 'card']];
  for (const [d, card, search, want] of table) assert.equal(m(d, card, search), want, `${d} ${JSON.stringify(card)} ${search}`);
});

test('displayMode: the v1 spellings fullscreen and inline reach it as wall and card through normalizeConfig', () => {
  const { ev } = boot();
  assert.equal(ev("displayMode(normalizeConfig({ display: 'fullscreen' }), {}, '')"), 'wall');
  assert.equal(ev("displayMode(normalizeConfig({ display: 'inline' }), { layout: 'panel' }, '')"), 'card');
});

test('hostPresent reads the presence sensors of the wall area only', () => {
  const { ev } = boot();
  const f = ev('hostPresent');
  const plan = { rooms: { kitchen: { presence: ['binary_sensor.k'] }, hall: { presence: ['binary_sensor.h'] } } };
  const hass = on => ({ states: { 'binary_sensor.k': { state: on }, 'binary_sensor.h': { state: 'on' } } });
  assert.equal(f(hass('on'), plan, 'kitchen'), true);
  assert.equal(f(hass('off'), plan, 'kitchen'), false);
  assert.equal(f(hass('off'), plan, 'nowhere'), false);
  assert.equal(f(hass('on'), plan, null), false);
  assert.equal(f(hass('on'), null, 'kitchen'), false);
  assert.equal(f({ states: {} }, plan, 'kitchen'), false);
});

test('hostDrift stays inside the margin and moves between steps', () => {
  const { ev } = boot();
  const d = ev('n => hostDrift(n)');
  const seen = new Set();
  for (let n = 0; n < 40; n++) {
    const [x, y] = d(n);
    assert.ok(x >= 0 && x <= 8 && y >= 0 && y <= 8, `step ${n}: ${x},${y}`);
    seen.add(`${x},${y}`);
    if (n) assert.notDeepEqual([...d(n)], [...d(n - 1)], `step ${n} moves`);
  }
  assert.ok(seen.size > 8);
});

test('card host: follows its column, no fixed position, no transform, data-host card', () => {
  const t = boot();
  const el = t.make({ display: 'card' });
  assert.equal(el.hostKind(), 'card');
  assert.equal(el.host, el);
  assert.equal(el.frame.getAttribute('data-host'), 'card');
  assert.equal(el.screenEl.getAttribute('data-host'), 'card');
  for (const n of [el.style, el.frame.style, el.screenEl.style]) {
    assert.doesNotMatch(n.cssText, /transform|fixed|vh|zoom/);
  }
  assert.equal(el.frame.style.width, '');
  assert.equal(el.style.height, '', 'the height comes from the content or the grid rows');
  el.fit();
  assert.equal(el.frame.style.cssText, '');
});

test('wall host: a fixed overlay, the frame is the visual viewport at 1:1 minus the drift margin', () => {
  const t = boot({ viewport: { w: 1180, h: 750, x: 0, y: 0 } });
  const el = t.make({ display: 'wall' });
  assert.equal(el.hostKind(), 'wall');
  assert.notEqual(el.host, el);
  assert.equal(el.host.parentNode, t.w.document.body);
  assert.match(el.host.style.cssText, /position:\s*fixed/);
  const fr = el.frame.style;
  same([fr.left, fr.top, fr.width, fr.height], ['0px', '0px', '1172px', '742px']);
  assert.doesNotMatch(el.frame.style.cssText + el.screenEl.style.cssText + el.host.style.cssText, /transform|zoom|vh/);
  // the URL bar hides: the visual viewport grows, the frame follows without a remount
  Object.assign(t.vv, { height: 820 });
  t.vv.dispatchEvent(new t.w.Event('resize'));
  assert.equal(el.frame.style.height, '812px');
  // the viewport scrolls with the keyboard: offsets are taken as they are
  Object.assign(t.vv, { offsetTop: 30, height: 500 });
  t.vv.dispatchEvent(new t.w.Event('scroll'));
  same([fr.top, fr.height], ['30px', '492px']);
});

test('wall host: a rotation refits on the visual viewport resize without a mount', () => {
  const t = boot({ viewport: { w: 1280, h: 800, x: 0, y: 0 } });
  const el = t.make({ display: 'wall' });
  const frame = el.frame;
  Object.assign(t.vv, { width: 800, height: 1280 });
  t.vv.dispatchEvent(new t.w.Event('resize'));
  same([frame.style.width, frame.style.height], ['792px', '1272px']);
  assert.equal(el.frame, frame, 'same frame, no remount');
});

test('wall host: window events fit only where there is no visual viewport (one fit per rotation, perf: wall rotation layouts)', () => {
  const t = boot({ viewport: { w: 1280, h: 800, x: 0, y: 0 } });
  const el = t.make({ display: 'wall' });
  let fits = 0;
  const fit = el.fit.bind(el);
  el.fit = () => { fits++; fit(); };
  t.w.dispatchEvent(new t.w.Event('resize'));
  t.w.dispatchEvent(new t.w.Event('orientationchange'));
  assert.equal(fits, 0, 'the visual viewport answers for them');
  t.vv.dispatchEvent(new t.w.Event('resize'));
  assert.equal(fits, 1);
  const none = boot();
  none.w.visualViewport = undefined;
  const el2 = none.make({ display: 'wall' });
  let n = 0;
  const fit2 = el2.fit.bind(el2);
  el2.fit = () => { n++; fit2(); };
  none.w.dispatchEvent(new none.w.Event('resize'));
  none.w.dispatchEvent(new none.w.Event('orientationchange'));
  assert.equal(n, 2, 'without it the window events are all there is');
});

test('wall host: the frame is drawn at the safe-area inset the viewport box reports', () => {
  const t = boot({ viewport: { w: 1180, h: 820, x: 0, y: 0 } });
  // the probe element resolves env() in a real engine; here its computed padding is faked
  const real = t.w.getComputedStyle.bind(t.w);
  t.w.getComputedStyle = node => {
    const cs = real(node);
    return node.style && node.style.visibility === 'hidden' ? { paddingTop: '20px', paddingBottom: '20px', paddingLeft: '0px', paddingRight: '0px', height: '' } : cs;
  };
  t.ev('globalThis.getComputedStyle = window.getComputedStyle');
  const el = t.make({ display: 'wall' });
  same([el.frame.style.top, el.frame.style.height], ['20px', '772px']);
});

test('panel host: fills the panel below the header, the bottom inset stays inside as background', () => {
  const t = boot({ viewport: { w: 1024, h: 768, x: 0, y: 0 } });
  const el = t.make({ display: 'panel' }, {});
  el.getBoundingClientRect = () => ({ top: 56 });
  el.fit();
  assert.equal(el.hostKind(), 'panel');
  assert.equal(el.host, el);
  assert.equal(el.style.height, '712px');
  assert.doesNotMatch(el.style.cssText + el.frame.style.cssText, /transform|fixed|vh/);
  Object.assign(t.vv, { height: 600 });
  t.vv.dispatchEvent(new t.w.Event('resize'));
  assert.equal(el.style.height, '544px');
});

test('only one wall overlay per page: the second wall card mounts as a card', () => {
  const t = boot();
  const a = t.make({ display: 'wall' });
  const b = t.make({ display: 'wall' });
  assert.equal(a.hostKind(), 'wall');
  assert.equal(b.hostKind(), 'card');
  assert.equal(t.w.document.body.querySelectorAll('div').length, 1, 'one overlay div');
  a.unmountHost();
  assert.equal(t.w.document.body.querySelectorAll('div').length, 0);
  const c = t.make({ display: 'wall' });
  assert.equal(c.hostKind(), 'wall', 'the slot is free again');
});

test('unmount removes the viewport listeners and the timers', () => {
  const t = boot();
  const el = t.make({ display: 'wall' });
  assert.equal(t.liveIntervals(), 1);
  el.unmountHost();
  assert.equal(t.liveIntervals(), 0);
  assert.equal(el.frame, null);
  t.vv.dispatchEvent(new t.w.Event('resize')); // no throw on a gone frame
});

test('onResize mounts again only when the display mode changed, aspect plays no part', () => {
  const t = boot();
  const el = t.make({ display: 'wall' });
  let mounts = 0;
  el.remount = () => { mounts++; };
  el.onResize();
  assert.equal(mounts, 0);
  el._cfg = t.ev('normalizeConfig')({ display: 'card' });
  el.onResize();
  assert.equal(mounts, 1);
});

test('exit gesture: holding the clock 2 s asks, a release before cancels, elsewhere does nothing', () => {
  const t = boot();
  const el = t.make({ display: 'wall', language: 'de' });
  el.screenEl.innerHTML = '<section class="clock"><b>12:00</b></section><p class="elsewhere">x</p>';
  const clock = el.screenEl.querySelector('.clock b');
  down(t.w, clock);
  down(t.w, clock, 'pointerup');
  t.fire(2000);
  assert.equal(el.frame.querySelector('.hostexit'), null, 'released early');
  down(t.w, el.screenEl.querySelector('.elsewhere'));
  t.fire(2000);
  assert.equal(el.frame.querySelector('.hostexit'), null, 'not the clock');
  down(t.w, clock);
  t.fire(2000);
  const dlg = el.frame.querySelector('.hostexit');
  assert.ok(dlg);
  assert.equal(dlg.getAttribute('role'), 'dialog');
  same([...dlg.querySelectorAll('button')].map(b => b.textContent), words(t, 'de'));
});

test('exit gesture: the English page gets the English words', () => {
  const t = boot();
  const el = t.make({ display: 'wall', language: 'en' });
  el.screenEl.innerHTML = '<section class="clock">x</section>';
  down(t.w, el.screenEl.querySelector('.clock'));
  t.fire(2000);
  same([...el.frame.querySelectorAll('.hostexit button')].map(b => b.textContent), words(t, 'en'));
  assert.notEqual(t.ev("tt('host.exit', 'en')"), t.ev("tt('host.exit', 'de')"));
});

test('exit gesture: Stay closes the sheet, leaving hides the overlay until two idle minutes', () => {
  const t = boot();
  const el = t.make({ display: 'wall' });
  el.screenEl.innerHTML = '<section class="clock">x</section>';
  const ask = () => { down(t.w, el.screenEl.querySelector('.clock')); t.fire(2000); return el.frame.querySelector('.hostexit'); };
  ask().querySelector('[data-host-a=stay]').click();
  assert.equal(el.frame.querySelector('.hostexit'), null);
  assert.equal(el.host.style.display, '');
  ask().querySelector('[data-host-a=leave]').click();
  assert.equal(el.host.style.display, 'none');
  const realNow = t.w.Date.now;
  const at = ms => { t.w.Date.now = () => realNow() + ms; t.tick(); };
  at(60000);
  assert.equal(el.host.style.display, 'none', 'one minute: still away');
  // a touch anywhere on the page counts as activity
  t.w.dispatchEvent(new t.w.Event('pointerdown'));
  t.w.document.body.dispatchEvent(new t.w.Event('pointerdown', { bubbles: true }));
  at(60000 + 90000);
  assert.equal(el.host.style.display, 'none', 'idle time restarts at the touch');
  at(60000 + 90000 + 130000);
  assert.equal(el.host.style.display, '', 'two idle minutes: the wall is back');
  t.w.Date.now = realNow;
});

test('dimming: after dim_after idle minutes without presence, a touch wakes it, presence keeps it bright', () => {
  const t = boot();
  const el = t.make({ display: 'wall' });
  const sensor = { state: 'off' };
  el._hass = { states: { 'binary_sensor.k': sensor } };
  el.plan = { home: { wallArea: 'kitchen' }, rooms: { kitchen: { presence: ['binary_sensor.k'] } } };
  const real = t.w.Date.now;
  const at = min => { t.w.Date.now = () => real() + min * 60000; t.tick(); };
  const dim = () => el.frame.querySelector('.hostdim') && el.frame.querySelector('.hostdim').hasAttribute('data-on');
  at(9);
  assert.ok(!dim(), 'nine minutes: bright');
  sensor.state = 'on';
  at(11);
  assert.ok(!dim(), 'someone is in the room');
  sensor.state = 'off';
  at(22);
  assert.equal(dim(), true, 'idle and empty: dimmed');
  down(t.w, el.screenEl);
  assert.equal(dim(), false, 'a touch wakes it');
  t.w.Date.now = real;
});

test('dimming: dim_after 0 never dims, an owner without a plan (the v1 element) never dims', () => {
  const t = boot();
  const never = t.make({ display: 'wall' });
  never._cfg.dim_after = 0; // the card config carries no dim_after yet, the strategy passes it
  never.plan = { rooms: {} };
  const real = t.w.Date.now;
  t.w.Date.now = () => real() + 600 * 60000;
  t.tick();
  assert.equal(never.frame.querySelector('.hostdim'), null);
  never.unmountHost();
  const v1 = t.make({ display: 'wall' });
  t.tick();
  assert.equal(v1.frame.querySelector('.hostdim'), null);
  t.w.Date.now = real;
});

test('drift: every ten minutes the frame moves up to 8 px, the box stays inside the viewport', () => {
  const t = boot({ viewport: { w: 1280, h: 800, x: 0, y: 0 } });
  const el = t.make({ display: 'wall' });
  const real = t.w.Date.now;
  const pos = () => [parseFloat(el.frame.style.left), parseFloat(el.frame.style.top)];
  same(pos(), [0, 0]);
  t.w.Date.now = () => real() + 5 * 60000;
  t.tick();
  same(pos(), [0, 0]);
  const seen = new Set();
  for (let i = 1; i <= 6; i++) {
    t.w.Date.now = () => real() + i * 10 * 60000 + 1000;
    t.tick();
    const [x, y] = pos();
    assert.ok(x >= 0 && x <= 8 && y >= 0 && y <= 8, `${x},${y}`);
    assert.ok(x + parseFloat(el.frame.style.width) <= 1280 && y + parseFloat(el.frame.style.height) <= 800);
    seen.add(`${x},${y}`);
  }
  assert.ok(seen.size > 1);
  t.w.Date.now = real;
});

test('hostBox is viewportBox: one box for every host, the probe leaves nothing behind in the shadow root', () => {
  const t = boot({ viewport: { w: 1280, h: 800, x: 0, y: 0 } });
  const el = t.make({ display: 'wall' });
  same(el.hostBox(), JSON.parse(JSON.stringify(t.ev('viewportBox')(el.root))));
  assert.equal(el.root.querySelectorAll('[aria-hidden="true"]').length, 0);
  Object.assign(t.vv, { width: 800, height: 1280 });
  assert.equal(el.hostBox().h, 1280);
});

test('hostBox follows a replaced viewportBox (the guard emulates env() insets by wrapping it)', () => {
  const t = boot({ viewport: { w: 1180, h: 750, x: 0, y: 0 } });
  t.ev(`const real = viewportBox; globalThis.viewportBox = viewportBox = root => { const b = real(root); return { ...b, y: b.y + 20, h: b.h - 40, insets: { ...b.insets, top: 20, bottom: 20 } }; }`);
  const el = t.make({ display: 'wall' });
  same([el.frame.style.top, el.frame.style.height], ['20px', '702px']);
});

test('hostBox without a visual viewport measures through viewportBox', () => {
  const t = boot();
  const el = t.make({ display: 'wall' });
  t.w.visualViewport = undefined;
  assert.equal(el.hostBox().w, t.ev('viewportBox')(el.root).w);
});

test('wall host: a rotation sizes the screen and renders in the same call, once, not after the ResizeObserver', () => {
  const t = boot({ viewport: { w: 1280, h: 800, x: 0, y: 0 } });
  const el = t.make({ display: 'wall' });
  const calls = [];
  el._started = true;
  el._lay = box => { calls.push(['lay', box.w, box.h]); return true; };
  // leaving nodes go at once while this render runs: measuring their boxes would be a layout of its own (perf: wall rotation layouts)
  el.render = () => calls.push(['render', t.ev('MORPH_STILL')]);
  Object.assign(t.vv, { width: 800, height: 1280 });
  t.vv.dispatchEvent(new t.w.Event('resize'));
  same(calls, [['lay', 792, 1272], ['render', true]]);
  assert.equal(t.ev('MORPH_STILL'), false, 'the flag is back after the render');
  calls.length = 0;
  el._lay = () => false;
  t.vv.dispatchEvent(new t.w.Event('resize'));
  same(calls, [], 'an unchanged size class draws nothing');
  el._started = false;
  el._lay = () => true;
  el.render = () => calls.push(['render']);
  el.fit();
  same(calls, [], 'nothing renders before the element started');
});

test('card host: the agenda keeps its content height in the shadow root style (flex-basis 0 collapsed it)', () => {
  const t = boot();
  const el = t.make({ display: 'card' });
  assert.match(el.root.querySelector('style').textContent, /\.screen\[data-host=card\] \.home \.agenda[^{]*\{flex:none\}/);
});

test('viewportBox with a visual viewport reads its size before the probe goes in and never asks for the dvh height (a forced layout each)', () => {
  const t = boot({ viewport: { w: 1280, h: 800, x: 0, y: 0 } });
  const order = [];
  let w = 1280;
  t.ev('globalThis.CSS = { supports: () => true }');   // an engine with dvh
  Object.defineProperty(t.vv, 'width', { get() { order.push('vv'); return w; }, configurable: true });
  const real = t.w.getComputedStyle.bind(t.w);
  t.w.getComputedStyle = node => {
    order.push('probe');
    const cs = real(node);
    return new Proxy(cs, { get: (o, k) => { if (k === 'height') order.push('height'); return o[k]; } });
  };
  t.ev('globalThis.getComputedStyle = window.getComputedStyle');
  t.ev('viewportBox')(t.w.document.body);
  assert.deepEqual(order.slice(0, 2), ['vv', 'probe'], 'size first');
  assert.ok(!order.includes('height'), 'no dvh read next to a visual viewport');
  order.length = 0;
  t.w.visualViewport = undefined;
  t.ev('viewportBox')(t.w.document.body);
  assert.ok(order.includes('probe'));
});
