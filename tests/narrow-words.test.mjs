// At 84, 120 and 170 px the room, media and key cards break no word letter by letter (guard 17) and cut no text (guard 1).
// Run: node --test tests/narrow-words.test.mjs   (needs headless Chromium, builds the card, renders through tools/width-sweep.mjs)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ROOT } from '../tools/demo-lib.mjs';

for (const only of ['room-', 'media', 'key-']) {
  test(`${only}: no broken word and no cut text at 84, 120 and 170 px`, { timeout: 300000 }, () => {
    const out = mkdtempSync(join(tmpdir(), 'gc-narrow-'));
    execFileSync('node', [`${ROOT}tools/width-sweep.mjs`, '--out', out, '--only', only, '--widths', '84,120,170'], { stdio: 'ignore' });
    const rows = JSON.parse(readFileSync(join(out, 'results.json'), 'utf8'));
    assert.ok(rows.length > 0, 'the sweep rendered cards');
    const bad = rows.flatMap(r => r.guards.filter(g => g.g === 1 || g.g === 17).map(g => `${r.config} ${r.theme} ${r.width}: guard ${g.g}: ${g.what}`));
    assert.deepEqual(bad, []);
  });
}
