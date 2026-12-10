// grafit-cameras in a sections host: the Security view and a room view show every camera as a tile that stays inside the card, keeps the
// 16:9 picture and readable captions in every theme and day phase, opens more-info on a tap, never leaks into a room key grid, and refreshes
// the stills only while on screen.
// Run: node --test tests/cameras-browser.test.mjs   (needs headless Chromium, builds the card)
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadChromium, ROOT } from '../tools/demo-lib.mjs';
import { openHa, mountView } from './lib/ha-sections.mjs';
import { PHASES } from './lib/layout-matrix.mjs';

let browser, bundle;
before(async () => {
  bundle = join(mkdtempSync(join(tmpdir(), 'gc-cameras-')), 'grafit-card.js');
  execFileSync('python3', [`${ROOT}tools/build-card.py`, '--out', bundle, '--code-gzip-kb', '999'], { stdio: 'ignore' });
  browser = await (await loadChromium()).launch({ headless: true });
});
after(async () => { if (browser) await browser.close(); });

const SCREENS = { phone: { w: 390, h: 844, sidebar: 'none' }, desktop: { w: 1440, h: 900, sidebar: 'collapsed' } };

// a page with the scripts household at a phase and theme, the strategy's view mounted in the sections host
async function open({ screen, phase = 'day', dark = false, view = 'security', options = { cameras: true }, install = false }) {
  const page = await openHa(browser, { ...SCREENS[screen], bundle });
  if (install) await page.clock.install({ time: new Date(PHASES[phase]) }); else await page.clock.setFixedTime(new Date(PHASES[phase]));
  await page.evaluate(async ({ now, dark, view, options }) => {
    window.__hass = { ...demoWorld('scripts', { now: new Date(now) }).hass, themes: { darkMode: dark } };
    window.__ha.gridConfig = true;   // grid_options of the cards count, as in Home Assistant
    window.__view = JSON.parse(JSON.stringify(await GrafitViewStrategy.generate({ view, options }, window.__hass)));
  }, { now: PHASES[phase], dark, view, options });
  await page.evaluate(() => { window.__moreInfo = []; document.addEventListener('hass-more-info', e => window.__moreInfo.push(e.detail.entityId), true); });
  const view_ = await page.evaluate(() => window.__view);
  await mountView(page, view_, install ? 500 : 2500);
  await page.waitForFunction(() => [...document.querySelectorAll('grafit-cameras')].every(c => c.shadowRoot && [...c.shadowRoot.querySelectorAll('img')].every(i => i.complete)), null, { timeout: 10000 });
  return page;
}

