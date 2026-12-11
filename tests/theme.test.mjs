// Theme: palette choice, ha mapping, contrast fallback, css/js value parity.
// Run: node --test tests/theme.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { loadSrc } from './lib/load.mjs';

const require = createRequire(import.meta.url);
const root = new URL('..', import.meta.url).pathname;
const { JSDOM } = require(require.resolve('jsdom', { paths: [root] }));

const ctx = {};
const T = loadSrc(['86-theme'], ['PALETTES', 'TOKENS', 'THEME_VALUES', 'paletteOf', 'haTokens', 'themeTokens', 'contrast', 'applyTheme', 'themeInkReads', 'themeColor'], ctx);
const plain = o => JSON.parse(JSON.stringify(o));

// HA themes as the variables a host element would report (invented values)
const HA_LIGHT = { '--bg': '#ffffff', '--ink': '#212121', '--gr': '#727272', '--line': '#e0e0e0', '--signal': '#ff9800', '--accent': '#0277bd' };
const HA_DARK = { '--bg': '#1c1c1c', '--ink': '#e1e1e1', '--gr': '#9b9b9b', '--line': '#383838', '--signal': '#ff9800', '--accent': '#03a9f4' };
const HA_GARISH = { '--bg': 'rgb(255, 20, 147)', '--ink': '#ffff00', '--gr': '#ff69b4', '--line': '#ff00ff', '--signal': '#ff1493', '--accent': '#ff80c0' };

test('contrast computes WCAG ratios', () => {
  assert.equal(Math.round(T.contrast('#000', '#fff') * 100) / 100, 21);
  assert.equal(T.contrast('#fff', '#fff'), 1);
  assert.ok(Math.abs(T.contrast('rgb(119, 119, 119)', '#ffffff') - 4.48) < 0.02);
  assert.equal(T.contrast('red-ish', '#fff'), 0);
});

test('every grafit palette passes text 4.5:1 and glyph 3:1 on its own bg', () => {
  for (const [name, v] of Object.entries(T.THEME_VALUES)) {
    for (const t of ['--ink', '--gr']) assert.ok(T.contrast(v[t], v['--bg']) >= 4.5, `${name} ${t} ${T.contrast(v[t], v['--bg'])}`);
    for (const t of ['--signal', '--accent', '--outline', '--warn', '--alarm', '--cool']) assert.ok(T.contrast(v[t], v['--bg']) >= 3, `${name} ${t} ${T.contrast(v[t], v['--bg'])}`);
    assert.deepEqual(Object.keys(v), plain(T.TOKENS), name);
  }
});

test('theme.css mirrors the js values for every grafit palette', () => {
  const css = readFileSync(new URL('../card/theme.css', import.meta.url), 'utf8');
  assert.ok(!css.includes(':root{'));
  for (const [name, v] of Object.entries(T.THEME_VALUES)) {
    const block = new RegExp(`\\.screen\\[data-palette=${name}\\]\\{([^}]*)\\}`).exec(css)?.[1];
    assert.ok(block, name);
    for (const [t, val] of Object.entries(v)) assert.ok(new RegExp(`${t}:${val};`, 'i').test(block), `${name} ${t}`);
  }
});

test('paletteOf: auto, grafit, phases, eink, ha', () => {
  const p = T.paletteOf;
  assert.equal(p('auto', { host: 'card', screen: 'ha', dark: false }), 'grafit-day');
  assert.equal(p('auto', { host: 'card', screen: 'ha', dark: true }), 'grafit-dark');
  assert.equal(p('grafit', { host: 'wall', screen: 'wall', dark: true, phase: 'night' }), 'grafit-dark');
  assert.equal(p('auto', { host: 'wall', screen: 'wall', phase: 'evening' }), 'grafit-evening');
  assert.equal(p('auto', { host: 'panel', screen: 'ha', phase: 'night' }), 'grafit-night');
  assert.equal(p('phases', { host: 'card', screen: 'ha', phase: 'morning' }), 'grafit-day');
  assert.equal(p('auto', { host: 'card', screen: 'eink' }), 'grafit-eink');
  assert.equal(p('eink', { host: 'card', screen: 'ha' }), 'grafit-eink');
  assert.equal(p('ha', { host: 'wall', screen: 'wall', dark: true }), 'ha');
  assert.ok(T.PALETTES.includes(p('auto', {})));
});

test('paletteOf: wall and panel follow a dark HA profile, phases and light keep the phase colours', () => {
  const p = T.paletteOf;
  for (const host of ['wall', 'panel']) {
    assert.equal(p('auto', { host, screen: 'ha', dark: true, phase: 'evening' }), 'grafit-dark');
    assert.equal(p('auto', { host, screen: 'ha', dark: true, phase: 'day' }), 'grafit-dark');
    assert.equal(p('auto', { host, screen: 'ha', dark: true, phase: 'night' }), 'grafit-night');
    assert.equal(p('auto', { host, screen: 'ha', dark: false, phase: 'evening' }), 'grafit-evening');
  }
  assert.equal(p('auto', { host: 'card', screen: 'tv', dark: true, phase: 'evening' }), 'grafit-dark');
  assert.equal(p('phases', { host: 'wall', screen: 'wall', dark: true, phase: 'evening' }), 'grafit-evening', 'explicit phases wins');
  assert.equal(p('auto', { host: 'wall', screen: 'wall', dark: true, phase: 'night' }), 'grafit-night');
  assert.equal(p('auto', { host: 'wall', screen: 'eink', dark: true, phase: 'day' }), 'grafit-eink');
});

