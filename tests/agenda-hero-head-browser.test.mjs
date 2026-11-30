// Agenda in a real browser (headless Chromium, the built bundle, the real Home card structure):
// the event shown as the hero is never repeated in the list below it and today's rows never name the weekday;
// the agenda head keeps its title whole: the count shares the line only when both fit.
// Run: node --test tests/agenda-hero-head-browser.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadChromium, ROOT } from '../tools/demo-lib.mjs';
import { openPage, mount, settle, PHASES } from './lib/layout-matrix.mjs';

let browser, bundle;
before(async () => {
  bundle = join(mkdtempSync(join(tmpdir(), 'gc-agenda34-')), 'grafit-card.js');
  execFileSync('python3', [`${ROOT}tools/build-card.py`, '--out', bundle, '--code-gzip-kb', '999'], { stdio: 'ignore' });
  browser = await (await loadChromium()).launch({ headless: true });
});
after(async () => { if (browser) await browser.close(); });

const CASES = [
  ['picker preview 200', { id: 'ha', host: 'ha', screen: 'ha', theme: 'dark', w: 200, h: 900, columns: 1, sections: 1, sidebar: 'none' }, false],
  ['picker column 330', { id: 'ha', host: 'ha', screen: 'ha', theme: 'dark', w: 330, h: 900, columns: 1, sections: 1, sidebar: 'none' }, true],
  ['phone 390', { id: 'ha', host: 'ha', screen: 'ha', theme: 'dark', w: 390, h: 900, columns: 1, sections: 1, sidebar: 'none' }, true],
  ['desktop panel 1440', { id: 'panel', host: 'panel', screen: 'panel', theme: 'grafit', w: 1440, h: 900 }, true],
  ['wall 1280', { id: 'wall', host: 'wall', screen: 'wall', theme: 'grafit', w: 1280, h: 800 }, true],
];

// runs in the page: it is evening, an entry started this afternoon and runs into tomorrow (it is in both days), more follow
function seed() {
  const card = window.__card, sleep = ms => new Promise(r => setTimeout(r, ms));
  const at = (n, h, m = 0) => { const d = new Date(); d.setDate(d.getDate() + n); d.setHours(h, m, 0, 0); return d.toISOString(); };
  const first = Object.keys(card.cal)[0];
  const ev = (summary, a, b) => parseEvent({ summary, start: { dateTime: a }, end: { dateTime: b } }, { mark: 'accent', name: 'HAUS' });
  for (const id of Object.keys(card.cal)) {
    card.cal[id] = id !== first ? [] : [
      ev('Sleepover weekend', at(0, 0, 5), at(1, 12)),
      ev('Late call', at(0, 20), at(0, 21)),
      ev('Dentist', at(1, 9), at(1, 10)), ev('Bins', at(1, 11), at(1, 11, 30)), ev('Choir', at(1, 18), at(1, 19)),
      ev('Parents evening', at(1, 19), at(1, 20)), ev('Swim', at(1, 20), at(1, 21)), ev('Library', at(1, 21), at(1, 22)),
    ];
  }
  card.invalidate();
  return sleep(900);
}

for (const [name, base, countFits] of CASES) {
  test(`the hero event is listed once, today's rows have no weekday, the head keeps its title: ${name}`, async () => {
    const target = { key: `base-${base.w}`, ...base };
    const page = await openPage(browser, target, bundle, { time: PHASES.evening });
    try {
      const wall = base.host === 'wall' || base.host === 'panel';
      await mount(page, { household: 'family', target, palette: wall ? 'auto' : 'grafit', phase: 'evening', key: target.key });
      await settle(page);
      const r = await page.evaluate(async fn => {
        await eval(`(${fn})`)();
        const root = window.__card.screenEl, a = root.querySelector('.agenda');
        const head = a && a.querySelector('.head'), cap = head && head.querySelector('.cap:first-child'), cnt = head && head.querySelector('.cnt');
        const vis = el => { const b = el.getBoundingClientRect(), h = head.getBoundingClientRect(); return b.width > 0 && b.bottom <= h.bottom + 0.5 && b.top >= h.top - 0.5; };
        return a && {
          hero: a.querySelector('.first h2').textContent,
          rows: [...a.querySelectorAll('.row')].map(x => ({ h: x.querySelector('.h').textContent, t: x.querySelector('b').textContent })),
          capCut: cap.scrollWidth - cap.clientWidth, capText: cap.textContent, capW: cap.getBoundingClientRect().width, headW: head.getBoundingClientRect().width, cntShown: !!cnt && vis(cnt),
          capRight: cap.getBoundingClientRect().right, cntLeft: cnt ? cnt.getBoundingClientRect().left : 0,
        };
      }, seed.toString());
      assert.ok(r, 'the agenda renders');
      assert.ok(r.hero.includes('Sleepover'), `the running entry is the hero (${r.hero})`);
      assert.ok(!r.rows.some(x => x.t.includes('Sleepover')), `the hero entry is not repeated in the list: ${JSON.stringify(r.rows)}`);
      assert.ok(r.rows.length >= 1, 'the freed slot goes to the next entry');
      assert.equal(r.rows[0].t, 'Late call', 'the next entry takes the freed slot');
      assert.match(r.rows[0].h, /^\d\d:\d\d$/, "today's row shows the time only");
      for (const x of r.rows.slice(1)) assert.match(x.h, /^(Mo|Di|Mi|Do|Fr|Sa|So) \d\d:\d\d$/, 'rows of tomorrow name the weekday and the time');
      assert.ok(r.capCut <= 0, `the head title "${r.capText}" is cut (${r.capCut} px)`);
      assert.equal(r.cntShown, countFits, `the count shows only when it fits beside the title (head ${r.headW} px, title ${r.capW} px)`);
      if (r.cntShown) assert.ok(r.capRight <= r.cntLeft + 0.5, 'title and count share the line without overlap');
    } finally { await page.context().close(); }
  });
}
