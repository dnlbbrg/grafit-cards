// The ui. words: German and English twins, plural shape, the sentence rules of the part specs.
// Run: node --test tests/strings-ui.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadSrc } from './lib/load.mjs';

const { STRINGS } = loadSrc([], ['STRINGS']);
const ui = lng => Object.entries(STRINGS[lng]).filter(([k]) => k.startsWith('ui.'));

test('every ui. key exists in German and English with the same placeholders', () => {
  const de = Object.fromEntries(ui('de')), en = Object.fromEntries(ui('en'));
  assert.ok(Object.keys(de).length >= 20);
  assert.deepEqual(Object.keys(de).sort(), Object.keys(en).sort());
  const ph = v => [...new Set(JSON.stringify(v).match(/\{\w+\}/g) || [])].sort().join();
  for (const k of Object.keys(de)) assert.equal(ph(de[k]), ph(en[k]), k);
});

test('ui. words follow the sentence rules: no dash punctuation, no comma next to und, no ae/oe/ue umlauts, no Entität', () => {
  for (const lng of ['de', 'en']) for (const [k, v] of ui(lng)) for (const s of typeof v === 'object' ? Object.values(v) : [v]) {
    assert.ok(s.trim(), `${lng} ${k} is empty`);
    assert.ok(!/[—–]/.test(s), `${lng} ${k}: dash`);
    assert.ok(!/\bund,|, und\b/.test(s), `${lng} ${k}: comma next to und`);
    assert.ok(!/\s{2,}/.test(s), `${lng} ${k}: double space`);
    if (lng === 'de') assert.ok(!/[a-z](ae|oe|ue)[a-z]/i.test(s), `${lng} ${k}: ae/oe/ue`);
    assert.ok(!/Entität|entity/i.test(s), `${lng} ${k}: Entität`);
  }
});

test('plural words carry one and other', () => {
  for (const lng of ['de', 'en']) {
    const v = STRINGS[lng]['ui.room_devices'];
    assert.ok(v.one && v.other);
  }
});

test('the hand-over strings the plan fixes are verbatim', () => {
  assert.equal(STRINGS.de['ui.move_n'], '{name} verschieben');
  assert.equal(STRINGS.en['ui.move_n'], 'Move {name}');
  assert.equal(STRINGS.de['ui.controls_missing'], 'Dieses Feld lässt sich im Editor einstellen.');
  assert.equal(STRINGS.en['ui.drag_help'], 'Arrow keys move, Space drops, Escape cancels.');
  assert.equal(STRINGS.de['ui.drag_help'], 'Pfeiltasten verschieben, Leertaste legt ab, Escape bricht ab.');
});
