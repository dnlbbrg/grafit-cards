// The media card at the widths of the width sweep: flat transport keys, whole titles, hyphens only at word joints, one line volume caption.
// Run: node --test tests/media-keys-browser.test.mjs   (headless Chromium, builds the card, the page clock is pinned by openPage)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadChromium, ROOT } from '../tools/demo-lib.mjs';
import { openPage, settle } from './lib/layout-matrix.mjs';

let browser, bundle;
before(async () => {
  bundle = join(mkdtempSync(join(tmpdir(), 'media-keys-')), 'grafit-card.js');
  execFileSync('python3', ['tools/build-card.py', '--out', bundle, '--code-gzip-kb', '999'], { cwd: ROOT, stdio: 'pipe' });
  browser = await (await loadChromium()).launch({ headless: true });
});
after(async () => { if (browser) await browser.close(); });

// helpers the page functions below use
const HELPERS = `
  window.plain = el => el.textContent.replace(/\\u00AD/g, '');
  window.lines = el => { const g = document.createRange(); g.selectNodeContents(el); return new Set([...g.getClientRects()].filter(q => q.width > 0).map(q => Math.round(q.top))).size; };
  window.clipped = el => { const g = document.createRange(); g.selectNodeContents(el); return Math.max(...[...g.getClientRects()].map(q => q.bottom)) - el.getBoundingClientRect().bottom; };`;

// the media card of the long names household in a section column of the given width, as the width sweep mounts it
async function open(width, theme, fn, tag = 'grafit-media', conf = {}, demo = 'longnames') {
  const target = { id: 'mk', host: 'ha', screen: 'ha', mode: 'sections', theme, w: 1800, h: 3000, dpr: 1, columns: 1, sidebar: 'none', key: `mk-${width}-${theme}` };
  const page = await openPage(browser, target, bundle);
  try {
    await page.evaluate(async ({ width, dark, tag, conf, demo }) => {
      const q = new URLSearchParams(location.search); q.set('grafit-demo', demo); history.replaceState(null, '', `${location.pathname}?${q}`);
      const e = document.createElement(tag);
      e.setConfig({ type: `custom:${tag}`, ...conf, grid_options: { columns: Math.max(3, Math.min(12, Math.round((width + 8) / 30.67))) } });
      const cell = window.GrafitShell.place(e, 0);
      e.hass = { states: {}, themes: { darkMode: dark }, callService() {}, callApi() {}, callWS() {}, connection: { subscribeMessage() {} } };
      document.getElementById('view').style.width = `${width}px`;
      document.querySelector('.section').style.columnGap = '0';
      cell.style.gridColumn = '1 / -1'; cell.style.gridRow = 'auto';
      if (e._demo && dark) { e._demo.api.themes = { darkMode: true }; e._demo.emit(); }
      window.__card = e;
      await new Promise(r => setTimeout(r, 1300));
      if (e._demo) e._demo.stop();
    }, { width, dark: theme === 'dark', tag, conf, demo });
    await settle(page);
    await page.addScriptTag({ content: HELPERS });
    return await page.evaluate(fn);
  } finally { await page.context().close(); }
}

for (const w of [84, 250, 690]) {
  test(`media card at ${w} px: transport and volume keys are flat with the 1 px hairline of the tiles`, async () => {
    const keys = await open(w, 'light', () => [...window.__card.root.querySelectorAll('.keys .key, .both .key')].map(k => parseFloat(getComputedStyle(k).borderBottomWidth)));
    assert.ok(keys.length >= 4);
    for (const b of keys) assert.equal(b, 1);
  });
}

for (const w of [84, 120, 170, 250, 330]) {
  test(`media card at ${w} px: the whole title shows, no clamp and no ellipsis`, async () => {
    const t = await open(w, 'dark', () => { const h = window.__card.root.querySelector('.np h2'); return { text: plain(h), over: clipped(h), clamp: getComputedStyle(h).webkitLineClamp }; });
    assert.equal(t.text, 'Abendstimmung für lange Küchengespräche');
    assert.equal(t.clamp, 'none');
    assert.ok(t.over <= 1, `title cut ${t.over} px`);
  });
}

