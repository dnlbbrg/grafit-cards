// The Home card as a wall in a real browser (headless Chromium, the built bundle): a stacked wall (a phone, a tablet) shows every part the wide
// wall shows in the phase, and a row of scene keys has one anatomy, a lone last key keeps its column width and a single hidden key is shown, never "+1 weitere".
// Run: node --test tests/wall-stack-browser.test.mjs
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
  bundle = join(mkdtempSync(join(tmpdir(), 'gc-wallstack-')), 'grafit-card.js');
  execFileSync('python3', [`${ROOT}tools/build-card.py`, '--out', bundle, '--code-gzip-kb', '999'], { stdio: 'ignore' });
  browser = await (await loadChromium()).launch({ headless: true });
});
after(async () => { if (browser) await browser.close(); });

const PHASES = { nacht: '2026-11-25T01:00:00+01:00', morgen: '2026-11-24T06:45:00+01:00', tag: '2026-11-24T12:00:00+01:00', abend: '2026-11-24T19:00:00+01:00' };

async function wall(w, h, time, prep) {
  const target = { key: `wall-${w}`, id: 'wall', host: 'wall', screen: 'wall', theme: 'grafit', w, h };
  const page = await openPage(browser, target, bundle, { time });
  if (prep) await page.evaluate(prep);
  await mount(page, { household: 'family', target, palette: 'auto', phase: 'day', key: target.key });
  await settle(page);
  return page;
}

// the parts of the screen that are there: the regions of the Home card, the blocks of the night view
const parts = () => {
  const s = window.__card.screenEl, home = s.querySelector(':scope > .home');
  const box = n => { const r = n.getBoundingClientRect(); return r.height > 0 && r.width > 0; };
  const list = home ? [...home.querySelectorAll(':scope > .rg')].filter(n => n.children.length && box(n)).map(n => n.dataset.r) : [...s.querySelectorAll('.top, .clock, .tmr, .hs, .day')].filter(box).map(n => n.className.split(' ')[0]);
  return { list, scrolls: s.scrollHeight - s.clientHeight };
};

for (const [phase, time] of Object.entries(PHASES)) for (const [w, h] of [[768, 1024], [390, 844]]) {
  test(`wall ${phase} at ${w} x ${h}: every part of the wide wall is there when it stacks`, async () => {
    const wide = await wall(1440, 900, time), page = await wall(w, h, time);
    try {
      const a = await wide.evaluate(parts), b = await page.evaluate(parts);
      // the energy footer and the folded links (lowest ranks) may give way to the height of a small screen, everything else stays
      const must = a.list.filter(r => !['foot', 'also'].includes(r));
      assert.deepEqual(must.filter(r => !b.list.includes(r)), [], `wide: ${a.list}, stacked: ${b.list}`);
      assert.ok(b.scrolls <= 1, `the stacked wall does not scroll: ${b.scrolls}`);
    } finally { await wide.context().close(); await page.context().close(); }
  });
}

// a short phone: the estimate of the fit is cautious, the measurement shows the agenda fits (it was dropped here)
for (const phase of ['morgen', 'tag', 'abend']) {
  test(`wall ${phase} at 390 x 560: the agenda stays because the measured view has the room`, async () => {
    const page = await wall(390, 560, PHASES[phase]);
    try {
      const m = await page.evaluate(parts);
      assert.ok(m.list.includes('lead'), m.list.join());
      assert.ok(m.scrolls <= 1, `no scroll: ${m.scrolls}`);
    } finally { await page.context().close(); }
  });
}

// scene keys with long names: the first one does not fit a half column in the row form
const scenes = () => {
  const add = (id, name) => HOUSES.family.entities.push({ id, state: 'unknown', attributes: { friendly_name: name } });
  add('scene.blinds', 'Rollläden Erdgeschoss umschalten'); add('scene.dining', 'Küche: Wir sind unterwegs');
};
const keyRow = () => {
  const g = window.__card.screenEl.querySelector('.homekeys'), r = n => n.getBoundingClientRect();
  return { keys: [...g.querySelectorAll('.key')].map(k => ({ h: Math.round(r(k).height), w: Math.round(r(k).width), x: Math.round(r(k).left), row: k.hasAttribute('data-row'), glyph: r(k.querySelector('.kg')).left < r(k.querySelector('.kn')).left, led: r(k.querySelector('.led')).left > r(k.querySelector('.kn')).left })),
    more: !!g.querySelector('.homemore'), grid: Math.round(r(g).width) };
};
for (const [w, h] of [[390, 844], [768, 1024], [1440, 900]]) {
  test(`wall scene keys at ${w} px: one anatomy, one height, no "+N" for a single key, a lone last key keeps its column width`, async () => {
    const page = await wall(w, h, PHASES.morgen, scenes);
    try {
      const m = await page.evaluate(keyRow);
      assert.ok(m.keys.length >= 3, JSON.stringify(m));
      assert.ok(!m.more, `all keys show: ${JSON.stringify(m)}`);
      for (const k of m.keys) assert.ok(k.glyph && k.led, `icon left of the name, LED right of it: ${JSON.stringify(k)}`);
      if (w < 1000) {
        assert.ok(m.keys.every(k => k.row), `one anatomy: ${JSON.stringify(m)}`);
        assert.ok(Math.max(...m.keys.map(k => k.h)) <= 72, `height from the content: ${JSON.stringify(m)}`);
      }
      const last = m.keys[m.keys.length - 1], first = m.keys.filter(k => k.x === m.keys[0].x);
      // one rule (HA's own grids): a lone last key keeps the column width
      assert.ok(Math.abs(last.w - m.keys[0].w) <= 2, `the last key keeps the column width: ${JSON.stringify(m)}`);
      assert.ok(first.length >= 1);
    } finally { await page.context().close(); }
  });
}

