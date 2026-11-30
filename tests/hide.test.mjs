// Every unconfigured section hides: an empty config renders every view without a trace of a section, and each
// section flag on .screen follows its config key.
// Run: node --test tests/hide.test.mjs
process.env.TZ = 'Europe/Berlin';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const root = new URL('..', import.meta.url).pathname;
const hasJsdom = existsSync(`${root}node_modules/jsdom`);
const { JSDOM } = hasJsdom ? require(require.resolve('jsdom', { paths: [root] })) : {};
const dir = new URL('../card/src/', import.meta.url);
const src = readdirSync(dir).filter(f => f.endsWith('.js')).sort().map(f => {
  const s = readFileSync(new URL(f, dir), 'utf8');
  return f === '90-element.js' ? s.slice(0, s.indexOf('function injectFont')) : s;
}).join('\n');

const windows = [];
after(() => windows.forEach(w => w.close()));
const t = hasJsdom ? test : (name, fn) => test.skip(`jsdom missing: run npm install (${name})`, fn);

const st = (state, attributes = {}) => ({ state, attributes });
// a mounted card on a fake hass; the phase is pinned
const mount = (config, states = {}, phase = 'tag') => {
  const dom = new JSDOM('<!doctype html><body></body>', { url: 'http://x.test/', runScripts: 'outside-only', pretendToBeVisual: true });
  const w = dom.window;
  windows.push(w);
  w.Element.prototype.animate = function () { return {}; };
  w.eval(`${src}\nfunction injectFont() {} const CSS_TEXT = "";`);
  const c = w.document.createElement('grafit-card');
  c.setConfig(config);
  c.phase = () => phase;
  c.nightRests = () => false;
  w.document.body.appendChild(c);
  c.hass = { states, config: {}, callService: async () => {}, callApi: async () => [], callWS: async () => ({}), connection: { subscribeMessage: async () => () => {} } };
  c.render();
  return { w, c };
};
const flags = c => [...c.screenEl.classList].filter(k => k.startsWith('s-')).sort();
const html = c => c.root.innerHTML;

t('an empty config sets no section flag and renders no section content in any phase', () => {
  for (const ph of ['morgen', 'tag', 'abend', 'nacht']) {
    const { c } = mount({}, {}, ph);
    assert.deepEqual(flags(c), [], ph);
    const h = html(c);
    assert.doesNotMatch(h, /undefined|NaN|\[object/, ph);
    assert.doesNotMatch(h, /data-a="(scene|light|rollo|radio|playlist|house)"/, ph);
    assert.doesNotMatch(h, /class="energy"/, ph);
  }
});

t('without sections the Musik and Wetter tabs are gone and a stale view falls back to Jetzt', () => {
  const { c } = mount({ auto: false });
  assert.doesNotMatch(html(c), /data-p="musik"|data-p="wetter"/);
  c.view = 'musik'; c.render();
  assert.equal(c.view, 'jetzt');
  c.view = 'wetter'; c.render();
  assert.equal(c.view, 'jetzt');
});

t('every section flag follows its config key', () => {
  const cases = [
    ['agenda', { calendars: ['calendar.a'] }],
    ['agenda', { weather: 'weather.a' }],
    ['weather', { weather: 'weather.a' }],
    ['scenes', { scenes: ['script.a'] }],
    ['music', { media_player: 'media_player.a' }],
    ['lights', { lights: ['light.a'] }],
    ['cover', { cover: 'cover.a' }],
    ['controls', { cover: 'cover.a' }],
    ['energy', { energy: { home: 'sensor.a' } }],
    ['house', { night: { scene: 'script.n' } }],
  ];
  for (const [flag, config] of cases) {
    const { c } = mount(config);
    assert.ok(flags(c).includes(`s-${flag}`), `${flag} on for ${JSON.stringify(config)}`);
  }
  const { c } = mount({ lights: ['light.a'] });
  for (const off of ['music', 'cover', 'energy', 'house', 'weather', 'scenes']) assert.ok(!flags(c).includes(`s-${off}`), `${off} stays off`);
});

t('a scene shows only in its phases and the scenes flag follows the phase', () => {
  const config = { scenes: [{ entity: 'script.a', name: 'Nur Abend', phases: ['abend'] }] };
  const day = mount(config, {}, 'tag').c, eve = mount(config, {}, 'abend').c;
  assert.ok(!flags(day).includes('s-scenes'));
  assert.doesNotMatch(html(day), /Nur Abend/);
  assert.ok(flags(eve).includes('s-scenes'));
  assert.match(html(eve), /Nur Abend/);
});

t('the night view lists only configured checks and hides the house block without any', () => {
  const none = mount({}, {}, 'nacht').c;
  assert.doesNotMatch(html(none), /data-a="house"|data-a="gute-nacht"/);
  const some = mount({ night: { scene: 'script.n', checks: ['light.b'] } }, { 'light.b': st('on') }, 'nacht').c;
  some.nightRests = () => true; some.render();
  assert.match(html(some), /data-a="house"/);
  assert.match(html(some), /data-a="gute-nacht"/);
});

t('the energy footer is present only with energy sources, and a sensor that is missing hides its column', () => {
  assert.doesNotMatch(html(mount({}).c), /class="energy"/);
  const { c } = mount({ energy: { home: 'sensor.h' } }, { 'sensor.h': st('500') });
  assert.match(html(c), /class="energy"/);
  assert.doesNotMatch(html(c), /class="batts"/);
});
