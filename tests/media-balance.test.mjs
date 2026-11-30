// The media card: one label rule for the transport row, balanced columns, one divider and a calm '+N' row, a named volume
// slider with a visible track. Run: node --test tests/media-balance.test.mjs   (needs headless Chromium, builds the card)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadChromium, ROOT } from '../tools/demo-lib.mjs';
import { openPage, mount, settle } from './lib/layout-matrix.mjs';

let browser, bundle;
before(async () => {
  bundle = join(mkdtempSync(join(tmpdir(), 'gc-mediabal-')), 'grafit-card.js');
  execFileSync('python3', [`${ROOT}tools/build-card.py`, '--out', bundle, '--code-gzip-kb', '999'], { stdio: 'ignore' });
  browser = await (await loadChromium()).launch({ headless: true });
});
after(async () => { if (browser) await browser.close(); });

// WCAG contrast of two css colours as the browser reports them (rgb or rgba over an opaque base)
const lum = c => { const [r, g, b] = c.map(v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * b; };
const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };

const SHOTS = process.env.MEDIA_SHOTS;
for (const [w, theme] of [[1440, 'light'], [1024, 'dark'], [390, 'light'], [390, 'dark'], [700, 'light']]) {
  test(`media card at ${w} px ${theme}: one label rule, balanced columns, one divider, named volume, visible track`, async () => {
    const mobile = w < 600;
    const target = { key: `media-bal-${w}-${theme}`, id: mobile ? 'ha-phone' : 'media-wide', host: 'ha', screen: 'ha', theme, w, h: 900, columns: 1, sidebar: mobile ? 'none' : 'collapsed' };
    const c = { household: 'longnames', target, palette: 'grafit', phase: 'day', grid: { columns: 12, rows: 0 }, card: { tag: 'grafit-media' }, key: target.key };
    const page = await openPage(browser, target, bundle);
    try {
      await mount(page, c);
      await settle(page);
      const m = await page.evaluate(() => {
        const root = window.__card.root, box = e => e.getBoundingClientRect(), np = root.querySelector('.np');
        const keys = [...np.querySelectorAll('.keys .key')].map(k => { const l = [...k.children].find(x => x.localName !== 'svg'); return { shown: !!l && getComputedStyle(l).display !== 'none', clipped: !!l && l.scrollWidth > l.clientWidth }; });
        const more = root.querySelector('.pmore'), items = [...root.querySelectorAll('button.it')], last = items[items.length - 1];
        const lines = more ? (() => { const a = getComputedStyle(last, '::after'), b = getComputedStyle(more, '::before'); return { after: a.content !== 'none', before: b.content !== 'none', top: getComputedStyle(more).borderTopWidth }; })() : null;
        const sl = root.querySelector('.slider'), trk = getComputedStyle(root.querySelector('.slider .trk'));
        let cardBg = 'rgb(255, 255, 255)';   // the first opaque background up the tree, through the shadow root
        for (let e = root.querySelector('.screen'); e; e = e.parentElement || (e.getRootNode() && e.getRootNode().host)) { const b = getComputedStyle(e).backgroundColor; if (!/rgba\(.*, 0\)|transparent/.test(b)) { cardBg = b; break; } }
        const col = e => { const r = box(e); return r.height; };
        const left = [...root.querySelectorAll('.np,.vcol')].reduce((s, e) => s + col(e), 0), right = root.querySelector('.pcol');
        return { keys, lines, label: sl.getAttribute('aria-label'), role: sl.getAttribute('role'), vol: root.querySelector('.vcol .hd').textContent,
          trk: { bg: trk.backgroundColor, op: trk.opacity }, cardBg, left, right: right ? col(right) : 0, two: right && box(right).left > box(np).left + 100 };
      });
      assert.equal(new Set(m.keys.map(k => k.shown)).size, 1, `all labelled or all icon-only: ${JSON.stringify(m.keys)}`);
      assert.ok(m.keys.every(k => !k.clipped), 'no label is cut');
      assert.deepEqual(m.lines, { after: true, before: false, top: '0px' }, 'one divider under the last speaker');
      assert.match(m.label, /\S+ \S+/, 'the slider names its player');
      assert.match(m.vol, /\S/);
      const rgb = s => s.match(/[\d.]+/g).slice(0, 3).map(Number);
      const op = Number(m.trk.op), bg = rgb(m.cardBg), tk = rgb(m.trk.bg).map((v, i) => v * op + bg[i] * (1 - op));
      assert.ok(ratio(tk, bg) >= 3, `track against the card ${ratio(tk, bg).toFixed(2)}`);
      if (m.two) assert.ok(Math.min(m.left, m.right) / Math.max(m.left, m.right) >= 2 / 3, `columns ${m.left} vs ${m.right}`);
      if (SHOTS) { mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: join(SHOTS, `${w}-${theme}.png`), fullPage: true }); }
    } finally { await page.context().close(); }
  });
}
