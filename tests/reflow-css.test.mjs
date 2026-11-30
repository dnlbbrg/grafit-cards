// WCAG 1.4.10 reflow lives in CSS only: pin the rules that let a card of 39 CSS px (a 1-column key at 200 % zoom) shrink and wrap.
// The behaviour itself is measured by tests/a11y.mjs (reflow, --only ha-zoom). Run: node --test tests/reflow-css.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = f => readFileSync(new URL(`../card/${f}.css`, import.meta.url), 'utf8');

test('key card and glance drop the 32 px frame padding of the v1 screen, the key card is a container', () => {
  assert.match(css('keys'), /\.screen:has\(> \.rg > :is\(\.key\[data-a=key\],\.keyin\)\)\{padding:0;container:gkey\/inline-size\}/);
  assert.match(css('glance'), /\.screen:has\(> \.rg > \.glance\)\{[^}]*padding:0[;}]/);
});

test('a glance screen is a block that grows with its content, not the 72 px head row grid (real HA: adopted sheet, no host rule)', () => {
  assert.match(css('glance'), /\.screen:has\(> \.rg > \.glance\)\{[^}]*display:block;height:auto;[^}]*overflow:visible\}/);
  assert.doesNotMatch(readFileSync(new URL('../card/src/85-host.js', import.meta.url), 'utf8'), /\.screen:has\(\.glance\)/);
});

test('a key never forces a minimum width larger than its cell, and stacks on its own width', () => {
  const k = css('keys');
  assert.match(k, /min-inline-size:min\(48px,100%\)/);
  assert.match(k, /@container \(max-width:137\.98px\)\{[^@]*\.kg\{grid-area:1\/1/);
  assert.match(k, /@container \(max-width:67\.98px\)\{[^@]*\.led\{position:absolute;inset-block-start:4px;inset-inline-end:4px\}/);
  assert.match(k, /@container \(max-width:40px\)\{[^@]*display:none/);
});

test('room and glance key grids are containers and fall back to one column; titles and names wrap', () => {
  const r = css('room'), g = css('glance');
  assert.match(r, /\.rm-grid\{[^}]*repeat\(var\(--cols,1\),minmax\(0,1fr\)\)[^}]*container:gkey\/inline-size\}/);
  assert.match(r, /\.rm-title\{[^}]*overflow-wrap:normal[^}]*hyphens:manual/);
  assert.match(r, /\.rm-title\[data-hy\]\{[^}]*hyphens:auto/);
  assert.doesNotMatch(r, /\.rm-title\{[^}]*white-space:nowrap/);
  assert.match(g, /\.gk\{[^}]*container:gkey\/inline-size\}/);
  assert.match(g, /\.gn\{[^}]*overflow-wrap:normal[^}]*hyphens:manual/);
  assert.match(g, /\.gn\[data-hy\]\{[^}]*hyphens:auto/);
  assert.doesNotMatch(g, /\.gn\{[^}]*white-space:nowrap/);
});

test('media rows and labels wrap inside a narrow box', () => {
  const m = css('musik');
  assert.match(m, /\.tr,\.modes,\.vol,\.k2\)\{grid-template-columns:repeat\(auto-fit,minmax\(min\(100%,110px\),1fr\)\)/);
  assert.match(m, /\.np \.by,\.hd \.cap[^{]*\{white-space:normal;overflow-wrap:anywhere/);
  // the title wraps at word borders only (guard 17), so it uses break-word, not anywhere
  assert.match(m, /\.np h2\{[^}]*overflow-wrap:break-word;white-space:normal/);
});

test('glance: a sub row below 200 px keeps only a small indent (a six letter name fits at 84 px)', () => {
  const css = readFileSync(new URL('../card/glance.css', import.meta.url), 'utf8');
  const block = css.slice(css.indexOf('@container glance (max-width:199px)'), css.indexOf('/* micro, 140 px'));
  assert.match(block, /\.glance \.gr li\.gsub \.gi\{padding-inline-start:\.25em\}/);
});

test('home at 200 % zoom: the energy heading wraps, a key name and the first entry meta take the lines they need on a card host', () => {
  const p = css('pages');
  assert.match(p, /\.screen\[data-w=xs\] \.energy \.cap\.now\{white-space:normal\}/);
  assert.doesNotMatch(p, /\.screen\[data-w=xs\] \.energy \.cap\.now\{white-space:nowrap\}/);
  assert.match(p, /@container home \(max-width:259px\)\{\s*\.home footer\.energy \.cap\.now\{white-space:normal\}/);
  assert.match(p, /\.screen:is\(\[data-host=card\],\[data-host=wall\],\[data-host=panel\]\) \.home \.homekeys \.key\[data-a=key\] \.kn\{-webkit-line-clamp:none;line-clamp:none\}/);
  assert.match(p, /@container home \(max-width:259px\)\{\s*\.screen\[data-host=card\] \.home \.agenda \.first p \.tx,[^{]*\.tx \.sg\{white-space:normal;overflow:visible;text-overflow:clip\}/);
});
