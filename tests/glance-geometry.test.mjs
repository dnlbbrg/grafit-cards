// grafit-glance geometry in a real browser: agenda titles clamp to two lines, the climate grid draws rules between rows only,
// the "now" sentences stay inside a 84 px card.
// Run: node --test tests/glance-geometry.test.mjs   (needs headless Chromium, builds the card)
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
  bundle = join(mkdtempSync(join(tmpdir(), 'gc-glance-')), 'grafit-card.js');
  execFileSync('python3', [`${ROOT}tools/build-card.py`, '--out', bundle, '--code-gzip-kb', '999'], { stdio: 'ignore' });
  browser = await (await loadChromium()).launch({ headless: true });
});
after(async () => { if (browser) await browser.close(); });

async function measure(w, topic, household, fn, arg) {
  const target = { key: `glance-${topic}-${w}`, id: 'glance', host: 'ha', screen: 'ha', theme: 'light', w, h: 900, columns: 1, sections: 1, sidebar: 'none' };
  const page = await openPage(browser, target, bundle);
  try {
    await mount(page, { household, target, palette: 'grafit', phase: 'day', mix: [{ tag: 'grafit-glance', section: 0, conf: { topic } }], key: target.key });
    await settle(page);
    return await page.evaluate(fn, arg);
  } finally { await page.context().close(); }
}

const LONG = 'Viebrock Heizungswartung + Fußbodenheizung und Zählerstand (BV 91066) im Keller und im Technikraum';
for (const w of [390, 1440]) {
  test(`agenda at ${w} px: a long title clamps to ${w === 1440 ? 'three' : 'two'} lines and does not stretch its row`, async () => {
    const r = await measure(w, 'agenda', 'family', async title => {
      const el = window.__cards[0], d = new Date(), iso = x => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
      const next = new Date(d.getTime() + 864e5);
      el._gl = { events: { 'calendar.family': [{ summary: title, start: { date: iso(d) }, end: { date: iso(next) } }] } };
      el.invalidate();
      await new Promise(r => setTimeout(r, 400));
      const n = [...el.shadowRoot.querySelectorAll('.glance .gn')].find(e => e.textContent.includes('Viebrock'));
      const lh = parseFloat(getComputedStyle(n).lineHeight) || parseFloat(getComputedStyle(n).fontSize) * 1.25;
      return { lines: n.getBoundingClientRect().height / lh, row: n.closest('li').getBoundingClientRect().height };
    }, LONG);
    assert.ok(r.lines <= (w === 1440 ? 3.1 : 2.1), JSON.stringify(r));
    assert.ok(r.row < (w === 1440 ? 105 : 85), JSON.stringify(r));   // two (three in the grid) title lines, the time sits beside them
  });
}

test('agenda at 1440 px: a title that needs more than two lines is cut after three with an ellipsis', async () => {
  const r = await measure(1440, 'agenda', 'family', async title => {
    const el = window.__cards[0], d = new Date(), iso = x => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
    el._gl = { events: { 'calendar.family': [{ summary: title, start: { date: iso(d) }, end: { date: iso(new Date(d.getTime() + 864e5)) } }] } };
    el.invalidate();
    await new Promise(r => setTimeout(r, 400));
    const n = [...el.shadowRoot.querySelectorAll('.glance .gn')].find(e => e.textContent.includes('Viebrock'));
    n.style.inlineSize = '7em'; n.style.flex = 'none';   // a narrow wall column: the title needs four lines, the clamp keeps three
    return { cut: n.scrollHeight - n.clientHeight, lines: n.getBoundingClientRect().height / (parseFloat(getComputedStyle(n).lineHeight) || 20) };
  }, 'Viebrock Heizungswartung + Fußbodenheizung (BV 91066)');
  assert.ok(r.lines < 3.1 && r.lines > 2.1 && r.cut > 1, JSON.stringify(r));
});

