// Names: siblings in one card drop the words they share (two or more), member keys in a group sheet drop the
// words of the group's name; the full name stays in the title. Invented names only.
// Run: node --test tests/name-prefix.test.mjs   (the browser test needs headless Chromium and builds the card)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import vm from 'node:vm';
import { loadChromium, ROOT } from '../tools/demo-lib.mjs';
import { openPage, mount, settle } from './lib/layout-matrix.mjs';

const ctx = vm.createContext({});
vm.runInContext(readFileSync(new URL('../card/src/00-util.js', import.meta.url), 'utf8') + '\nglobalThis.H = { nameSiblings, nameInGroup };', ctx);
const { nameSiblings, nameInGroup } = ctx.H;

test('siblings sharing two or more leading words drop them, one word always stays', () => {
  assert.deepEqual([...nameSiblings(['Nordlicht Smart Star Projector Laser', 'Nordlicht Smart Star Projector Background'])], ['Projector Laser', 'Projector Background'], 'the last shared word stays as context');
  assert.deepEqual([...nameSiblings(['Deckenleuchte Esstisch links', 'Deckenleuchte Esstisch rechts'])], ['Esstisch links', 'Esstisch rechts']);
  assert.deepEqual([...nameSiblings(['Nordlicht Smart Lamp', 'Nordlicht Smart Lamp Zwei', 'Kerze'])], ['Smart Lamp', 'Smart Lamp Zwei', 'Kerze'], 'the shorter name keeps its last word, the cut follows it');
});

test('a single shared word is never stripped, unrelated names stay', () => {
  assert.deepEqual([...nameSiblings(['Wallbox Garage', 'Wallbox Carport'])], ['Wallbox Garage', 'Wallbox Carport']);
  assert.deepEqual([...nameSiblings(['Sofa Lamp', 'Sofa Lamp'])], ['Sofa Lamp', 'Sofa Lamp'], 'identical names would be left empty');
  assert.deepEqual([...nameSiblings(['Alpha Beta Gamma', 'Alpha Beta Delta', 'Window'])], ['Beta Gamma', 'Beta Delta', 'Window']);
});

test('a member key drops the words of its group, never to nothing', () => {
  assert.equal(nameInGroup('Spot Linde (oben)', 'Linde'), 'Spot (oben)');
  assert.equal(nameInGroup('Linde (oben)', 'Linde'), 'Linde (oben)');
  assert.equal(nameInGroup('Linde', 'Linde'), 'Linde');
  assert.equal(nameInGroup('Spot Birke', 'Linde'), 'Spot Birke');
});

let browser, bundle;
before(async () => {
  bundle = join(mkdtempSync(join(tmpdir(), 'gc-nameprefix-')), 'grafit-card.js');
  execFileSync('python3', [`${ROOT}tools/build-card.py`, '--out', bundle, '--code-gzip-kb', '999'], { stdio: 'ignore' });
  browser = await (await loadChromium()).launch({ headless: true });
});
after(async () => { if (browser) await browser.close(); });

test('390 px: the two Projector keys show their distinguishing word without an ellipsis, the title has the full name', async () => {
  const target = { key: 'name-390', id: 'name', host: 'ha', screen: 'ha', theme: 'light', w: 390, h: 900, columns: 1, sections: 1, sidebar: 'none' };
  const page = await openPage(browser, target, bundle);
  try {
    await mount(page, { household: 'longnames', target, palette: 'grafit', phase: 'day', mix: [{ tag: 'grafit-room', section: 0, conf: { area: 'kids' } }], key: target.key });
    await settle(page);
    const keys = await page.evaluate(() => [...window.__cards[0].shadowRoot.querySelectorAll('.key[data-a=key]')].map(k => {
      const kn = k.querySelector('.kn');
      return { title: k.title, text: kn.textContent.replace(/­/g, ''), clipped: kn.scrollHeight > kn.clientHeight + 1 };
    }).filter(k => /Projector/.test(k.title)));
    assert.equal(keys.length, 2, JSON.stringify(keys));
    for (const k of keys) assert.ok(!k.clipped, `clipped: ${JSON.stringify(k)}`);
    assert.deepEqual(keys.map(k => k.text).sort(), ['Projector Background', 'Projector Laser']);
    assert.deepEqual(keys.map(k => k.title).sort(), ['Nordlicht Smart Star Projector Background', 'Nordlicht Smart Star Projector Laser']);
  } finally { await page.context().close(); }
});

// every "+N weitere" expander: the same trailing chevron and the same 1 px hairline as the keys beside it
for (const [w, theme] of [[390, 'light'], [390, 'dark'], [1440, 'light'], [1440, 'dark']]) {
  test(`${w} px ${theme}: a +N row has a chevron and the 1 px hairline of the keys, no heavier bottom edge`, async () => {
    const target = { key: `more-${w}-${theme}`, id: 'more', host: 'ha', screen: 'ha', theme, w, h: 900, columns: 1, sections: 1, sidebar: 'none' };
    const mix = [{ tag: 'grafit-glance', section: 0, conf: { topic: 'lights' } }, { tag: 'grafit-glance', section: 0, conf: { topic: 'security' } },
      { tag: 'grafit-glance', section: 0, conf: { topic: 'now' } }, { tag: 'grafit-room', section: 0, conf: { area: 'kids' } }, { tag: 'grafit-room', section: 0, conf: { area: 'living' } }, { tag: 'grafit-card', section: 0, conf: {} }, { tag: 'grafit-media', section: 0, conf: {} }];
    const page = await openPage(browser, target, bundle);
    try {
      await mount(page, { household: 'estate', target, palette: 'grafit', phase: 'day', mix, key: target.key });
      await settle(page);
      const r = await page.evaluate(() => {
        const edge = el => { const c = getComputedStyle(el); return { top: c.borderTopWidth, bottom: c.borderBottomWidth, color: c.borderTopColor, bottomColor: c.borderBottomColor, radius: c.borderTopLeftRadius, after: getComputedStyle(el, '::after').content }; };
        const out = { key: null, more: [] };
        for (const card of window.__cards) {
          const root = card.shadowRoot;
          if (!out.key) { const k = root.querySelector('.key[data-a=key]:not(.on)'); if (k) out.key = edge(k); }
          for (const m of root.querySelectorAll('.gm, .rm-more, .homemore, .pmore[aria-label]')) out.more.push({ tag: card.localName, cls: m.classList[0], ...edge(m), w: m.getBoundingClientRect().width });
        }
        return out;
      });
      assert.ok(r.key, 'a key to compare with');
      assert.ok(r.more.some(m => m.tag === 'grafit-glance'), `expanders found: ${JSON.stringify(r.more)}`);
      for (const c of ['homemore']) assert.ok(r.more.some(m => m.cls === c), `${c} expander found: ${JSON.stringify(r.more)}`);
      for (const m of r.more) {
        assert.equal(m.top, '1px', JSON.stringify(m)); assert.equal(m.bottom, '1px', JSON.stringify(m));
        assert.equal(m.color, r.key.color, JSON.stringify(m)); assert.equal(m.bottomColor, m.color, JSON.stringify(m));
        assert.equal(m.radius, r.key.radius, JSON.stringify(m));
        assert.notEqual(m.after, 'none', `chevron: ${JSON.stringify(m)}`); assert.notEqual(m.after, 'normal', JSON.stringify(m));
      }
    } finally { await page.context().close(); }
  });
}
