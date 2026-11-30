// The two pages of tools/gallery.mjs as pure functions: no file or browser access, so a test can read the markup.
// Every image path is relative to the page, so the output directory can be moved or zipped as it is.

export const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

const CSS = `
:root{color-scheme:light dark;font-family:Archivo,system-ui,sans-serif}
body{margin:0;padding:16px 24px 64px;background:#f4f2ee;color:#1d1c1a}
@media(prefers-color-scheme:dark){body{background:#161514;color:#e8e5df}a{color:#9cc4ff}}
h1{font-size:24px;margin:0 0 4px}h2{font-size:20px;margin:40px 0 8px}h3{font-size:15px;margin:20px 0 6px}
p,nav{margin:4px 0;font-size:14px}nav{display:flex;flex-wrap:wrap;gap:4px 12px}
.row{display:flex;flex-wrap:wrap;gap:12px;align-items:flex-start}
figure{margin:0;max-width:100%}figcaption{font-size:12px;margin-top:2px;opacity:.8}
img{display:block;max-width:100%;height:auto;border:1px solid rgba(128,128,128,.4);background:#fff}
.bad{color:#b00020;font-weight:600}
table{border-collapse:collapse}td{vertical-align:top;padding:4px 8px 4px 0}
`

const page = (title, body) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<style>${CSS}</style>
</head>
<body>
${body}
</body>
</html>
`

const fig = (shot, width) => `<figure><a href="${esc(shot.file)}"><img src="${esc(shot.file)}" width="${width}" loading="lazy" alt="${esc(shot.label)}"></a>` +
  `<figcaption>${esc(shot.label)}${shot.errors && shot.errors.length ? ` <span class="bad" title="${esc(shot.errors.join(' | '))}">${shot.errors.length} error(s)</span>` : ''}</figcaption></figure>`

// shots: [{ house, screen, note, label, file, w, h, errors }]; one section per household, one strip per screen id
export function sheetPage(shots, { title = 'Grafit v2 contact sheet', compare = null } = {}) {
  const houses = [...new Set(shots.map(s => s.house))]
  const nav = `<nav>${houses.map(h => `<a href="#h-${esc(h)}">${esc(h)}</a>`).join('')}${compare ? `<a href="${esc(compare)}">v1 comparison</a>` : ''}</nav>`
  const bad = shots.filter(s => s.errors && s.errors.length).length
  const body = [`<h1>${esc(title)}</h1>`, `<p>${shots.length} pictures, ${bad} with console errors. Household x screen x palette.</p>`, nav]
  for (const house of houses) {
    body.push(`<h2 id="h-${esc(house)}">${esc(house)}</h2>`)
    const mine = shots.filter(s => s.house === house)
    for (const screen of [...new Set(mine.map(s => s.screen))]) {
      const list = mine.filter(s => s.screen === screen)
      body.push(`<h3>${esc(screen)}${list[0].note ? `: ${esc(list[0].note)}` : ''}</h3>`, `<div class="row">${list.map(s => fig(s, Math.min(360, Math.round(s.w / 2)))).join('')}</div>`)
    }
  }
  return page(title, body.join('\n'))
}

// rows: [{ id, desc, cells: [{ aspect, v1: shot | null, v2: shot | null }], extra: [shot] }]; v1 beside v2 per size,
// then the v2-only sizes (portrait) in one strip
export function comparePage(rows, { title = 'Grafit v1 beside v2', sheet = null, v1Ref = '' } = {}) {
  const body = [`<h1>${esc(title)}</h1>`, `<p>v1 build ${esc(v1Ref)} on the left, the current build on the right, same fixture and size.</p>`,
    sheet ? `<nav><a href="${esc(sheet)}">contact sheet</a></nav>` : '']
  for (const r of rows) {
    body.push(`<h2 id="s-${esc(r.id)}">${esc(r.id)}</h2>`, `<p>${esc(r.desc || '')}</p>`)
    body.push(`<table>${r.cells.map(c => `<tr><td>${c.v1 ? fig(c.v1, 480) : ''}</td><td>${c.v2 ? fig(c.v2, 480) : ''}</td></tr>`).join('')}</table>`)
    if (r.extra.length) body.push(`<div class="row">${r.extra.map(s => fig(s, 240)).join('')}</div>`)
  }
  return page(title, body.join('\n'))
}
