// Rows (headless Chromium): one row layout per key list (any wrapped name stacks every state of that list), and row form room keys
// on a large screen give their text the width it needs (a two word name on two lines, never more than three lines).
// Run: node --test tests/glance-row-layout-browser.test.mjs
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadChromium, ROOT } from '../tools/demo-lib.mjs';
import { openPage, mount, settle } from './lib/layout-matrix.mjs';

let browser, bundle;
before(async () => {
  bundle = join(mkdtempSync(join(tmpdir(), 'glance-row-layout-')), 'grafit-card.js');
  execFileSync('python3', ['tools/build-card.py', '--out', bundle, '--code-gzip-kb', '999'], { cwd: ROOT, stdio: 'pipe' });
  browser = await (await loadChromium()).launch({ headless: true });
});
after(async () => { if (browser) await browser.close(); });

async function open(w, mix, measure, arg) {
  const target = { id: 'glance-rows', host: 'ha', screen: 'ha', theme: 'light', w, h: 1000, dpr: 1, columns: 1, sections: 1, sidebar: 'none', key: `glance-rows-${w}` };
  const page = await openPage(browser, target, bundle);
  try {
    await mount(page, { household: 'family', target, palette: 'grafit', mix });
    await settle(page);
    return await page.evaluate(measure, arg);
  } finally { await page.context().close(); }
}

describe('rows', { concurrency: true }, () => {
  for (const w of [390, 1920]) {
    test(`at ${w} px every key of a glance list has its state under the name when one name wraps`, async () => {
      const rows = await open(w, [{ tag: 'grafit-glance', section: 0, conf: { topic: 'security' } }], () => {
        const root = window.__cards[0].shadowRoot, host = root.querySelector('.glance'), box = document.createElement('div');
        const mk = (id, name) => window.keyHtml({ id, kind: 'lock', name, title: name, state: 'Zu · seit 22 Min.', form: 'tap', led: false, glyph: 'door' });
        box.className = 'gk'; box.dataset.ok = '1'; box.style.maxWidth = '320px';
        box.innerHTML = mk('a.s', 'Garagentor') + mk('a.l', 'Auto Front-Kofferraum Heckklappe Sonderanfertigung Ladeanschluss Klappe links hinten') + mk('a.m', 'Kofferraum');
        host.appendChild(box);
        window.fitWords(root);
        const read = () => [...box.querySelectorAll('.key')].map(k => {
          const n = k.querySelector('.kn').getBoundingClientRect(), s = k.querySelector('.ks').getBoundingClientRect();
          return { wr: k.hasAttribute('data-wr'), under: s.top >= n.bottom - 1 };
        });
        const stacked = read();
        box.querySelector('.key:nth-child(2)').querySelector('.kn').textContent = 'Tor';
        window.fitWords(root);
        return { stacked, calm: read() };
      });
      assert.deepEqual(rows.stacked.map(r => r.under), [true, true, true], `one wrapped name stacks the whole list: ${JSON.stringify(rows.stacked)}`);
      assert.deepEqual(rows.stacked.map(r => r.wr), [true, true, true]);
      assert.deepEqual(rows.calm.map(r => r.under), [false, false, false], `no wrapped name: the states stay beside: ${JSON.stringify(rows.calm)}`);
    });
  }

  for (const w of [1280, 1920]) {
    test(`at ${w} px a row form room key gives a two word name two lines and a long name three at most`, async () => {
      const r = await open(w, [{ tag: 'grafit-room', section: 0, conf: { area: 'living' } }], gw => {
        const g = window.__cards[0].shadowRoot.querySelector('.rm-grid'), ks = [...g.querySelectorAll('.key')];
        g.style.setProperty('--cols', '2'); g.style.width = `${gw}px`;
        const names = ['Spülmaschine Steckdose', 'Hintergrundbeleuchtung (rechts)', 'Unifi Dream Machine'];
        names.forEach((t, i) => { ks[i].querySelector('.kn').textContent = t; });
        window.dispatchEvent(new Event('resize'));
        return new Promise(res => setTimeout(() => res(names.map((t, i) => {
          const n = ks[i].querySelector('.kn'), lh = parseFloat(getComputedStyle(n).lineHeight);
          return { t, lines: Math.round(n.getBoundingClientRect().height / lh), st: ks[i].hasAttribute('data-st'), font: getComputedStyle(n).fontSize };
        })), 500));
      }, w === 1920 ? 420 : 380);
      assert.ok(r.every(x => !x.st), `row form: ${JSON.stringify(r)}`);
      assert.ok(r[0].lines <= 2 && r[2].lines <= 2, `two word names on two lines: ${JSON.stringify(r)}`);
      assert.ok(r[1].lines <= 3, `a long name on three lines at most: ${JSON.stringify(r)}`);
    });
  }
});
