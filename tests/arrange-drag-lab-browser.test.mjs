// A slow pointer drag in arrange mode, measured frame by frame (headless Chromium, the built bundle, HA's sections view from tests/lib/ha-sections.mjs).
// The mouse moves 2 px per animation frame across several slots and back, rests on the pointer position of a slot change, a hass update arrives
// mid drag, and at the end a fast pass (30 px per frame) crosses several slots while the slides of the last move still run. Every frame records
// the screen rect of every movable item and the order. Asserted per frame:
//   follow     the lifted item's centre stays within 1 px of the pointer plus the grab offset
//   flicker    no order comes back while the pointer moves slowly one way, and no order changes while the pointer rests (a fast diagonal
//              through a grid may pass a row and then a column centre, so the fast pass is not held to "one way")
//   teleport   no other item moves on screen while a pointer move is handled (a slide starts where the item is, also mid slide: the
//              screen rects are taken right before and right after the reorder's handler, in the same task), and no item moves more
//              than 40 px between two frames without a slide
//   hass       a hass update mid drag keeps the lift, and the drop still commits
//   columns    room cards: a move of the lifted card moves the others in their own column, only the last cards of a column go over to one
//              that would end early; the drop commits the order the cards showed at the release (top first, then left) and moves no card
//   swing      the fast pass never returns to one of the last few orders while the pointer goes one way
// Room cards of very different heights in 2 and 3 columns (grafit-columns, layout free) and the key grid of a room card (layout grid).
// LAB_SHOTS=<dir> also saves a PNG every 8 frames of the moving phases, LAB_DUMP=<dir> every recorded frame as JSON. Run: node --test tests/arrange-drag-lab-browser.test.mjs
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadChromium } from '../tools/demo-lib.mjs';
import { STEP_PX, FAST_PX, buildBundle, slotMoves, hassUpdate, frame, phase, rest, analyse, open as openLab, rectOf, report as reportLab } from './lib/arrange-lab.mjs';

let browser, bundle;
before(async () => {
  bundle = buildBundle();
  browser = await (await loadChromium()).launch({ headless: true });
});
after(async () => { if (browser) await browser.close(); });

const SHOTS = process.env.LAB_SHOTS || '', DUMP = process.env.LAB_DUMP || '';
const open = (w, house) => openLab(browser, bundle, { w, house });

