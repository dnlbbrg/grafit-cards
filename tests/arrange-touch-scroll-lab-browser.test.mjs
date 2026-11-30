// Arrange drags the slow pointer lab (arrange-drag-lab-browser.test.mjs) does not cover, measured frame by frame with its recorder (tests/lib/arrange-lab.mjs):
//   touch       a phone (390x844) and a tablet (820x1180) with hasTouch and isMobile, CDP touch input: hold 350 ms on a room card, then drag it 2 px per
//               frame to another card and drop. The lift starts once, the page does not scroll under the finger, the per frame checks of the lab hold
//               (follow within 1 px, no flicker, no jump: on a phone's single column too, the first move slides), only the last cards of a column go
//               over to one that would end early,
//               no click and no pointercancel fire, and a vertical swipe without a hold still scrolls, on a card's title and on one of its keys.
//   autoscroll  a long page (1024x600): a card held at the bottom edge until the page has scrolled, then at the top edge. The scroll stops at the
//               end of the page, the lifted card stays under the resting pointer every frame and the order never comes back while the page scrolls one way.
//   bar         a phone (412x783) with the arrange bar: a finger held 24 px above the bar autoscrolls the page, and the lifted card shows above the bar.
//   home row    a key of the Home card row (family house) held while a hass update makes the house sentence above the row wrap to another line: the key stays under
//               the pointer every frame (also in the frame of the render, recorded right after it), its node is never replaced, and the drop commits once.
// Run: node --test tests/arrange-touch-scroll-lab-browser.test.mjs
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { loadChromium } from '../tools/demo-lib.mjs';
import { STEP_PX, buildBundle, frame, phase, rest, analyse, slotMoves, open, rectOf, report } from './lib/arrange-lab.mjs';

let browser, bundle;
before(async () => {
  bundle = buildBundle();
  browser = await (await loadChromium()).launch({ headless: true });
});
after(async () => { if (browser) await browser.close(); });

const startRec = (page, kind, area = null) => page.evaluate(([k, a]) => Object.assign(window.__rec, { on: true, frames: [], cuts: [], ev: { click: 0, pointercancel: 0, lift: 0 }, kind: k, area: a, phase: 'press' }), [kind, area]);
const stopRec = page => page.evaluate(() => { window.__rec.on = false; return window.__rec; });
const cutsOf = (r, cuts) => { for (const c of cuts) { r.m.jump = Math.max(r.m.jump, Math.round(c.d)); r.bad.push(`${c.up ? 'the release' : 'a pointer move'} (${c.phase}): ${c.id} jumped ${c.d.toFixed(0)} px on screen`); } };

const touchOf = async page => {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
  return (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] });
};
// a straight touch line, STEP_PX per frame
async function touchLine(page, send, at, x, y, name, step = STEP_PX) {
  await phase(page, name);
  const n = Math.max(1, Math.ceil(Math.hypot(x - at.x, y - at.y) / step));
  for (let i = 1; i <= n; i++) { await send('touchMove', at.x + (x - at.x) * i / n, at.y + (y - at.y) * i / n); await frame(page); }
  at.x = x; at.y = y;
}
async function mouseLine(page, at, x, y, name, step = STEP_PX) {
  await phase(page, name);
  const n = Math.max(1, Math.ceil(Math.hypot(x - at.x, y - at.y) / step));
  for (let i = 1; i <= n; i++) { await page.mouse.move(at.x + (x - at.x) * i / n, at.y + (y - at.y) * i / n); await frame(page); }
  at.x = x; at.y = y;
}
// the room boxes with their screen rects, the grab point of each (its top left, away from the handle and the keys)
const roomRects = page => page.evaluate(() => window.__items('rooms').map(b => { const r = b.getBoundingClientRect(); return { id: b.dataset.rid, x: r.left, y: r.top, w: r.width, h: r.height, cx: r.left + r.width / 2, cy: r.top + r.height / 2 }; }));

