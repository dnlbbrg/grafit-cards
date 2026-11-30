// Glance: a key whose name wraps puts its state under the name, an idle key uses one icon ink whatever the glyph,
// and an agenda title in the multi-column grid shows up to three lines.
// Run: node --test tests/glance-key-state-browser.test.mjs   (needs headless Chromium, builds the card)
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadChromium, ROOT } from '../tools/demo-lib.mjs';
import { openPage, mount, settle } from './lib/layout-matrix.mjs';

let browser, bundle;
before(async () => {
  bundle = join(mkdtempSync(join(tmpdir(), 'gc-glance-key-state-')), 'grafit-card.js');
  execFileSync('python3', [`${ROOT}tools/build-card.py`, '--out', bundle, '--code-gzip-kb', '999'], { stdio: 'ignore' });
  browser = await (await loadChromium()).launch({ headless: true });
});
after(async () => { if (browser) await browser.close(); });

async function withGlance(w, topic, theme, fn) {
  const target = { key: `glance-key-${topic}-${w}`, id: 'glance-key', host: 'ha', screen: 'ha', theme, w, h: 800, columns: 1, sections: 1, sidebar: 'none' };
  const page = await openPage(browser, target, bundle);
  try {
    await mount(page, { household: 'family', target, palette: 'grafit', phase: 'day', mix: [{ tag: 'grafit-glance', section: 0, conf: { topic } }], key: target.key });
    await settle(page);
    return await page.evaluate(fn.toString().replace(/^/, '(') + ')()');
  } finally { await page.context().close(); }
}

describe('glance key state', { concurrency: true }, () => {
  for (const w of [390, 600]) {
    test(`at ${w} px: a key whose name wraps has its state under the name, and so does every key of its list`, async () => {
      const rows = await withGlance(w, 'security', 'dark', () => {
        const root = window.__cards[0].shadowRoot, gk = root.querySelector('.gk') || root.querySelector('.gr');
        const mk = (id, name) => window.keyHtml({ id, kind: 'lock', name, title: name, state: 'Zu · seit 22 Min.', form: 'tap', led: false, glyph: 'door' });
        const host = root.querySelector('.glance');
        const box = document.createElement('div');
        box.className = 'gk'; box.dataset.ok = '1';
        box.innerHTML = mk('a.short', 'Garagentor') + mk('a.long', 'Auto Front-Kofferraum Heckklappe Sonderanfertigung Ladeanschluss Klappe links hinten') + mk('a.mid', 'Kofferraum');
        host.appendChild(box);
        window.fitWords(root);
        return [...box.querySelectorAll('.key')].map(k => {
          const n = k.querySelector('.kn').getBoundingClientRect(), s = k.querySelector('.ks').getBoundingClientRect(), lh = parseFloat(getComputedStyle(k.querySelector('.kn')).lineHeight);
          return { lines: Math.round(n.height / lh), under: s.top >= n.bottom - 1, beside: s.left >= n.right - 1 && Math.abs((s.top + s.bottom) / 2 - (n.top + n.bottom) / 2) < n.height, h: k.getBoundingClientRect().height };
        });
      });
      assert.ok(rows[1].lines >= 2, `the long name must wrap in this test (${rows[1].lines} lines)`);
      assert.ok(rows[1].under, 'a wrapped name has its state under it');
      assert.ok(rows[0].lines === 1 && rows[0].under && !rows[0].beside, 'a one line name of the same list stacks its state too');
    });
  }

  test('an idle key draws an entity icon in the same ink as an outline glyph', async () => {
    const ink = await withGlance(600, 'security', 'dark', () => {
      const root = window.__cards[0].shadowRoot, host = root.querySelector('.glance'), box = document.createElement('div');
      box.className = 'gk';
      box.innerHTML = window.keyHtml({ id: 'a.x', kind: 'light', name: 'Lamp', title: 'Lamp', state: 'Aus', form: 'tap', led: false, glyph: 'light' }) +
        window.keyHtml({ id: 'a.y', kind: 'light', name: 'Lamps', title: 'Lamps', state: 'Aus', form: 'tap', led: false, icon: 'mdi:lamps' });
      host.appendChild(box);
      const [a, b] = [...box.querySelectorAll('.kg')].map(g => getComputedStyle(g.querySelector('svg') || g.querySelector('ha-icon')).color);
      return { a, b };
    });
    assert.equal(ink.b, ink.a);
  });

  test('at 1440 px an agenda title of the grid shows three lines before the ellipsis, at 390 px two', async () => {
    for (const [w, max] of [[1440, 3], [390, 2]]) {
      const lines = await withGlance(w, 'agenda', 'dark', () => {
        const root = window.__cards[0].shadowRoot, ul = root.querySelector('.gr');
        ul.classList.remove('gshort');
        ul.innerHTML = window.glRowHtml({ name: 'Boiler maintenance and floor heating including the long inspection of the whole cellar (job 91066) with a note', value: 'Heute · 12:00', entity: null });
        const n = ul.querySelector('.gn');
        return Math.round(n.getBoundingClientRect().height / parseFloat(getComputedStyle(n).lineHeight));
      });
      assert.equal(lines, max, `at ${w} px`);
    }
  });
});
