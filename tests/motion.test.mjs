// Motion logic that can be tested without a DOM: stable keys of toggle keys, energy hysteresis, slider and progress helpers.
// Run: node --test tests/motion.test.mjs
import { test } from 'node:test';
import { stringsFiles } from './lib/load.mjs';
import strict from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const assert = strict;
const src = ['00-util', '02-config', '03-migrate', '03-i18n', ...stringsFiles('de'), '05-motion', '10-data', '18-base', '20-jetzt', '30-musik', '50-nacht'].map(n => readFileSync(new URL(`../card/src/${n}.js`, import.meta.url), 'utf8')).join('\n');
const cancelled = [];
const api = vm.runInNewContext(`${src}\n({ normalizeConfig, Data, Jetzt, Musik, Nacht, setNum, setProg, tweenText, clockSpans, flipFirst, flipPlay })`,
  { document: {}, window: {}, console, cancelAnimationFrame: id => cancelled.push(id) });

const s = (state, attributes = {}) => ({ state, attributes });
const COVER = 'cover.demo_terrasse', PLAYER = 'media_player.demo_kueche';
const CFG = { cover: COVER, media_player: PLAYER, temperature_outside: ['sensor.demo_aussen'], temperature_inside: 'sensor.demo_innen', door: 'binary_sensor.demo_haustuer',
  energy: { home: 'sensor.demo_verbrauch', grid: 'sensor.demo_netz', solar: ['sensor.demo_solar_dach', 'sensor.demo_solar_balkon', 'sensor.demo_solar_zaun'], battery: 'sensor.demo_akku_leistung', battery_soc: 'sensor.demo_akku_soc' } };
const card = (states, extra = {}) => Object.assign(Object.create(null), api.Data, api.Jetzt, api.Musik, api.Nacht, {
  _cfg: api.normalizeConfig(CFG),
  hass: { states, config: {} }, st(id) { return this.hass.states[id]; }, sv(id) { return this.hass.states[id] ? this.hass.states[id].state : undefined; }, on(id) { return this.sv(id) === 'on'; },
  waiting: () => false, _pending: null,
}, extra);
const attr = (html, name) => [...html.matchAll(new RegExp(`${name}="([^"]*)"`, 'g'))].map(m => m[1]);
// the keyed nodes that carry an action: key -> data-p values seen
const keyed = html => Object.fromEntries([...html.matchAll(/data-k="([^"]+)"(?: data-a="[^"]*")? data-p="([^"]*)"/g)].map(m => [m[1], m[2]]));

test('rollo keys keep their key while the action flips between open and stop', () => {
  const calm = card({ [COVER]: s('open', { current_position: 100 }) }).lightsBlock();
  const moving = card({ [COVER]: s('opening', { current_position: 50 }) }).lightsBlock();
  assert.deepEqual(attr(calm, 'data-k').filter(k => k.startsWith('rollo-')), ['rollo-open', 'rollo-close']);
  assert.deepEqual(attr(moving, 'data-k').filter(k => k.startsWith('rollo-')), ['rollo-open', 'rollo-close']);
  assert.equal(keyed(calm)['rollo-open'], 'open');
  assert.equal(keyed(moving)['rollo-open'], 'stop');
  // the icon and label inside carry their own keys, so they crossfade
  assert.ok(moving.includes('data-k="i-stop"') && calm.includes('data-k="i-open"') && moving.includes('data-k="l-stop"'));
});

test('music keys keep their key across playing, paused and idle', () => {
  const states = st => ({ [PLAYER]: st });
  const play = card(states(s('playing', { shuffle: true, repeat: 'all', media_title: 'A' }))).viewMusik().main;
  const pause = card(states(s('paused', { shuffle: false, repeat: 'off', media_title: 'A' }))).viewMusik().main;
  const idle = card(states(s('idle'))).viewMusik().main;
  for (const html of [play, pause, idle]) {
    const k = attr(html, 'data-k');
    for (const want of ['tr-play', 'tr-next', 'shuffle', 'repeat']) assert.ok(k.includes(want), want);
  }
  assert.equal(keyed(play)['tr-play'], 'media_pause');
  assert.equal(keyed(pause)['tr-play'], 'media_play');
  assert.equal(keyed(play).shuffle, '0');
  assert.equal(keyed(pause).shuffle, '1');
  // a changed title is a new node (rises in), an unchanged one is the same node
  const other = card(states(s('playing', { media_title: 'B' }))).viewMusik().main;
  assert.ok(play.includes('data-k="t-A"') && other.includes('data-k="t-B"'));
});

