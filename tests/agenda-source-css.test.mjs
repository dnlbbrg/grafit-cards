// The agenda source caption never gets cut: it ellipsizes with its full name in title, and a very narrow column keeps only the colour mark.
// Run: node --test tests/agenda-source-css.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../card/base.css', import.meta.url), 'utf8');
const js = readFileSync(new URL('../card/src/20-jetzt.js', import.meta.url), 'utf8');

test('a narrow agenda column drops the source caption and keeps the mark', () => {
  assert.match(css, /\.agenda\{container-type:inline-size\}/);
  assert.match(css, /@container \(max-width:\d+px\)\{\.row small \.src > \.cap\{display:none\}\}/);
});

test('a source caption that still overflows ends in an ellipsis and carries the full name as title', () => {
  assert.match(css, /\.src > \.cap\{[^}]*text-overflow:ellipsis/);
  assert.match(js, /const srcCap = [^\n]*<span class="cap" title="\$\{esc\(e\.srcName\)\}">/);
});
