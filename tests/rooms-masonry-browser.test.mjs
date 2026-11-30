// The rooms view of the strategy in a real browser (headless Chromium, the built bundle, HA's sections view from tests/lib/ha-sections.mjs):
// the room cards of one floor fill the columns without a hole, also when one card is three times as tall as the others and there are many rooms
// (the search for the column of every card used to stop in a poor local optimum there). The floor heading still starts a new block.
// Run: node --test tests/rooms-masonry-browser.test.mjs
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadChromium, ROOT } from '../tools/demo-lib.mjs';
import { openHa, mountView, measureAllColumns } from './lib/ha-sections.mjs';

let browser, bundle;
before(async () => {
  bundle = join(mkdtempSync(join(tmpdir(), 'gc-rmas-')), 'grafit-card.js');
  execFileSync('python3', [`${ROOT}tools/build-card.py`, '--out', bundle, '--code-gzip-kb', '999'], { stdio: 'ignore' });
  browser = await (await loadChromium()).launch({ headless: true });
});
after(async () => { if (browser) await browser.close(); });

// lights per room: one room with 12 lights is capped at about three times the height of a room with one light
const GROUND = [1, 1, 2, 3, 2, 2, 12, 2, 3, 1, 3, 2], UPPER = [2, 1, 3];
const HOLE = 120;

// invented rooms on two floors, every light its own device in its room
function setHouse(counts) {
  const states = {}, entities = {}, devices = {}, areas = {}, floors = { g: { floor_id: 'g', name: 'Erdgeschoss', level: 0 }, u: { floor_id: 'u', name: 'Obergeschoss', level: 1 } };
  counts.forEach((list, f) => list.forEach((n, i) => {
    const room = `${f}_${i}`;
    areas[room] = { area_id: room, name: `Raum ${f}-${String(i + 1).padStart(2, '0')}`, floor_id: f ? 'u' : 'g', icon: null, labels: [] };
    for (let k = 0; k < n; k++) {
      const id = `light.r${room}_${k}`;
      states[id] = { entity_id: id, state: 'off', attributes: { friendly_name: `Lampe ${k + 1}`, supported_color_modes: ['onoff'] }, last_changed: '2026-11-24T10:00:00Z', last_updated: '2026-11-24T10:00:00Z' };
      entities[id] = { entity_id: id, device_id: `d${room}_${k}`, area_id: null, labels: [], hidden: false, entity_category: null, name: null, icon: null, platform: 'demo' };
      devices[`d${room}_${k}`] = { id: `d${room}_${k}`, area_id: room, name: `Lampe ${k + 1}`, name_by_user: null, labels: [] };
    }
  }));
  window.__hass = { states, entities, devices, areas, floors, themes: { darkMode: false }, locale: { language: 'de' }, language: 'de', user: { is_admin: true, name: 'T' },
    callService() {}, callApi: async () => [], callWS: async () => ({}), connection: { subscribeMessage: async () => () => {} } };
}

describe('rooms view without holes', { concurrency: true }, () => {
  for (const [w, sidebar] of [[1280, 'none'], [1440, 'full']]) {
    test(`at ${w} px (${sidebar} sidebar): no column ends more than ${HOLE} px above another in a floor block, the floors stack`, async () => {
      const page = await openHa(browser, { w, h: 900, sidebar, bundle });
      try {
        await page.evaluate(setHouse, [GROUND, UPPER]);
        const view = await page.evaluate(async () => JSON.parse(JSON.stringify(await GrafitViewStrategy.generate({ view: 'rooms', options: {} }, window.__hass))));
        await mountView(page, view, 2500);
        // the first layout may run on heights that are not final (the kept assignment moves only for a gain of a key): assign again on the final
        // heights, as a width change does, so the rule under test is the search for the columns and not the timing of the first paint
        await page.evaluate(() => { for (const e of window.__ha.cards) if (e.tagName === 'GRAFIT-COLUMNS') { e._col = null; e._apply(); } });
        await page.waitForTimeout(300);
        const blocks = await page.evaluate(measureAllColumns);
        assert.equal(blocks.length, 2, 'one block per floor');
        const tops = await page.evaluate(() => window.__ha.cards.filter(e => e.tagName === 'GRAFIT-COLUMNS').map(e => e.getBoundingClientRect().top));
        assert.ok(tops[1] > tops[0] + blocks[0].hostH, 'the second floor starts below the first block');
        // the ground floor holds the many rooms and the tall card; the upper floor has too few rooms for the question
        const m = blocks[0], byCol = new Map();
        assert.equal(m.columns, 3, 'three columns');
        for (const it of m.items) { const k = Math.round(it.left); byCol.set(k, Math.max(byCol.get(k) || 0, it.top + it.height)); }
        const ends = [...byCol.values()], hole = Math.max(...ends) - Math.min(...ends);
        assert.equal(byCol.size, 3, 'every column holds cards');
        assert.ok(hole <= HOLE, `column ends ${ends.map(Math.round)} differ by ${Math.round(hole)} px`);
        assert.deepEqual(page.__errors, []);
      } finally { await page.context().close(); }
    });
  }
});