test('Nacht rows keep their key and always carry the LED, open or not', () => {
  const rows = open => [{ name: 'Garage', open, val: 'zu', act: open ? 'Schließen' : '', a: open ? 'house' : '', p: '0' }];
  const c = card({});
  const closed = c.stateRows(rows(false)), opened = c.stateRows(rows(true));
  assert.ok(closed.includes('data-k="r-0"') && opened.includes('data-k="r-0"'));
  assert.match(closed, /class="led sm"/);
  assert.match(opened, /class="led sm on"/);
  assert.ok(!closed.includes('data-a=') && opened.includes('data-a="house" data-p="0"'));
});

test('clock spans: a new minute changes only the minute key', () => {
  const at = (h, m) => api.clockSpans(new Date(2026, 9, 24, h, m));
  assert.deepEqual(attr(at(7, 5), 'data-k'), ['h07', 'm05']);
  assert.deepEqual(attr(at(7, 6), 'data-k'), ['h07', 'm06']);
  assert.deepEqual(attr(at(8, 0), 'data-k'), ['h08', 'm00']);
});

// ----- energy mix -----
const energy = (c, v) => {
  c.hass.states = {
    'sensor.demo_netz': s(String(v.grid ?? 0)), 'sensor.demo_akku_leistung': s(String(v.batt ?? 0)), 'sensor.demo_verbrauch': s('300'), 'sensor.demo_akku_soc': s('50'),
    'sensor.demo_solar_dach': s(String(v.dach ?? 0)), 'sensor.demo_solar_balkon': s('0'), 'sensor.demo_solar_zaun': s('0'),
  };
  return c.energyBlock();
};
const seg = (html, c) => { const m = new RegExp(`<i class="${c}( off)?" data-k="${c}" style="width:([\\d.]+)%"`).exec(html); return m && { off: !!m[1], w: parseFloat(m[2]) }; };

test('energy mix renders every segment always, width 0 below the threshold', () => {
  const html = energy(card({}), { pv: 0, grid: 0.2, batt: 0 });
  // three plants collapse into one solar segment (d); b and z are not rendered separately
  for (const c of ['d', 'a', 'g']) assert.deepEqual(seg(html, c), { off: true, w: 0 }, c);
  for (const c of ['b', 'z']) assert.equal(seg(html, c), null, c);
  const on = energy(card({}), { pv: 300, dach: 200, grid: 80 });
  assert.equal(seg(on, 'd').off, false);
  assert.ok(seg(on, 'd').w > 0);
  assert.ok(seg(on, 'g').w > 0);
});

test('energy mix: a value around a threshold does not flap', () => {
  const c = card({});
  const grid = g => seg(energy(c, { grid: g }), 'g').off;
  assert.equal(grid(1.2), true);      // not yet on
  assert.equal(grid(1.6), false);     // switches on at 1.5 W
  assert.equal(grid(0.8), false);     // stays on above 0.5 W
  assert.equal(grid(1.2), false);
  assert.equal(grid(0.3), true);      // off again only below 0.5 W
  assert.equal(grid(1.2), true);
  const sun = p => seg(energy(c, { pv: p, dach: p }), 'd').off;
  assert.equal(sun(45), true);        // plants appear at 50 W
  assert.equal(sun(55), false);
  assert.equal(sun(40), false);       // and stay until below 30 W
  assert.equal(sun(35), false);
  assert.equal(sun(25), true);
  assert.equal(sun(45), true);
});

test('numbers inside sentences are wrapped alone so they can tween', () => {
  const c = card({});
  const html = energy(c, { pv: 400, dach: 400, batt: 340, grid: -100 });
  assert.match(html, /liefert <span data-tw>340 W<\/span>/);
  assert.match(html, /Solar<\/span><b data-tw>400 W<\/b>/);
  assert.match(html, /<b data-tw>100 W<\/b> ins Netz/);
});

