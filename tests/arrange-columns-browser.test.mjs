// Arrange mode of grafit-columns in a real browser (headless Chromium, the built bundle, HA's sections view from tests/lib/ha-sections.mjs).
// The controller of 87b-arrange.js is reduced to a stub on the real object: it holds `on`, `seg`, the pending room order and its subscribers, and
// records every commit. What is asserted is what the user sees: handle rects against the card they sit in, the reading order of the card rects,
// gaps and overlaps, touch hold against swipe, the Tab order of the handles, reduced motion. Run: node --test tests/arrange-columns-browser.test.mjs
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadChromium, ROOT } from '../tools/demo-lib.mjs';
import { openHa, generate, mountView } from './lib/ha-sections.mjs';

let browser, bundle;
before(async () => {
  bundle = join(mkdtempSync(join(tmpdir(), 'gc-arr-')), 'grafit-card.js');
  execFileSync('python3', [`${ROOT}tools/build-card.py`, '--out', bundle, '--code-gzip-kb', '999'], { stdio: 'ignore' });
  browser = await (await loadChromium()).launch({ headless: true });
});
after(async () => { if (browser) await browser.close(); });

const ROW_GAP = 24;

// runs in the page: the controller stand-in (the real one: card/src/87b-arrange.js); the strings of the arrange namespace are the real ones (04-strings-de-arrange.js, the page is German)
function installArrange(on) {
  Object.assign(Arrange, {   // the bundle's real controller, with the room order and the commit reduced to what this file asserts
    on, seg: location.pathname.split('/')[1], pending: { rooms: null }, base: null, log: [], subs: new Set(),
    order(kind, area, current) { return this.pending.rooms || current; },
    commit(kind, area, full) { this.log.push({ kind, area, full: full.slice() }); this.pending.rooms = full.slice(); this.subs.forEach(f => f()); },
    subscribe(f) { this.subs.add(f); return () => this.subs.delete(f); },
  });
  // what the user sees: the item boxes with their rects, and the room ids by their rects (top, then left: the reading order of a masonry)
  window.__cont = () => window.__ha.cards.find(e => e.tagName === 'GRAFIT-COLUMNS');
  window.__boxes = () => [...window.__cont().shadowRoot.querySelectorAll('.it')].map((b, i) => ({ b, i, r: b.getBoundingClientRect(), rid: b.dataset.rid || null }));
  window.__reading = () => window.__boxes().filter(x => x.rid).sort((a, b) => Math.round(a.r.top) - Math.round(b.r.top) || a.r.left - b.r.left).map(x => x.rid);
}

async function open(w, h, house, { arrange = true } = {}) {
  const page = await openHa(browser, { w, h, sidebar: 'none', bundle });
  const view = await generate(page, { house, view: 'home' });
  await page.evaluate(installArrange, arrange);
  await mountView(page, view, 2500);
  const rooms = view.sections[0].cards[0].cards.filter(c => c.type === 'custom:grafit-room').map(c => c.area);
  return { page, view, rooms };
}


const centre = (page, rid) => page.evaluate(id => { const r = window.__boxes().find(x => x.rid === id).r; return { x: r.left + r.width / 2, y: r.top + 24 }; }, rid);
const readOrder = page => page.evaluate(() => window.__reading());
const commits = page => page.evaluate(() => Arrange.log.map(l => l.full));
const move = (order, from, to) => { const o = order.slice(); const [x] = o.splice(from, 1); o.splice(to, 0, x); return o; };

// no two cards overlap and the gap between neighbours of a column is the row gap of the sections view
async function assertPlaced(page, label) {
  const r = await page.evaluate(() => window.__boxes().map(x => ({ i: x.i, l: x.r.left, t: x.r.top, w: x.r.width, h: x.r.height })));
  for (const a of r) for (const b of r) {
    if (a.i >= b.i) continue;
    const apart = a.l + a.w <= b.l + 1 || b.l + b.w <= a.l + 1 || a.t + a.h <= b.t + 1 || b.t + b.h <= a.t + 1;
    assert.ok(apart, `${label}: items ${a.i} and ${b.i} overlap`);
  }
  const cols = new Map();
  for (const a of r) { const k = Math.round(a.l); cols.set(k, [...(cols.get(k) || []), a]); }
  for (const col of cols.values()) {
    col.sort((a, b) => a.t - b.t);
    col.forEach((a, j) => {
      if (!j) return;
      const gap = a.t - (col[j - 1].t + col[j - 1].h);
      // the glance sits 8 px under the Home card, every other neighbour a row gap away
      assert.ok(Math.abs(gap - ROW_GAP) <= 1 || (col[j - 1].i === 0 && a.i === 1 && Math.abs(gap - 8) <= 1), `${label}: ${gap} px between items ${col[j - 1].i} and ${a.i}`);
    });
  }
}

