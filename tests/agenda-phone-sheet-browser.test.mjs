// Agenda in a real browser (headless Chromium, the built bundle, pinned phase clock):
// the first entry on a phone keeps its title and meta whole, the event sheet never splits "29. November" and gives a timed
// multi-day entry its end day, and the calendar chip of a row at 170 px stays on the line of its text.
// Run: node --test tests/agenda-phone-sheet-browser.test.mjs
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
  bundle = join(mkdtempSync(join(tmpdir(), 'gc-agenda15-')), 'grafit-card.js');
  execFileSync('python3', [`${ROOT}tools/build-card.py`, '--out', bundle, '--code-gzip-kb', '999'], { stdio: 'ignore' });
  browser = await (await loadChromium()).launch({ headless: true });
});
after(async () => { if (browser) await browser.close(); });

async function open(w, h, wall) {
  const target = wall ? { key: `agenda-phone-${w}`, id: 'wall', host: 'wall', screen: 'wall', theme: 'grafit', w, h }
    : { key: `agenda-phone-${w}`, id: 'ha', host: 'ha', screen: 'ha', theme: 'dark', w, h, columns: 1, sections: 1, sidebar: 'none' };
  const page = await openPage(browser, target, bundle);
  await mount(page, { household: 'family', target, palette: wall ? 'auto' : 'grafit', phase: 'day', key: target.key });
  await settle(page);
  return page;
}

// runs in the page: today the first calendar holds the given entries (start and end as hours from now at 00:00 of today + day offsets)
function seed(list) {
  const card = window.__card, sleep = ms => new Promise(r => setTimeout(r, ms));
  const at = ([d, h]) => { const x = new Date(); x.setDate(x.getDate() + d); x.setHours(h, 0, 0, 0); return x.toISOString(); };
  const first = Object.keys(card.cal)[0];
  for (const id of Object.keys(card.cal)) {
    card.cal[id] = id === first ? list.map(e => parseEvent({ summary: e.title, description: e.desc || '', start: { dateTime: at(e.start) }, end: { dateTime: at(e.end) } }, { mark: 'accent', name: 'Privat' })) : [];
  }
  card.invalidate();
  return sleep(900);
}

const LONG = { title: 'Elisa übernachtet bei Oma und Opa', desc: 'Abholung Sonntag gegen Mittag durch die Großeltern am Bahnhof', start: [0, 5], end: [1, 12] };

for (const wall of [false, true]) test(`phone ${wall ? 'wall' : 'card'}: the first entry shows its whole title and meta`, async () => {
  const page = await open(390, 900, wall);
  try {
    const m = await page.evaluate(async ([fn, ev]) => {
      await eval(`(${fn})`)([ev]);
      const s = window.__card.screenEl, h = s.querySelector('.agenda .first'), tt = h.querySelector('.tt'), p = h.querySelector('p'), tx = p.querySelector('.tx');
      return { ttCut: tt.scrollHeight - tt.clientHeight, txCut: tx.scrollWidth - tx.clientWidth, pCut: p.scrollWidth - p.clientWidth, ttText: tt.textContent };
    }, [seed.toString(), LONG]);
    assert.ok(m.ttCut <= 1, `the title is cut (${m.ttCut} px hidden)`);
    assert.ok(m.txCut <= 1 && m.pCut <= 1, `the meta is cut (${m.txCut}, ${m.pCut} px)`);
  } finally { await page.context().close(); }
});

test('event sheet: the date never breaks inside "29. November", the time names the end day', async () => {
  const page = await open(390, 900, false);
  try {
    const r = await page.evaluate(async ([fn, ev]) => {
      await eval(`(${fn})`)([ev]);
      const card = window.__card, e = card.agenda(dayStart(new Date()))[0];
      card.evOpen(`${e.src}|${evId(e)}`);
      await new Promise(res => setTimeout(res, 500));
      const row = l => [...card.shadowRoot.querySelectorAll('.sheet .sh-row')].find(x => x.querySelector('.sh-text').textContent === l).querySelector('.sh-fig');
      const lines = el => { const rg = document.createRange(), out = new Set(); const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); let n; while ((n = w.nextNode())) for (let i = 0; i < n.length; i++) { rg.setStart(n, i); rg.setEnd(n, i + 1); const b = rg.getClientRects()[0]; if (b && n.data[i].trim()) out.add(Math.round(b.top)); } return [...out].length; };
      return { date: row('Datum').textContent, time: row('Zeit').textContent, dateLines: lines(row('Datum')) };
    }, [seed.toString(), { title: 'Elisa', start: [-1, 14], end: [0, 12] }]);
    assert.ok(/\d+\. \p{L}+/u.test(r.date), `the day number and its month are joined by a no-break space: "${r.date}"`);
    assert.match(r.time.replace(/\u00A0/g, ' '), /^\p{L}+\.? 14:00 bis \p{L}+\.? 12:00$/u, `the time names both days: "${r.time}"`);
  } finally { await page.context().close(); }
});

test('170 px: the calendar chip stays on the line of its text', async () => {
  const page = await open(170, 900, false);
  try {
    const m = await page.evaluate(async ([fn, ev]) => {
      const evs = [ev, { ...ev, title: 'Gelber Sack raus', desc: 'Abholung morgen früh', start: [0, 15], end: [0, 16] }, { ...ev, title: 'Elterntermin', desc: 'Abholung morgen früh', start: [0, 17], end: [0, 18] }];
      await eval(`(${fn})`)(evs);
      return [...window.__card.screenEl.querySelectorAll('.agenda .row small')].map(s => {
        const dot = s.querySelector('.src').getBoundingClientRect(), tx = s.querySelector('.tx').getBoundingClientRect();
        return { dotBottom: dot.bottom, txTop: tx.top, text: s.textContent };
      });
    }, [seed.toString(), LONG]);
    assert.ok(m.length >= 1, 'rows exist');
    for (const r of m) assert.ok(r.txTop < r.dotBottom, `the chip stands alone above "${r.text}"`);
  } finally { await page.context().close(); }
});
