// The HA shell of the screen matrix lays a stub card out by getGridOptions (sections) and getCardSize (masonry).
// Run: node --test tests/harness.test.mjs
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { loadChromium } from '../tools/demo-lib.mjs'
import { SCREENS, targets, shellQuery } from './screens.mjs'

const SHELL = fileURLToPath(new URL('./harness/ha-shell.html', import.meta.url))
let browser

before(async () => { browser = await (await loadChromium()).launch({ headless: true }) })
after(async () => { await browser?.close() })

// Opens the shell for a screen target and places stub cards { grid, size } in order; returns their boxes.
async function lay(target, cards) {
  const page = await browser.newPage({ viewport: { width: target.w, height: target.h } })
  await page.goto(`file://${SHELL}?${shellQuery(target)}`)
  const out = await page.evaluate(specs => {
    class Stub extends HTMLElement {
      connectedCallback() { this.innerHTML = '<ha-card style="height:100%;min-height:10px"></ha-card>' }
      getGridOptions() { return this._grid }
      getCardSize() { return this._size }
    }
    if (!customElements.get('grafit-stub')) customElements.define('grafit-stub', Stub)
    const box = el => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height } }
    const cells = specs.map(s => {
      const el = document.createElement('grafit-stub')
      el._grid = s.grid; el._size = s.size
      return window.GrafitShell.place(el)
    })
    return {
      cells: cells.map(c => box(c)),
      sections: [...document.querySelectorAll('.section, .column')].map(box),
    }
  }, cards)
  return { page, ...out }
}

const find = id => targets().find(t => t.key.startsWith(`${id}#0:light`))

test('the matrix has unique ids and every target carries a size', () => {
  const ids = SCREENS.map(s => s.id)
  assert.equal(new Set(ids).size, ids.length)
  assert.equal(ids.length, 18)
  for (const t of targets()) assert.ok(t.w > 0 && t.h > 0 && t.theme, t.key)
  assert.equal(targets().filter(t => t.id === 'ha-desktop').length, 3, 'light, dark and the garish theme')
})

test('sections: a card spans getGridOptions columns and rows (56 px rows, 8 px gap)', async () => {
  const { page, cells, sections } = await lay(find('ha-desktop'), [{ grid: { columns: 6, rows: 3 } }, { grid: { columns: 3, rows: 1 } }])
  const sec = sections[0], colW = (sec.w - 11 * 8) / 12
  assert.ok(Math.abs(cells[0].w - (6 * colW + 5 * 8)) < 1.5, `6 columns, got ${cells[0].w}`)
  assert.equal(Math.round(cells[0].h), 3 * 56 + 2 * 8)
  assert.equal(Math.round(cells[1].h), 56)
  assert.ok(Math.abs(cells[1].w - (3 * colW + 2 * 8)) < 1.5)
  await page.close()
})

test('sections: min and max columns clamp, "full" is the whole section', async () => {
  const { page, cells, sections } = await lay(find('ha-desktop'), [
    { grid: { columns: 3, min_columns: 6, rows: 2 } }, { grid: { columns: 12, max_columns: 6, rows: 2 } }, { grid: { columns: 'full', rows: 2 } },
  ])
  const sec = sections[0], colW = (sec.w - 11 * 8) / 12, six = 6 * colW + 5 * 8
  assert.ok(Math.abs(cells[0].w - six) < 1.5, 'raised to min_columns')
  assert.ok(Math.abs(cells[1].w - six) < 1.5, 'cut to max_columns')
  assert.ok(Math.abs(cells[2].w - sec.w) < 1.5, 'full')
  await page.close()
})

test('sections: the view has as many sections as the screen says, a card goes to the least loaded one', async () => {
  const t = find('ha-tablet-l')
  const { page, cells, sections } = await lay(t, [{ grid: { columns: 12, rows: 4 } }, { grid: { columns: 12, rows: 2 } }, { grid: { columns: 12, rows: 2 } }, { grid: { columns: 12, rows: 2 } }])
  assert.equal(sections.length, 3)
  assert.ok(cells[0].x < cells[1].x && cells[1].x < cells[2].x, 'three sections side by side')
  assert.equal(Math.round(cells[3].x), Math.round(cells[1].x), 'the fourth joins the first emptiest section, not round-robin')
  assert.equal(Math.round(cells[3].y), Math.round(cells[1].y + cells[1].h + 8))
  await page.close()
})

test('zoom shrinks the layout viewport and the sheet covers the bottom, above the inset', async () => {
  const width = async t => { const { page } = await lay(t, []); const w = await page.evaluate(() => document.getElementById('main').offsetWidth); await page.close(); return w }
  const plain = await width({ ...find('ha-zoom'), zoom: 0 }), zoomed = await width(find('ha-zoom'))
  assert.ok(Math.abs(plain / zoomed - 2) < 0.1, `plain ${plain}, zoomed ${zoomed}`)
  const { page } = await lay(targets().find(t => t.id === 'ha-phone-notch'), [])
  const r = await page.evaluate(() => { const b = document.getElementById('sheet').getBoundingClientRect(); return { top: b.top, bottom: b.bottom, h: innerHeight, pad: getComputedStyle(document.getElementById('sheet')).paddingBottom } })
  assert.equal(r.bottom, r.h)
  assert.ok(r.top < r.h * 0.6 && r.pad === '50px', JSON.stringify(r))
  await page.close()
})

test('masonry: a card is at least getCardSize x 50 px and goes to the shortest column', async () => {
  const { page, cells, sections } = await lay(find('ha-masonry'), [{ size: 6 }, { size: 2 }, { size: 2 }, { size: 3 }])
  assert.equal(sections.length, 3)
  assert.ok(cells[0].h >= 300 && cells[1].h >= 100)
  assert.equal(Math.round(cells[0].h), 300)
  assert.ok(cells[0].x < cells[1].x && cells[1].x < cells[2].x, 'first three fill three columns')
  assert.equal(Math.round(cells[3].x), Math.round(cells[1].x), 'the fourth joins the shortest column')
  assert.equal(Math.round(cells[3].y), Math.round(cells[1].y + cells[1].h + 8))
  await page.close()
})

test('themes: light, dark and garish set HA variables; insets reach the page; more-info is recorded', async () => {
  const vars = {}
  for (const theme of ['light', 'dark', 'garish']) {
    const page = await browser.newPage({ viewport: { width: 393, height: 852 } })
    await page.goto(`file://${SHELL}?${shellQuery({ ...find('ha-phone'), theme, insets: { top: 59, right: 0, bottom: 34, left: 0 } })}`)
    vars[theme] = await page.evaluate(() => {
      const s = getComputedStyle(document.body)
      window.dispatchEvent(new CustomEvent('hass-more-info', { detail: { entityId: 'light.stub' } }))
      return { bg: s.getPropertyValue('--primary-background-color').trim(), card: s.getPropertyValue('--card-background-color').trim(),
        header: document.getElementById('header').getBoundingClientRect().height, log: window.GrafitShell.log }
    })
    await page.close()
  }
  assert.equal(new Set(Object.values(vars).map(v => v.bg)).size, 3)
  assert.equal(vars.dark.card, '#1c1c1c')
  assert.equal(vars.light.header, 56 + 59, 'header grows by the top inset')
  assert.deepEqual(vars.light.log, [{ type: 'more-info', entityId: 'light.stub' }])
})
