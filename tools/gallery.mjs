#!/usr/bin/env node
// Contact sheet and v1 comparison, written as two self-contained pages with relative image paths.
//
//   node tools/gallery.mjs <outdir> [--part sheet|compare|both] [--bundle path] [--v1-ref ref] [--v1-bundle file]
//                          [--house id,id] [--screen substr] [--only substr] [--jobs n]
//
// <outdir>/index.html    household x screen x palette (the screen matrix of tests/screens.mjs, demo households), pictures in sheet/
// <outdir>/compare.html  every v1 fixture of tools/states.mjs: v1 beside v2 at 1280x800, 1424x800, 1280x960, v2 alone at 800x1280, 960x1280; pictures in compare/
// <outdir>/manifest.json every picture with its console errors
// --bundle: the v2 build (default dist/grafit-card.js). The v1 build is made from the commit that --v1-ref names
// in a temporary worktree that is removed again, or --v1-bundle gives a finished file.
// Local 127.0.0.1 demo server and a virtual origin, no token, no Home Assistant. The browser and the server are always closed in `finally`.
import { mkdirSync, writeFileSync, existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { ROOT, loadChromium, serve } from './demo-lib.mjs'
import { STATES } from './states.mjs'
import { HOUSES, sheetJobs, shootSheet, pool, v1Ref, buildV1, compareShots, compareRows } from './lib/gallery-run.mjs'
import { sheetPage, comparePage } from './lib/gallery-html.mjs'

const args = process.argv.slice(2)
const opt = k => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : null }
const outdir = args[0] && !args[0].startsWith('--') ? resolve(args[0]) : null
const part = opt('part') || 'both'
if (!outdir || !['sheet', 'compare', 'both'].includes(part)) {
  console.error('usage: gallery.mjs <outdir> [--part sheet|compare|both] [--bundle path] [--v1-ref ref] [--v1-bundle file] [--house id,id] [--screen substr] [--only substr] [--jobs n]')
  process.exit(2)
}
const v2Bundle = resolve(opt('bundle') || `${ROOT}dist/grafit-card.js`)
const houses = opt('house') ? opt('house').split(',') : HOUSES
const bad = houses.filter(h => !HOUSES.includes(h))
if (bad.length) { console.error(`unknown household ${bad.join(', ')} (known: ${HOUSES.join(', ')})`); process.exit(2) }
if (!existsSync(v2Bundle)) { console.error(`no build at ${v2Bundle}: run python3 tools/build-card.py`); process.exit(2) }
const jobs = Math.max(1, parseInt(opt('jobs'), 10) || 4)
const only = opt('only')
const states = STATES.filter(s => !only || s.id.includes(only))
const doSheet = part !== 'compare', doCompare = part !== 'sheet'
if (doCompare && !states.length) { console.error(`no state matches --only ${only}`); process.exit(2) }

mkdirSync(outdir, { recursive: true })
let server = null, browser = null, v1 = null
const manifest = { sheet: [], compare: [] }
try {
  let v1Label = ''
  if (doCompare) {
    if (opt('v1-bundle')) { v1 = { file: resolve(opt('v1-bundle')), done() {} }; v1Label = opt('v1-bundle') }
    else { const ref = v1Ref(opt('v1-ref')); v1Label = ref.slice(0, 7); v1 = buildV1(ref); console.log(`v1 build of ${v1Label}`) }
  }
  server = await serve()
  browser = await (await loadChromium()).launch({ headless: true })
  if (doSheet) {
    const list = sheetJobs({ house: houses, screen: opt('screen') })
    if (!list.length) { console.error(`no screen matches --screen ${opt('screen')}`); process.exit(2) }
    await pool(list, jobs, async j => {
      manifest.sheet.push(await shootSheet(browser, j, outdir, v2Bundle))
      if (manifest.sheet.length % 25 === 0) console.log(`sheet ${manifest.sheet.length}/${list.length}`)
    })
    // the pool finishes in any order: the page lists them in matrix order
    const rank = new Map(list.map((j, i) => [j.file, i]))
    manifest.sheet.sort((a, b) => rank.get(a.file) - rank.get(b.file))
    writeFileSync(`${outdir}/index.html`, sheetPage(manifest.sheet, { compare: doCompare ? 'compare.html' : null }))
  }
  if (doCompare) {
    manifest.compare = await compareShots(browser, server.address().port, { v1Bundle: v1.file, v2Bundle, states, outdir, jobs })
    writeFileSync(`${outdir}/compare.html`, comparePage(compareRows(manifest.compare, states), { sheet: doSheet ? 'index.html' : null, v1Ref: v1Label }))
  }
  writeFileSync(`${outdir}/manifest.json`, JSON.stringify(manifest, null, 2))
  for (const [name, list] of Object.entries(manifest)) {
    const withErrors = list.filter(m => m.errors.length)
    console.log(`${name}: ${list.length} pictures, ${withErrors.length} with console errors`)
    for (const m of withErrors.slice(0, 20)) console.log(`  ${m.file}: ${m.errors[0].slice(0, 160)}`)
  }
} finally {
  if (browser) await browser.close()
  if (server) await new Promise(done => server.close(done))
  if (v1) v1.done()
}
