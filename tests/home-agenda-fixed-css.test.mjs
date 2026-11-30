// A card of fixed rows squeezes the home agenda and the night first entry: the one-line heading keeps its height, the count
// that would wrap is hidden, the night title never breaks inside a word, and the prune is measured after the arrival motion.
// Run: node --test tests/home-agenda-fixed-css.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const rd = f => readFileSync(new URL(`../card/${f}`, import.meta.url), 'utf8');
const pages = rd('pages.css'), el = rd('src/90-element.js');

test('the one-line home heading never shrinks in a squeezed agenda', () => {
  assert.match(pages, /\.home \.agenda \.head\{flex:none;[^}]*max-height:15px/);
  assert.match(pages, /\.home \.agenda \.head\[data-nocnt\] > \.cnt\{display:none\}/);
});

test('the night first title wraps between words, hyphenates only on data-hy and steps its size down in a narrow column', () => {
  const rule = pages.match(/\.v-nacht \.tmr \.first h2\{[^}]*\}/)[0];
  assert.match(rule, /overflow-wrap:normal/);
  assert.doesNotMatch(rule, /break-word/);
  assert.match(rule, /font-size:clamp\(30px,14\.5cqi,44px\)/);
  assert.match(pages, /\.v-nacht \.tmr\{container-type:inline-size/);
  assert.match(pages, /\.v-nacht \.tmr \.first h2\[data-hy\]\{[^}]*hyphens:auto/);
});

test('a fixed-rows card prunes again once its finite animations are done', () => {
  assert.match(el, /this\.hostPrune\(\);[^\n]*\n\s*this\.pruneAfterMotion\(\);/);
  assert.match(el, /pruneAfterMotion\(\) \{[\s\S]*?getAnimations\(\{ subtree: true \}\)[\s\S]*?allSettled[\s\S]*?this\.hostPrune\(\)/);
});
