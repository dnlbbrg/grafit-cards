// i18n core: language resolution, lookup with English fallback, plurals.
// Run: node --test tests/i18n.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadSrc } from './lib/load.mjs';

const load = ctx => loadSrc([], ['LANGS', 'STRINGS', 'lang', 'uiLang', 't', 'plural', 'tr', 'missingKeys'], ctx, ['03-i18n']); // only the core, so the a.* fixtures are the only keys
const I = load({});
Object.assign(I.STRINGS.en, { 'a.hi': 'Hi {who}', 'a.only_en': 'English only', 'a.item': { one: '{n} light', other: '{n} lights' } });
Object.assign(I.STRINGS.de, { 'a.hi': 'Hallo {who}', 'a.item': { one: '{n} Licht', other: '{n} Lichter' } });

test('lang: config beats locale beats hass.language, tags reduce to a base, default en', () => {
  const h = { locale: { language: 'de' }, language: 'en' };
  assert.equal(I.lang(h, { language: 'en' }), 'en');
  assert.equal(I.lang(h, { language: 'auto' }), 'de');
  assert.equal(I.lang(h, {}), 'de');
  assert.equal(I.lang({ language: 'en-GB' }), 'en');
  assert.equal(I.lang({ locale: { language: 'de-AT' } }), 'de');
  assert.equal(I.lang({ locale: { language: 'fr' }, language: 'de' }), 'de');
  assert.equal(I.lang({ locale: { language: 'fr' } }), 'en');
  assert.equal(I.lang(undefined, undefined), 'en');
  assert.equal(I.lang(h, { language: 'xx' }), 'de');
});

test('uiLang: document, then navigator, then en, guarded without globals', () => {
  assert.equal(I.uiLang(), 'en');
  assert.equal(load({ document: { documentElement: { lang: 'de-DE' } }, navigator: { language: 'en' } }).uiLang(), 'de');
  assert.equal(load({ document: { documentElement: { lang: '' } }, navigator: { language: 'de-AT' } }).uiLang(), 'de');
});

test('t: language entry, English fallback, empty for an unknown key, placeholders', () => {
  assert.equal(I.t('a.hi', { who: 'Anna' }, 'de'), 'Hallo Anna');
  assert.equal(I.t('a.hi', { who: 'Anna' }), 'Hi Anna');
  assert.equal(I.t('a.only_en', undefined, 'de'), 'English only');
  assert.equal(I.t('a.missing', undefined, 'de'), '');
  assert.equal(I.t('a.hi', undefined, 'de'), 'Hallo ');
  assert.equal(I.t('a.hi', { who: 0 }), 'Hi 0');
  assert.equal(I.t('a.item'), '');
});

test('plural: category per language, n filled in, fallback without Intl.PluralRules', () => {
  assert.equal(I.plural('a.item', 1, undefined, 'de'), '1 Licht');
  assert.equal(I.plural('a.item', 3, undefined, 'de'), '3 Lichter');
  assert.equal(I.plural('a.item', 0), '0 lights');
  assert.equal(I.plural('a.hi', 2), '');
  assert.equal(I.plural('a.nope', 2), '');
  const bare = load({ Intl: {} });
  Object.assign(bare.STRINGS.en, { 'a.item': { one: '{n} light', other: '{n} lights' } });
  assert.equal(bare.plural('a.item', 1), '1 light');
  assert.equal(bare.plural('a.item', 2), '2 lights');
});

test('tr binds the language; missingKeys lists keys present on one side only', () => {
  const d = I.tr('de');
  assert.equal(d.lang, 'de');
  assert.equal(d.t('a.hi', { who: 'X' }), 'Hallo X');
  assert.equal(d.plural('a.item', 1), '1 Licht');
  assert.deepEqual([...I.missingKeys('de')], ['a.only_en']);
  I.STRINGS.de['a.extra'] = 'x';
  assert.deepEqual([...I.missingKeys('de')].sort(), ['a.extra', 'a.only_en']);
});
