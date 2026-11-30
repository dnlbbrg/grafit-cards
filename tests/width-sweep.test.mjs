import { test } from 'node:test'
import assert from 'node:assert/strict'
import { CONFIGS, WIDTHS, TOPICS, THEMES, columnsFor, rowsHeight, chunkStack, sheetName, kindOf } from '../tools/width-sweep.mjs'

test('catalogue holds every card type', () => {
  const cards = new Set(CONFIGS.map(c => c.card))
  for (const t of ['grafit-card', 'grafit-room', 'grafit-key', 'grafit-glance', 'grafit-media']) assert.ok(cards.has(t), t)
  assert.equal(new Set(CONFIGS.map(c => c.id)).size, CONFIGS.length, 'config ids are unique (they name files)')
  assert.equal(CONFIGS.filter(c => c.card === 'grafit-key').length, 10)
  assert.equal(CONFIGS.filter(c => c.card === 'grafit-room').length, 4)
})

test('every glance topic is swept, energy in longnames', () => {
  assert.deepEqual(TOPICS, ['now', 'lights', 'climate', 'security', 'energy', 'media', 'weather', 'agenda', 'house'])
  for (const t of TOPICS) assert.ok(CONFIGS.some(c => c.card === 'grafit-glance' && c.conf.topic === t), t)
  assert.equal(CONFIGS.find(c => c.conf.topic === 'energy').household, 'longnames')
})

test('widths and themes', () => {
  assert.deepEqual(WIDTHS, [84, 120, 170, 250, 330, 360, 430, 520, 690, 900, 1050, 1250, 1600])
  assert.deepEqual(THEMES, ['light', 'dark'])
  assert.deepEqual(WIDTHS.filter(w => kindOf(w) === 'narrow'), [84, 120, 170, 250, 330, 360, 430])
})

test('grid columns follow the width, rows give the HA cell height', () => {
  assert.equal(columnsFor(84), 3)
  assert.equal(columnsFor(360), 12)
  assert.equal(columnsFor(1600), 12)
  assert.equal(rowsHeight(1), 56)
  assert.equal(rowsHeight(3), 184)
})

test('sheet names and chunking', () => {
  assert.equal(sheetName('key-lock', 'dark', 'narrow'), 'key-lock-dark-narrow.png')
  assert.equal(sheetName('home', 'light', 'wide', 2, 2), 'home-light-wide-2.png')
  assert.equal(sheetName('home', 'light', 'wide', 1, 1), 'home-light-wide.png')
  assert.deepEqual(chunkStack([100, 100, 100], 8000), [[0, 1, 2]])
  assert.deepEqual(chunkStack([5000, 3000, 2000], 8000, 34), [[0], [1, 2]])
})