test('theme.css: the dark card in sections draws an edge against the page', () => {
  const css = readFileSync(new URL('../card/theme.css', import.meta.url), 'utf8');
  assert.match(css, /:host\(\[data-surface=grafit-dark\]\)\{border-width:0;box-shadow:inset 0 0 0 var\(--ha-card-border-width,1px\) var\(--ha-card-border-color,#3A3A38\)/, 'the dark edge is an inset shadow: a border would take 2 px from a narrow key');
  assert.match(css, /:host\(\[data-surface\]\)\{[^}]*border-radius:var\(--ha-card-border-radius,12px\)/);
  assert.match(css, /:host\(\[data-surface\]\) \.screen\[data-host=card\]\{[^}]*border-radius:0;border:0/, 'no second radius where the card element is the surface');
  assert.ok(T.contrast('#3A3A38', '#111111') >= 1.2);
});

test('ha theme: readable values pass through, light and dark', () => {
  const light = T.themeTokens('ha', HA_LIGHT);
  assert.equal(light['--bg'], '#ffffff');
  assert.equal(light['--ink'], '#212121');
  assert.equal(light['--accent'], '#0277bd');
  assert.equal(light['--signal'], '#E5531A', 'orange #ff9800 on white is under 3:1: grafit signal');
  const dark = T.themeTokens('ha', HA_DARK);
  assert.equal(dark['--bg'], '#1c1c1c');
  assert.equal(dark['--signal'], '#ff9800');
  assert.equal(dark['--ink'], '#e1e1e1');
});

test('ha theme: every result meets the contrast floor, also a garish theme', () => {
  const sets = [HA_LIGHT, HA_DARK, HA_GARISH, { ...HA_LIGHT, '--ink': '#f0f0f0', '--gr': '#fafafa' }, { '--bg': '#808080', '--ink': '#888888' }];
  for (const ha of sets) {
    const t = T.themeTokens('ha', ha);
    for (const k of ['--ink', '--gr']) assert.ok(T.contrast(t[k], t['--bg']) >= 4.5, `${ha['--bg']} ${k}`);
    for (const k of ['--signal', '--accent', '--outline', '--filled', '--warn', '--alarm', '--cool']) assert.ok(T.contrast(t[k], t['--bg']) >= 3, `${ha['--bg']} ${k}`);
    for (const k of T.TOKENS) assert.ok(t[k], `${k} present`);
  }
  const g = T.themeTokens('ha', HA_GARISH);
  assert.notEqual(g['--ink'], '#ffff00', 'yellow on pink is replaced');
});

test('ha theme: a loud card colour gets black or white ink when the grafit fallback misses too', () => {
  const t = T.themeTokens('ha', { '--bg': '#7a00ff', '--ink': '#00ff55', '--gr': '#ff3b3b' });
  assert.ok(T.contrast(t['--gr'], '#7a00ff') >= 4.5, `gr ${t['--gr']}`);
  const ink = T.themeColor(t['--ink']);
  assert.ok((Math.max(...ink) - Math.min(...ink)) / 255 <= 0.25, `ink ${t['--ink']} is calm, not the neon green`);
  assert.equal(t['--bg'], '#7a00ff', 'the HA surface stays, the ink adapts');
});

test('a grafit palette whose ink misses on the HA card colour does not take the card surface', () => {
  assert.equal(T.themeInkReads('grafit-day', '#7a00ff'), false);
  assert.equal(T.themeInkReads('grafit-day', '#ffffff'), true);
  assert.equal(T.themeInkReads('grafit-dark', '#1c1c1c'), true);
  assert.equal(T.themeInkReads('grafit-day', undefined), true, 'no readable colour: unchanged');
});

test('ha theme: missing or unreadable values fall back to grafit', () => {
  assert.deepEqual(plain(T.themeTokens('ha', null)), plain(T.THEME_VALUES['grafit-day']));
  assert.deepEqual(plain(T.themeTokens('ha', { '--bg': 'var(--x)' })), plain(T.THEME_VALUES['grafit-day']));
  assert.deepEqual(plain(T.themeTokens('ha', { '--bg': '#101010' }) ['--bg']), '#101010');
  assert.deepEqual(plain(T.themeTokens('grafit-eink')), plain(T.THEME_VALUES['grafit-eink']));
});

test('haTokens reads the spec variables in order, ha-space mapped', () => {
  const vars = { '--card-background-color': '#fff', '--ha-card-background': ' #eee ', '--primary-text-color': '#111', '--ha-space-2': '8px', '--unrelated': 'x' };
  assert.equal(T.haTokens(null), null);
  ctx.getComputedStyle = () => ({ getPropertyValue: n => vars[n] || '' });
  assert.deepEqual(plain(T.haTokens({})), { '--bg': '#eee', '--ink': '#111', '--sp-2': '8px' });
});

test('applyTheme sets the palette and inline tokens for ha only', () => {
  const props = {};
  const el = { attrs: {}, setAttribute(k, v) { this.attrs[k] = v; }, style: { setProperty: (k, v) => { props[k] = v; }, removeProperty: k => { delete props[k]; } } };
  T.applyTheme(el, 'ha', { '--bg': '#123456', '--ink': '#fff' });
  assert.equal(el.attrs['data-palette'], 'ha');
  assert.deepEqual(props, { '--bg': '#123456', '--ink': '#fff' });
  T.applyTheme(el, 'grafit-dark', T.themeTokens('grafit-dark'));
  assert.equal(el.attrs['data-palette'], 'grafit-dark');
  assert.deepEqual(props, {}, 'inline ha values removed');
});

test('ha theme: an unreadable text token alone falls back, the rest of the theme stays', () => {
  const t = T.themeTokens('ha', { ...HA_LIGHT, '--bg': '#fafafa', '--ink': '#f0f0f0' });
  assert.equal(t['--bg'], '#fafafa');
  assert.equal(t['--ink'], T.THEME_VALUES['grafit-day']['--ink']);
  assert.equal(t['--accent'], '#0277bd');
});

// every Grafit card in a HA grid has the HA card radius and border in every palette and phase, also where data-surface is not set
// (phases evening and night, a day palette on a dark profile): the .screen itself carries the shape then
test('theme.css: the card screen has the HA radius and border for every palette and phase, with and without data-surface', () => {
  const css = readFileSync(new URL('../card/theme.css', import.meta.url), 'utf8');
  const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(m => ({ sel: m[1].replace(/\/\*[\s\S]*?\*\//g, '').trim(), body: m[2] })).filter(r => !r.sel.startsWith(':host'));
  const doc = new JSDOM('<!doctype html><body></body>').window.document;
  const shapeOf = (palette, phase) => {
    const el = doc.createElement('div');
    el.className = 'screen';
    for (const [k, v] of Object.entries({ 'data-host': 'card', 'data-palette': palette, 'data-phase': phase })) el.setAttribute(k, v);
    return rules.filter(r => r.sel.split(',').some(s => el.matches(s.trim()))).map(r => r.body).join(';');
  };
  for (const palette of T.PALETTES) for (const phase of ['morning', 'day', 'evening', 'night']) {
    const body = shapeOf(palette, phase);
    assert.match(body, /border-radius:var\(--ha-card-border-radius,12px\)/, `${palette} ${phase} radius`);
    assert.match(body, /border:var\(--ha-card-border-width,0px\) solid var\(--ha-card-border-color,transparent\)/, `${palette} ${phase} border`);
  }
  assert.equal(shapeOf('grafit-night', 'night').includes('border-radius:0'), false, 'the reset is only under :host([data-surface])');
});

// No cream, beige or warm paper in a light interface. The evening palette was #FBF8F2; every surface, line and grey of a
// light grafit palette is a neutral grey (red and blue channel within 2 of each other), in the palette table, theme.css and base.css.
// The night palette keeps its dimmed warm greys on near black on purpose: less blue light from a wall at night
test('no light grafit palette has a yellowish tint in its surfaces, lines or greys', () => {
  const NEUTRAL = ['--bg', '--cap', '--well', '--line', '--line-s', '--tick', '--edge', '--gr', '--ink', '--filled', '--dim'];
  const warm = hex => { const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex); return !!m && parseInt(m[1], 16) - parseInt(m[3], 16) > 2; };
  const light = v => v['--bg'] && parseInt(v['--bg'].slice(1, 3), 16) > 128;
  const lights = Object.entries(T.THEME_VALUES).filter(([, v]) => light(v));
  assert.ok(lights.some(([n]) => n === 'grafit-evening') && lights.some(([n]) => n === 'grafit-day'));
  for (const [name, v] of lights) for (const k of NEUTRAL) if (v[k]) assert.ok(!warm(v[k]), `${name} ${k} ${v[k]}`);
  for (const f of ['card/theme.css', 'card/base.css', 'card/pages.css']) {
    const css = readFileSync(new URL(`../${f}`, import.meta.url), 'utf8').replace(/(\.nacht|grafit-night|grafit-dark)[^{]*\{[^}]*\}/g, '');
    for (const [, k, hex] of css.matchAll(/(--(?:bg|cap|well|line|line-s|tick|edge|gr|ink|filled|dim)):\s*(#[0-9a-f]{6})\b/gi)) assert.ok(!warm(hex), `${f} ${k} ${hex}`);
  }
  const el = readFileSync(new URL('../card/src/90-element.js', import.meta.url), 'utf8');
  for (const [hex] of el.matchAll(/#[0-9a-f]{6}\b/gi)) assert.ok(!warm(hex), `90-element.js ${hex}`);
});