const touchOf = async page => {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
  const send = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] });
  return send;
};

describe('arrange mode of grafit-columns', { concurrency: false }, () => {
  for (const [w, h] of [[390, 844], [1024, 768], [1440, 900]]) {
    for (const house of ['family', 'longnames']) {
      test(`handles at ${w}, ${house}: one per room card inside its surface and the viewport, none on the Home card or the glance, no card text under one`, async () => {
        const { page, rooms } = await open(w, h, house);
        try {
          await page.waitForTimeout(500);
          const m = await page.evaluate(() => {
            const out = { items: [], pad: [], vw: innerWidth };
            for (const b of window.__cont().shadowRoot.querySelectorAll('.it')) {
              const hs = b.querySelectorAll('.arr-h'), kid = b.lastElementChild, k = kid.getBoundingClientRect(), item = { type: kid.tagName, handles: hs.length };
              if (hs.length) {
                const c = hs[0].firstElementChild.getBoundingClientRect(), hit = hs[0].getBoundingClientRect();
                Object.assign(item, { c: { l: c.left, t: c.top, r: c.right, b: c.bottom }, hit: { w: hit.width, h: hit.height }, card: { l: k.left, t: k.top, r: k.right, b: k.bottom }, text: [], keys: [], area: b.dataset.rid });
                out.pad.push(getComputedStyle(b).getPropertyValue('--arr-pad').trim());
                // the text of the title and the readings as line boxes, so a wide flex box around a short name does not count
                for (const el of kid.shadowRoot ? kid.shadowRoot.querySelectorAll('.rm-title,.rm-read') : []) {
                  const rg = document.createRange(); rg.selectNodeContents(el);
                  for (const r of rg.getClientRects()) if (r.width > 0) item.text.push({ l: r.left, t: r.top, r: r.right, b: r.bottom, what: el.className });
                }
                // the key boxes (and the more button) of the card, as whole rects
                for (const el of kid.shadowRoot ? kid.shadowRoot.querySelectorAll('.key,.rm-more') : []) {
                  const r = el.getBoundingClientRect();
                  if (r.width > 0) item.keys.push({ l: r.left, t: r.top, r: r.right, b: r.bottom, what: el.className });
                }
              }
              out.items.push(item);
            }
            return out;
          });
          assert.equal(m.items.filter(x => x.handles).length, rooms.length, 'a handle for every room card');
          assert.ok(m.items.slice(0, 2).every(x => x.handles === 0), 'the Home card and the glance have no handle');
          assert.ok(m.items.every(x => x.handles <= 1));
          assert.deepEqual([...new Set(m.pad)], ['56px'], 'the container hands --arr-pad to the card');
          for (const x of m.items.filter(x => x.handles)) {
            assert.ok(x.hit.w >= 44 && x.hit.h >= 44, 'hit area 44');
            assert.ok(x.c.l >= x.card.l && x.c.r <= x.card.r && x.c.t >= x.card.t && x.c.b <= x.card.b, `${x.area}: the handle lies inside its card ${JSON.stringify([x.c, x.card])}`);
            assert.ok(x.c.l >= 0 && x.c.r <= m.vw, `${x.area}: inside the viewport`);
            assert.ok(Math.abs(x.card.r - x.c.r - 8) <= 1 && Math.abs(x.c.t - x.card.t - 8) <= 1, `${x.area}: 8 px from the top right corner of the card`);
            assert.ok(x.text.length, `${x.area}: the card has text to test against`);
            for (const tx of x.text) {
              const hit = tx.l < x.c.r && tx.r > x.c.l && tx.t < x.c.b && tx.b > x.c.t;
              assert.ok(!hit, `${x.area}: ${tx.what} text ${JSON.stringify(tx)} runs under the handle ${JSON.stringify(x.c)}`);
            }
            assert.ok(x.keys.length, `${x.area}: the card has keys to test against`);
            for (const ky of x.keys) {
              const hit = ky.l < x.c.r && ky.r > x.c.l && ky.t < x.c.b && ky.b > x.c.t;
              assert.ok(!hit, `${x.area}: key ${JSON.stringify(ky)} lies under the handle ${JSON.stringify(x.c)}`);
            }
          }
        } finally { await page.context().close(); }
      });
    }
  }

  test('without arrange mode, on another dashboard and for a preview card there is no handle and no outline', async () => {
    for (const mode of ['off', 'seg', 'preview']) {
      const { page, view } = await open(1280, 1000, 'family', { arrange: mode !== 'off' });
      try {
        if (mode === 'seg') await page.evaluate(() => { Arrange.seg = 'other'; Arrange.subs.forEach(f => f()); });
        if (mode === 'preview') {
          const stamp = c => ({ ...c, _grafit_preview: 1, ...(c.cards ? { cards: c.cards.map(stamp) } : {}) });
          await mountView(page, { ...view, sections: view.sections.map(s => ({ ...s, cards: s.cards.map(stamp) })) }, 2000);
        }
        const n = await page.evaluate(() => ({ h: window.__cont().shadowRoot.querySelectorAll('.arr-h').length, m: window.__cont().shadowRoot.querySelectorAll('[data-m]').length }));
        assert.deepEqual(n, { h: 0, m: 0 }, mode);
      } finally { await page.context().close(); }
    }
  });

  // the other cards keep their columns during a pointer drag, so the commit is the reading order of what the drop shows: the third room first,
  // the rest as they read after it made room (the first room moved down in its column)
  test('a mouse drag of the third room onto the first: one commit with the full order, the cards follow in reading order, nothing overlaps, the row gap holds', async () => {
    const { page, rooms } = await open(1280, 1000, 'family');
    try {
      assert.ok(rooms.length >= 4);
      const start = await readOrder(page), want = [start[2], start[1], start[0], ...start.slice(3)];
      assert.deepEqual(start.slice().sort(), rooms.slice().sort(), 'every room has a card');
      const a = await centre(page, start[2]), b = await centre(page, start[0]);
      await page.mouse.move(a.x, a.y);
      await page.mouse.down();
      for (let i = 1; i <= 10; i++) await page.mouse.move(a.x + (b.x - a.x) * i / 10, a.y + (b.y - a.y) * i / 10);
      await page.mouse.up();
      await page.waitForTimeout(500);
      assert.deepEqual(await commits(page), [want], 'one commit: the moved order');
      assert.deepEqual(await readOrder(page), want, 'the cards read in the new order');
      await assertPlaced(page, 'after the drop');
      const home = await page.evaluate(() => { const b = window.__boxes(), c = window.__cont().getBoundingClientRect(); return [b[0].r.left - c.left, b[0].r.top - c.top, b[1].r.left - c.left]; });
      assert.deepEqual(home.map(Math.round), [0, 0, 0], 'the Home card and the glance stay pinned in column 0');
      assert.deepEqual(page.__errors, []);
    } finally { await page.context().close(); }
  });

  test('a drag that ends where it began commits nothing and keeps the balanced layout', async () => {
    const { page } = await open(1280, 1000, 'family');
    try {
      const before = await page.evaluate(() => window.__boxes().map(x => [Math.round(x.r.left), Math.round(x.r.top)]));
      const start = await readOrder(page), a = await centre(page, start[1]);
      await page.mouse.move(a.x, a.y);
      await page.mouse.down();
      for (let i = 1; i <= 6; i++) await page.mouse.move(a.x + 30 * i / 6, a.y + 20 * i / 6);
      await page.mouse.up();
      await page.waitForTimeout(500);
      assert.deepEqual(await commits(page), []);
      assert.deepEqual(await page.evaluate(() => window.__boxes().map(x => [Math.round(x.r.left), Math.round(x.r.top)])), before, 'every card is where it was');
    } finally { await page.context().close(); }
  });

  test('touch: a 400 ms hold then a move lifts and reorders, a quick swipe scrolls the page and leaves the order alone', async () => {
    const { page } = await open(390, 2600, 'family');   // tall: an arranged room card shows all its keys, so two cards must fit the viewport
    try {
      const send = await touchOf(page), start = await readOrder(page), want = move(start, 1, 0);
      // the touch points must be on screen: the first card at the top
      const show = () => page.evaluate(id => { const r = window.__boxes().find(x => x.rid === id).b; scrollTo(0, scrollY + r.getBoundingClientRect().top - 40); }, start[0]);
      await show();
      await page.waitForTimeout(200);
      // swipe: no hold, 200 px up
      const before = await page.evaluate(() => scrollY), s = await centre(page, start[1]);
      await send('touchStart', s.x, s.y);
      for (let i = 1; i <= 10; i++) { await send('touchMove', s.x, s.y - 20 * i); await page.waitForTimeout(15); }
      await send('touchEnd');
      await page.waitForTimeout(400);
      assert.ok(await page.evaluate(() => scrollY) > before + 50, 'the swipe scrolled the page');
      assert.deepEqual(await commits(page), []);
      assert.deepEqual(await readOrder(page), start);
      await show();
      await page.waitForTimeout(200);
      // hold, then move: the second card goes to the place of the first
      const y0 = await page.evaluate(() => scrollY), a = await centre(page, start[1]), b = await centre(page, start[0]);
      await send('touchStart', a.x, a.y);
      await page.waitForTimeout(450);
      for (let i = 1; i <= 10; i++) { await send('touchMove', a.x + (b.x - a.x) * i / 10, a.y + (b.y - a.y) * i / 10); await page.waitForTimeout(15); }
      await send('touchEnd');
      await page.waitForTimeout(500);
      assert.deepEqual(await commits(page), [want]);
      assert.equal(await page.evaluate(() => scrollY), y0, 'the page did not scroll under the finger');
    } finally { await page.context().close(); }
  });

  test('keyboard: Space, ArrowRight twice, Space moves a room by two and announces it; Escape mid-move restores; the handles are tabbed in reading order', async () => {
    const { page } = await open(1280, 1000, 'family');
    try {
      const start = await readOrder(page), want = move(start, 0, 2);
      await page.evaluate(() => window.__cont().shadowRoot.querySelector('.arr-h[tabindex="0"]').focus());
      assert.equal(await page.evaluate(() => window.__cont().shadowRoot.activeElement.dataset.rid), start[0], 'the first handle in reading order takes focus');
      await page.keyboard.press('Space');
      await page.keyboard.press('ArrowRight');
      await page.keyboard.press('ArrowRight');
      const mid = await page.evaluate(() => ({ live: window.__cont().shadowRoot.querySelector('.live').textContent, pressed: window.__cont().shadowRoot.activeElement.getAttribute('aria-pressed'), at: window.__cont().shadowRoot.activeElement.dataset.rid }));
      assert.equal(mid.pressed, 'true');
      assert.equal(mid.at, start[0], 'focus stays on the moved handle');
      assert.match(mid.live, /Position 3 von \d+/);
      await page.keyboard.press('Space');
      await page.waitForTimeout(400);
      assert.deepEqual(await commits(page), [want]);
      assert.deepEqual(await readOrder(page), want);
      assert.match(await page.evaluate(() => window.__cont().shadowRoot.querySelector('.live').textContent), /abgelegt auf Position 3/);
      await assertPlaced(page, 'after the keyboard drop');
      // Tab walks the handles in reading order
      await page.evaluate(id => window.__boxes().find(x => x.rid === id).b.querySelector('.arr-h').focus(), want[0]);
      const walked = [await page.evaluate(() => window.__cont().shadowRoot.activeElement.dataset.rid)];
      for (let i = 1; i < want.length; i++) { await page.keyboard.press('Tab'); walked.push(await page.evaluate(() => window.__cont().shadowRoot.activeElement.dataset.rid)); }
      assert.deepEqual(walked.slice(0, want.length), want, 'the Tab order is the reading order');
      await page.keyboard.press('Shift+Tab');
      assert.equal(await page.evaluate(() => window.__cont().shadowRoot.activeElement.dataset.rid), want[want.length - 2], 'Shift+Tab goes back');
      // Escape restores the start order
      const now = await readOrder(page);
      await page.evaluate(id => window.__boxes().find(x => x.rid === id).b.querySelector('.arr-h').focus(), now[1]);
      await page.keyboard.press('Space');
      await page.keyboard.press('ArrowRight');
      await page.keyboard.press('Escape');
      await page.waitForTimeout(300);
      assert.deepEqual(await readOrder(page), now, 'Escape puts the card back');
      assert.equal((await commits(page)).length, 1, 'and commits nothing');
    } finally { await page.context().close(); }
  });

  test('the tab stop is the first room in reading order, not the first of the config, when another column starts higher', async () => {
    for (const w of [1280, 2100]) {   // widths at which the Home card's height puts another room's column higher than the first room of the config
      const { page } = await open(w, 1000, 'family');
      try {
        const r = await page.evaluate(() => {
          const A = window.__boxes().filter(x => x.rid), tab = A.filter(x => x.b.querySelector(':scope > .arr-h').tabIndex === 0);
          return { cfg: A[0].rid, tabs: tab.map(x => x.rid), first: window.__reading()[0] };
        });
        assert.notEqual(r.cfg, r.first, `${w}: the first room of the config is not first in reading order (the Home card is above it)`);
        assert.deepEqual(r.tabs, [r.first], `${w}: the one tab stop is the first room in reading order`);
      } finally { await page.context().close(); }
    }
  });

  test('reduced motion: the other cards slide after a move, except under reduced motion, where nothing is animated or transitioned', async () => {
    const { page } = await open(1280, 1000, 'family');
    try {
      const run = async () => {
        const start = await readOrder(page);
        await page.evaluate(id => window.__boxes().find(x => x.rid === id).b.querySelector('.arr-h').focus(), start[0]);
        await page.keyboard.press('Space');
        await page.keyboard.press('ArrowRight');
        const m = await page.evaluate(() => ({
          anim: window.__boxes().reduce((n, x) => n + x.b.getAnimations().length, 0),
          trans: [...window.__cont().shadowRoot.querySelectorAll('.it,.arr-h,.arr-h>span')].filter(e => parseFloat(getComputedStyle(e).transitionDuration) > 0).length,
        }));
        await page.keyboard.press('Escape');
        await page.waitForTimeout(300);
        return m;
      };
      assert.ok((await run()).anim > 0, 'with motion the neighbour slides into the vacated place');
      await page.emulateMedia({ reducedMotion: 'reduce' });
      assert.deepEqual(await run(), { anim: 0, trans: 0 });
    } finally { await page.context().close(); }
  });

  // Chrome on Android fires contextmenu during the hold of a long press; the page cancels it, so no menu, callout or selection can take the gesture
  test('a long press while arranging opens no browser menu: contextmenu is cancelled on a key, a room card and a room handle, and no text is selectable', async () => {
    const { page } = await open(1280, 1000, 'family');
    try {
      const r = await page.evaluate(() => {
        const room = window.__cont()._kids.find(k => k && k.localName === 'grafit-room'), key = room.root.querySelector('.rm-grid [data-rid]');
        const title = room.root.querySelector('.rm-title'), handle = window.__cont().shadowRoot.querySelector('.arr-h');
        const fire = el => { const e = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, composed: true, button: 2 }); el.dispatchEvent(e); return e.defaultPrevented; };
        return { key: fire(key.querySelector('.kn') || key), title: fire(title), handle: fire(handle.firstElementChild), select: [key, title, handle].map(el => getComputedStyle(el).userSelect) };
      });
      assert.deepEqual(r, { key: true, title: true, handle: true, select: ['none', 'none', 'none'] });
    } finally { await page.context().close(); }
  });

  test('the last container leaves the room the bar asks for (--grafit-arr-space)', async () => {
    const { page } = await open(1280, 1000, 'family');
    try {
      await page.evaluate(() => { document.documentElement.style.setProperty('--grafit-arr-space', '80px'); window.__cont()._apply(); });
      assert.equal(await page.evaluate(() => getComputedStyle(window.__cont()).paddingBottom), '80px');
    } finally { await page.context().close(); }
  });

  test('the grip glyph of a room handle is as big as the key grip: the dots span at least 10px of the 40px circle', async () => {
    const { page } = await open(1280, 1000, 'family');
    try {
      const g = await page.evaluate(() => { const p = window.__cont().shadowRoot.querySelector('.arr-h>span path').getBoundingClientRect(); return { w: p.width, h: p.height }; });
      assert.ok(g.w >= 10 && g.h >= 18, `the grip is ${g.w} x ${g.h}`);
    } finally { await page.context().close(); }
  });

  test('leaving arrange mode puts the balanced layout back and removes every handle', async () => {
    const { page } = await open(1280, 1000, 'family', { arrange: false });
    try {
      const rest = await page.evaluate(() => window.__boxes().map(x => [Math.round(x.r.left), Math.round(x.r.top)]));
      await page.evaluate(() => { Arrange.on = true; Arrange.subs.forEach(f => f()); });
      await page.waitForTimeout(300);
      assert.ok(await page.evaluate(() => window.__cont().shadowRoot.querySelectorAll('.arr-h').length) > 3);
      await page.evaluate(() => { Arrange.on = false; Arrange.subs.forEach(f => f()); });
      await page.waitForTimeout(300);
      assert.deepEqual(await page.evaluate(() => window.__cont().shadowRoot.querySelectorAll('.arr-h,[data-m]').length), 0);
      assert.deepEqual(await page.evaluate(() => window.__boxes().map(x => [Math.round(x.r.left), Math.round(x.r.top)])), rest);
    } finally { await page.context().close(); }
  });
});