// ----- sliders and the progress bar -----
test('a dragged number ends on the dragged value: the tween is stopped and its target follows', () => {
  const n = { textContent: '40', _twTo: '40', _twRaf: 7 };
  api.setNum(n, '30');
  assert.equal(n.textContent, '30');
  assert.equal(n._twTo, '30');
  assert.ok(cancelled.includes(7));
  // the render that follows with the same value must not touch it, one with another value tweens from the dragged one
  api.tweenText(n, '30');
  assert.equal(n.textContent, '30');
});

test('the progress bar only snaps back on a rewind', () => {
  const log = [];
  const el = { style: { width: '50%' }, offsetWidth: 1, classList: { add: c => log.push(`+${c}`), remove: c => log.push(`-${c}`) } };
  api.setProg(el, 60);
  assert.deepEqual(log, []);
  assert.equal(el.style.width, '60%');
  api.setProg(el, 2);
  assert.deepEqual(log, ['+snap', '-snap']);
  assert.equal(el.style.width, '2%');
});

// ----- header -----
test('header status items are keyed per view, the underline keeps its key', () => {
  const c = (extra = {}) => card({ 'sensor.demo_innen': s('20'), 'binary_sensor.demo_haustuer': s('off') }, { outTemp: () => 9, rooms: () => '', ...extra });
  const calm = c().header('jetzt');
  const keys = h => attr(h, 'data-k').filter(k => k.startsWith('jetzt-'));
  assert.deepEqual(keys(calm), ['jetzt-oc', 'jetzt-ov', 'jetzt-ic', 'jetzt-iv', 'jetzt-dc', 'jetzt-dv']);
  assert.ok(calm.includes('class="ul" data-k="ul" data-keep'));
  const musik = c().header('musik');
  assert.deepEqual(attr(musik, 'data-k').filter(k => k.startsWith('musik-')), ['musik-c', 'musik-r', 'musik-s', 'musik-t']);
  assert.match(musik, /<b class="time" data-k="musik-t"[^>]*><span class="dg" data-k="h\d\d"/);
});

// a fake container whose children report a box that the test moves between the two FLIP reads
const flipBox = (x, y) => ({ left: x, top: y, width: 10, height: 10 });
function flipScene(n) {
  const kids = Array.from({ length: n }, (_, i) => ({ box: flipBox(i * 20, 0), played: [], getBoundingClientRect() { return this.box; }, animate(k, o) { this.played.push({ k, o }); } }));
  const parent = { isConnected: true, offsetWidth: 100, children: kids, getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 40 }) };
  kids.forEach(k => { k.parentNode = parent; });
  return { parent, kids };
}

test('FLIP slides a child from its old box to its new one and skips the ones that stayed', () => {
  const { parent, kids } = flipScene(3);
  const first = api.flipFirst(parent);
  kids[1].box = flipBox(60, 12);  // moved right and down
  kids[2].box = flipBox(40.2, 0); // under half a pixel: no animation
  api.flipPlay(parent, first);
  assert.equal(kids[0].played.length, 0);
  assert.equal(kids[2].played.length, 0);
  assert.equal(kids[1].played.length, 1);
  assert.equal(kids[1].played[0].k[0].transform, 'translate(-40px,-12px)');
  assert.equal(kids[1].played[0].k[1].transform, 'none');
});

test('FLIP leaves out children that are leaving or were replaced', () => {
  const { parent, kids } = flipScene(2);
  const first = api.flipFirst(parent);
  kids[0]._gone = true; kids[0].box = flipBox(80, 0);
  kids[1].parentNode = null; kids[1].box = flipBox(80, 0);
  api.flipPlay(parent, first);
  assert.equal(kids[0].played.length + kids[1].played.length, 0);
});

test('FLIP divides by the card scale so the offset is in layout pixels', () => {
  const { parent, kids } = flipScene(1);
  parent.getBoundingClientRect = () => ({ left: 0, top: 0, width: 50, height: 20 }); // card drawn at half size
  const first = api.flipFirst(parent);
  kids[0].box = flipBox(10, 0);
  api.flipPlay(parent, first);
  assert.equal(kids[0].played[0].k[0].transform, 'translate(-20px,0px)');
});