describe('touch, autoscroll and the Home key row in arrange mode, frame by frame', { concurrency: false }, () => {
  for (const [w, h, name] of [[390, 844, 'phone'], [820, 1180, 'tablet']]) {
    test(`touch on a ${name} (${w}x${h}): a hold lifts once, the page stays, the lift follows, no click; a swipe scrolls`, async () => {
      const page = await open(browser, bundle, { w, h, touch: true });
      try {
        const send = await touchOf(page);
        // the rooms on screen: the first room box whose next box starts on screen too, 80 px under the top (a phone shows one or two cards)
        await page.evaluate(h => {
          const bs = window.__items('rooms').map(b => b.getBoundingClientRect().top + scrollY), i = Math.max(0, bs.findIndex((y, k) => k + 1 < bs.length && bs[k + 1] - y < h - 250));
          scrollTo(0, bs[i] - 80);
        }, h);
        await rest(page, 5, 'settle');
        // a phone shows about one card and the top of the next: the target is entered at its top part, above the autoscroll edge
        const rooms = (await roomRects(page)).filter(r => r.y >= 60 && r.y < h - 150);
        assert.ok(rooms.length >= 2, `rooms on screen: ${rooms.length}`);
        const pick = rooms[0], target = rooms[rooms.length - 1];
        const grab = { x: pick.x + 30, y: pick.y + 20 }, at = { ...grab };
        await startRec(page, 'rooms');
        await send('touchStart', at.x, at.y);
        await phase(page, 'hold');
        await page.waitForTimeout(450);
        await touchLine(page, send, at, at.x + 6, at.y + 6, 'lift');
        await touchLine(page, send, at, target.x + 30, Math.min(target.cy, h - 90), 'out0');
        await rest(page, 20, 'rest-end');
        const held = await page.evaluate(() => ({ ...window.__rec.ev }));
        await phase(page, 'drop');
        await send('touchEnd');
        await rest(page, 30, 'drop');
        await page.waitForTimeout(300);
        const { frames, cuts, ev } = await stopRec(page);
        const r = analyse(frames.filter(f => f.phase !== 'press'), pick.id);
        cutsOf(r, cuts);
        for (const [k, mv] of slotMoves(frames, pick.id).entries()) if (mv.deep && mv.phase !== 'drop') r.bad.push(`move ${k} (${mv.phase}): ${mv.deep} other card(s) left their column from above a card that stays (${mv.hops} changed it, ${mv.moved} moved)`);
        const lifted = frames.filter(f => f.lifted), sc = lifted.map(f => f.sc);
        r.extra = `lifts ${ev.lift}, clicks ${ev.click}, pointercancel ${ev.pointercancel}, scroll while lifted ${Math.min(...sc)}..${Math.max(...sc)}`;
        if (ev.lift !== 1) r.bad.push(`the lift started ${ev.lift} times`);
        if (ev.click) r.bad.push(`${ev.click} click(s) fired on the release`);
        if (held.pointercancel || ev.pointercancel) r.bad.push(`pointercancel fired ${ev.pointercancel} times (the browser took the touch for a pan)`);
        if (Math.max(...sc) !== Math.min(...sc)) r.bad.push(`the page scrolled under the finger: ${Math.min(...sc)}..${Math.max(...sc)}`);
        const log = await page.evaluate(() => Arrange.log.slice());
        const head = report(`touch ${name}`, r);
        assert.ok(r.m.swaps > 0, `${head}: the drag reached another slot`);
        assert.deepEqual(r.bad, [], head);
        assert.equal(log.length, 1, `${head}: the drop commits once`);
        // a vertical swipe without a hold, on the title of a room card and on a key of one: the page scrolls, nothing lifts. The points are
        // taken on screen right before each swipe, 150 px under the top at least and 300 px over the bottom.
        const spot = what => page.evaluate(([what, h]) => {
          const on = r => r.top + 20 > 150 && r.top + 20 < h - 300;
          for (const b of window.__items('rooms')) {
            const r = b.getBoundingClientRect();
            if (what === 'the title' && on(r)) return { id: b.dataset.rid, x: r.left + 30, y: r.top + 20 };
            for (const k of what === 'a key' ? window.__items('keys', b.dataset.rid) : []) {
              const q = k.getBoundingClientRect();
              if (on({ top: q.top + q.height / 2 - 20 })) return { id: k.dataset.rid, x: q.left + q.width / 2, y: q.top + q.height / 2 };
            }
          }
          return null;
        }, [what, h]);
        for (const what of ['the title', 'a key']) {
          let p = await spot(what);
          for (let k = 0; !p && k < 12; k++) { await page.evaluate(() => scrollBy(0, 250)); await rest(page, 3, 'settle'); p = await spot(what); }   // a phone shows few titles
          assert.ok(p, `${what} of a room card on screen to swipe on`);
          await startRec(page, 'rooms');
          const y0 = await page.evaluate(() => scrollY);
          await send('touchStart', p.x, p.y);
          await touchLine(page, send, { ...p }, p.x, p.y - 200, 'swipe', 20);
          await send('touchEnd');
          await page.waitForTimeout(400);
          const sw = await stopRec(page), y1 = await page.evaluate(() => scrollY);
          console.log(`swipe on ${what} (${p.id}) at ${Math.round(p.x)},${Math.round(p.y)}: scroll ${y0} -> ${y1}, lifts ${sw.ev.any || 0}`);
          assert.ok(y1 - y0 > 100, `a swipe on ${what} (${p.id}) scrolled the page: ${y0} -> ${y1}`);
          assert.equal(sw.ev.any || 0, 0, `a swipe on ${what} lifts nothing`);
          await page.evaluate(y => scrollTo(0, y), y0);
          await rest(page, 5, 'settle');
        }
        assert.equal((await page.evaluate(() => Arrange.log.length)), 1, 'a swipe commits nothing');
        assert.deepEqual(page.__errors, []);
      } finally { await page.context().close(); }
    });
  }

  test('autoscroll on a long page: the lifted card stays under the resting pointer, the order does not swing while the page scrolls', async () => {
    const H = 600, page = await open(browser, bundle, { w: 1024, h: H });
    try {
      assert.equal(await page.evaluate(() => window.__cont().columns), 2);
      const total = await page.evaluate(() => document.scrollingElement.scrollHeight);
      assert.ok(total > 2.5 * H, `a long page: ${total}`);
      await page.evaluate(() => { const b = window.__items('rooms')[0]; scrollTo(0, b.getBoundingClientRect().top + scrollY - 80); });
      await rest(page, 5, 'settle');
      // the shortest room on screen
      const rooms = (await roomRects(page)).filter(r => r.y >= 60 && r.y + r.h < H - 80).sort((a, b) => a.h - b.h);
      const pick = rooms[0], at = { x: pick.x + 30, y: pick.y + 20 };
      await startRec(page, 'rooms');
      await page.mouse.move(at.x, at.y);
      await page.mouse.down();
      await mouseLine(page, at, at.x + 6, at.y + 6, 'lift');
      // into the bottom edge (36 px deep: about 12 px a frame), held until the page ends, then the top edge back up
      await mouseLine(page, at, at.x, H - 20, 'to-bottom');
      await rest(page, 1, 'scroll-down');
      // until the scroll has not moved for 15 frames (the end of the page), at most 400 frames
      for (let i = 0, last = -1, still = 0; i < 400 && still < 15; i++) { await frame(page); const y = await page.evaluate(() => scrollY); still = y === last ? still + 1 : 0; last = y; }
      const low = await page.evaluate(() => scrollY);
      await mouseLine(page, at, at.x, 20, 'to-top', 30);
      await phase(page, 'scroll-up');
      for (let i = 0; i < 400; i++) { await frame(page); if (await page.evaluate(() => scrollY <= 0)) break; }
      await rest(page, 10, 'rest-end');
      const { frames, cuts } = await stopRec(page);
      await page.keyboard.press('Escape');
      const r = analyse(frames, pick.id);
      cutsOf(r, cuts);
      // the order changes while the page scrolls one way, told by the scroll of the frame and not by the phase: the line into the bottom edge
      // already scrolls, and on a loaded machine (fewer frames per step) the card passes all its slots before the phase 'scroll-down' begins
      const swaps = dir => frames.filter((f, i) => i && f.lifted && f.order !== frames[i - 1].order && Math.sign(f.sc - frames[i - 1].sc) === dir).length;
      r.extra = `scrolled to ${low}, swaps down ${swaps(1)} up ${swaps(-1)}`;
      const head = report('autoscroll', r);
      assert.ok(low > H, `${head}: the page scrolled down`);
      assert.ok(low <= total - H, `${head}: the autoscroll stopped at the end of the page (${total - H}), the held card does not stretch it`);
      assert.ok(swaps(1) > 0 && swaps(-1) > 0, `${head}: the scroll moved the card through other slots`);
      assert.deepEqual(r.bad, [], head);
      assert.deepEqual(page.__errors, []);
    } finally { await page.context().close(); }
  });

  test('a key of the Home card row held through a hass update that changes the lines above the row: it follows, its node stays, the drop commits', async () => {
    const page = await open(browser, bundle, { w: 1024, house: 'family' });
    try {
      const keys = await page.evaluate(() => window.__items('home').map(e => e.dataset.rid));
      assert.ok(keys.length >= 3, `the Home row has keys: ${keys.length}`);
      const rs = await Promise.all(keys.map(id => rectOf(page, 'home', null, id)));
      const a = rs[0], at = { x: a.cx, y: a.cy };
      await startRec(page, 'home');
      await page.mouse.move(at.x, at.y);
      await page.mouse.down();
      await mouseLine(page, at, at.x + 6, at.y + 6, 'lift');
      await mouseLine(page, at, rs[1].cx, rs[1].cy, 'out0');
      // the update: the row moves inside the card when the text above it changes height
      await phase(page, 'hass');
      const row0 = await page.evaluate(() => window.__home().root.querySelector('.homekeys').getBoundingClientRect().top);
      await page.evaluate(async () => {
        // the person who is away gets a long name: the house sentence in the masthead wraps to another line
        const d = window.__home()._demo;
        d.put('person.tom', 'work', { ...d.states['person.tom'].attributes, friendly_name: 'Tom Maximilian Alexander Friedrich von Hohenzollern-Sigmaringen' });
        window.__cont().hass = { ...window.__hass };
        // the frame of the render, recorded right after the card's own frame callback: the recorder's loop runs before or after it by chance
        requestAnimationFrame(() => window.__sample());
        await new Promise(r => setTimeout(r, 300));
      });
      await rest(page, 20, 'rest-hass');
      const row1 = await page.evaluate(() => window.__home().root.querySelector('.homekeys').getBoundingClientRect().top);
      await mouseLine(page, at, rs[rs.length - 1].cx, rs[rs.length - 1].cy, 'after-hass');
      await rest(page, 20, 'rest-end');
      await phase(page, 'drop');
      await page.mouse.up();
      await rest(page, 30, 'drop');
      const { frames, cuts } = await stopRec(page);
      await page.waitForTimeout(300);
      const log = await page.evaluate(() => Arrange.log.slice());
      const r = analyse(frames, keys[0]);
      cutsOf(r, cuts);
      r.extra = `the row moved ${(row1 - row0).toFixed(0)} px`;
      const head = report('home row', r);
      assert.ok(Math.abs(row1 - row0) > 4, `${head}: the hass update moved the row`);
      assert.deepEqual(r.bad, [], head);
      assert.equal(log.length, 1, `${head}: the drop commits once`);
      assert.equal(log[0].kind, 'favorites');
      assert.deepEqual(page.__errors, []);
    } finally { await page.context().close(); }
  });

  // the phone of the emulator run: the bar (686..823 of 839) covered the whole bottom zone, so the lifted card hung under the bar while the page scrolled
  test('autoscroll with the arrange bar on a phone: the zone sits above the bar, the page scrolls and the lifted card stays in sight', async () => {
    const H = 783, page = await open(browser, bundle, { w: 412, h: H });
    try {
      const bar = await page.evaluate(() => {
        if (!customElements.get('grafit-arrange-bar')) customElements.define('grafit-arrange-bar', GrafitArrangeBar);
        Arrange.bar = document.body.appendChild(document.createElement('grafit-arrange-bar'));
        const r = Arrange.bar.shadowRoot.querySelector('.bar').getBoundingClientRect();
        return { top: r.top, bottom: r.bottom };
      });
      assert.ok(bar.top < H - 56 - 24, `the bar covers the old zone (the last 56 px): ${Math.round(bar.top)}..${Math.round(bar.bottom)} of ${H}`);
      await page.evaluate(() => { const b = window.__items('rooms')[0]; scrollTo(0, b.getBoundingClientRect().top + scrollY - 80); });
      await rest(page, 5, 'settle');
      const y0 = await page.evaluate(() => scrollY);
      const pick = await page.evaluate(() => { const b = window.__items('rooms')[0], h = b.querySelector('.arr-h').getBoundingClientRect(); return { id: b.dataset.rid, x: h.left + h.width / 2, y: h.top + h.height / 2 }; });
      const at = { x: pick.x, y: pick.y };
      await startRec(page, 'rooms');
      await page.mouse.move(at.x, at.y);
      await page.mouse.down();
      await mouseLine(page, at, at.x - 6, at.y + 6, 'lift');
      // the finger rests 24 px above the bar, where the room under it is visible
      await mouseLine(page, at, at.x, bar.top - 24, 'to-edge');
      await phase(page, 'edge');
      for (let i = 0, last = -1, still = 0; i < 600 && still < 15; i++) { await frame(page); const y = await page.evaluate(() => scrollY); still = y === last ? still + 1 : 0; last = y; }
      const { frames } = await stopRec(page);
      await page.keyboard.press('Escape');
      const edge = frames.filter(f => f.phase === 'edge' && f.lifted === pick.id), low = Math.max(...edge.map(f => f.sc));
      // what of the lifted card shows above the bar, per frame while the page scrolls
      const seen = Math.min(...edge.map(f => bar.top - Math.max(0, f.rects[pick.id][1])));
      console.log(`bar ${Math.round(bar.top)}..${Math.round(bar.bottom)}, scrolled ${y0} -> ${low}, lifted card above the bar at least ${Math.round(seen)} px`);
      assert.ok(low > y0 + H, `the page scrolled with the finger above the bar: ${y0} -> ${low}`);
      assert.ok(seen >= 24, `the lifted card shows at least 24 px above the bar in every frame: ${Math.round(seen)}`);
      assert.deepEqual(page.__errors, []);
    } finally { await page.context().close(); }
  });
});
