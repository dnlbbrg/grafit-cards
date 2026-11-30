// Night view CSS facts the layout guard found (studio wall 16:10 at 01:00): pinned here without a browser.
// Run: node --test tests/nacht-css.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadSrc } from './lib/load.mjs';

const T = loadSrc(['86-theme'], ['contrast'], {});
const read = f => readFileSync(new URL(`../card/${f}`, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const night = read('nacht.css');
const rule = sel => { const m = night.match(new RegExp(`${sel.replace(/[.()[\]>]/g, '\\$&')}\\{([^}]*)\\}`)); assert.ok(m, `rule ${sel}`); return m[1]; };
const bg = read('base.css').match(/\.nacht\{[^}]*--bg:(#[0-9A-Fa-f]{6})/)[1];

test('night text colour reads 4.5:1 on the night ground (ruler numbers, captions, values)', () => {
  const dim = rule('.screen.v-nacht:not([data-palette=grafit-day],[data-palette=grafit-evening],[data-palette=grafit-eink],[data-ground=light])').match(/--dim:(#[0-9A-Fa-f]{6})/)[1];
  assert.ok(T.contrast(dim, bg) >= 4.5, `${dim} on ${bg}: ${T.contrast(dim, bg)}`);
});

test('the light grey of the night ruler never lands on a light palette (#8C8780 on white is 3.56:1)', () => {
  const sel = '.screen.v-nacht:not([data-palette=grafit-day],[data-palette=grafit-evening],[data-palette=grafit-eink],[data-ground=light])';
  assert.ok(night.includes(`${sel}{--dim:`), 'the night grey is scoped to the palettes that are not light');
  assert.ok(!/\.screen\.v-nacht\{[^}]*--dim/.test(night), 'no unscoped --dim on the night screen');
  const pages = read('pages.css'), light = pages.match(/\.screen\.v-nacht\{--dim:(#[0-9A-Fa-f]{6})\}/)[1];
  for (const pal of ['grafit-day', 'grafit-evening']) {
    const ground = read('theme.css').match(new RegExp(`\\[data-palette=${pal}\\]\\{[^}]*--bg:(#[0-9A-Fa-f]{6})`))[1];
    assert.ok(T.contrast(light, ground) >= 4.5, `${light} on ${pal} ${ground}: ${T.contrast(light, ground)}`);
  }
});

test('the ha palette names its ground, so a light HA profile keeps the dark grey at night', async () => {
  const { JSDOM } = await import('jsdom');
  const src = read('src/86-theme.js');
  const dom = new JSDOM('<div class="screen v-nacht"></div>', { runScripts: 'outside-only' });
  dom.window.eval(src + ';window.applyTheme=applyTheme;window.themeTokens=themeTokens;');
  const el = dom.window.document.querySelector('.screen');
  dom.window.applyTheme(el, 'ha', dom.window.themeTokens('ha', { '--bg': '#ffffff', '--ink': '#212121' }));
  assert.equal(el.getAttribute('data-ground'), 'light');
  dom.window.applyTheme(el, 'ha', dom.window.themeTokens('ha', { '--bg': '#111111', '--ink': '#e1e1e1' }));
  assert.equal(el.getAttribute('data-ground'), 'dark');
  dom.window.applyTheme(el, 'grafit-night', null);
  assert.equal(el.getAttribute('data-ground'), null);
});

test('the more-row and a row that acts show a 2 px ring, not the browser one', () => {
  assert.match(rule('.v-nacht .state .nmore:focus-visible,.v-nacht .state button.r:focus-visible'), /outline:2px solid var\(--ink\)/);
});

test('a house column is a grid column of its own whenever the view renders one', () => {
  assert.match(rule('.v-nacht .main:has(.hs)'), /grid-template-columns:470px minmax\(0,1fr\) 360px/);
  assert.match(rule('.v-nacht .main:has(.hs)'), /grid-template-areas:"clock tmr hs"/);
  assert.match(rule('.v-nacht.a-169 .main:has(.hs)'), /400px/);
});

test('state rows keep 8 px between their boxes', () => {
  const b = rule('.v-nacht .state');
  assert.match(b, /display:flex/);
  assert.ok(Number(b.match(/gap:(\d+)px/)[1]) >= 8);
});

test('clock colon and row chevron read 3:1', () => {
  for (const sel of ['.v-nacht .digits i', '.v-nacht .state .r.on .chev']) assert.match(rule(sel), /(color|fill):var\(--dim\)/, sel);
});

// fluid fit (guards 1, 2, 3, 9 at night): the facts the layout guard found on the portrait, 4:3 and tablet walls
const block = head => {
  const i = night.indexOf(head);
  assert.ok(i >= 0, `block ${head}`);
  let depth = 0, j = night.indexOf('{', i);
  const start = j + 1;
  for (; j < night.length; j++) { if (night[j] === '{') depth++; else if (night[j] === '}' && --depth === 0) break; }
  return night.slice(start, j);
};

test('the band rows follow their content and the ruler band takes the rest', () => {
  assert.match(rule('.screen.v-nacht,.screen.v-nacht.a-43'), /grid-template-rows:minmax\(72px,auto\) auto minmax\(0,1fr\)/);
});

test('the head row follows a wrapped status line and stays at most 72 px otherwise (guards 2 and 9)', () => {
  assert.match(rule('.v-nacht > [data-r=head] .top'), /min-height:min\(72px,/);
  assert.match(rule('.v-nacht .nav,.v-nacht .nav a'), /height:min\(72px,/);
  assert.match(rule('.v-nacht .nav .ul'), /bottom:0/);
});

test('the clock colon breathes above 3:1 at night (guard 5)', () => {
  assert.match(rule('.v-nacht .digits i'), /animation-name:colon-soft/);
});

test('a short frame gives the ruler band height back and a short portrait sets the digits smaller (guard 9)', () => {
  const b = block('@container (max-height:780px)');
  assert.match(b, /\.v-nacht \.day\{padding-top:12px\}/);
  assert.match(b, /margin-top:8px/);
  assert.match(block('@container (max-aspect-ratio:1/1) and (max-height:1100px){'), /font-size:calc\(var\(--clock,200px\) \* \.85\)/);
});

test('the Gute-Nacht key keeps 8 px from the first state row', () => {
  assert.ok(Number(rule('.v-nacht .hs .scene').match(/margin-bottom:(\d+)px/)[1]) >= 8);
});

test('a long row name wraps instead of ending in an ellipsis, the day caption wraps', () => {
  assert.match(rule('.v-nacht .state .r > .nm > .t'), /white-space:normal/);
  assert.doesNotMatch(rule('.v-nacht .state .r > .nm > .t'), /text-overflow/);
  assert.match(rule('.v-nacht .tmr .head .cap'), /white-space:normal/);
});

test('below 1140 px the side columns narrow so nothing scrolls sideways', () => {
  const b = block('@media (max-width:1139px){');
  assert.match(b, /\.v-nacht \.main:has\(\.hs\)\{grid-template-columns:400px minmax\(0,1fr\) 290px\}/);
});

test('portrait: the clock takes a row, the regions are placed by flow (the region wrappers hide the grid areas)', () => {
  const b = block('@media (max-width:1139px) and (max-aspect-ratio:1/1){');
  assert.match(b, /\.v-nacht \.main:has\(\.hs\)\{grid-template-columns:minmax\(0,1fr\) minmax\(0,1fr\)\}/);
  assert.match(b, /\.v-nacht \.main > \.rg > \.clock\{grid-column:1\/-1\}/);
  assert.match(b, /font-size:var\(--clock,200px\)/);
});

test('short walls save height inside the wall frame (container), not the viewport', () => {
  assert.match(rule('.screen.v-nacht[data-host=wall]'), /container-type:size/);
  const b = block('@container (max-height:780px)');
  assert.match(b, /\.v-nacht \.state \.r\{height:48px\}/);
});

// the night wall follows its real width (the browser proof is tests/wall-night-browser.test.mjs)
const ONE = '[data-cols="1"]';
test('a wall under 720 px of content is one column, in a flow, with the status line under the tabs', () => {
  assert.match(rule(`.screen.v-nacht${ONE}`), /display:block/);
  assert.match(rule(`.screen.v-nacht${ONE} .main:has(.hs)`), /grid-template-columns:minmax\(0,1fr\)/);
  assert.match(rule(`.screen.v-nacht${ONE} .slot`), /flex:1 1 100%/);
});

test('the one column drops blocks by rank as the frame gets shorter: tomorrow, rows from the third, all rows', () => {
  assert.match(block('@container (max-height:1399px)'), /\.screen\[data-cols="1"\] \.tmr\{display:none\}/);
  assert.match(block('@container (max-height:899px)'), /\.state \.r:nth-child\(n\+3\)\{display:none\}/);
  assert.match(block('@container (max-height:719px)'), /\.state\{display:none\}/);
});

test('a night wall without a tomorrow block gives its column to the house column', () => {
  assert.match(rule('.v-nacht .main:has(.hs):not(:has(.tmr))'), /grid-template-areas:"clock hs"/);
});

test('the caption segments are break opportunities and lead with their dot, the clock sits on the margin, the alarm shares a baseline', () => {
  assert.match(rule('.v-nacht .tmr .head .cap .sg'), /display:inline-block/);
  assert.match(rule('.v-nacht .tmr .head .cap .sg::before'), /content:"·"/);
  assert.match(night, /\.v-nacht \.digits\{margin-left:-\.04em\}/);
  assert.match(night, /\.v-nacht \.wake\{align-items:baseline\}/);
  assert.match(night, /\.v-nacht \.date\{flex-wrap:wrap/);
});
