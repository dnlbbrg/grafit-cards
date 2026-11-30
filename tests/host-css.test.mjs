// Every stylesheet lands in every Grafit shadow root, including the fixed full-screen host div of the wall view
// (85-host.js: position fixed, inset 0). A bare :host rule that sets self-alignment shrinks that div: an absolutely
// positioned box with align-self:start is no longer stretched by inset 0 and collapsed to height 0 (the empty wall view).
// Run: node --test tests/host-css.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const dir = new URL('../card/', import.meta.url);
const sheets = readdirSync(dir).filter(f => f.endsWith('.css'));

test('a :host rule that sets self-alignment or size names the card element it is for', () => {
  const bad = [];
  for (const f of sheets) {
    const css = readFileSync(new URL(f, dir), 'utf8').replace(/\/\*[^]*?\*\//g, '');
    for (const m of css.matchAll(/(:host(?:\(([^{]*?)\))?)\s*\{([^}]*)\}/g)) {
      const inner = (m[2] || '').trim();
      const props = m[3];
      if (!/(^|;)\s*(align-self|justify-self|place-self|height|inset|position)\s*:/.test(props)) continue;
      if (!/^grafit-[a-z-]+/.test(inner)) bad.push(`${f}: ${m[1]} { ${props.trim()} }`);
    }
  }
  assert.deepEqual(bad, []);
});