for (const w of [84, 120]) {
  test(`media card at ${w} px: a compound breaks at its joint (Musik-assistent), never inside a stem, and stays inside the card`, async () => {
    const r = await open(w, 'dark', () => {
      const root = window.__card.root, card = root.querySelector('.screen').getBoundingClientRect();
      const rows = [...root.querySelectorAll('button.it b, .rh h3, .vcol .hd .cap:nth-child(2)')].map(e => e.textContent);
      const right = [...root.querySelectorAll('.vcol *')].filter(e => e.children.length === 0 && e.textContent.trim()).map(e => { const g = document.createRange(); g.selectNodeContents(e); return Math.max(...[...g.getClientRects()].map(q => q.right)); });
      return { rows, over: Math.max(...right) - (card.right - 8) };
    });
    for (const t of r.rows.filter(x => x.includes('­assistent') || /assist/.test(x))) assert.ok(!/Musi­kassistent|Musikassi­stent/.test(t), JSON.stringify(t));
    assert.ok(r.rows.some(x => x.includes('Musik­assistent') || x.includes('Musikassistent')));
    assert.ok(r.over <= 0.5, `text ${r.over} px past the card padding`);
  });
}

for (const w of [520, 600, 690, 800]) {
  test(`media card at ${w} px: the volume step caption has room between its lines and above the keys`, async () => {
    const c = await open(w, 'light', () => {
      const cap = window.__card.root.querySelector('.stp .hd .cap'), key = window.__card.root.querySelector('.stp .key');
      const cs = getComputedStyle(cap), h = cap.getBoundingClientRect(), n = lines(cap);
      return { n, ratio: parseFloat(cs.lineHeight) / parseFloat(cs.fontSize), gap: key.getBoundingClientRect().top - h.bottom };
    });
    if (c.n > 1) assert.ok(c.ratio >= 1.25, `two lines at line height ${c.ratio}`);
    assert.ok(c.gap >= 8, `${c.gap} px above the keys`);
  });
}

for (const w of [84, 120]) {
  test(`key tile at ${w} px: the media player name shows whole`, async () => {
    const k = await open(w, 'dark', () => { const n = window.__card.root.querySelector('.key .kn'); return { over: clipped(n), text: plain(n) }; }, 'grafit-key', { entity: 'media_player.living_assistant' });
    assert.equal(k.text, 'Musikassistent Warteschlange');
    assert.ok(k.over <= 1, `name cut ${k.over} px`);
  });
}

for (const w of [118, 140, 170, 250]) {
  test(`key tile at ${w} px: the state is never larger than the name`, async () => {
    const k = await open(w, 'dark', () => { const r = window.__card.root; return [parseFloat(getComputedStyle(r.querySelector('.key .kn')).fontSize), parseFloat(getComputedStyle(r.querySelector('.key .ks')).fontSize)]; }, 'grafit-key', { entity: 'lawn_mower.garden' });
    assert.ok(k[0] >= k[1], `name ${k[0]} px, state ${k[1]} px`);
  });
}

test('room tile at 250 px: a name that fills the line keeps 8 px from the LED ring', async () => {
  const g = await open(250, 'dark', () => [...window.__card.root.querySelectorAll('.rm-grid .key[data-a=key]')].filter(k => k.querySelector('.led')).map(k => {
    const n = k.querySelector('.kn'), r = document.createRange(); r.selectNodeContents(n);
    return k.querySelector('.led').getBoundingClientRect().left - Math.max(...[...r.getClientRects()].map(q => q.right));
  }), 'grafit-room', { area: 'living' });
  assert.ok(g.length >= 3);
  for (const x of g) assert.ok(x >= 8, `${x} px between name and LED`);
});
