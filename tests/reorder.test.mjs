// The pure parts of card/src/17-reorder.js: orderMerge, orderWrite, reorderMove, reorderTarget. Run: node --test tests/reorder.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadSrc, stubContext } from './lib/load.mjs';

const { orderMerge, orderWrite, reorderMove, reorderTarget } = loadSrc(['17-reorder'], ['orderMerge', 'orderWrite', 'reorderMove', 'reorderTarget'], stubContext(), []);
const js = v => JSON.parse(JSON.stringify(v));

test('orderMerge: an empty or missing stored order gives the current order', () => {
  assert.deepEqual(js(orderMerge([], ['a', 'b', 'c'])), ['a', 'b', 'c']);
  assert.deepEqual(js(orderMerge(undefined, ['a', 'b'])), ['a', 'b']);
});

test('orderMerge: stored order wins, stale ids are dropped, duplicates count once', () => {
  assert.deepEqual(js(orderMerge(['c', 'a', 'gone', 'c', 'b'], ['a', 'b', 'c'])), ['c', 'a', 'b']);
});

test('orderMerge: a new id lands after its plan predecessor, not at the end', () => {
  assert.deepEqual(js(orderMerge(['a', 'c'], ['a', 'b', 'c'])), ['a', 'b', 'c']);
  assert.deepEqual(js(orderMerge(['c', 'a'], ['a', 'b', 'c'])), ['c', 'a', 'b']);
  assert.deepEqual(js(orderMerge(['b', 'd'], ['a', 'b', 'c', 'd'])), ['a', 'b', 'c', 'd']);
});

test('orderMerge: a new first id goes to index 0, a chain of new ids keeps its plan order', () => {
  assert.deepEqual(js(orderMerge(['b', 'c'], ['a', 'b', 'c'])), ['a', 'b', 'c']);
  assert.deepEqual(js(orderMerge(['z'], ['x', 'y', 'z'])), ['x', 'y', 'z']);
  assert.deepEqual(js(orderMerge(['z', 'a'], ['a', 'x', 'y', 'z'])), ['z', 'a', 'x', 'y']);
});

test('orderWrite: the subset slots are refilled in the new order, every other id keeps its place', () => {
  assert.deepEqual(js(orderWrite(['a', 'x', 'b', 'y', 'c'], ['c', 'a', 'b'])), ['c', 'x', 'a', 'y', 'b']);
  assert.deepEqual(js(orderWrite(['a', 'x', 'b'], ['a', 'b'])), ['a', 'x', 'b'], 'the same order is the identity');
  assert.deepEqual(js(orderWrite(['a', 'x', 'b'], ['b', 'a'])), ['b', 'x', 'a']);
  assert.deepEqual(js(orderWrite(['a', 'b'], [])), ['a', 'b']);
});

test('reorderMove: from to to, clamped, input untouched', () => {
  const o = ['a', 'b', 'c', 'd'];
  assert.deepEqual(js(reorderMove(o, 0, 2)), ['b', 'c', 'a', 'd']);
  assert.deepEqual(js(reorderMove(o, 3, 0)), ['d', 'a', 'b', 'c']);
  assert.deepEqual(js(reorderMove(o, 1, 99)), ['a', 'c', 'd', 'b']);
  assert.deepEqual(js(reorderMove(o, 9, 0)), o);
  assert.deepEqual(o, ['a', 'b', 'c', 'd']);
});

const box = (x, y, w = 100, h = 40) => ({ x, y, width: w, height: h });

test('reorderTarget list: the number of other items whose centre is above the point', () => {
  const rects = [box(0, 0), box(0, 50), box(0, 100)]; // centres 20, 70, 120
  assert.equal(reorderTarget(rects, { x: 10, y: -30 }, 'list'), 0);
  assert.equal(reorderTarget(rects, { x: 10, y: 20 }, 'list'), 0, 'on a centre it does not count yet');
  assert.equal(reorderTarget(rects, { x: 10, y: 21 }, 'list'), 1);
  assert.equal(reorderTarget(rects, { x: 10, y: 95 }, 'list'), 2);
  assert.equal(reorderTarget(rects, { x: 10, y: 500 }, 'list'), 3);
});

test('reorderTarget grid (3 columns): row first, then column centres', () => {
  const rects = [box(0, 0), box(110, 0), box(220, 0), box(0, 50), box(110, 50)];
  assert.equal(reorderTarget(rects, { x: 5, y: 10 }, 'grid'), 0);
  assert.equal(reorderTarget(rects, { x: 130, y: 10 }, 'grid'), 1);
  assert.equal(reorderTarget(rects, { x: 290, y: 10 }, 'grid'), 3, 'right of the last centre of row 1');
  assert.equal(reorderTarget(rects, { x: 5, y: 60 }, 'grid'), 3, 'start of row 2 is index 3');
  assert.equal(reorderTarget(rects, { x: 5, y: 45 }, 'grid'), 3, 'the gap between the rows belongs to the lower row');
  assert.equal(reorderTarget(rects, { x: 500, y: 500 }, 'grid'), 5);
});

test('reorderTarget free: the slot that holds the point, -1 in a gap', () => {
  const rects = [box(0, 0), box(200, 0), box(0, 200)];
  assert.equal(reorderTarget(rects, { x: 210, y: 30 }, 'free'), 1);
  assert.equal(reorderTarget(rects, { x: 30, y: 210 }, 'free'), 2);
  assert.equal(reorderTarget(rects, { x: 150, y: 30 }, 'free'), -1, 'between two slots');
  assert.equal(reorderTarget([box(0, 0), box(100, 0)], { x: 100, y: 20 }, 'free'), 1, 'an edge belongs to the slot that starts there');
});
