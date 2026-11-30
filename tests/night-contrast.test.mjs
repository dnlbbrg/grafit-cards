// The night view as rendered in a real browser: every text against the surface it sits on (WCAG 4.5:1 body, 3:1 large).
// Run: node --test tests/night-contrast.test.mjs   (needs headless Chromium, builds the card)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadChromium, ROOT } from '../tools/demo-lib.mjs';
import { openPage, mount, settle, PHASES } from './lib/layout-matrix.mjs';

let browser, bundle;
before(async () => {
  bundle = join(mkdtempSync(join(tmpdir(), 'gc-night-')), 'grafit-card.js');
  execFileSync('python3', [`${ROOT}tools/build-card.py`, '--out', bundle, '--code-gzip-kb', '999'], { stdio: 'ignore' });
  browser = await (await loadChromium()).launch({ headless: true });
});
after(async () => { if (browser) await browser.close(); });

// runs in the page: the worst text of the card, measured on what is drawn (computed colours, opacity chain, first opaque surface)
function measureNight() {
  const parse = c => { const m = /rgba?\(([^)]+)\)/.exec(c); if (!m) return null; const p = m[1].split(/[ ,\/]+/).filter(Boolean).map(Number); return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 }; };
  const over = (f, b) => ({ r: f.r * f.a + b.r * (1 - f.a), g: f.g * f.a + b.g * (1 - f.a), b: f.b * f.a + b.b * (1 - f.a), a: 1 });
  const lum = c => { const f = v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }; return .2126 * f(c.r) + .7152 * f(c.g) + .0722 * f(c.b); };
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
  const parentOf = n => n.parentElement || (n.getRootNode() && n.getRootNode().host) || null;
  const out = [];
  for (const card of window.__cards || [window.__card]) {
    const walk = root => {
      for (const el of root.querySelectorAll('*')) {
        if (el.shadowRoot) walk(el.shadowRoot);
        const own = [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim());
        if (!own) continue;
        const cs = getComputedStyle(el), r = el.getBoundingClientRect();
        if (cs.visibility === 'hidden' || cs.display === 'none' || r.width < 1 || r.height < 1) continue;
        let op = 1, layers = [], img = false;
        for (let n = el; n; n = parentOf(n)) {
          const s = getComputedStyle(n);
          op *= Number(s.opacity);
          if (s.backgroundImage !== 'none') img = true;
          const bg = parse(s.backgroundColor);
          if (bg && bg.a > 0) { layers.push(bg); if (bg.a === 1) break; }
        }
        if (img) continue; // a gradient or picture behind the text: not measurable by colour
        let surface = { r: 0, g: 0, b: 0, a: 1 };
        for (const l of layers.reverse()) surface = over(l, surface);
        const fg = parse(cs.color);
        const text = over({ ...fg, a: fg.a * op }, surface);
        const px = parseFloat(cs.fontSize), bold = Number(cs.fontWeight) >= 700;
        out.push({ tag: card.localName, text: el.textContent.trim().slice(0, 30), ratio: ratio(text, surface), need: px >= 24 || (px >= 18.66 && bold) ? 3 : 4.5 });
      }
    };
    walk(card.root || card.shadowRoot);
  }
  return out;
}

for (const [household, host, mix, theme = 'dark'] of [
  ['flat', 'wall', [{ tag: 'grafit-card', section: 0 }]],
  ['family', 'wall', [{ tag: 'grafit-card', section: 0 }]],
  ['family', 'ha', [{ tag: 'grafit-glance', section: 0, conf: { topic: 'now' } }, { tag: 'grafit-room', section: 0, conf: { area: 'living' } }, { tag: 'grafit-media', section: 0, conf: {} }]],
  // the night phase inside a light HA profile: the card keeps its light palette and the ruler grey must read on white
  ['flat', 'ha', [{ tag: 'grafit-card', section: 0 }], 'light'],
]) {
  test(`night view (${household}, ${host}${theme === 'light' ? ', light profile' : ''}): every text meets its contrast against the surface it sits on`, async () => {
    const target = { key: 'night', id: 'night', host, screen: host, theme, w: 1280, h: 800 };
    const page = await openPage(browser, target, bundle, { time: PHASES.night });
    try {
      await mount(page, { household, target, palette: 'grafit', phase: 'night', mix: host === 'ha' ? mix : null, key: 'night' });
      await settle(page);
      const rows = await page.evaluate(measureNight);
      assert.ok(rows.length > 5, `texts were measured (${rows.length})`);
      const bad = rows.filter(r => r.ratio < r.need).map(r => `${r.tag} "${r.text}" ${r.ratio.toFixed(2)} < ${r.need}`);
      assert.deepEqual(bad, []);
    } finally { await page.context().close(); }
  });
}
