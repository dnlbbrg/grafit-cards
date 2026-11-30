// Narrow host at 200 % zoom (guard 15 reflow): the CSS rules that keep the energy card, the media volume caption and the micro room's
// "+N" row inside their box. The browser sweep is tests/a11y.mjs; these pin the rules so a refactor cannot drop them.
// Run: node --test tests/tail-reflow-css.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = f => readFileSync(new URL(`../card/${f}`, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

test('the energy card stacks its three columns in a column under 600 px', () => {
  assert.match(read('pages.css'), /\.screen\.v-energy:is\(\[data-w=xs\],\[data-w=s\]\) \.energy\{grid-template-columns:minmax\(0,1fr\)/);
});

test('the volume caption of the media card is one line only in a container wide enough to hold it', () => {
  const css = read('musik.css');
  assert.match(css, /@container gcol \(min-width:270px\)\{\s*\.v-media \.both \.stp \.hd \.cap\{white-space:nowrap\}/);
  assert.doesNotMatch(css.replace(/@container gcol \(min-width:270px\)\{[^}]*\}/, ''), /\.v-media \.both \.stp \.hd \.cap\{white-space:nowrap\}/);
});

test('the "+N weitere" row of a micro room drops its chevron and padding', () => {
  const css = read('room.css');
  assert.match(css, /\.screen\.room\.rm-compact \.rm-more\{padding:0 6px/);
  assert.match(css, /\.screen\.room\.rm-compact \.rm-more::after\{display:none\}/);
});

test('a key with the data-nosg mark hides the segments after the first dot of its state visually, screen readers still read them', () => {
  const rule = read('keys.css').match(/\.key\[data-a=key\]\[data-nosg\] \.ks \.sg\{([^}]*)\}/);
  assert.ok(rule, 'the data-nosg rule exists');
  assert.match(rule[1], /position:absolute/);
  assert.match(rule[1], /clip-path:inset\(50%\)/);
  // hidden visually, never from the accessibility tree: display:none or visibility:hidden would drop the state for screen readers
  assert.doesNotMatch(rule[1], /display:none|visibility:hidden/);
});