// a straight line from the pointer's position to (x, y), STEP_PX per frame, as one monotonic phase
async function line(page, at, x, y, name, shot, step = STEP_PX) {
  await phase(page, name);
  const n = Math.max(1, Math.ceil(Math.hypot(x - at.x, y - at.y) / step));
  for (let i = 1; i <= n; i++) {
    await page.mouse.move(at.x + (x - at.x) * i / n, at.y + (y - at.y) * i / n);
    await frame(page);
    if (shot) await shot();
  }
  at.x = x; at.y = y;
}
// the slow drag: press `id`, lift, visit every waypoint and come back, rest on the first slot change, a hass update mid move, then drop
async function slowDrag(page, { kind, area, id, grab, waypoints, label }) {
  const shotDir = SHOTS && join(SHOTS, label.replace(/\W+/g, '-'));
  if (shotDir) mkdirSync(shotDir, { recursive: true });
  let n = 0;
  const shot = shotDir ? async () => { if (n++ % 8 === 0) await page.screenshot({ path: join(shotDir, `f${String(n).padStart(4, '0')}.png`) }); } : null;
  const at = { ...grab };
  await page.evaluate(([k, a]) => Object.assign(window.__rec, { on: true, frames: [], cuts: [], ev: { click: 0, pointercancel: 0, lift: 0 }, kind: k, area: a, phase: 'lift' }), [kind, area]);
  await page.mouse.move(at.x, at.y);
  await page.mouse.down();
  await line(page, at, at.x + 6, at.y + 6, 'lift');
  for (const [i, p] of waypoints.entries()) await line(page, at, p.x, p.y, `out${i}`, shot);
  await line(page, at, grab.x + 6, grab.y + 6, 'back', shot);
  // the pointer position of the first slot change on the way out: the boundary
  const frames = await page.evaluate(() => window.__rec.frames);
  const out = frames.filter(f => f.phase.startsWith('out')), k0 = out.findIndex((f, i) => i && f.order !== out[i - 1].order);
  const edge = k0 > 0 ? out[k0].ptr : null;
  if (edge) {
    await line(page, at, edge.x, edge.y, 'to-edge', shot);
    await rest(page, 30, 'rest-edge');
    await line(page, at, edge.x + 1, edge.y + 1, 'nudge');
    await rest(page, 20, 'rest-nudge');
  }
  // a hass update while the item is held and moving
  await phase(page, 'hass');
  const roomTop = kind === 'keys' ? await page.evaluate(a => window.__items('rooms').find(b => b.dataset.rid === a).offsetTop, area) : 0;
  const moved = await hassUpdate(page);
  if (kind === 'keys' && await page.evaluate(([a, t]) => window.__items('rooms').find(b => b.dataset.rid === a).offsetTop !== t, [area, roomTop])) moved.push(`the room ${area}`);
  await rest(page, 20, 'rest-hass');
  const last = waypoints[0];
  await line(page, at, last.x, last.y, 'after-hass', shot);
  await rest(page, 20, 'rest-end');
  // back to the start and out again, ending on the farthest slot, so the drop changes the order
  for (const [i, p] of [grab, ...waypoints.slice().reverse()].entries()) await line(page, at, p.x, p.y, `fast${i}`, shot, FAST_PX);
  await rest(page, 20, 'rest-fast');
  // the drop: the container lays the cards out in the committed order, every card that moves then slides
  await phase(page, 'drop');
  await page.mouse.up();
  await rest(page, 30, 'drop');
  const { frames: all, cuts } = await page.evaluate(() => { window.__rec.on = false; return window.__rec; });
  await page.waitForTimeout(300);
  const log = await page.evaluate(() => Arrange.log.slice());
  if (DUMP) { mkdirSync(DUMP, { recursive: true }); writeFileSync(join(DUMP, `${label}.json`), JSON.stringify({ id, frames: all })); }
  const r = analyse(all, id);
  for (const c of cuts) { r.m.jump = Math.max(r.m.jump, Math.round(c.d)); r.bad.push(`${c.up ? 'the release' : 'a pointer move'} (${c.phase}): ${c.id} jumped ${c.d.toFixed(0)} px on screen`); }
  r.moves = slotMoves(all, id);
  // the cards that took another slot at the drop (the last held frame against the last one)
  const held = all.filter(f => f.phase !== 'drop').pop(), end = all[all.length - 1];
  // the order the user saw at the release: the slots of the last held frame, top first, then left
  // (whole px, so a subpixel rest of the lifted card's transform does not break a tie of two column tops)
  const px = (k, i) => Math.round(held.rects[k][i]);
  r.seen = Object.keys(held.rects).sort((p, q) => px(p, 5) - px(q, 5) || px(p, 4) - px(q, 4));
  r.dropMoved = Object.keys(end.rects).filter(k => held.rects[k] && Math.hypot(end.rects[k][4] - held.rects[k][4], end.rects[k][5] - held.rects[k][5]) > 0.5 && k !== id).length;
  const most = r.moves.reduce((a, b) => (b.hops > a.hops || (b.hops === a.hops && b.moved > a.moved) ? b : a), { moved: 0, hops: 0 });
  r.extra = `boundary ${edge ? 'found' : 'none'}, the hass update moved ${moved.length} (${moved.join(' ')}), first move ${JSON.stringify(r.moves[0] || null)}, most ${JSON.stringify(most)}, the drop moved ${r.dropMoved}`;
  return { ...r, edge: !!edge, log, moved };
}