// a Home card of 440 to 470 px (the wall layout of a sections page): its grid holds two key columns, so the odd last key keeps one column's width
test('a Home card of 440 to 470 px keeps the lone last key at one column width', async () => {
  const target = { key: 'card-col', id: 'card', host: 'ha', screen: 'ha', theme: 'light', w: 1440, h: 900, columns: 4, sections: 4, sidebar: 'none' };
  const page = await openPage(browser, target, bundle, { time: PHASES.morgen });
  try {
    await page.evaluate(() => { HOUSES.family.entities.push({ id: 'scene.blinds', state: 'unknown', attributes: { friendly_name: 'Rollläden Erdgeschoss umschalten' } }); });
    await mount(page, { household: 'family', target, palette: 'grafit', phase: 'day', mix: [{ tag: 'grafit-card', section: 0 }], key: target.key });
    await settle(page);
    const rows = await page.evaluate(async () => {
      const card = window.__cards[0], root = card.shadowRoot, sleep = ms => new Promise(r => setTimeout(r, ms)), out = [];
      for (const w of [445, 455, 465]) {
        window.__cell.style.width = `${w}px`; card.style.width = `${w}px`;
        await sleep(60);
        const g = root.querySelector('.homekeys'), keys = [...g.querySelectorAll('.key')];
        out.push({ w, cols: getComputedStyle(g).gridTemplateColumns.split(' ').length, n: keys.length, last: keys[keys.length - 1].getBoundingClientRect().width, first: keys[0].getBoundingClientRect().width, grid: g.getBoundingClientRect().width });
      }
      return out;
    });
    for (const m of rows) assert.ok(m.cols === 2 && m.n % 2 === 1 && Math.abs(m.last - m.first) <= 1, JSON.stringify(m));
  } finally { await page.context().close(); }
});

// The stacked phone wall of a real house (a 390 x 844 phone in an HA panel view, card content 318 x 836, day phase): no calendar,
// so the agenda is the list of the next hours, a two-line notice, three scene keys in the row form. The content was 2 px too tall and
// the hours list ignored the fit's rows, so every step of the ladder changed nothing and the next one dropped the whole agenda.
const noonHouse = () => {
  const f = HOUSES.family, add = (id, state, attributes, x = {}) => f.entities.push({ id, state, attributes, ...x });
  f.entities = f.entities.filter(e => !e.id.startsWith('calendar.')); f.calendars = {};
  add('binary_sensor.side_door', 'on', { friendly_name: 'Seitentür', device_class: 'door' }, { area_id: 'hall' });
  add('binary_sensor.bath_window', 'on', { friendly_name: 'Badfenster', device_class: 'window' }, { area_id: 'bath' });
  for (const [i, n] of ['Gartenhaus Akku', 'Briefkasten Akku', 'Kellertür Akku'].entries()) add(`sensor.cell_${i}`, '5', { friendly_name: n, device_class: 'battery', unit_of_measurement: '%' });
  add('scene.blinds', 'unknown', { friendly_name: 'Rollläden Erdgeschoss umschalten' }); add('scene.dining', 'unknown', { friendly_name: 'Küche: Wir sind unterwegs' });
};
const stacked = () => {
  const c = window.__card, home = c.screenEl.querySelector(':scope > .home'), r = n => n.getBoundingClientRect();
  const attn = home.querySelector('.attn'), lead = home.querySelector('.agenda');
  return { box: [c.ctx.size.contentW, c.ctx.size.contentH], lines: attn ? Math.round(r(attn).height / parseFloat(getComputedStyle(attn).lineHeight)) : 0,
    keys: [...home.querySelectorAll('.homekeys .key')].map(k => k.hasAttribute('data-row')), lead: lead ? lead.className : null, hours: home.querySelectorAll('.agenda .hr').length };
};
test('wall day at 390 x 844 (content 318 x 836): the hours list gives up hours before the agenda goes', async () => {
  const page = await wall(390, 844, PHASES.tag, noonHouse);
  try {
    const m = { ...await page.evaluate(stacked), ...await page.evaluate(parts) };
    assert.deepEqual(m.box, [318, 836], JSON.stringify(m));
    assert.ok(m.lines >= 2 && m.keys.length === 3 && m.keys.every(Boolean), `the measured situation: ${JSON.stringify(m)}`);
    assert.equal(m.lead, 'agenda hrs', JSON.stringify(m));
    assert.ok(m.hours >= 3 && m.hours < 6, `fewer hours, not no agenda: ${JSON.stringify(m)}`);
    assert.ok(m.scrolls <= 1, `no scroll: ${m.scrolls}`);
  } finally { await page.context().close(); }
});

