// Key cap geometry in Chromium (keys.css alone, no card): the stacked form has no empty flexible band, a key about 165 px
// wide uses the side form, the state of a one-line key ends at the same x in every row, an offline key has a uniform edge.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const css = readFileSync(new URL('../card/keys.css', import.meta.url), 'utf8');
let browser, page;
before(async () => {
  try {
    const { chromium } = await import('playwright-core');
    browser = await chromium.launch({ headless: true });
    page = await browser.newPage();
  } catch (e) { browser = null; }
});
after(async () => { if (browser) await browser.close(); });

const key = (name, state, cls = '') => `<button class="key f-key ${cls}" data-a="key"><span class="kg"><svg viewBox="0 0 24 24"><path d="M3 3h18v18H3z"/></svg></span>` +
  `<span class="kn">${name}</span> <span class="ks">${state}</span><i class="led"></i></button>`;
async function setup(width, html) {
  await page.setContent(`<style>:root{--ink:#111;--gr:#444;--cap:#fff;--line:#bbb;--edge:#999;--signal:#e50}body{margin:0;font:16px sans-serif}${css}
    .w{inline-size:${width}px;display:grid;gap:8px;grid-template-columns:100%}</style><div class="w">${html}</div>`);
}
const box = sel => page.$eval(sel, e => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, r: r.right }; });

test('an auto height stacked key is exactly its content: no track in a flexible row holds an item', async t => {
  if (!browser) return t.skip('no Chromium');
  await setup(120, key('Lamp', 'On'));
  const rows = await page.$eval('.key', e => getComputedStyle(e).gridTemplateRows.split(' ').map(parseFloat));
  assert.equal(rows.length, 6);
  assert.deepEqual([rows[1], rows[2], rows[5]], [0, 0, 0], `rows ${rows}`);
  const k = await box('.key'), s = await box('.ks');
  assert.ok(s.y + s.h + 6 + 1 >= k.y + k.h - 0.5, 'the key ends at its state plus padding and hairline');
});

test('a key about 165 px wide is the side form: glyph beside the name over the state', async t => {
  if (!browser) return t.skip('no Chromium');
  await setup(165, key('Lamp', 'On'));
  const g = await box('.kg'), n = await box('.kn'), s = await box('.ks');
  assert.ok(n.x >= g.r, 'name right of the glyph');
  assert.ok(s.y >= n.y + n.h - 1 && Math.abs(s.x - n.x) < 1, 'state under the name');
});

test('a stacked key starts its name at the glyph edge', async t => {
  if (!browser) return t.skip('no Chromium');
  await setup(120, key('Lamp', 'On'));
  const g = await box('.kg'), n = await box('.kn');
  assert.ok(Math.abs(n.x - g.x - 2) < 0.5, `the glyph box starts 2 px (the art inset) left of the name: glyph ${g.x}, name ${n.x}`);
});

test('one-line keys end the state at the same x whatever the name', async t => {
  if (!browser) return t.skip('no Chromium');
  await setup(420, key('Lamp', 'On') + key('Spülmaschine Steckdose', 'Ein · 31 W'));
  const ends = await page.$$eval('.ks', els => els.map(e => e.getBoundingClientRect().right));
  assert.ok(Math.abs(ends[0] - ends[1]) < 0.5, `state right edges ${ends}`);
  const k = await box('.key'), led = await box('.led');
  assert.ok(led.x - ends[0] <= 11, 'the state ends just before the LED');
});

test('an offline key has a uniform dashed edge, and graphite text is replaced by ink in the nacht palette', async t => {
  if (!browser) return t.skip('no Chromium');
  await setup(300, key('Lamp', 'Offline', 'off-line'));
  const b = await page.$eval('.key', e => { const c = getComputedStyle(e); return [c.borderTopWidth, c.borderBottomWidth, c.borderBottomStyle]; });
  assert.deepEqual(b, ['1px', '1px', 'dashed']);
  assert.match(css, /\.nacht \.key\[data-a=key\]\.off-line :is\(\.kn,\.ks,\.kg\)\{color:var\(--ink\)\}/);
});

