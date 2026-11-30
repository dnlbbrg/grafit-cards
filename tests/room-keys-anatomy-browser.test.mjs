// Room card keys in a real browser (headless Chromium): one key anatomy per card (a lone key is name over state like the others,
// no gap between name and state), keys of one row share a height, plug and socket icons are outline glyphs.
// Run: node --test tests/room-keys-anatomy-browser.test.mjs
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadChromium, ROOT } from '../tools/demo-lib.mjs';
import { openPage, mount, settle } from './lib/layout-matrix.mjs';

let browser, bundle;
before(async () => {
  bundle = join(mkdtempSync(join(tmpdir(), 'room-keys-')), 'grafit-card.js');
  execFileSync('python3', ['tools/build-card.py', '--out', bundle, '--code-gzip-kb', '999'], { cwd: ROOT, stdio: 'pipe' });
  browser = await (await loadChromium()).launch({ headless: true });
});
after(async () => { if (browser) await browser.close(); });

async function roomKeys(household, area, w, theme = 'light') {
  const target = { id: 'room-keys', host: 'ha', screen: 'ha', theme, w, h: 900, dpr: 1, key: `room-keys-${household}-${area}-${w}` };
  const page = await openPage(browser, target, bundle);
  await mount(page, { household, target, palette: 'auto', card: { tag: 'grafit-room', area } });
  await settle(page);
  const keys = await page.evaluate(() => [...window.__card.screenEl.querySelectorAll('.rm-grid .key')].map(k => {
    const n = k.querySelector('.kn').getBoundingClientRect(), s = k.querySelector('.ks').getBoundingClientRect(), b = k.getBoundingClientRect();
    return { w: Math.round(b.width), h: Math.round(b.height), top: Math.round(b.top), below: Math.round(s.top - n.top), gap: Math.round(s.left - n.right) };
  }));
  await page.context().close();
  return keys;
}

describe('room keys', { concurrency: true }, () => {
  // lone key rooms (longnames: hall, bedroom, bath), two-key rooms (family: landing), and a four-key room as the reference
  for (const [household, area, w] of [['longnames', 'hall', 900], ['longnames', 'bath', 1400], ['family', 'landing', 900], ['family', 'garage', 900]]) {
    test(`${household}/${area} at ${w}px: every key has the name over the state and one common height`, async () => {
      const keys = await roomKeys(household, area, w);
      assert.ok(keys.length >= 1, 'no keys rendered');
      for (const k of keys) {
        assert.ok(k.below >= 15, `state is not under the name: ${JSON.stringify(k)}`);
        // The tile follows the type (--body), so the height is common to the keys, not a fixed 75 px
        assert.equal(k.h, keys[0].h, `key height differs from the other keys: ${JSON.stringify(k)}`);
        assert.ok(k.h >= 70 && k.h <= 90, `key height out of the tile range: ${JSON.stringify(k)}`);
      }
    });
  }

  test('keys of one row share a height, also with a wrapped name', async () => {
    const keys = await roomKeys('longnames', 'guest', 900);
    const rows = Map.groupBy(keys, k => k.top);
    for (const row of rows.values()) assert.equal(new Set(row.map(k => k.h)).size, 1, JSON.stringify(row));
  });

  test('plug and socket icons draw the outline glyph on key and sheet, any other configured icon stays', async () => {
    const target = { id: 'room-keys', host: 'ha', screen: 'ha', theme: 'light', w: 600, h: 400, dpr: 1, key: 'room-keys-icons' };
    const page = await openPage(browser, target, bundle);
    const out = await page.evaluate(() => {
      const base = { kind: 'outlet', id: 'switch.x', name: 'Plug', title: 'Plug', state: 'On', form: 'key', on: true, led: true, glyph: 'outlet' };
      return ['mdi:power-plug', 'mdi:power-socket-eu', 'mdi:water-boiler', 'mdi:sofa'].map(icon => [icon,
        /ha-icon/.test(keyHtml({ ...base, icon })), /ha-icon/.test(sheetKeyIcon({ ...base, icon }))]);
    });
    for (const [icon, key, sheet] of out) {
      const want = !/^mdi:power-/.test(icon);
      assert.ok(key === want && sheet === want, `${icon}: ${want ? 'the configured icon' : 'our outline glyph'} on key and sheet`);
    }
    await page.context().close();
  });
});
