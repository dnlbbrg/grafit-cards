// Agenda and sheet in a real browser (headless Chromium, the built bundle):
// a sheet info row keeps its label whole and wraps only the value, an address with line breaks reads as its lines joined by commas,
// the first entry's meta is one row (chip, calendar, description) with its state on a line of its own, and the agenda counts what it hides.
// Run: node --test tests/agenda-sheet-rows-browser.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadChromium, ROOT } from '../tools/demo-lib.mjs';
import { openPage, mount, settle } from './lib/layout-matrix.mjs';

let browser, bundle;
before(async () => {
  bundle = join(mkdtempSync(join(tmpdir(), 'gc-agenda32-')), 'grafit-card.js');
  execFileSync('python3', [`${ROOT}tools/build-card.py`, '--out', bundle, '--code-gzip-kb', '999'], { stdio: 'ignore' });
  browser = await (await loadChromium()).launch({ headless: true });
});
after(async () => { if (browser) await browser.close(); });

const DESC = 'Offer from Elm Plumbing (Ms Sample, phone 0123 456789), about 4 hours. Make the boiler room reachable.';
const TITLE = 'Boiler maintenance and floor heating with manifold check (job 91066)';
const ADDRESS_2 = 'Elm Street 35a\n32427 Springfield';
const ADDRESS_60 = 'Building complex Northern Meadow, Entrance C, 32427 Springfield, Country';

async function open(w, h, wall = false) {
  const target = wall ? { key: `agenda-rows-${w}`, id: 'wall', host: 'wall', screen: 'wall', theme: 'grafit', w, h }
    : { key: `agenda-rows-${w}`, id: 'ha', host: 'ha', screen: 'ha', theme: 'dark', w, h, columns: 1, sections: 1, sidebar: 'none' };
  const page = await openPage(browser, target, bundle);
  await mount(page, { household: 'family', target, palette: wall ? 'auto' : 'grafit', phase: 'day', key: target.key });
  await settle(page);
  await page.evaluate(`window.seedEvents = ${seed.toString()}`);
  return page;
}

// runs in the page: seven events today, the first one running with a long title and description
function seed({ title, desc, locs }) {
  const card = window.__card, sleep = ms => new Promise(r => setTimeout(r, ms));
  const iso = hh => { const d = new Date(); d.setHours(hh, 0, 0, 0); return d.toISOString(); };
  const first = Object.keys(card.cal)[0];
  for (const id of Object.keys(card.cal)) {
    card.cal[id] = id === first ? [11, 13, 14, 15, 16, 17, 18].map((hh, i) => parseEvent({ summary: hh === 11 ? title : `Event ${hh}`, description: hh === 11 ? desc : '',
      location: i === 1 ? locs[0] : i === 2 ? locs[1] : '', start: { dateTime: iso(hh) }, end: { dateTime: iso(hh + (hh === 11 ? 3 : 1)) } }, { mark: 'accent', name: 'Private' })) : [];
  }
  card.invalidate();
  return sleep(900);
}

for (const w of [390, 1000]) {
  test(`sheet row: the label stays whole and the value wraps beside it, ${w} px`, async () => {
    const page = await open(w, 900);
    try {
      const rows = await page.evaluate(async args => {
        await window.seedEvents(args);
        const card = window.__card, out = [];
        for (const idx of [1, 2]) {
          const e = card.agenda(dayStart(new Date())).filter(x => x.loc)[idx - 1];
          card.evOpen(`${e.src}|${evId(e)}`);
          await new Promise(r => setTimeout(r, 500));
          const row = [...card.shadowRoot.querySelectorAll('.sheet .sh-row')].find(r => r.querySelector('.sh-text').textContent === 'Ort');
          const t = row.querySelector('.sh-text'), v = row.querySelector('.sh-fig'), rg = document.createRange();
          rg.selectNodeContents(t);
          const lh = parseFloat(getComputedStyle(t).lineHeight) || 1.3 * parseFloat(getComputedStyle(t).fontSize);
          out.push({ label: t.textContent, labelH: t.getBoundingClientRect().height, lh, labelW: t.getBoundingClientRect().width, textW: rg.getBoundingClientRect().width,
            value: v.textContent, valueLeft: v.getBoundingClientRect().left, valueTop: v.getBoundingClientRect().top, labelBottom: t.getBoundingClientRect().bottom, labelRight: t.getBoundingClientRect().right, valueLines: Math.round(v.getBoundingClientRect().height / lh) });
          card.shadowRoot.querySelector('.sheet [data-a=sheet-close]').click();
          await new Promise(r => setTimeout(r, 400));
        }
        return out;
      }, { title: TITLE, desc: DESC, locs: [ADDRESS_2, ADDRESS_60] });
      assert.equal(rows.length, 2);
      for (const r of rows) {
        assert.ok(r.labelH <= r.lh * 1.5, `label "${r.label}" is ${r.labelH} px tall (line ${r.lh}): wrapped letter by letter`);
        assert.ok(r.labelW >= r.textW - 1, `label box ${r.labelW} px is narrower than its text ${r.textW} px`);
        assert.ok(r.valueLeft >= r.labelRight - 1 || r.valueTop >= r.labelBottom - 1, 'the value stands beside the label or under it');
      }
      assert.equal(rows[0].value, 'Elm Street 35a, 32427 Springfield', 'line breaks of an address become commas');
      assert.ok(rows[1].valueLines >= (w < 600 ? 2 : 1), `the long address wraps in the value column (${rows[1].valueLines} lines)`);
    } finally { await page.context().close(); }
  });
}

