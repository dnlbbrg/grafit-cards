#!/usr/bin/env node
// docs/images/icon.png (192 x 192, transparent corners) from docs/images/icon.svg, rendered in headless Chromium.
//   node tools/icon-png.mjs
// The icon is a drawing, not a screenshot of the card; the render is still recorded in out/render-manifest.json.
import { readFileSync } from 'node:fs'
import { loadChromium, ROOT, recordRender } from './demo-lib.mjs'

const svg = readFileSync(`${ROOT}docs/images/icon.svg`, 'utf8')
const out = `${ROOT}docs/images/icon.png`
const browser = await (await loadChromium()).launch({ headless: true })
try {
  const page = await (await browser.newContext({ viewport: { width: 96, height: 96 }, deviceScaleFactor: 2 })).newPage()
  await page.setContent(`<!doctype html><style>html,body{margin:0;background:transparent}svg{display:block}</style>${svg}`)
  await page.screenshot({ path: out, omitBackground: true })
  recordRender(out, 'node tools/icon-png.mjs')
  console.log(out)
} finally { await browser.close() }
