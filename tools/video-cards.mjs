#!/usr/bin/env node
// Renders the video cards of the README: one WebP per video in docs/images/, the YouTube thumbnail with its length on
// top and a dark band below with the channel, the title and a play mark, set in the embedded Archivo, corners rounded
// and transparent so the card sits on GitHub's light and dark page alike.
//
//   node tools/video-cards.mjs [--only <videoId>] [--out <dir>]
//
// Fetches the thumbnail from i.ytimg.com (maxresdefault, else hqdefault), composes it in headless Chromium, encodes
// WebP in the page, checks the size (under 1 MB) and records each file in out/render-manifest.json with its video id.
// A new video: add it to VIDEOS, run this, add the card to the Videos
// sections of README.md and docs/guide.de.md and a line to docs/images/README.md.
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { readFileSync, writeFileSync } from 'node:fs'
import { ROOT, loadChromium, recordRender } from './demo-lib.mjs'

export const WIDTH = 1200, THUMB_HEIGHT = 675, MAX_BYTES = 1_000_000
// the videos about Grafit Cards on the Alles Automatisch channel; titles as on YouTube (German), seconds as YouTube reports them
export const VIDEOS = [
  { id: 'yj47a5Sptlk', file: 'video-grafit.webp', seconds: 854, title: 'Grafit Cards: Home Assistant Dashboard ohne YAML bauen' },
  { id: 'MZOmLSD3GLg', file: 'video-wall-tablet.webp', seconds: 1189, title: 'Home Assistant Wandtablet mit Fully Kiosk einrichten' },
  { id: '_bFEeBWryGs', file: 'video-marketplace.webp', seconds: 451, title: 'HACS wird Marketplace: Das ändert sich in HA 2026.11' },
]
export const CHANNEL = 'Alles Automatisch'

// 854 -> "14:14", 3725 -> "1:02:05"
export function duration(seconds) {
  const h = Math.floor(seconds / 3600), m = Math.floor(seconds % 3600 / 60), s = seconds % 60
  const pad = n => String(n).padStart(2, '0')
  return h ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`
}

// the problems of a finished card: not a WebP, 1 MB or more
export function cardProblems(buf) {
  if (buf.length < 12 || buf.toString('latin1', 0, 4) !== 'RIFF' || buf.toString('latin1', 8, 12) !== 'WEBP') return ['not a WebP']
  return buf.length >= MAX_BYTES ? [`${buf.length} bytes, not under 1 MB`] : []
}

const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

export const cardHtml = (font, thumb, video) => `<!doctype html><meta charset="utf-8"><style>
@font-face{font-family:Archivo;src:url(data:font/woff2;base64,${font}) format('woff2');font-weight:100 900}
*{box-sizing:border-box;margin:0}
html,body{background:transparent}
.card{width:${WIDTH}px;border-radius:28px;overflow:hidden;background:#141414;font-family:Archivo,sans-serif;color:#F2F2F1}
.thumb{position:relative;width:${WIDTH}px;height:${THUMB_HEIGHT}px}
.thumb img{display:block;width:100%;height:100%;object-fit:cover}
.len{position:absolute;right:24px;bottom:22px;padding:7px 14px 8px;border-radius:10px;background:rgba(20,20,20,.86);font-size:30px;font-weight:600;font-variant-numeric:tabular-nums;letter-spacing:.01em}
.band{display:flex;align-items:center;gap:36px;padding:34px 44px 40px}
.text{flex:1;min-width:0}
.kicker{display:flex;align-items:center;gap:14px;font-size:22px;font-weight:600;letter-spacing:.14em;text-transform:uppercase;color:#A8A8A6}
.kicker i{display:block;width:40px;height:6px;background:#E5531A}
h1{margin-top:14px;font-size:46px;font-weight:700;line-height:1.1;letter-spacing:-.015em;text-wrap:balance}
.play{flex:none;display:grid;place-items:center;width:112px;height:112px;border-radius:50%;background:#E5531A}
.play svg{display:block;width:44px;height:44px;margin-left:8px}
</style><div class="card"><div class="thumb"><img alt="" src="data:image/jpeg;base64,${thumb.toString('base64')}"><span class="len">${duration(video.seconds)}</span></div>
<div class="band"><div class="text"><div class="kicker"><i></i>${esc(CHANNEL)} · YouTube · Deutsch</div><h1>${esc(video.title)}</h1></div>
<div class="play"><svg viewBox="0 0 10 12"><path d="M0 0v12l10-6z" fill="#fff"/></svg></div></div></div>`

async function thumbnail(id) {
  for (const name of ['maxresdefault', 'hqdefault']) {
    const res = await fetch(`https://i.ytimg.com/vi/${id}/${name}.jpg`)
    if (res.ok) return Buffer.from(await res.arrayBuffer())
  }
  throw new Error(`${id}: no thumbnail on i.ytimg.com`)
}

async function main() {
  const argv = process.argv.slice(2), opt = k => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : null }
  const outDir = resolve(opt('--out') || join(ROOT, 'docs/images')), only = opt('--only')
  const videos = VIDEOS.filter(v => !only || v.id === only)
  if (!videos.length) { console.error(`no video ${only}`); process.exit(2) }
  const font = readFileSync(join(ROOT, 'card/fonts/archivo-latin.woff2')).toString('base64')
  const chromium = await loadChromium()
  let browser = null, failed = false
  try {
    browser = await chromium.launch({ headless: true })
    const page = await browser.newPage({ viewport: { width: WIDTH, height: 1000 } })
    for (const v of videos) {
      await page.setContent(cardHtml(font, await thumbnail(v.id), v))
      await page.evaluate(() => document.fonts.ready)
      const png = await page.locator('.card').screenshot({ omitBackground: true })
      // WebP keeps the photo small and the rounded corners transparent; Chromium encodes it from a canvas
      const b64 = await page.evaluate(async src => {
        const img = new Image(); img.src = src; await img.decode()
        const c = document.createElement('canvas'); c.width = img.width; c.height = img.height
        c.getContext('2d').drawImage(img, 0, 0)
        return c.toDataURL('image/webp', 0.86).split(',')[1]
      }, `data:image/png;base64,${png.toString('base64')}`)
      const webp = Buffer.from(b64, 'base64'), problems = cardProblems(webp)
      if (problems.length) { console.error(`${v.file}: ${problems.join('; ')}`); failed = true; continue }
      const out = join(outDir, v.file)
      writeFileSync(out, webp)
      recordRender(out, `node tools/video-cards.mjs --only ${v.id}`, undefined, { demo: false, video: v.id })
      console.log(`${out} ${webp.length} bytes`)
    }
  } finally {
    await browser?.close()
  }
  if (failed) process.exit(1)
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) await main()
