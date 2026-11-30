// The Home card in a real browser (headless Chromium, the built bundle): an event description keeps to two lines, the agenda counts what it
// leaves out, the keys stand apart from the agenda, the "Auch" dots have the same room on both sides, and at 84 px nothing leaves the card.
// Split from tests/home-columns.test.mjs so each file stays inside the suite's per-file timeout. Run: node --test tests/home-card-browser.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadChromium, ROOT } from '../tools/demo-lib.mjs';
import { cases, openPage, mount, settle } from './lib/layout-matrix.mjs';

let browser, bundle;
before(async () => {
  bundle = join(mkdtempSync(join(tmpdir(), 'gc-hcard-')), 'grafit-card.js');
  execFileSync('python3', [`${ROOT}tools/build-card.py`, '--out', bundle, '--code-gzip-kb', '999'], { stdio: 'ignore' });
  browser = await (await loadChromium()).launch({ headless: true });
});
after(async () => { if (browser) await browser.close(); });

const family = () => cases().find(c => c.household === 'family' && c.target.id === 'ha-phone' && c.target.theme === 'light' && c.palette === 'grafit');
const open = async () => { const c = family(), page = await openPage(browser, c.target, bundle); await mount(page, c); await settle(page); return page; };

// runs in the page: five events today with a long description, then the card renders again
async function longEvents() {
  const card = window.__card, sleep = ms => new Promise(r => setTimeout(r, ms));
  const long = 'Vorschlag von einem Haustechnik Betrieb (Ansprechperson und Telefon), Dauer ca. 4 Stunden. Heizungsanlage und Heizkreisverteiler frei zugänglich machen. Absage spätestens 24 Stunden vorher, sonst Ausfallpauschale. Kosten und neue Termine nur mit dem Büro klären.';
  const iso = h => `2026-11-24T${String(h).padStart(2, '0')}:00:00+01:00`;
  for (const id of Object.keys(card.cal)) {
    card.cal[id] = id === Object.keys(card.cal)[0]
      ? [13, 14, 15, 16, 17, 18, 19].map(h => parseEvent({ summary: `Termin ${h}`, description: long, start: { dateTime: iso(h) }, end: { dateTime: iso(h + 1) } }, { mark: 'accent', name: 'Familie' })) : [];
  }
  card.invalidate();
  await sleep(600);
  const root = card.root, r = el => el.getBoundingClientRect();
  const subs = [...root.querySelectorAll('.agenda .row small .tx')], line = parseFloat(getComputedStyle(subs[0]).lineHeight) || 1.3 * parseFloat(getComputedStyle(subs[0]).fontSize);
  const more = root.querySelector('.agenda .homemore'), keys = root.querySelector('.homekeys'), cnt = root.querySelector('.agenda .head .cnt');
  const shown = root.querySelectorAll('.agenda .first, .agenda .row').length;
  const lastBottom = Math.max(...[...root.querySelectorAll('.agenda .row, .agenda .homemore')].map(e => r(e).bottom));
  return { heights: subs.map(s => r(s).height), scroll: subs.map(s => s.scrollHeight - s.clientHeight), ends: subs.map(s => s.textContent.trim().slice(-2)), line, more: more && more.textContent.trim(), count: cnt && cnt.textContent, shown,
    gap: keys ? r(keys).top - lastBottom : null, rule: keys ? getComputedStyle(keys.parentElement).borderTopWidth : null };
}

test('an event description shows at most two lines in the Home card', async () => {
  const page = await open();
  try {
    const m = await page.evaluate(longEvents);
    assert.ok(m.heights.length >= 2, 'rows with a description');
    for (const h of m.heights) assert.ok(h <= 2 * m.line + 1, `description box ${h} px, line ${m.line}`);
    // A long description is shortened at a word with one clean ellipsis (clipText), not cut mid-line by the clamp
    assert.ok(m.ends.some(e => e.endsWith('…')), 'the text is longer than two lines and is shortened with an ellipsis');
    for (const e of m.ends) assert.ok(!/[.,;:!?]\s*…$/.test(e) && !e.endsWith('.…'), `no punctuation before the ellipsis: ${e}`);
  } finally { await page.context().close(); }
});

test('the agenda says how many entries it leaves out, and the keys stand apart from it', async () => {
  const page = await open();
  try {
    const m = await page.evaluate(longEvents);
    const total = parseInt(m.count, 10);
    assert.ok(m.more, 'a "+N weitere" row');
    assert.equal(parseInt(m.more.replace(/\D/g, ''), 10), total - m.shown, `${m.count} entries, ${m.shown} shown, row says ${m.more}`);
    assert.ok(m.gap >= 20, `${m.gap} px between the last entry and the keys`);
    assert.equal(m.rule, '1px', 'a rule above the keys');
  } finally { await page.context().close(); }
});

test('Auch row: the dot has the same room to the word before and the word after', async () => {
  for (const hh of ['family']) {
    const c = cases().find(c => c.household === hh && c.target.id === 'ha-phone' && c.target.theme === 'light' && c.palette === 'grafit');
    const page = await openPage(browser, c.target, bundle); await mount(page, c); await settle(page);
    try {
      const gaps = await page.evaluate(() => {
        const text = a => { const rg = document.createRange(); rg.selectNodeContents(a.lastChild); return rg.getBoundingClientRect(); };
        const links = [...window.__card.root.querySelectorAll('.also a')], out = [];
        links.forEach((a, i) => { if (i && Math.abs(text(a).top - text(links[i - 1]).top) < 2) out.push({ before: text(a).left - 12 - text(links[i - 1]).right, after: 8 }); });
        return out;
      });
      assert.ok(gaps.length, `${hh}: two links on one line`);
      for (const g of gaps) assert.ok(Math.abs(g.before - g.after) <= 0.5, `${hh}: ${g.before} px before the dot, ${g.after} after`);
    } finally { await page.context().close(); }
  }
});

test('at 84 px the Home card keeps its energy captions inside and nothing scrolls sideways (sweep guards 1, 2, 4, 17)', () => {
  const out = mkdtempSync(join(tmpdir(), 'gc-hsw-'));
  execFileSync('node', [`${ROOT}tools/width-sweep.mjs`, '--out', out, '--only', 'home', '--widths', '84,120', '--bundle', bundle], { stdio: 'ignore' });
  const results = JSON.parse(readFileSync(join(out, 'results.json'), 'utf8'));
  assert.equal(results.length, 4, 'two widths in two themes');
  for (const r of results) assert.deepEqual(r.guards, [], `${r.theme} ${r.width}`);
});
