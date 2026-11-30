// Tiles (headless Chromium): one bordered tile has one size. A key of the security glance and a key of a room
// card, side by side in one page, share min height, padding and the sizes of name and state.
// Run: node --test tests/tile-metrics-browser.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadChromium, ROOT } from '../tools/demo-lib.mjs';
import { openPage, mount, settle } from './lib/layout-matrix.mjs';

let browser, bundle;
before(async () => {
  bundle = join(mkdtempSync(join(tmpdir(), 'tile-metrics-')), 'grafit-card.js');
  execFileSync('python3', ['tools/build-card.py', '--out', bundle, '--code-gzip-kb', '999'], { cwd: ROOT, stdio: 'pipe' });
  browser = await (await loadChromium()).launch({ headless: true });
});
after(async () => { if (browser) await browser.close(); });

// both cards share one section (one width class, so one --body); the wall case is a 1920 px Home Assistant view (type steps to the large screen form); the wall host itself cannot mount two cards in one page
const TARGETS = [
  { id: 'phone', host: 'ha', screen: 'ha', theme: 'light', w: 390, h: 900, columns: 1, sections: 1, sidebar: 'none' },
  { id: 'desktop', host: 'ha', screen: 'ha', theme: 'dark', w: 1440, h: 900, columns: 1, sections: 1, sidebar: 'collapsed' },
  { id: 'wall', host: 'ha', screen: 'ha', theme: 'dark', w: 1920, h: 1080, columns: 1, sections: 1, sidebar: 'none' },
];

for (const t of TARGETS) {
  test(`at ${t.w} px (${t.id}, Home Assistant shell) a security tile and a room tile have the same metrics`, async () => {
    const target = { ...t, dpr: 1, key: `tile-${t.id}` };
    const page = await openPage(browser, target, bundle);
    try {
      await mount(page, { household: 'family', target, palette: 'grafit', mix: [
        { tag: 'grafit-glance', section: 0, conf: { topic: 'security' } },
        { tag: 'grafit-room', section: t.sections > 1 ? 1 : 0, conf: { area: 'bedroom' } },
      ] });
      await settle(page);
      const m = await page.evaluate(() => {
        const pick = key => {
          const cs = getComputedStyle(key), n = getComputedStyle(key.querySelector('.kn')), s = getComputedStyle(key.querySelector('.ks'));
          return { h: Math.round(key.getBoundingClientRect().height), min: cs.minBlockSize, pad: [cs.paddingTop, cs.paddingBottom, cs.paddingLeft, cs.paddingRight].join(' '), name: n.fontSize, state: s.fontSize };
        };
        const [glance, room] = window.__cards.map(c => c.shadowRoot);
        const g = glance.querySelector('.gk .key'), r = room.querySelector('.rm-grid .key');
        return g && r ? { sec: pick(g), room: pick(r) } : { missing: !g ? 'security key' : 'room key' };
      });
      assert.ok(!m.missing, `no ${m.missing} rendered`);
      assert.equal(m.sec.min, m.room.min, `min height ${JSON.stringify(m)}`);
      assert.equal(m.sec.pad, m.room.pad, `padding ${JSON.stringify(m)}`);
      assert.equal(m.sec.name, m.room.name, `name size ${JSON.stringify(m)}`);
      assert.equal(m.sec.state, m.room.state, `state size ${JSON.stringify(m)}`);
    } finally { await page.context().close(); }
  });
}
