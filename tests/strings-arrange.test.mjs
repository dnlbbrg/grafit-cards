// The arrange. words: German and English twins and the sentence rules of the part specs.
// Run: node --test tests/strings-arrange.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadSrc } from './lib/load.mjs';

const { STRINGS } = loadSrc([], ['STRINGS']);
const own = lng => Object.entries(STRINGS[lng]).filter(([k]) => k.startsWith('arrange.'));
const NEEDED = ['entry_row', 'entry_button', 'entry_dirty', 'start_failed', 'wizard_hint', 'help', 'help_touch', 'help_keys', 'role', 'title', 'nothing', 'undo', 'cancel', 'save',
  'saving', 'saved', 'save_failed', 'retry', 'say_lift', 'say_move', 'say_drop', 'say_cancel', 'reason_not_grafit', 'reason_admin', 'reason_demo', 'reason_read'];

test('every arrange. key exists in German and English with the same placeholders', () => {
  const de = Object.fromEntries(own('de')), en = Object.fromEntries(own('en'));
  assert.deepEqual(Object.keys(de).sort(), Object.keys(en).sort());
  for (const k of NEEDED) assert.ok(de[`arrange.${k}`], `arrange.${k}`);
  const ph = v => [...new Set(JSON.stringify(v).match(/\{\w+\}/g) || [])].sort().join();
  for (const k of Object.keys(de)) assert.equal(ph(de[k]), ph(en[k]), k);
});

test('arrange. words follow the sentence rules: no dash punctuation, no comma next to und, no ae/oe/ue umlauts, no Entität, no Griff', () => {
  for (const lng of ['de', 'en']) for (const [k, v] of own(lng)) {
    assert.ok(v.trim(), `${lng} ${k} is empty`);
    assert.ok(!/[—–]/.test(v), `${lng} ${k}: dash`);
    assert.ok(!/\bund,|, und\b/.test(v), `${lng} ${k}: comma next to und`);
    assert.ok(!/\s{2,}/.test(v), `${lng} ${k}: double space`);
    if (lng === 'de') assert.ok(!/[a-z](ae|oe|ue)[a-z]/i.test(v.replace(/zuerst/gi, '')), `${lng} ${k}: ae/oe/ue`);
    assert.ok(!/Entität|entity|Griff|handle/i.test(v), `${lng} ${k}: forbidden word`);
  }
});

test('the strings the plan fixes are verbatim', () => {
  assert.equal(STRINGS.de['arrange.help'], 'Ziehe Räume und Tasten an ihren Platz.');
  assert.equal(STRINGS.de['arrange.help_touch'], 'Halte eine Karte gedrückt und ziehe sie.');
  assert.equal(STRINGS.de['arrange.help_keys'], 'Tastatur: Pfeiltasten verschieben, Leertaste legt ab.');
  assert.equal(STRINGS.en['arrange.help_keys'], 'Keyboard: arrow keys move, Space drops.');
  assert.equal(STRINGS.de['arrange.wizard_hint'], 'Karten verschieben: Stift oben rechts, dann „Anordnen“.');
  assert.equal(STRINGS.de['arrange.entry_row'], 'Räume und Tasten auf dem Dashboard ziehen');
  assert.equal(STRINGS.de['arrange.entry_button'], 'Anordnen');
  assert.equal(STRINGS.en['arrange.entry_button'], 'Arrange');
  assert.ok(!/Tastatur|keyboard/i.test(STRINGS.de['arrange.help'] + STRINGS.en['arrange.help'] + STRINGS.de['arrange.help_touch']), 'the keyboard hint is its own line');
});