test('climate at 1440 px: every rule has a row above and below it in its column', async () => {
  const r = await measure(1440, 'climate', 'estate', () => {
    const ul = [...window.__cards[0].shadowRoot.querySelectorAll('.glance .gr')].find(u => u.children.length > 3);
    ul.querySelector('.gmore')?.remove();
    for (let i = 0; i < 2; i++) ul.lastElementChild.remove();   // an incomplete last row, as on a house whose count is no multiple of the columns
    const ur = ul.getBoundingClientRect();
    const lis = [...ul.children].filter(l => !l.classList.contains('gmore')).map(l => ({ r: l.getBoundingClientRect(), cs: getComputedStyle(l) }));
    const bad = [];
    for (const l of lis) {
      for (const side of ['Top', 'Bottom']) {
        if (!parseFloat(l.cs[`border${side}Width`])) continue;
        const y = side === 'Top' ? l.r.top : l.r.bottom - 1;
        if (y < ur.top || y >= ur.bottom - 0.5) continue;   // clipped by the list
        const hit = lis.some(o => o !== l && Math.abs(o.r.left - l.r.left) < 2 && (side === 'Top' ? Math.abs(o.r.bottom - 1 - y) < 2 : Math.abs(o.r.top - y) < 2 || Math.abs(o.r.top - 1 - y) < 2));
        if (!hit) bad.push([side, Math.round(l.r.left), Math.round(y)]);
      }
    }
    const cols = new Set(lis.map(l => Math.round(l.r.left))).size;
    return { bad, cols, n: lis.length };
  });
  assert.ok(r.cols >= 2 && r.n % r.cols !== 0, `needs an incomplete last row: ${JSON.stringify(r)}`);
  assert.deepEqual(r.bad, [], JSON.stringify(r));
});

test('now at 84 px: no sentence is cut by its list', async () => {
  const r = await measure(84, 'now', 'family', () => {
    const root = window.__cards[0].shadowRoot, ul = root.querySelector('.glance .gr'), ur = ul.getBoundingClientRect();
    return [...root.querySelectorAll('.glance .gv')].map(v => ({ t: v.textContent, over: v.scrollWidth - v.clientWidth, right: v.getBoundingClientRect().right - ur.right })).filter(x => x.over > 0 || x.right > 0.5);
  });
  assert.deepEqual(r, []);
});

test('agenda in a 330 px column: a long title wraps beside the time', async () => {
  const r = await measure(1440, 'agenda', 'family', async titles => {
    const el = window.__cards[0], d = new Date(), iso = x => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
    const day = { start: { date: iso(d) }, end: { date: iso(new Date(d.getTime() + 864e5)) } };
    el._gl = { events: { 'calendar.family': titles.map(summary => ({ summary, ...day })) } };
    el.style.display = 'block'; el.style.width = '330px';
    el.invalidate();
    await new Promise(r => setTimeout(r, 400));
    const rows = [...el.shadowRoot.querySelectorAll('.glance .gr li')];
    const find = word => rows.find(l => l.textContent.includes(word));
    const row = find('Viebrock'), long = row.querySelector('.gn'), gv = row.querySelector('.gv');
    return { cut: long.scrollHeight - long.clientHeight, text: long.textContent, beside: gv.getBoundingClientRect().top < long.getBoundingClientRect().bottom - 1 };
  }, ['Viebrock Heizungswartung + Fußbodenheizung (BV 91066)']);
  assert.ok(r.text.includes('91066'), JSON.stringify(r));
  assert.ok(r.beside, `the time sits beside the wrapped title: ${JSON.stringify(r)}`);
});

test('a glance card head sits like a room card head: same title top, same gap to the sentence', async () => {
  const target = { key: 'glance-head', id: 'glance', host: 'ha', screen: 'ha', theme: 'light', w: 1440, h: 900, columns: 3, sections: 3, sidebar: 'collapsed' };
  const page = await openPage(browser, target, bundle);
  try {
    await mount(page, { household: 'family', target, palette: 'grafit', phase: 'day', key: target.key,
      mix: [{ tag: 'grafit-room', section: 0, conf: { area: 'bedroom' } }, { tag: 'grafit-glance', section: 1, conf: { topic: 'security' } }] });
    await settle(page);
    const r = await page.evaluate(() => window.__cards.map(c => {
      const q = s => c.shadowRoot.querySelector(s), top = e => Math.round(e.getBoundingClientRect().top);
      const title = q('.rm-title,.gh'), sub = q('.rm-sent p,.gl');
      return { title: top(title), gap: top(sub) - top(title), size: getComputedStyle(sub).fontSize };
    }));
    assert.deepEqual(r[1], r[0], JSON.stringify(r));
  } finally { await page.context().close(); }
});

test('energy list at 390 px: a wrapped row title keeps a line height of about 1.25', async () => {
  const r = await measure(390, 'energy', 'family', async () => {
    const el = window.__cards[0];
    const n = [...el.shadowRoot.querySelectorAll('.glance .gn')][0];
    n.textContent = 'Wrapped long device name that needs two lines in a narrow card, p11s Switch 1 this month';
    n.style.flexBasis = '9em';
    const cs = getComputedStyle(n);
    return { ratio: parseFloat(cs.lineHeight) / parseFloat(cs.fontSize), lines: n.getBoundingClientRect().height / parseFloat(cs.lineHeight) };
  });
  assert.ok(Math.abs(r.ratio - 1.25) < 0.05, JSON.stringify(r));
});
