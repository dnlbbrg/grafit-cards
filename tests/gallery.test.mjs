// tools/gallery.mjs: the markup of its two pages and the picture list of the contact sheet (no browser).
// Run: node --test tests/gallery.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { sheetPage, comparePage } from '../tools/lib/gallery-html.mjs'
import { sheetJobs, HOUSES, compareRows } from '../tools/lib/gallery-run.mjs'

const shot = (over = {}) => ({ house: 'family', screen: 'wall-1610', note: 'wall', label: '1280x800 grafit day', file: 'sheet/family/a.jpg', w: 1280, h: 800, errors: [], ...over })

test('both pages are self-contained documents with relative image paths', () => {
  const sheet = sheetPage([shot(), shot({ house: 'us', file: 'sheet/us/a.jpg' })], { compare: 'compare.html' })
  const cmp = comparePage([{ id: 's1', desc: 'd', cells: [{ aspect: '1280x800', v1: shot({ file: 'compare/s1-v1.jpg' }), v2: shot({ file: 'compare/s1-v2.jpg' }) }], extra: [shot({ file: 'compare/s1-p.jpg' })] }], { sheet: 'index.html' })
  for (const html of [sheet, cmp]) {
    assert.match(html, /^<!doctype html>/)
    assert.match(html, /<meta charset="utf-8">/)
    assert.match(html, /<meta name="viewport" content="width=device-width, initial-scale=1">/)
    assert.doesNotMatch(html, /<script|https?:\/\//, 'no script, no network')
    for (const [, src] of html.matchAll(/(?:src|href)="([^"#]+)"/g)) assert.doesNotMatch(src, /^\/|^[a-z]+:/, `relative: ${src}`)
  }
  assert.equal([...cmp.matchAll(/<img /g)].length, 3)
})

test('text from a fixture name is escaped and a console error is flagged', () => {
  const html = sheetPage([shot({ label: '<b>"x"</b>', errors: ['boom'] })])
  assert.doesNotMatch(html, /<b>"x"/)
  assert.match(html, /&lt;b&gt;&quot;x&quot;&lt;\/b&gt;/)
  assert.match(html, /1 error\(s\)/)
})

test('the sheet lists every household for every picture once, files are unique, filters narrow', () => {
  const all = sheetJobs()
  assert.equal(new Set(all.map(j => j.file)).size, all.length)
  assert.deepEqual([...new Set(all.map(j => j.house))].sort(), [...HOUSES].sort())
  const wall = sheetJobs({ house: ['flat'], screen: 'wall-1610' })
  assert.deepEqual(wall.map(j => j.label), ['1280x800 grafit day', '1280x800 grafit evening', '1280x800 grafit night'])
  assert.ok(!all.some(j => j.host === 'editor'), 'the editor preview is no sheet screen')
  assert.deepEqual([...new Set(sheetJobs({ house: ['flat'], screen: 'ha-desktop' }).map(j => `${j.theme}/${j.pal}`))].sort(), ['dark/auto', 'dark/ha', 'garish/ha', 'light/auto', 'light/ha'])
})

test('a comparison row pairs v1 and v2 per size and keeps the portrait sizes of v2 apart', () => {
  const s = { id: 'x', desc: 'd', aspect: '16:10' }
  const mk = (build, size) => ({ id: 'x', build, size, file: `${build}-${size}.jpg`, label: `${build} ${size}`, errors: [] })
  const rows = compareRows([mk('v1', '1280x800'), mk('v2', '1280x800'), mk('v2', '800x1280')], [s])
  assert.equal(rows.length, 1)
  assert.equal(rows[0].cells.length, 1)
  assert.equal(rows[0].cells[0].v1.file, 'v1-1280x800.jpg')
  assert.equal(rows[0].extra.map(e => e.size).join(), '800x1280')
})
