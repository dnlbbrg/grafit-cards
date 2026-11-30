// The media card at full width of a sections view (1440 and 1024 px): a paused player without cover or title and 15 players.
// Two top aligned columns, the transport keys are four equal keys in one row, '+N more' is a row.
// Run: node --test tests/media-wide.test.mjs   (needs headless Chromium, builds the card)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadChromium, ROOT } from '../tools/demo-lib.mjs';
import { openPage, mount, settle } from './lib/layout-matrix.mjs';
import { ALLOW, guards } from './lib/layout-guards.mjs';

let browser, bundle;
before(async () => {
  bundle = join(mkdtempSync(join(tmpdir(), 'gc-mediawide-')), 'grafit-card.js');
  execFileSync('python3', [`${ROOT}tools/build-card.py`, '--out', bundle, '--code-gzip-kb', '999'], { stdio: 'ignore' });
  browser = await (await loadChromium()).launch({ headless: true });
});
after(async () => { if (browser) await browser.close(); });

for (const w of [1440, 1024]) {
  test(`media card at ${w} px full width: two top aligned columns, four equal keys in a row, one slider form, +N is a 48 px row, guards 17, 18, 19 stay quiet`, async () => {
    const target = { key: `media-wide-${w}`, id: 'media-wide', host: 'ha', screen: 'ha', theme: 'light', w, h: 900, columns: 1, sidebar: 'collapsed' };
    const c = { household: 'longnames', target, palette: 'grafit', phase: 'day', grid: { columns: 12, rows: 0 }, card: { tag: 'grafit-media' }, key: target.key };
    const page = await openPage(browser, target, bundle);
    try {
      await mount(page, c);
      // the main player pauses and loses its title and cover
      await page.evaluate(() => {
        const e = window.__card, d = e._demo, id = e.players()[0].id;
        const { media_title, media_artist, media_duration, media_position, entity_picture, media_image_url, ...rest } = d.states[id].attributes;
        d.put(id, 'paused', rest); d.snapshot(); e.hass = d.api;
      });
      await settle(page);
      const r = await page.evaluate(guards, { allow: ALLOW, target, c });
      assert.deepEqual(r.fails.filter(f => [17, 18, 19].includes(f.g)), []);
      const m = await page.evaluate(() => {
        const root = window.__card.root, np = root.querySelector('.np'), box = e => e.getBoundingClientRect();
        const keys = [...np.querySelectorAll('.keys .key')].map(k => ({ h: box(k).height, w: box(k).width, top: Math.round(box(k).top), clipped: k.scrollWidth > k.clientWidth, icon: !!k.querySelector('svg') && box(k.querySelector('svg')).width > 0, first: k.firstElementChild.localName }));
        const more = root.querySelector('.pmore'), row = root.querySelector('button.it'), right = root.querySelector('.pcol');
        const th = box(root.querySelector('.slider .th')), trk = box(root.querySelector('.slider .trk')), rowName = getComputedStyle(row.querySelector('b'));
        return { npTop: box(np).top, rightTop: box(right).top, keys, rowH: box(row).height, rowFont: parseFloat(rowName.fontSize), body: parseFloat(getComputedStyle(root.querySelector('.screen')).fontSize),
          more: { h: box(more).height, w: box(more).width, row: box(row).width, text: more.textContent },
          list: box(root.querySelector('.pl')).right, listLeft: box(root.querySelector('.pl')).left, both: box(root.querySelector('.both')).right, thumb: [th.width, th.height], track: trk.height };
      });
      assert.ok(Math.abs(m.npTop - m.rightTop) <= 1, `columns are top aligned: ${m.npTop} vs ${m.rightTop}`);
      assert.equal(m.keys.length, 4);
      assert.equal(new Set(m.keys.map(k => k.top)).size, 1, 'four keys in one row');
      for (const k of m.keys) { assert.ok(k.h >= 48, `key ${k.h}`); assert.ok(!k.clipped); assert.ok(k.icon); assert.equal(k.first, 'svg', 'icon on the start side'); }
      assert.ok(Math.max(...m.keys.map(k => k.w)) - Math.min(...m.keys.map(k => k.w)) < 1, 'keys are equally wide');
      assert.ok(m.rowH >= 48, `list row ${m.rowH}`);
      assert.ok(m.rowFont >= m.body - 1, `list type ${m.rowFont} against body ${m.body}`);
      assert.ok(m.more.h >= 48, `+N row ${m.more.h}`);
      assert.ok(Math.abs(m.more.w - m.more.row) < 2, 'the +N row is as wide as the list rows');
      assert.match(m.more.text, /\+\d+/);
      assert.ok(m.both < m.listLeft, 'the volume and step block sit under the transport, left of the player list');
      assert.deepEqual(m.thumb.map(Math.round), [20, 20]);
      assert.equal(m.track, 6);
    } finally { await page.context().close(); }
  });
}