// six entries of today, one with a long title and a long description: the list form of the agenda stays on the stacked phone wall
const busyDay = () => {
  const f = HOUSES.family, day = new Date('2026-11-24T00:00:00+01:00'), at = (h, m = 0) => new Date(day.getTime() + (h * 60 + m) * 60000).toISOString();
  const long = 'Bitte vorher die Unterlagen für die Nebenkostenabrechnung, die Zählerstände und den Schlüssel für den Fahrradkeller bereitlegen';
  f.calendars['calendar.family'] = () => [[13, 'Zahnarzt'], [14, 'Eigentümerversammlung der Hausgemeinschaft Lindenstraße mit Nachtrag'], [15, 'Klavierstunde'], [16, 'Einkauf'], [17, 'Elternabend'], [18, 'Training']]
    .map(([h, s], i) => ({ summary: s, start: { dateTime: at(h) }, end: { dateTime: at(h, 45) }, ...(i === 1 ? { description: long } : {}) }));
};
test('wall day at 390 x 844 with six entries of today: the agenda is there', async () => {
  // the prep runs in the page: the two helpers go in as source
  const p2 = await wall(390, 844, PHASES.tag, `(${noonHouse})(); HOUSES.family.entities.push({ id: 'calendar.family', state: 'off', attributes: { friendly_name: 'Familie' } }); (${busyDay})();`);
  try {
    const m = { ...await p2.evaluate(stacked), ...await p2.evaluate(parts) };
    assert.ok(m.list.includes('lead') && m.lead === 'agenda', JSON.stringify(m));
    assert.ok(m.scrolls <= 1, `no scroll: ${m.scrolls}`);
  } finally { await p2.context().close(); }
});

// the same house on a tablet and a wide wall in every phase (the phone is the test above): the agenda (the night view at night) is there and nothing scrolls
for (const [phase, time] of Object.entries(PHASES)) for (const [w, h] of [[768, 1024], [1440, 900]]) {
  test(`wall ${phase} at ${w} x ${h} without a calendar: the hours list stays`, async () => {
    const page = await wall(w, h, time, noonHouse);
    try {
      const m = await page.evaluate(parts);
      assert.ok(phase === 'nacht' ? m.list.includes('clock') : m.list.includes('lead'), JSON.stringify(m));
      assert.ok(m.scrolls <= 1, `no scroll: ${m.scrolls}`);
    } finally { await page.context().close(); }
  });
}

// scene key names keep their words whole on the wall: no soft hyphen, no word on two lines, at 390 x 560 in every phase and the neighbouring phone widths
const sceneWords = () => {
  const s = window.__card.screenEl, out = [];
  for (const kn of s.querySelectorAll('.homekeys .key .kn')) {
    const walk = n => { for (const c of n.childNodes) { if (c.nodeType === 1) walk(c); else if (c.nodeType === 3) for (const m of c.nodeValue.matchAll(/[^\s­]+/g)) {
      const r = document.createRange(); r.setStart(c, m.index); r.setEnd(c, m.index + m[0].length);
      if ([...r.getClientRects()].filter(q => q.width > 0).length > 1 || /­/.test(c.nodeValue.slice(m.index, m.index + m[0].length + 2))) out.push(m[0]);
    } } };
    walk(kn);
    if (kn.hasAttribute('data-hy') || kn.hasAttribute('data-bw')) out.push(`marked:${kn.textContent.replace(/­/g, '')}`);
  }
  return out;
};
for (const phase of ['morgen', 'tag', 'abend']) for (const w of [360, 390, 430]) {
  test(`wall ${phase} at ${w} x 560: no scene key name is broken inside a word`, async () => {
    const page = await wall(w, 560, PHASES[phase]);
    try { assert.deepEqual(await page.evaluate(sceneWords), []); } finally { await page.context().close(); }
  });
}
