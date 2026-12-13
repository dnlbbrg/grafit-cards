// The Home view with blocks in a real browser (issue #9, spec §2.1 and §6; headless Chromium, the built bundle, HA's sections view reproduced by
// tests/lib/ha-sections.mjs): blocks [main, weather, energy, rooms] with the weather block full width, and with it as a column card of the container.
// The weather card shows its graphical forecast with its own height (no height loop), its content stays inside its edge, no block is wider than its
// section, the sections do not overlap, no column of a container stays empty. Run: node --test tests/home-blocks-browser.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadChromium, ROOT } from '../tools/demo-lib.mjs';
import { openHa, useHass, mountView, resize } from './lib/ha-sections.mjs';

let browser, bundle;
before(async () => {
  bundle = join(mkdtempSync(join(tmpdir(), 'gc-hblocks-')), 'grafit-card.js');
  execFileSync('python3', [`${ROOT}tools/build-card.py`, '--out', bundle, '--code-gzip-kb', '999'], { stdio: 'ignore' });
  browser = await (await loadChromium()).launch({ headless: true });
});
after(async () => { if (browser) await browser.close(); });

const SCREENS = [{ w: 390, h: 844, columns: 1 }, { w: 1024, h: 768, columns: 2 }, { w: 1440, h: 900, columns: 3 }];
const BLOCKS = ['main', 'weather', 'energy', 'rooms'];

// runs in the page: the sections, their cards and the weather card, all measured against their own edge
function probe() {
  const rect = e => { const r = e.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, w: r.width, h: r.height }; };
  const sections = [...document.querySelectorAll('#vw .section')].map(s => {
    const sr = s.getBoundingClientRect(), kids = [...s.querySelectorAll(':scope .card > *')];
    const conts = kids.filter(k => k.localName === 'grafit-columns');
    return { rect: rect(s), kids: kids.map(k => ({ tag: k.localName, rect: rect(k) })),
      items: conts.map(c => {
        const base = c.getBoundingClientRect(), its = [...c.shadowRoot.querySelectorAll('.it')];
        return { columns: c.columns, host: rect(c), cards: its.map(b => ({ left: b.getBoundingClientRect().left - base.left, rect: rect(b), tag: b.firstElementChild && b.firstElementChild.localName })) };
      }), sr };
  });
  // every weather card (a grafit-card with view weather), loose or inside a container: its descendants against its own edge
  const cards = [];
  const walk = root => root.querySelectorAll('*').forEach(e => { if (e.localName === 'grafit-card') cards.push(e); if (e.shadowRoot) walk(e.shadowRoot); });
  walk(document.querySelector('#vw'));
  const weather = cards.filter(e => e._cfg && e._cfg.view === 'weather').map(e => {
    const r = e.getBoundingClientRect(), out = { host: rect(e), over: [] };
    for (const d of e.shadowRoot.querySelectorAll('*')) {
      if (/^(style|script|defs|title)$/i.test(d.localName)) continue;
      const q = d.getBoundingClientRect();
      if (q.width === 0 && q.height === 0) continue;
      if (q.right > r.right + 1.5 || q.bottom > r.bottom + 1.5 || q.left < r.left - 1.5 || q.top < r.top - 1.5) out.over.push(`${d.localName}.${String(d.className && d.className.baseVal != null ? d.className.baseVal : d.className)} ${Math.round(q.left - r.left)},${Math.round(q.top - r.top)} ${Math.round(q.width)}x${Math.round(q.height)}`);
    }
    return out;
  });
  return { sections, weather, errors: window.__errors || [] };
}

async function measure(page) {
  const a = await page.evaluate(probe);
  await page.waitForTimeout(700);
  const b = await page.evaluate(probe);
  return { a, b };
}

for (const wide of [['weather'], []]) {
  for (const scr of SCREENS) {
    test(`Home blocks ${BLOCKS.join(', ')}, wide [${wide}] at ${scr.w} px: weather card keeps its height and content inside, blocks inside their sections, no overlap, no empty column`, async () => {
      const page = await openHa(browser, { ...scr, sidebar: 'none', bundle });
      try {
        await useHass(page, { house: 'family' });
        const view = await page.evaluate(async ({ blocks, wide }) => JSON.parse(JSON.stringify(await GrafitViewStrategy.generate({ view: 'home', options: { demo: 'family', home: { blocks, wide } } }, window.__hass))), { blocks: BLOCKS, wide });
        await mountView(page, view, 2500);
        await resize(page, scr.w, scr.h, 1200);
        const { a, b } = await measure(page);
        assert.deepEqual(page.__errors, []);
        assert.equal(a.weather.length, 1, 'one weather card');
        const wx = a.weather[0];
        assert.ok(wx.host.h > 150, `the weather card has its own height (${Math.round(wx.host.h)} px)`);
        assert.deepEqual(wx.over, [], 'the weather content stays inside the card edge');
        // no height loop: the card is as tall a moment later
        assert.ok(Math.abs(b.weather[0].host.h - wx.host.h) <= 1, `weather height ${wx.host.h} then ${b.weather[0].host.h}`);
        assert.ok(a.sections.length >= (wide.length ? 3 : 1));
        let prevBottom = -Infinity;
        for (const s of a.sections) {
          for (const k of s.kids) assert.ok(k.rect.left >= s.rect.left - 1 && k.rect.right <= s.rect.right + 1, `${k.tag} lies inside its section (${Math.round(k.rect.left - s.rect.left)}, ${Math.round(k.rect.right - s.rect.right)})`);
          assert.ok(s.rect.top >= prevBottom - 1, `the section starts at ${Math.round(s.rect.top)} below the one above that ends at ${Math.round(prevBottom)}`);
          prevBottom = s.rect.bottom;
          for (const c of s.items) {
            for (const it of c.cards) assert.ok(it.rect.left >= c.host.left - 1 && it.rect.right <= c.host.right + 1 && it.rect.bottom <= c.host.bottom + 1, `${it.tag} lies inside its container`);
            const cols = new Set(c.cards.map(it => Math.round(it.left)));
            assert.ok(cols.size >= Math.min(c.columns, c.cards.length), `${cols.size} columns hold ${c.cards.length} cards, the container has ${c.columns}`);
          }
        }
        if (wide.length) assert.ok(a.sections.some(s => s.kids.length === 1 && s.kids[0].tag === 'grafit-card' && s.items.length === 0), 'the weather card is a section of its own');
        else assert.ok(a.sections.some(s => s.items.some(c => c.cards.some(it => it.tag === 'grafit-card' && it.rect.h > 150))), 'the weather card is a card of the container');
      } finally { await page.context().close(); }
    });
  }
}
