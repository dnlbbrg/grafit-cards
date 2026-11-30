// The setup. words of the first-run wizard: German and English twins and the sentence rules of the part specs.
// Run: node --test tests/strings-setup.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadSrc } from './lib/load.mjs';

const { STRINGS } = loadSrc([], ['STRINGS']);
const own = lng => Object.entries(STRINGS[lng]).filter(([k]) => k.startsWith('setup.'));
const text = v => (typeof v === 'string' ? [v] : Object.values(v));

test('every setup. key exists in German and English with the same placeholders and plural forms', () => {
  const de = Object.fromEntries(own('de')), en = Object.fromEntries(own('en'));
  assert.deepEqual(Object.keys(de).sort(), Object.keys(en).sort());
  const ph = v => [...new Set(JSON.stringify(v).match(/\{\w+\}/g) || [])].sort().join();
  for (const k of Object.keys(de)) { assert.equal(typeof de[k], typeof en[k], k); assert.equal(ph(de[k]), ph(en[k]), k); }
});

test('the wizard code uses only setup. keys that exist', () => {
  const src = readFileSync(new URL('../card/src/94-setup-wizard.js', import.meta.url), 'utf8');
  const keys = new Set([...src.matchAll(/'(setup\.[a-z_]+)'/g)].map(m => m[1]).filter(k => !k.endsWith('_')));
  for (const v of ['auto', 'grafit', 'ha', 'phases']) keys.add(`setup.pal_${v}_sub`);
  for (const v of ['archivo', 'ha']) keys.add(`setup.font_${v}_sub`);
  for (const v of ['home', 'rooms', 'wall']) keys.add(`setup.view_${v}`);
  for (const v of ['pv_loading', 'pv_error', 'pv_fallback']) keys.add(`setup.${v}`);
  for (const k of Object.keys(SETUP_SRC_KEYS(src))) keys.add(k);
  for (const lng of ['de', 'en']) for (const k of keys) assert.ok(STRINGS[lng][k], `${lng} ${k}`);
  assert.ok(!('setup.later_arrange' in STRINGS.de), 'the arrange line is arrange.wizard_hint');
});
function SETUP_SRC_KEYS(src) { return Object.fromEntries([...src.matchAll(/: '(setup\.src_[a-z_]+)'/g)].map(m => [m[1], 1])); }

test('setup. words follow the sentence rules: no dash punctuation, no comma next to und, no ae/oe/ue umlauts, no Entität', () => {
  for (const lng of ['de', 'en']) for (const [k, v] of own(lng)) for (const s of text(v)) {
    assert.ok(s.trim(), `${lng} ${k} is empty`);
    assert.ok(!/[—–]/.test(s), `${lng} ${k}: dash`);
    assert.ok(!/\bund,|, und\b/.test(s), `${lng} ${k}: comma next to und`);
    assert.ok(!/\s{2,}/.test(s), `${lng} ${k}: double space`);
    if (lng === 'de') assert.ok(!/[a-z](ae|oe|ue)[a-z]/i.test(s.replace(/zuerst|neue/gi, '')), `${lng} ${k}: ae/oe/ue`);
    assert.ok(!/Entität|entity/i.test(s), `${lng} ${k}: forbidden word`);
  }
});

test('the strings the plan fixes are verbatim', () => {
  const de = k => STRINGS.de[`setup.${k}`], en = k => STRINGS.en[`setup.${k}`];
  assert.equal(de('later'), 'Später einrichten');
  assert.equal(de('never'), 'Nicht mehr fragen');
  assert.equal(de('start_title'), 'Grafit einrichten');
  assert.equal(de('start_go'), 'Los geht\'s');
  assert.equal(de('start_resume'), 'Weiter, wo du warst');
  assert.equal(de('start_reset'), 'Von vorn');
  assert.equal(de('to_dashboard'), 'Zum Dashboard');
  assert.equal(de('step_of'), 'Schritt {n} von 4');
  assert.equal(de('finish'), 'Fertig');
  assert.equal(de('favs_reset'), 'Wieder Grafit wählen lassen');
  assert.equal(de('rooms_last'), 'Ein Raum muss bleiben.');
});
