// The column assignment of grafit-columns (card/src/88-columns.js), pure functions: LPT bound, the Home card, the glance rule, the layout tops.
// The container itself runs in a browser: tests/home-columns.test.mjs. Run: node --test tests/columns.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadSrc, stubContext } from './lib/load.mjs';

const { colAssign, colLayout, colSpread } = loadSrc(['88-columns'], ['colAssign', 'colLayout', 'colSpread'], stubContext({ GBase: class {} }), []);

const js = v => JSON.parse(JSON.stringify(v));
// a small deterministic generator, so a failure repeats
const rng = seed => () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };

test('the assignment ends within the tallest movable item plus one gap of each other, for 1 to 4 columns and 0 to 40 items', () => {
  const rand = rng(7);
  for (let trial = 0; trial < 400; trial++) {
    const c = 1 + (trial % 4), n = 1 + Math.floor(rand() * 41);
    const hs = Array.from({ length: n }, () => 100 + Math.floor(rand() * 500));
    const { col, ends } = colAssign(hs, c, -1, 24);
    assert.equal(col[0], 0, 'the first card is in column 0');
    assert.ok(col.every(k => k >= 0 && k < c));
    const used = ends.filter((_, k) => col.includes(k)), tallest = Math.max(0, ...hs.slice(1));
    // column 0 may be longer because of the Home card alone
    if (!(c > 1 && col.filter(k => k === 0).length === 1)) assert.ok(colSpread(used) <= tallest + 24, `${trial}: c ${c}, n ${n}, ends ${ends}`);
    assert.deepEqual(js(colLayout(hs, col, c, -1, 24).ends), js(ends), 'the ends of the layout are the ends of the assignment');
  }
});

test('one column: every card in reading order, the Home card first at the top', () => {
  const { col } = colAssign([300, 200, 100, 400], 1, 1);
  assert.deepEqual(js(col), [0, 0, 0, 0]);
  assert.deepEqual(js(colLayout([300, 200, 100, 400], col, 1, 1, 24).tops), [0, 308, 532, 656]);
});

test('the tallest movable card goes first into the shortest column, ties to the leftmost', () => {
  const { col } = colAssign([100, 300, 100, 200], 3, -1);
  assert.deepEqual(js(col), [0, 1, 0, 2], 'the 300 card takes column 1 (leftmost empty), the 200 card column 2, the last 100 the shortest column (0)');
  assert.deepEqual(js(colAssign([100, 50, 50], 3, -1).col), [0, 1, 2], 'equal heights: leftmost first');
});

test('the glance stays under the Home card unless moving it lowers the spread of the ends by more than one key', () => {
  assert.equal(colAssign([300, 250, 250, 100], 2, 3).col[3], 0, 'no gain: under the Home card');
  const moved = colAssign([300, 100], 2, 1);
  assert.deepEqual(js(moved.col), [0, 1], 'a gain of 200 px: it moves');
  assert.equal(colAssign([300, 100], 1, 1).col[1], 0, 'one column: nothing to move to');
  assert.equal(colLayout([300, 100], [0, 0], 2, 1, 24).tops[1], 308, 'the gap under the Home card is 8');
});

test('colLayout: tops are the end of the card above plus the gap', () => {
  const { tops, ends } = colLayout([100, 50, 80, 60], [0, 1, 1, 0], 2, -1, 24);
  assert.deepEqual(js(tops), [0, 0, 74, 124]);
  assert.deepEqual(js(ends), [184, 154]);
});

test('a better assignment than LPT is found: the third column of a tall Home card ends with the others', () => {
  const hs = [1080, 370, 430, 470, 460, 490, 230, 340, 270];
  // plain LPT (tallest first into the column that ends first) leaves 234 px between the longest and the shortest column
  const ends = [hs[0], 0, 0], used = [1, 0, 0];
  for (const i of [5, 3, 4, 2, 1, 7, 8, 6]) { const k = ends.indexOf(Math.min(...ends)); ends[k] += (used[k] ? 24 : 0) + hs[i]; used[k]++; }
  assert.ok(colSpread(ends) > 200, `LPT spread ${colSpread(ends)}`);
  const { col, ends: got } = colAssign(hs, 3, -1, 24);
  assert.equal(col[0], 0);
  assert.ok(colSpread(got) <= 40, `spread ${colSpread(got)}`);
  assert.deepEqual(js(colLayout(hs, col, 3, -1, 24).ends), js(got));
});

test('twelve rooms of three columns with one card three times as tall: the column ends differ by 120 px at most (a single swap stopped at 153)', () => {
  // heights of rooms with 1, 2, 3 and 12 lights at three columns, the 12 light room capped at three times the one light room
  const H = { 1: 155, 2: 238, 3: 321, 12: 459 };
  const hs = [1, 1, 2, 3, 2, 2, 12, 2, 3, 1, 3, 2].map(n => H[n]);
  const { ends } = colAssign(hs, 3, -1, 24);
  assert.ok(colSpread(ends) <= 120, `ends ${ends}`);
});
