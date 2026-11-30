// The gallery index page (sheetPage of tools/lib/gallery-html.mjs) in a real browser: no horizontal scroll at phone widths.
// Real pictures are written next to the page because the cut-off came from the 360 px wide pictures and the link row.
// Run: node --test tests/gallery-index-browser.test.mjs
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { loadChromium } from '../tools/demo-lib.mjs'
import { sheetPage } from '../tools/lib/gallery-html.mjs'
import { HOUSES } from '../tools/lib/gallery-run.mjs'

let browser, url
before(async () => {
  browser = await (await loadChromium()).launch({ headless: true })
  const dir = mkdtempSync(join(tmpdir(), 'gc-gallery-'))
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64')
  writeFileSync(join(dir, 'a.png'), png)
  const shots = HOUSES.map(house => ({ house, screen: 'phone', note: 'phone', label: '393x852 grafit day', file: 'a.png', w: 786, h: 1704, errors: [] }))
  writeFileSync(join(dir, 'index.html'), sheetPage(shots, { compare: 'compare.html' }))
  url = `file://${join(dir, 'index.html')}`
})
after(async () => { if (browser) await browser.close() })

for (const width of [320, 390, 1440]) {
  test(`the index page does not scroll sideways at ${width} px`, async () => {
    const page = await browser.newPage({ viewport: { width, height: 800 } })
    await page.goto(url)
    const r = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, inner: innerWidth }))
    await page.close()
    assert.ok(r.scroll <= r.inner, `scrollWidth ${r.scroll} > innerWidth ${r.inner}`)
  })
}
