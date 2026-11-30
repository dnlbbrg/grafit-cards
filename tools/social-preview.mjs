#!/usr/bin/env node
// Renders the social preview of the repository: docs/images/social-preview.png, PNG, exactly 1280 x 640, under 1 MB.
//
//   node tools/social-preview.mjs [out.png]
//
// Puts docs/images/home-day.png (a demo shot, render it first with the command in docs/images/README.md) into a wall tablet
// frame next to the title and a German subline, composed in HTML with the embedded Archivo, screenshots it at 1280 x 640,
// strips PNG text chunks, checks size and dimensions (exit 1 otherwise) and records the file in out/render-manifest.json.
// Needs no Home Assistant.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { ROOT, loadChromium, recordRender } from './demo-lib.mjs'

export const WIDTH = 1280, HEIGHT = 640, MAX_BYTES = 1_000_000
// the words on the preview (on screen text, German)
export const TITLE = 'Grafit Cards'
export const SUBLINE = 'Ein Dashboard für Home Assistant, das sich aus deinen Räumen selbst baut.'
const TEXT_CHUNKS = new Set(['tEXt', 'zTXt', 'iTXt'])

// the PNG without its text chunks (a screenshot should carry none, this keeps it that way)
export function stripTextChunks(png) {
  const parts = [png.subarray(0, 8)]
  for (let p = 8; p + 12 <= png.length;) {
    const len = png.readUInt32BE(p), type = png.toString('latin1', p + 4, p + 8)
    if (!TEXT_CHUNKS.has(type)) parts.push(png.subarray(p, p + 12 + len))
    p += 12 + len
  }
  return Buffer.concat(parts)
}

// the problems of a finished preview: not a PNG, wrong size, 1 MB or more
export function previewProblems(png) {
  if (png.length < 33 || png.toString('latin1', 1, 4) !== 'PNG') return ['not a PNG']
  const problems = []
  const w = png.readUInt32BE(16), h = png.readUInt32BE(20)
  if (w !== WIDTH || h !== HEIGHT) problems.push(`${w} x ${h}, want ${WIDTH} x ${HEIGHT}`)
  if (png.length >= MAX_BYTES) problems.push(`${png.length} bytes, not under 1 MB`)
  return problems
}

const page = (font, shot) => `<!doctype html><meta charset="utf-8"><style>
@font-face{font-family:Archivo;src:url(data:font/woff2;base64,${font}) format('woff2');font-weight:100 900}
*{box-sizing:border-box;margin:0}
body{width:${WIDTH}px;height:${HEIGHT}px;background:#F2F2F1;font-family:Archivo,sans-serif;color:#141414;position:relative;overflow:hidden}
h1{position:absolute;left:56px;top:210px;width:380px;font-size:64px;font-weight:700;line-height:1.02;letter-spacing:-.02em}
p{position:absolute;left:56px;top:370px;width:360px;font-size:25px;line-height:1.3;color:#4A4A4A}
.bar{position:absolute;left:56px;top:176px;width:72px;height:8px;background:#E5531A}
.tablet{position:absolute;left:470px;top:80px;width:754px;height:482px;padding:14px;border-radius:30px;background:#141414;box-shadow:0 18px 40px rgba(0,0,0,.22)}
.tablet img{display:block;width:726px;height:454px;border-radius:16px}
</style><div class="bar"></div><h1>${TITLE}</h1><p>${SUBLINE.replace('Home Assistant', 'Home&nbsp;Assistant')}</p>
<div class="tablet"><img alt="" src="data:image/png;base64,${shot.toString('base64')}"></div>`

async function main() {
  const out = resolve(process.argv[2] || join(ROOT, 'docs/images/social-preview.png'))
  const source = join(ROOT, 'docs/images/home-day.png')
  if (!existsSync(source)) { console.error(`${source} is missing: render it first (docs/images/README.md)`); process.exit(1) }
  const shot = readFileSync(source)
  const chromium = await loadChromium()
  let browser = null
  try {
    browser = await chromium.launch({ headless: true })
    const font = readFileSync(join(ROOT, 'card/fonts/archivo-latin.woff2')).toString('base64')
    const compose = await browser.newPage({ viewport: { width: WIDTH, height: HEIGHT } })
    await compose.setContent(page(font, shot))
    await compose.evaluate(() => document.fonts.ready)
    const png = stripTextChunks(await compose.screenshot())
    const problems = previewProblems(png)
    if (problems.length) { console.error(`social preview: ${problems.join('; ')}`); process.exit(1) }
    writeFileSync(out, png)
    recordRender(out, `node tools/social-preview.mjs ${process.argv.slice(2).join(' ')}`.trim())
    console.log(out)
  } finally {
    await browser?.close()
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) await main()
