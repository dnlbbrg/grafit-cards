// Dialog typography and scroll cue live in CSS only: pin the rules so they are not lost.
// Run: node --test tests/dialog-css.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const css = readFileSync(new URL('../card/pages.css', import.meta.url), 'utf8');

// every rule of every card stylesheet, comments stripped (nested rules inside @media and @container included)
const rules = readdirSync(new URL('../card/', import.meta.url)).filter(f => f.endsWith('.css')).flatMap(f => [...readFileSync(new URL(`../card/${f}`, import.meta.url), 'utf8')
  .replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(m => ({ sel: m[1].trim(), body: m[2] })));
const hyphenated = rules.filter(r => /hyphens\s*:\s*auto/.test(r.body));

// whole words first (fitWords in 00-util.js marks data-hy on an element whose word does not fit): hyphens:auto lives only
// under [data-hy], whatever selector is added later, and the same element is hyphens:manual without the mark
test('hyphens:auto only under [data-hy], with a limit, and every such element is hyphens:manual otherwise', () => {
  assert.ok(hyphenated.length >= 10, 'the hyphenating text elements are still there');
  for (const r of hyphenated) {
    assert.match(r.sel, /\[data-hy\]$/, `${r.sel}: hyphens:auto without the data-hy mark hyphenates whole words that fit`);
    assert.match(r.body, /hyphenate-limit-chars:\d+ \d+ \d+/, r.sel);
    const base = r.sel.replace(/\[data-hy\]$/, '');
    assert.ok(rules.some(x => x.sel === base && /(^|;)\s*hyphens:manual/.test(x.body)), `${base}: hyphens:manual without the mark`);
  }
});

test('dialog body fades at the bottom edge while it can scroll further', () => {
  assert.match(css, /\.dlg \.bd::after\{[^}]*position:sticky[^}]*animation-timeline:scroll\(/);
  assert.match(css, /@keyframes dlg-more\{from\{opacity:1\}to\{opacity:0\}\}/);
});

// fitWords measures overflow to find a title word that is too wide: overflow-wrap:break-word hides that overflow and the
// browser then cuts the word letter by letter, so the title h2 wraps normally (p and li may break anywhere)
test('dialog title wraps normally so fitWords can hyphenate it, text may still break anywhere', () => {
  const h2 = rules.find(r => r.sel === '.dlg h2' && /overflow-wrap/.test(r.body));
  assert.ok(h2 && /overflow-wrap:normal/.test(h2.body), 'h2 overflow-wrap:normal');
  assert.ok(!rules.some(r => /(^|,)\s*\.dlg h2\s*(,|$)/.test(r.sel) && /overflow-wrap:break-word/.test(r.body)), 'h2 must not break anywhere');
  assert.ok(rules.some(r => /\.dlg p/.test(r.sel) && /overflow-wrap:break-word/.test(r.body)));
});
