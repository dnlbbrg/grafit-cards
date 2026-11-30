// The accordion subtitles of the strategy editor: the Vorschau summary names every preview target and view with the title
// the views panel uses (never a raw key), and every summary is readable in full at 320 px on the long name households.
// Run: node --test tests/strategy-editor-summary.test.mjs   (needs headless Chromium, builds the card)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startBrowser, withEditor } from './lib/editor-page.mjs';

let B;
before(async () => { B = await startBrowser('stsum'); });
after(async () => { if (B) await B.close(); });

test('Vorschau summary shows a translated name for every view and screen, in both languages', async () => {
  for (const lang of ['de', 'en']) {
    const r = await withEditor(B, { w: 390, lang, config: { type: 'custom:grafit', demo: 'family', wall: { view: true } } }, async () => {
      const ed = window.__ed, root = ed.shadowRoot, out = [];
      const ids = ed._full.views.map(v => v.id).concat(Object.keys(ed._full.rooms).map(a => 'room-' + a));
      for (const id of ids) for (const screen of id === 'wall' ? ['wall'] : ['phone']) {
        ed._pvView = id; ed._screen = screen; ed._pvLine = ''; ed._pvLineSet();
        out.push({ id, text: root.querySelector('details[data-r="preview"] .ps').textContent });
      }
      return out;
    });
    assert.ok(r.some(x => x.id === 'wall'), 'the wall view is a target');
    for (const { id, text } of r) {
      const name = text.split(' · ').pop();
      assert.notEqual(name, id, `${lang} ${id}: raw key in "${text}"`);
      assert.ok(!/^room-/.test(name), `${lang} ${id}: raw room key in "${text}"`);
      if (id === 'wall') assert.equal(text, lang === 'de' ? 'Wand' : 'Wall');
    }
  }
});

test('every accordion summary is readable in full at 320 px on every household', async () => {
  for (const house of ['family', 'longnames', 'estate', 'messy']) for (const lang of ['de', 'en']) {
    const r = await withEditor(B, { w: 320, house, lang, config: { type: 'custom:grafit', demo: house } }, async () => {
      return [...window.__ed.shadowRoot.querySelectorAll('details.pn > summary .ps')].map(s => {
        const b = s.getBoundingClientRect(), sum = s.closest('summary').getBoundingClientRect();
        return { text: s.textContent, cut: s.scrollWidth > s.clientWidth + 1 || getComputedStyle(s).textOverflow === 'ellipsis' && getComputedStyle(s).whiteSpace === 'nowrap', right: b.right, sumRight: sum.right };
      });
    });
    assert.ok(r.length >= 4, `${house}: summaries found`);
    for (const s of r) assert.ok(!s.cut && s.right <= s.sumRight, `${house} ${lang}: "${s.text}" is cut`);
  }
});