describe('a slow drag in arrange mode, frame by frame', { concurrency: false }, () => {
  for (const [w, cols] of [[1024, 2], [1200, 3]]) {
    test(`room cards of different heights in ${cols} columns: the lift follows, no flicker, no teleport, a hass update keeps the lift`, async () => {
      const page = await open(w, 'longnames');
      try {
        assert.equal(await page.evaluate(() => window.__cont().columns), cols);
        const rooms = await page.evaluate(() => window.__cont()._ord.slice());
        const heights = await Promise.all(rooms.map(id => rectOf(page, 'rooms', null, id).then(r => r.h)));
        assert.ok(Math.max(...heights) > 2 * Math.min(...heights), `heights differ a lot: ${heights.map(Math.round)}`);
        // lift a short card, visit a tall one in another column, then two more, the way a user hunts for a place
        const pick = rooms[heights.indexOf(Math.min(...heights))];
        const a = await rectOf(page, 'rooms', null, pick);
        const others = (await Promise.all(rooms.filter(id => id !== pick).map(id => rectOf(page, 'rooms', null, id).then(r => ({ id, ...r })))));
        const far = others.slice().sort((p, q) => Math.hypot(q.cx - a.cx, q.cy - a.cy) - Math.hypot(p.cx - a.cx, p.cy - a.cy));
        const waypoints = [far[0], far[Math.floor(far.length / 2)], far[far.length - 1]].map(r => ({ x: r.cx, y: r.cy }));
        const r = await slowDrag(page, { kind: 'rooms', id: pick, grab: { x: a.x + 30, y: a.y + 20 }, waypoints, label: `rooms-${cols}col` });
        // a move of the lifted card moves the others up or down in their own column; only the last cards of a column go over to one that would
        // end early (what the flow of the stored order shows), never a card from above another one
        for (const [k, mv] of r.moves.entries()) if (mv.deep && mv.phase !== 'drop') r.bad.push(`move ${k} (${mv.phase}): ${mv.deep} other card(s) left their column from above a card that stays (${mv.hops} changed it, ${mv.moved} moved)`);
        if (r.dropMoved) r.bad.push(`the drop moved ${r.dropMoved} card(s) away from the slot the drag showed`);
        const head = reportLab(`rooms ${cols} columns`, r);
        assert.ok(r.moved.length, `${head}: the hass update moved something`);
        assert.ok(r.m.swaps > 0, `${head}: the drag reached other slots`);
        assert.deepEqual(r.bad, [], head);
        assert.equal(r.log.length, 1, `${head}: the drop commits once`);
        assert.deepEqual(r.log[0].full.filter(k => r.seen.includes(k)), r.seen, `${head}: the drop commits the order the cards showed at the release`);
        assert.deepEqual(page.__errors, []);
      } finally { await page.context().close(); }
    });
  }

  test('the key grid of a room card under a card that grows: the lift follows, no flicker, no teleport, a hass update keeps the lift', async () => {
    const page = await open(1024, 'longnames');
    try {
      // a dry run of the hass update finds the rooms it moves (a card above them changes height); the one with the most keys is dragged, and the
      // update mid drag switches the states back, so that room moves again under the held key
      await page.evaluate(() => { window.__rec.kind = 'rooms'; });
      const tops = () => page.evaluate(() => Object.fromEntries(window.__items('rooms').map(b => [b.dataset.rid, b.offsetTop])));
      const t0 = await tops();
      await hassUpdate(page);
      const t1 = await tops(), pushed = Object.keys(t1).filter(id => t1[id] !== t0[id]);
      const area = await page.evaluate(ids => window.__items('rooms').filter(b => ids.includes(b.dataset.rid))
        .map(b => ({ id: b.dataset.rid, n: window.__items('keys', b.dataset.rid).length })).sort((a, b) => b.n - a.n)[0].id, pushed);
      const keys = await page.evaluate(a => window.__items('keys', a).map(e => e.dataset.rid), area);
      assert.ok(keys.length >= 3, `the room has keys to move: ${keys.length}`);
      const rs = await Promise.all(keys.map(id => rectOf(page, 'keys', area, id)));
      const a = rs[0], waypoints = [rs[Math.min(5, rs.length - 1)], rs[rs.length - 1], rs[1]].map(r => ({ x: r.cx, y: r.cy }));
      const r = await slowDrag(page, { kind: 'keys', area, id: keys[0], grab: { x: a.cx, y: a.cy }, waypoints, label: 'keys' });
      const head = reportLab(`keys of ${area}`, r);
      assert.ok(r.moved.length, `${head}: the hass update moved something`);
      assert.ok(r.m.swaps > 0, `${head}: the drag reached other slots`);
      assert.deepEqual(r.bad, [], head);
      assert.equal(r.log.length, 1, `${head}: the drop commits once`);
      assert.deepEqual(page.__errors, []);
    } finally { await page.context().close(); }
  });
});
