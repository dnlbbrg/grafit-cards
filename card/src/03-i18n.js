// i18n core: language resolution, string lookup with an English fallback, plurals. The tables are filled by 04-strings-*.js.
const LANGS = ['de', 'en'];
const STRINGS = { de: {}, en: {} };   // flat keys: 'nav.home'
const SENT = { de: {}, en: {} };      // sentence builders
const LEX = { de: {}, en: {} };       // word lists

// a language tag ('de-AT', 'en_GB') reduced to a supported language, else ''
const baseLang = tag => {
  const b = typeof tag === 'string' ? tag.toLowerCase().split(/[-_]/)[0] : '';
  return LANGS.includes(b) ? b : '';
};

// cfg.language ('auto' | 'de' | 'en') > hass.locale.language > hass.language > base of a tag > 'en'
function lang(hass, cfg) {
  const want = cfg && cfg.language;
  const first = want && want !== 'auto' ? baseLang(want) : '';
  return first || baseLang(hass && hass.locale && hass.locale.language) || baseLang(hass && hass.language) || 'en';
}

// the language outside a card (picker texts, config errors before hass exists)
function uiLang() {
  const root = typeof document !== 'undefined' && document && document.documentElement;
  const nav = typeof navigator !== 'undefined' && navigator;
  return baseLang(root && root.lang) || baseLang(nav && nav.language) || 'en';
}

// {name} placeholders; an unknown one stays empty
const fill = (s, vars) => s.replace(/\{(\w+)\}/g, (_, k) => (vars && vars[k] != null ? String(vars[k]) : ''));

// STRINGS[lng][key], else STRINGS.en[key], else '' (never the key name)
function t(key, vars = undefined, lng = 'en') {
  const v = (STRINGS[lng] && STRINGS[lng][key]) ?? STRINGS.en[key];
  return typeof v === 'string' ? fill(v, vars) : '';
}

// a {one, other, ...} entry; category from Intl.PluralRules when present
function plural(key, n, vars = undefined, lng = 'en') {
  const v = (STRINGS[lng] && STRINGS[lng][key]) ?? STRINGS.en[key];
  if (!v || typeof v !== 'object') return '';
  let cat = n === 1 ? 'one' : 'other';
  if (typeof Intl !== 'undefined' && Intl.PluralRules) {
    try { cat = new Intl.PluralRules(lng).select(n); } catch { /* keep the fallback category */ }
  }
  const s = v[cat] ?? v.other ?? '';
  return fill(s, { ...vars, n });
}

const tr = lng => ({ t: (key, vars) => t(key, vars, lng), plural: (key, n, vars) => plural(key, n, vars, lng), lang: lng });

// keys present in only one of STRINGS.en and STRINGS[lng] (the test needs an empty list)
function missingKeys(lng) {
  const a = Object.keys(STRINGS.en), b = Object.keys(STRINGS[lng] || {});
  return [...a.filter(k => !b.includes(k)), ...b.filter(k => !a.includes(k))];
}
