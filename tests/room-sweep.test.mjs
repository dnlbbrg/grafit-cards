// The width sweep guards 1 (text outside the card), 2 (sideways scroll) and 3 (touch target under 48 px) are clean
// for the room cards and the media card at every swept width. Run: node --test tests/room-sweep.test.mjs (needs headless Chromium, builds the card)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ROOT } from '../tools/demo-lib.mjs';

for (const only of ['room-', 'media']) {
  test(`width sweep of ${only}: guards 1, 2 and 3 are clean from 84 to 1250 px`, { timeout: 600000 }, () => {
    const out = mkdtempSync(join(tmpdir(), 'gc-rsweep-'));
    execFileSync('node', [`${ROOT}tools/width-sweep.mjs`, '--out', out, '--only', only, '--widths', '84,120,170,250,360,430,690,1250'], { stdio: 'ignore' });
    const bad = JSON.parse(readFileSync(join(out, 'results.json'), 'utf8')).flatMap(r => r.guards.filter(g => [1, 2, 3].includes(g.g)).map(g => `${r.config} ${r.theme} ${r.width}: guard ${g.g} ${g.what}`));
    assert.deepEqual(bad, []);
  });
}