for (const w of [390, 1000]) {
  test(`sheet row: a row that is one link is tappable across its whole width, ${w} px`, async () => {
    const page = await open(w, 900);
    try {
      const r = await page.evaluate(async () => {
        const card = window.__card;
        card.open({ id: 'more', title: 'More', html: '<div class="sh-rows"><div class="sh-row"><a data-a="nav" data-p="/x" href="/x">Rooms</a></div></div>' });
        await new Promise(res => setTimeout(res, 500));
        const row = card.shadowRoot.querySelector('.sheet .sh-row'), a = row.querySelector('a');
        return { row: row.getBoundingClientRect().width, link: a.getBoundingClientRect().width };
      });
      assert.ok(r.link >= r.row - 1, `the link is ${r.link} px wide in a ${r.row} px row`);
    } finally { await page.context().close(); }
  });
}

// the meta of the first entry, the count against the list; wall is the display=wall page, ha the Home card in a sections view
const CASES = [['card 390', 390, 900, false], ['card 768', 768, 1000, false], ['card 1440', 1440, 900, false], ['wall 1280', 1280, 800, true], ['wall 1440', 1440, 900, true]];
for (const [name, w, h, wall] of CASES) {
  test(`first entry meta is one row, its state on its own line, the count matches the list: ${name}`, async () => {
    const page = await open(w, h, wall);
    try {
      const m = await page.evaluate(async args => {
        await window.seedEvents(args);
        const s = window.__card.screenEl, p = s.querySelector('.agenda .first p'), r = e => e.getBoundingClientRect();
        const mark = p.querySelector('.mark'), tx = p.querySelector('.tx'), soon = s.querySelector('.agenda .first .soon');
        const sgs = [...p.querySelectorAll('.sg')], desc = sgs[sgs.length - 1], rg = document.createRange();
        rg.selectNodeContents(desc);
        const count = s.querySelector('.agenda .head .cnt'), more = s.querySelector('.agenda .homemore'), rows = s.querySelectorAll('.agenda .row');
        const lh = parseFloat(getComputedStyle(tx).lineHeight) || 1.3 * parseFloat(getComputedStyle(tx).fontSize);
        const full = tx.scrollWidth - tx.clientWidth;
        return { chipMid: r(mark).top + r(mark).height / 2, txTop: r(tx).top, txH: r(tx).height, lh, chipLeft: r(mark).left, pLeft: r(p).left, soonLeft: soon && r(soon).left, soonTop: soon && r(soon).top,
          pBottom: r(tx).bottom, soonBar: soon && getComputedStyle(soon).borderLeftWidth, text: desc.textContent, overflow: full,
          count: parseInt(count.textContent, 10), rows: rows.length, more: more && parseInt(more.textContent.replace(/\D/g, ''), 10) };
      }, { title: TITLE, desc: DESC, locs: ['', ''] });
      assert.ok(m.txH <= m.lh * 1.5, `meta text is one line (${m.txH} px, line ${m.lh})`);
      assert.ok(m.chipMid >= m.txTop && m.chipMid <= m.txTop + m.txH, 'the chip sits on the line of the text, not above it');
      assert.ok(Math.abs(m.chipLeft - m.pLeft) <= 1, 'the chip leads the row');
      assert.ok(m.soonTop >= m.pBottom - 1, 'the state is below the meta row');
      assert.ok(Math.abs(m.soonLeft - m.pLeft) <= 1, `the state starts at the left edge of the meta (${m.soonLeft} vs ${m.pLeft})`);
      assert.equal(m.soonBar, '0px', 'no bar beside the state');
      assert.ok(m.overflow <= 1, 'the description ends in an ellipsis inside its box');
      // the first entry is one of the count, the rows are the others, "+N weitere" the rest
      assert.equal(1 + m.rows + (m.more || 0), m.count, `count ${m.count}, first + ${m.rows} rows + ${m.more} more`);
      if (m.text.endsWith('…')) {
        const cut = m.text.slice(0, -1);
        assert.ok(DESC.startsWith(cut) && /[\s,.;:!?]/.test(DESC[cut.length]), `a cut ends at a word boundary: "${m.text}"`);
      }
      if (wall && w === 1280) assert.ok(m.rows >= 4, `a wall with room shows more than three rows below the first entry (${m.rows})`);
    } finally { await page.context().close(); }
  });
}
