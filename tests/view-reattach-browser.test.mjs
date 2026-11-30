// HA 2026.11 keeps a view's card elements when the user leaves it (detached) and re-attaches the same elements
// when the user comes back. Every strategy view (weather, home, agenda) is mounted the way HA builds it, detached and
// re-attached twice: each card keeps its height (+-2 px) and its styled layout (the weather glyph keeps its designed size).
// On the real house the weather card came back unstyled: 789 px tall on the first visit, 13,723 px on every later one.
// Run: node --test tests/view-reattach-browser.test.mjs   (needs headless Chromium, builds the card)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadChromium, ROOT } from '../tools/demo-lib.mjs';
import { openHa, generate, mountView } from './lib/ha-sections.mjs';

let browser, bundle;
before(async () => {
  bundle = join(mkdtempSync(join(tmpdir(), 'gc-reattach-')), 'grafit-card.js');
  execFileSync('python3', [`${ROOT}tools/build-card.py`, '--out', bundle, '--code-gzip-kb', '999'], { stdio: 'ignore' });
  browser = await (await loadChromium()).launch({ headless: true });
});
after(async () => { if (browser) await browser.close(); });

// runs in the page: the height of every grafit card (nested ones too) and the size of the weather's big glyph
function measure() {
  const out = [], walk = root => {
    for (const e of root.querySelectorAll('*')) {
      if (/^GRAFIT-/.test(e.tagName)) out.push({ tag: e.tagName.toLowerCase(), h: Math.round(e.getBoundingClientRect().height) });
      if (e.shadowRoot) walk(e.shadowRoot);
    }
  };
  walk(document.getElementById('vw'));
  const card = document.querySelector('#vw grafit-card'), r = card && card.shadowRoot;
  const icw = r && r.querySelector('.v-wetter .icw');
  return { cards: out, glyph: icw ? Math.round(icw.getBoundingClientRect().width) : null };
}

// a panel view: HA's hui-panel-view puts its one card in a box of the view's width
async function mountPanel(page, view) {
  await page.evaluate(view => {
    const vw = document.getElementById('vw'), box = document.createElement('div');
    vw.innerHTML = '';
    for (const conf of view.cards) { const e = document.createElement(conf.type.slice(7)); e.setConfig(conf); e.hass = window.__hass; box.append(e); }
    vw.append(box);
  }, view);
  await page.waitForTimeout(1800);
}

for (const view of ['weather', 'home', 'agenda']) {
  test(`${view} view: detached and re-attached twice, every card keeps its height and its styled layout`, async () => {
    const page = await openHa(browser, { w: 1440, h: 900, bundle });
    try {
      const conf = await generate(page, { house: 'family', view });
      if (conf.type === 'panel') await mountPanel(page, conf); else await mountView(page, conf);
      const first = await page.evaluate(measure);
      assert.ok(first.cards.length > 0, 'the view has grafit cards');
      if (view === 'weather') assert.equal(first.glyph, 92, 'the weather glyph has its designed size on the first visit');
      for (let visit = 2; visit <= 3; visit++) {
        // leave the view: HA detaches the view's elements; come back: it re-attaches the same ones
        await page.evaluate(() => { const vw = document.getElementById('vw'); window.__kept = [...vw.childNodes]; vw.replaceChildren(); });
        await page.waitForTimeout(300);
        await page.evaluate(() => document.getElementById('vw').append(...window.__kept));
        await page.waitForTimeout(1200);
        const m = await page.evaluate(measure);
        assert.equal(m.cards.length, first.cards.length, `visit ${visit}: the same cards`);
        m.cards.forEach((c, i) => assert.ok(Math.abs(c.h - first.cards[i].h) <= 2, `visit ${visit}: ${c.tag} #${i} is ${c.h} px tall, ${first.cards[i].h} px on the first visit`));
        assert.equal(m.glyph, first.glyph, `visit ${visit}: the weather glyph is ${m.glyph} px, ${first.glyph} px on the first visit`);
      }
      assert.deepEqual(page.__errors, [], 'no page error');
    } finally { await page.context().close(); }
  });
}
