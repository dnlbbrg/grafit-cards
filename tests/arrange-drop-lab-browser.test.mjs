// The drop of a room card in the rooms view (family house, headless Chromium, the built bundle, HA's sections view from tests/lib/ha-sections.mjs),
// measured with the frame recorder of tests/lib/arrange-lab.mjs. The gesture of the tablet run on an Android emulator: a room card is dragged
// by its handle with the mouse, 2 px per frame, onto the top card of another column, rests and is released. Asserted:
//   drop     the slots at the release are the slots after it: no card moves, the dropped one only slides into the slot the drag showed
//   reload   the stored order, laid out again by a fresh container (flow, the order of the commit), puts every card in the same slot
// At a phone width (one column) and in 2, 3 and 4 columns. Run: node --test tests/arrange-drop-lab-browser.test.mjs
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { loadChromium } from '../tools/demo-lib.mjs';
import { mountView } from './lib/ha-sections.mjs';
import { STEP_PX, buildBundle, frame, phase, rest, open } from './lib/arrange-lab.mjs';

let browser, bundle;
before(async () => {
  bundle = buildBundle();
  browser = await (await loadChromium()).launch({ headless: true });
});
after(async () => { if (browser) await browser.close(); });

// the room boxes of the first container (the ground floor): id, column left, page top, and the centre of the handle
const boxes = page => page.evaluate(() => window.__items('rooms').map(b => {
  const r = b.getBoundingClientRect(), h = b.querySelector('.arr-h').getBoundingClientRect();
  return { id: b.dataset.rid, x: Math.round(r.left), y: r.top + scrollY, hx: h.left + h.width / 2, hy: h.top + h.height / 2 };
}));
// the slot of every room box in page px (left, top), without a slide in flight
const slots = page => page.evaluate(() => Object.fromEntries(window.__items('rooms').map(b => {
  const r = b.getBoundingClientRect(), a = b.getAnimations().some(x => x.id === 'grafit-flip' && x.playState === 'running');
  const m = a ? new DOMMatrixReadOnly(getComputedStyle(b).transform) : { e: 0, f: 0 };
  return [b.dataset.rid, [r.left - m.e, r.top - m.f + scrollY]];
})));
const far = (a, b) => Object.keys(a).filter(id => !b[id] || Math.hypot(a[id][0] - b[id][0], a[id][1] - b[id][1]) > 0.5)
  .map(id => `${id} ${a[id].map(Math.round)} -> ${b[id] ? b[id].map(Math.round) : 'gone'}`);

// press the handle of `from`, move 2 px per frame onto the handle of `to` and 32 px under it, rest, release
async function drop(page, from, to) {
  const at = { x: from.hx, y: from.hy - await page.evaluate(() => scrollY) }, sc = await page.evaluate(() => scrollY);
  const x = to.hx, y = to.hy - sc + 32;
  await page.evaluate(() => Object.assign(window.__rec, { on: true, frames: [], cuts: [], ev: { click: 0, pointercancel: 0, lift: 0 }, kind: 'rooms', area: null, phase: 'press' }));
  await page.mouse.move(at.x, at.y);
  await page.mouse.down();
  await phase(page, 'move');
  const n = Math.ceil(Math.hypot(x - at.x, y - at.y) / STEP_PX);
  for (let i = 1; i <= n; i++) { await page.mouse.move(at.x + (x - at.x) * i / n, at.y + (y - at.y) * i / n); await frame(page); }
  await rest(page, 20, 'rest');
  const held = await page.evaluate(() => { const f = window.__rec.frames.filter(f => f.lifted).pop(); return { order: f.order, sc: f.sc, rects: f.rects }; });
  await phase(page, 'drop');
  await page.mouse.up();
  await rest(page, 30, 'drop');
  await page.waitForTimeout(300);
  const rec = await page.evaluate(() => { window.__rec.on = false; return { cuts: window.__rec.cuts }; });
  // the held slots in page px: the recorder's slot of every box (the lifted one without its drag transform)
  const shown = Object.fromEntries(Object.entries(held.rects).map(([id, r]) => [id, [r[4], r[5] + held.sc]]));
  return { shown, cuts: rec.cuts, log: await page.evaluate(() => Arrange.log.slice()) };
}

// a fresh container in the stored order (the strategy emits the cards in areas.order with layout.flow), arrange mode on again
async function reload(page, full) {
  const view = JSON.parse(JSON.stringify(page.__view));
  const cont = view.sections.flatMap(s => s.cards).find(c => c.type === 'custom:grafit-columns');
  const rank = id => { const i = full.indexOf(id); return i < 0 ? Infinity : i; };
  const rooms = cont.cards.filter(c => c.type === 'custom:grafit-room' && c.area !== '_unassigned').sort((a, b) => rank(a.area) - rank(b.area));
  let k = 0;
  cont.cards = cont.cards.map(c => (c.type === 'custom:grafit-room' && c.area !== '_unassigned' ? rooms[k++] : c));
  cont.flow = true;
  await page.evaluate(() => { Arrange.pending.rooms = null; Arrange.log = []; });
  await mountView(page, view, 2500);
  return slots(page);
}

describe('the drop of a room card in the rooms view keeps what the drag showed', { concurrency: false }, () => {
  for (const [w, h, cols] of [[412, 783, 1], [800, 648, 2], [1280, 648, 3], [1440, 900, 4]]) {
    // the first card of the first column onto the top card of the second and of the last column (one column: onto the next card)
    for (const target of cols > 2 ? ['second', 'last'] : ['second']) {
      test(`${w}x${h}, ${cols} column(s): the first card onto the top card of the ${target} column, the drop and a reload move nothing`, async () => {
        const page = await open(browser, bundle, { w, h, house: 'family', view: 'rooms' });
        try {
          assert.equal(await page.evaluate(() => window.__cont().columns), cols);
          const bs = await boxes(page), xs = [...new Set(bs.map(b => b.x))].sort((a, b) => a - b);
          const tops = xs.map(x => bs.filter(b => b.x === x).sort((a, b) => a.y - b.y)[0]);
          const from = tops[0], to = cols === 1 ? bs.filter(b => b.id !== from.id).sort((a, b) => a.y - b.y)[0] : tops[target === 'last' ? cols - 1 : 1];
          // the page shows both handles
          await page.evaluate(y => scrollTo(0, y), Math.max(0, Math.min(from.hy, to.hy) - 80));
          await rest(page, 5, 'settle');
          const r = await drop(page, from, to);
          assert.equal(r.log.length, 1, 'the drop commits once');
          const end = await slots(page), moved = far(r.shown, end);
          console.log(`${w} ${target}: ${from.id} onto ${to.id}, committed ${r.log[0].full.join()}, moved at the drop: ${moved.join('; ') || 'none'}`);
          assert.deepEqual(moved, [], 'every card keeps the slot the drag showed at the release');
          assert.deepEqual(r.cuts.filter(c => c.up), [], 'no card moves on screen in the release handler');
          const again = await reload(page, r.log[0].full);
          assert.deepEqual(far(end, again), [], 'a reload lays the stored order out in the same slots');
          assert.deepEqual(page.__errors, []);
        } finally { await page.context().close(); }
      });
    }
  }
});