test('no stylesheet places a key name or state in a flexible row (rows 3 and 6 are 1fr: an auto-height key would grow an empty band)', () => {
  const css = readdirSync(new URL('../card/', import.meta.url)).filter(f => f.endsWith('.css'))
    .map(f => [f, readFileSync(new URL(`../card/${f}`, import.meta.url), 'utf8')]);
  const bad = [];
  for (const [f, text] of css) for (const m of text.matchAll(/\.(kn|ks)\{grid-area:(\d+)\//g)) if (m[2] === '3' || m[2] === '6') bad.push(`${f}: .${m[1]} row ${m[2]}`);
  assert.deepEqual(bad, []);
});

// ---- key text, at every width ----
// the text lines of an element: the text of each rendered line, read from the range rects of its characters
const lines = sel => page.$eval(sel, el => {
  const out = [], w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    for (let i = 0; i < n.length; i++) {
      const r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + 1);
      const b = r.getClientRects()[0];
      if (!b || !b.width || !n.data[i].trim()) continue;   // a glyph with no width is not drawn (the micro key hides its dot with font-size:0)
      const top = Math.round(b.top);
      if (!out.length || Math.abs(out[out.length - 1][0] - top) > 4) out.push([top, '']);
      out[out.length - 1][1] += n.data[i];
    }
  }
  return out.map(l => l[1]);
});
const STATE = 'Offen <span class="sg">· <span class="sv">seit 1 Std.</span></span>';   // what keyStateHtml writes

test('a state line never starts with the separator dot, at any key width', async t => {
  if (!browser) return t.skip('no Chromium');
  for (let w = 84; w <= 420; w += 6) {
    await setup(w, key('Smart Lock Pro', STATE));
    const l = await lines('.ks');
    assert.ok(l.every(x => !x.startsWith('·')), `width ${w}: ${JSON.stringify(l)}`);
  }
});

test('a trailing number never stands alone on a line, at any key width', async t => {
  if (!browser) return t.skip('no Chromium');
  for (let w = 84; w <= 420; w += 6) {
    await setup(w, key('Leuchtmittel 2', 'Aus'));
    const l = await lines('.kn');
    assert.ok(l.every(x => x.trim() !== '2'), `width ${w}: ${JSON.stringify(l)}`);
  }
});

test('the side form gives the name the width: "Smart Lock Pro" is one line in a key of 165 px and wider', async t => {
  if (!browser) return t.skip('no Chromium');
  const font = readFileSync(new URL('../card/fonts/archivo-latin.woff2', import.meta.url)).toString('base64');   // the width of the real face
  for (const w of [165, 170, 177]) {
    await page.setContent(`<style>@font-face{font-family:Archivo;src:url(data:font/woff2;base64,${font});font-weight:100 900;font-stretch:62% 125%}
      :root{--ink:#111;--gr:#444;--cap:#fff;--line:#bbb;--edge:#999;--signal:#e50}body{margin:0;font:16px Archivo}${css}.w{inline-size:${w}px}</style>
      <div class="w">${key('Smart Lock Pro', 'Zu')}</div>`);
    await page.evaluate(() => document.fonts.load('600 14px Archivo').then(() => document.fonts.ready));
    const l = await lines('.kn');
    assert.equal(l.length, 1, `width ${w}: ${JSON.stringify(l)}`);
  }
});

test('a stacked key row starts every name at the same height, one line or two', async t => {
  if (!browser) return t.skip('no Chromium');
  await page.setContent(`<style>:root{--ink:#111;--gr:#444;--cap:#fff;--line:#bbb;--edge:#999;--signal:#e50}body{margin:0;font:16px sans-serif}${css}
    .w{inline-size:316px;display:grid;gap:8px;grid-template-columns:1fr 1fr}</style>
    <div class="w">${key('Jalousien EG umschalten', '')}${key('Guten Morgen', '')}</div>`);
  await page.$$eval('.key', ks => ks.forEach(k => k.setAttribute('data-st', '')));   // what fitWords sets for a key under 160 px
  const tops = await page.$$eval('.kn', els => els.map(e => Math.round(e.getBoundingClientRect().top)));
  assert.equal(tops[0], tops[1], `name tops ${tops}`);
});

test('the "+N weitere" row is a bordered button as wide as the tiles, with a chevron, at every card width', async t => {
  if (!browser) return t.skip('no Chromium');
  const room = readFileSync(new URL('../card/room.css', import.meta.url), 'utf8');
  for (const w of [150, 260, 390, 700]) {
    await page.setContent(`<style>:root{--ink:#111;--gr:#444;--cap:#fff;--line:#bbb;--edge:#999;--signal:#e50}body{margin:0;font:16px sans-serif}${css}${room}
      .w{inline-size:${w}px}</style><div class="w room"><div class="rm-grid" style="--cols:1">${key('Lamp', 'On')}</div>
      <button class="rm-more" type="button">+7 weitere</button></div>`);
    const g = await box('.rm-grid'), m = await box('.rm-more');
    assert.ok(Math.abs(m.x - g.x) < 0.5 && Math.abs(m.r - g.r) < 0.5, `width ${w}: more ${m.x}-${m.r}, grid ${g.x}-${g.r}`);
    const cs = await page.$eval('.rm-more', e => [getComputedStyle(e).borderTopWidth, getComputedStyle(e, '::after').content]);
    assert.deepEqual(cs, ['1px', '""']);
  }
});

test('a key has one hairline border on every side, no bottom band, on and off', async t => {
  if (!browser) return t.skip('no Chromium');
  for (const cls of ['', 'on']) {
    await setup(300, key('Lamp', 'On', cls));
    const b = await page.$eval('.key', e => { const c = getComputedStyle(e); return { w: [c.borderTopWidth, c.borderRightWidth, c.borderBottomWidth, c.borderLeftWidth], bottom: c.borderBottomColor, top: c.borderTopColor, shadow: c.boxShadow }; });
    assert.deepEqual(b.w, ['1px', '1px', '1px', '1px'], `class "${cls}"`);
    assert.equal(b.bottom, b.top, 'the bottom border has the colour of the others');
    if (!cls) assert.equal(b.shadow, 'none');
  }
});
