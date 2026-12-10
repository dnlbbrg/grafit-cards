// The registration file: the card defines its element once and lists itself once for the card picker.
// Run: node --test tests/register.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import vm from 'node:vm';

const dir = new URL('../card/src/', import.meta.url);
const files = readdirSync(dir).filter(f => f.endsWith('.js')).sort();
// the font loader reads FONT_DATA, which the build prepends: the sources alone only need the browser stubs
const src = files.map(f => readFileSync(new URL(f, dir), 'utf8')).join('\n');

const load = ({ lang = 'en', customStrategies, registered = [], cards } = {}) => {
  const defined = [];
  const window = { addEventListener() {}, removeEventListener() {} };
  if (customStrategies) window.customStrategies = customStrategies;
  if (cards) window.customCards = cards;
  vm.runInNewContext(src, {
    console, URL, URLSearchParams, Promise, window, location: { search: '' }, localStorage: { getItem: () => null },
    document: { documentElement: { lang }, createElement: () => ({ getContext: () => ({}) }), getElementById: () => null },
    HTMLElement: class {},
    customElements: { get: tag => registered.includes(tag) ? class {} : undefined, define: (name, cls) => defined.push([name, cls]) },
    setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, clearInterval() {}, requestAnimationFrame: () => 0,
  });
  return { defined, window };
};

const TAGS = ['grafit-card', 'grafit-room', 'grafit-key', 'grafit-glance', 'grafit-media', 'grafit-cameras', 'grafit-columns', 'grafit-strategy-editor', 'grafit-form-editor',
  'll-strategy-dashboard-grafit', 'll-strategy-view-grafit', 'll-strategy-section-grafit-room', 'grafit-arrange-bar', 'grafit-setup-dialog'];

test('every card, editor and strategy tag is defined once with a constructor', () => {
  const { defined } = load();
  assert.deepEqual(defined.map(d => d[0]).sort(), [...TAGS].sort());
  for (const [, cls] of defined) assert.equal(typeof cls, 'function');
});

test('a tag that is already defined is not defined again', () => {
  const { defined } = load({ registered: TAGS });
  assert.deepEqual([...defined.map(d => d[0])], []);
});

test('window.customCards lists the five cards once, with picker names and descriptions', () => {
  const { window } = load();
  assert.deepEqual([...window.customCards.map(c => c.type)], ['grafit-card', 'grafit-room', 'grafit-key', 'grafit-glance', 'grafit-media']);
  assert.deepEqual([...window.customCards.map(c => c.name)], ['Grafit Home', 'Grafit Room', 'Grafit Key', 'Grafit Overview', 'Grafit Music']);
  for (const c of window.customCards) {
    assert.equal(c.preview, true);
    assert.ok(c.description.length > 10);
    assert.match(c.documentationURL, /^https:\/\/github\.com\//);
  }
});

test('picker texts follow the page language', () => {
  const { window } = load({ lang: 'de-DE' });
  assert.deepEqual([...window.customCards.map(c => c.name)], ['Grafit Home', 'Grafit Room', 'Grafit Key', 'Grafit Overview', 'Grafit Music']);
  assert.match(window.customCards[1].description, /Raum/);
});

test('existing customCards entries are kept and not duplicated', () => {
  const { window } = load({ cards: [{ type: 'grafit-room', name: 'mine' }, { type: 'other' }] });
  assert.equal(window.customCards.filter(c => c.type === 'grafit-room').length, 1);
  assert.equal(window.customCards.find(c => c.type === 'grafit-room').name, 'mine');
  assert.equal(window.customCards.length, 5 - 1 + 2);
});

test('the strategy picker entry creates window.customStrategies when absent and never doubles', () => {
  const made = load().window.customStrategies;
  assert.equal(made.length, 1);
  assert.equal(made[0].type, 'grafit');
  const again = [made[0]];
  load({ customStrategies: again });
  assert.equal(again.length, 1);
  const list = [];
  load({ lang: 'de', customStrategies: list });
  assert.equal(list.length, 1);
  assert.equal(list[0].type, 'grafit');
  assert.equal(list[0].strategyType, 'dashboard');
  assert.equal(list[0].name, 'Grafit');
});

test('searching the brand finds every card: each name starts with Grafit and the home card comes first, in both languages', () => {
  for (const lang of ['en', 'de']) {
    const cards = load({ lang }).window.customCards;
    // HA's picker lists the cards sorted by name (proven on the live house: Musik, Raum, Taste, Zuhause), so the home card
    // comes first only when its name sorts first
    const sorted = [...cards].sort((a, b) => a.name.localeCompare(b.name, lang));
    assert.equal(sorted[0].type, 'grafit-card', lang);
    assert.equal(cards.length, 5);
    for (const c of cards) assert.match(c.name, /^Grafit /, `${lang} ${c.type}`);
  }
});
