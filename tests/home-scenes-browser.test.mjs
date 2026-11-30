// A scene key of the Home card is the compact row (icon, name, LED) on a desktop column too, also with a two line name.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadChromium, ROOT } from '../tools/demo-lib.mjs';
import { openPage, mount, settle, setPhase } from './lib/layout-matrix.mjs';

let browser, bundle;
before(async () => {
  bundle = join(mkdtempSync(join(tmpdir(), 'gc-scene-')), 'grafit-card.js');
  execFileSync('python3', [`${ROOT}tools/build-card.py`, '--out', bundle, '--code-gzip-kb', '999'], { stdio: 'ignore' });
  browser = await (await loadChromium()).launch({ headless: true });
});
after(async () => { if (browser) await browser.close(); });

for (const [w, columns] of [[1440, 4], [390, 1]]) {
  test(`Home card at ${w} px: a scene with a two line name is a row of at most 72 px`, async () => {
    const target = { key: `scene-${w}`, id: 'scene', host: 'ha', screen: 'ha', theme: 'light', w, h: 900, columns, sections: columns, sidebar: 'none' };
    const page = await openPage(browser, target, bundle);
    try {
      await page.evaluate(() => { HOUSES.family.entities.find(e => e.id === 'scene.away').attributes.friendly_name = 'Kinderbad: Ich bin weg'; });
      await mount(page, { household: 'family', target, palette: 'grafit', phase: 'day', mix: [{ tag: 'grafit-card', section: 0 }], key: target.key });
      await settle(page);
      const k = await page.evaluate(async () => {
        const card = window.__cards[0];
        const key = [...card.shadowRoot.querySelectorAll('.homekeys .key')].find(x => /Ich bin/.test(x.textContent));
        if (!key) throw new Error(JSON.stringify([...card.shadowRoot.querySelectorAll('.homekeys .key')].map(x => x.textContent)));
        const r = key.getBoundingClientRect(), kn = key.querySelector('.kn');
        return { h: r.height, row: key.hasAttribute('data-row'), lines: Math.round(kn.getBoundingClientRect().height / parseFloat(getComputedStyle(kn).lineHeight)) };
      });
      assert.ok(k.row, JSON.stringify(k));
      assert.ok(k.h <= 72, JSON.stringify(k));
    } finally { await page.context().close(); }
  });
}

test('Home card at 390 px: the scene keys never break "Abendstimmung" inside the word, they take one column each instead', async () => {
  const target = { key: 'scene-word', id: 'scene', host: 'ha', screen: 'ha', theme: 'dark', w: 390, h: 1090, columns: 1, sections: 1, sidebar: 'none' };
  const page = await openPage(browser, target, bundle);
  try {
    await setPhase(page, 'evening');
    await mount(page, { household: 'family', target, palette: 'grafit', phase: 'evening', mix: [{ tag: 'grafit-card', section: 0 }], key: target.key });
    await settle(page);
    const k = await page.evaluate(() => {
      const card = window.__cards[0], keys = [...card.shadowRoot.querySelectorAll('.homekeys .key')];
      const key = keys.find(x => /Abendstimmung/.test(x.textContent.replace(/\u00AD/g, ''))), kn = key && key.querySelector('.kn');
      if (!kn) throw new Error(JSON.stringify(keys.map(x => x.textContent)));
      const grid = card.shadowRoot.querySelector('.homekeys');
      return { text: kn.textContent, hy: kn.hasAttribute('data-hy'), bw: kn.hasAttribute('data-bw'), soft: /­/.test(kn.textContent),
        lines: Math.round(kn.getBoundingClientRect().height / parseFloat(getComputedStyle(kn).lineHeight)), perRow: grid.style.getPropertyValue('--per-row') };
    });
    assert.equal(k.text.replace(/­/g, ''), 'Abendstimmung', JSON.stringify(k));
    assert.ok(!k.hy && !k.bw && !k.soft && k.lines === 1, JSON.stringify(k));
    assert.equal(k.perRow, '1', JSON.stringify(k));
  } finally { await page.context().close(); }
});
