// Key width in a room card and measured in a real browser at 1440 px with the climate view of a demo household.
// Run: node --test tests/room-width.test.mjs   (needs headless Chromium, builds the card)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadChromium, ROOT } from '../tools/demo-lib.mjs';
import { openPage, mount, settle } from './lib/layout-matrix.mjs';

let browser, bundle;
before(async () => {
  bundle = join(mkdtempSync(join(tmpdir(), 'gc-roomw-')), 'grafit-card.js');
  execFileSync('python3', [`${ROOT}tools/build-card.py`, '--out', bundle, '--code-gzip-kb', '999'], { stdio: 'ignore' });
  browser = await (await loadChromium()).launch({ headless: true });
});
after(async () => { if (browser) await browser.close(); });

// the room cards of the climate view of a demo household, spread over `columns` section columns of a 1440 px page (the sidebar narrows them)
async function climateRooms(household, columns, sidebar = 'none', allKinds = false) {
  const target = { key: `roomw-${household}-${columns}-${sidebar}`, id: 'roomw', host: 'ha', screen: 'ha', theme: 'light', w: 1440, h: 900, columns, sections: columns, sidebar };
  const page = await openPage(browser, target, bundle);
  try {
    const cards = await page.evaluate(async h => {
      const view = await GrafitViewStrategy.generate({ view: 'climate', options: { demo: h } }, {});
      return view.sections.flatMap(s => s.cards).flatMap(c => c.cards || [c]).filter(c => c.type === 'custom:grafit-room');
    }, household);
    assert.ok(cards.length > 0, `${household}: the climate view has room cards`);
    const mix = cards.map((c, i) => ({ tag: 'grafit-room', section: i % columns, conf: { area: c.area, kinds: allKinds ? undefined : c.kinds, climate: false, sentence: false } }));
    await mount(page, { household, target, palette: 'grafit', phase: 'day', mix, key: target.key });
    await settle(page);
    return await page.evaluate(() => window.__cards.map(e => {
      const keys = [...e.shadowRoot.querySelectorAll('.rm-grid .key')], g = e.shadowRoot.querySelector('.rm-grid');
      const box = e.getBoundingClientRect(), rows = new Set(keys.map(k => Math.round(k.getBoundingClientRect().top)));
      return { area: e.config && e.config.area, card: box.width, n: keys.length, perRow: keys.length / Math.max(1, rows.size), keys: keys.map(k => {
        const r = k.getBoundingClientRect(), cs = getComputedStyle(k);
        return r.width - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) - parseFloat(cs.borderLeftWidth) - parseFloat(cs.borderRightWidth);
      }), grid: g && getComputedStyle(g).gridTemplateColumns.split(' ').length };
    }));
  } finally { await page.context().close(); }
}

for (const household of ['family', 'flat', 'longnames']) {
  test(`${household} climate view at 1440 px: no key is narrower than 160 px of content, one or two keys grow and at most two share a row`, async () => {
    const rooms = await climateRooms(household, 1);
    for (const r of rooms) {
      for (const w of r.keys) assert.ok(w >= 159.5, `${r.area}: a key of ${w} px content in a card of ${r.card} px (${r.n} keys)`);
      if (r.n === 1) assert.equal(r.grid, 1, `${r.area}: a lone key fills the card's width`);
      assert.ok(r.n !== 1 || r.keys[0] >= r.card - 70, `${r.area}: a lone key of ${r.keys[0]} px content in a card of ${r.card} px`);
      if (r.n === 2) {
        assert.equal(r.grid, 2, `${r.area}: the keys use the width`);
        // the keys fill the card's content width (minus the gap): no key is a tile of its own narrow column
        const used = r.keys.reduce((a, b) => a + b + 22, 0) + 8 * (r.n - 1);
        assert.ok(used >= r.card - 40, `${r.area}: keys use ${used} of ${r.card} px`);
      }
    }
    assert.ok(rooms.some(r => r.n <= 2), `${household}: a room with one or two keys is in the view`);
  });
}

// the section columns a strategy view gets at 1440 px: 3 columns beside the full sidebar (about 370 px), 4 beside the collapsed one (about 330 px)
for (const [columns, sidebar] of [[3, 'full'], [4, 'collapsed']]) for (const household of ['family', 'flat', 'longnames']) {
  test(`${household} climate view in ${columns} section columns at 1440 px: no key is narrower than 160 px of content`, async () => {
    const rooms = await climateRooms(household, columns, sidebar, true);   // the climate view's rooms with all their keys: rooms of 3 and more keys are the case that stayed narrow
    assert.ok(rooms.some(r => r.card >= 260 && r.card < 600), `${household}: cards of 260 to 599 px are measured (${rooms.map(r => Math.round(r.card))})`);
    assert.ok(rooms.some(r => r.n >= 3), `${household}: a room with 3 or more keys is measured`);
    for (const r of rooms) if (r.card >= 260) for (const w of r.keys) assert.ok(w >= 159.5, `${r.area}: a key of ${w} px content in a card of ${r.card} px (${r.n} keys)`);
  });
}