// runs in the page: what the user sees of the first camera card
function measure() {
  const host = document.querySelector('grafit-cameras'), root = host.shadowRoot, cams = root.querySelector('.cams'), cs = getComputedStyle(cams);
  const r = cams.getBoundingClientRect(), pad = k => parseFloat(cs[k]) || 0;
  const edge = { left: r.left + pad('paddingLeft'), right: r.right - pad('paddingRight') };
  const box = e => { const b = e.getBoundingClientRect(); return { left: b.left, right: b.right, top: b.top, bottom: b.bottom, width: b.width, height: b.height }; };
  const lum = c => { const [r, g, b] = c.map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const rgba = s => (s.match(/[\d.]+/g) || []).map(Number);
  const bg = el => { for (let n = el; n; n = n.parentElement || (n.getRootNode() && n.getRootNode().host)) { const c = rgba(getComputedStyle(n).backgroundColor); if (c.length >= 3 && (c.length === 3 || c[3] === 1)) return c.slice(0, 3); } return [255, 255, 255]; };
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const tiles = [...root.querySelectorAll('.cam')].map(t => {
    const n = t.querySelector('.cam-n'), s = t.querySelector('.cam-s'), pic = t.querySelector('.cam-pic'), img = t.querySelector('img');
    const back = bg(t);
    return { id: t.dataset.p, box: box(t), pic: pic && box(pic), imgW: img ? img.naturalWidth : -1,
      n: { sw: n.scrollWidth, cw: n.clientWidth, h: n.getBoundingClientRect().height, lh: parseFloat(getComputedStyle(n).lineHeight) || n.getBoundingClientRect().height },
      s: { sw: s.scrollWidth, cw: s.clientWidth, box: box(s) },
      contrastN: ratio(rgba(getComputedStyle(n).color).slice(0, 3), back), contrastS: ratio(rgba(getComputedStyle(s).color).slice(0, 3), back) };
  });
  return { cards: document.querySelectorAll('grafit-cameras').length, edge, tiles, h3: root.querySelectorAll('h3').length };
}
const inside = (a, b, tol = 0.5) => a.left >= b.left - tol && a.right <= b.right + tol && a.top >= b.top - tol && a.bottom <= b.bottom + tol;

describe('camera tiles in the Security view', { concurrency: true }, () => {
  for (const screen of Object.keys(SCREENS)) for (const dark of [false, true]) for (const phase of ['morning', 'day', 'evening', 'night']) {
    test(`${screen} ${dark ? 'dark' : 'light'} ${phase}: tiles inside the card edge, 16:9 pictures, readable captions, one tap one more-info`, async () => {
      const page = await open({ screen, phase, dark });
      try {
        const m = await page.evaluate(measure);
        assert.equal(m.cards, 1); assert.equal(m.tiles.length, 12);
        for (const t of m.tiles) {
          assert.ok(t.box.left >= m.edge.left - 0.5 && t.box.right <= m.edge.right + 0.5, `${t.id} inside the edge: ${t.box.left}..${t.box.right} vs ${m.edge.left}..${m.edge.right}`);
          assert.ok(t.box.height >= 48, `${t.id} height ${t.box.height}`);
          assert.ok(inside(t.pic, t.box), `${t.id} picture inside the tile`);
          assert.ok(Math.abs(t.pic.width / t.pic.height - 16 / 9) < 0.02, `${t.id} ratio ${t.pic.width / t.pic.height}`);
          assert.ok(t.imgW > 0, `${t.id} image loaded`);
          assert.ok(t.n.sw <= t.n.cw + 1 && t.n.h <= 2 * t.n.lh + 1, `${t.id} name fits: ${t.n.sw}/${t.n.cw}, ${t.n.h}`);
          assert.ok(t.s.sw <= t.s.cw + 1 && inside(t.s.box, t.box), `${t.id} state fits`);
          assert.ok(t.contrastN >= 4.5 && t.contrastS >= 4.5, `${t.id} contrast ${t.contrastN.toFixed(2)} / ${t.contrastS.toFixed(2)}`);
        }
        for (let i = 0; i < m.tiles.length; i++) for (let j = i + 1; j < m.tiles.length; j++) {
          const a = m.tiles[i].box, b = m.tiles[j].box;
          const w = Math.min(a.right, b.right) - Math.max(a.left, b.left), h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
          assert.ok(!(w > 0 && h > 0 && w * h > 0.5), `${m.tiles[i].id} overlaps ${m.tiles[j].id}`);
        }
        const rows = new Map();
        for (const t of m.tiles) rows.set(Math.round(t.box.top), [...(rows.get(Math.round(t.box.top)) || []), t]);
        if (screen === 'phone') assert.equal(new Set(m.tiles.map(t => Math.round(t.box.left))).size, 1, 'one tile per row');
        else {
          assert.ok(Math.max(...[...rows.values()].map(r => r.length)) >= 3, 'three or more in a row');
          for (const r of rows.values()) assert.ok(r.every(t => Math.abs(t.box.width - r[0].box.width) <= 1), 'equal widths in a row');
        }
        // a tap on the first tile: exactly one more-info of that entity
        const first = m.tiles[0];
        await page.evaluate(() => document.querySelector('grafit-cameras').shadowRoot.querySelector('.cam').scrollIntoView({ block: 'center' }));
        await page.evaluate(() => document.querySelector('grafit-cameras').shadowRoot.querySelector('.cam').click());
        assert.deepEqual(await page.evaluate(() => window.__moreInfo), [first.id]);
        // no key of any room card is a camera or an image
        const keys = await page.evaluate(() => {   // the room cards sit inside the shadow root of the columns container
          const out = [], walk = root => { for (const e of root.querySelectorAll('*')) { if (e.localName === 'grafit-room' && e.shadowRoot) out.push(...[...e.shadowRoot.querySelectorAll('[data-hold],[data-p]')].map(k => k.dataset.hold || k.dataset.p)); if (e.shadowRoot) walk(e.shadowRoot); } };
          walk(document);
          return out;
        });
        assert.ok(keys.length > 0 && keys.every(id => !/^(camera|image)\./.test(id)), keys.join());
        assert.deepEqual(page.__errors, []);
      } finally { await page.context().close(); }
    });
  }
});

describe('camera card in the other views', () => {
  test('a room view: one camera card, six tiles, no group headings', async () => {
    const page = await open({ screen: 'desktop', view: 'room-garden' });
    try {
      const m = await page.evaluate(measure);
      assert.equal(m.cards, 1); assert.equal(m.tiles.length, 6); assert.equal(m.h3, 0);
      for (const t of m.tiles) {
        assert.ok(t.box.left >= m.edge.left - 0.5 && t.box.right <= m.edge.right + 0.5, `${t.id} inside the edge`);
        assert.ok(inside(t.pic, t.box) && Math.abs(t.pic.width / t.pic.height - 16 / 9) < 0.02, `${t.id} picture`);
      }
      assert.deepEqual(page.__errors, []);
    } finally { await page.context().close(); }
  });

  test('cameras off: no camera card and no picture in any Grafit card', async () => {
    const page = await open({ screen: 'desktop', options: { cameras: false } });
    try {
      const r = await page.evaluate(() => ({ cards: document.querySelectorAll('grafit-cameras').length,
        imgs: [...document.querySelectorAll('*')].filter(e => e.localName.startsWith('grafit-') && e.shadowRoot).reduce((n, e) => n + e.shadowRoot.querySelectorAll('img').length, 0) }));
      assert.deepEqual(r, { cards: 0, imgs: 0 });
    } finally { await page.context().close(); }
  });

  test('refresh: a still is fetched again every 10 s on screen, not while the card is hidden', async () => {
    const page = await openHa(browser, { ...SCREENS.desktop, bundle });
    const urls = [];
    await page.route('**/api/camera_proxy/**', r => { urls.push(r.request().url()); return r.fulfill({ contentType: 'image/png', body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAHnOcQAAAAABJRU5ErkJggg==', 'base64') }); });
    try {
      await page.clock.install({ time: new Date(PHASES.day) });
      await page.evaluate(() => {
        const w = demoWorld('scripts', { now: new Date() }).hass;
        const doorbell = w.states['camera.doorbell'];
        w.states['camera.doorbell'] = { ...doorbell, attributes: { ...doorbell.attributes, entity_picture: '/api/camera_proxy/camera.doorbell?token=a' } };
        window.__hass = { ...w, themes: { darkMode: false } };
      });
      await mountView(page, { type: 'sections', max_columns: 4, sections: [{ type: 'grid', column_span: 4, cards: [{ type: 'custom:grafit-cameras', cameras: false, include: ['camera.doorbell'], grid_options: { columns: 'full' } }] }] }, 300);
      await page.clock.runFor(100);
      await page.waitForTimeout(300);
      const first = urls.length;
      assert.ok(first >= 1, 'the first still was requested');
      await page.clock.runFor(10000); await page.waitForTimeout(300);
      await page.clock.runFor(10000); await page.waitForTimeout(300);
      assert.ok(urls.length > first, `refreshed: ${first} then ${urls.length}`);
      assert.match(urls[urls.length - 1], /grafit_t=\d+/);
      // out of sight: no more requests
      await page.evaluate(() => { document.querySelector('grafit-cameras').style.display = 'none'; });
      await page.waitForTimeout(500);
      await page.clock.runFor(1000);
      const hidden = urls.length;
      await page.clock.runFor(30000); await page.waitForTimeout(300);
      assert.equal(urls.length, hidden, 'a hidden card does not fetch');
    } finally { await page.context().close(); }
  });
});
