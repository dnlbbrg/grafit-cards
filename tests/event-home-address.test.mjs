// Events: an event never shows the home's own address (and a waste event never shows its location).
// Unit tests over the shared event builder, plus one browser test of Home at 1440 px (headless Chromium, builds the card).
// Run: node --test tests/event-home-address.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadSrc, stubContext } from './lib/load.mjs';
import { loadChromium, ROOT } from '../tools/demo-lib.mjs';
import { openPage, mount, settle } from './lib/layout-matrix.mjs';

const { parseEvents } = loadSrc(['00-util', '10-data'], ['parseEvents'], stubContext(), []);
const ADDR = 'Sample Road 8, 12345 Springfield';
const ev = (summary, location, day = '2026-11-27') => ({ summary, location, start: { date: day }, end: { date: '2026-11-28' } });
const cal = { mark: 'accent', name: 'Home' };
const hass = { config: { location_name: 'Haus' } };

test('a waste calendar event never shows its location', () => {
  const [e] = parseEvents([ev('Bin', ADDR)], { ...cal, waste: true }, hass);
  assert.equal(e.loc, '');
  assert.equal(e.sub, '');
});

test('a location that starts with the home name is dropped, other locations stay', () => {
  const list = parseEvents([ev('A', 'Haus'), ev('B', 'Haus, Sample Road 8'), ev('C', 'Hausarzt Dr. Example, Elm Street 3'), ev('D', 'Town Hall')], cal, hass);
  assert.deepEqual(list.map(e => e.loc), ['', '', 'Hausarzt Dr. Example, Elm Street 3', 'Town Hall']);
  assert.equal(list[3].sub, 'Town Hall');
});

test('the address most events of a calendar share is the home address', () => {
  const list = parseEvents([ev('A', ADDR), ev('B', `${ADDR}, Germany`), ev('C', ADDR), ev('D', 'Dentist, Elm Street 3')], cal, { config: {} });
  assert.deepEqual(list.map(e => e.loc), ['', '', '', 'Dentist, Elm Street 3']);
});

test('a single event with an address is kept when nothing marks it as the home', () => {
  const [e] = parseEvents([ev('A', ADDR)], cal, { config: {} });
  assert.equal(e.loc, ADDR);
});

let browser, bundle;
before(async () => {
  bundle = join(mkdtempSync(join(tmpdir(), 'gc-evaddr-')), 'grafit-card.js');
  execFileSync('python3', [`${ROOT}tools/build-card.py`, '--out', bundle, '--code-gzip-kb', '999'], { stdio: 'ignore' });
  browser = await (await loadChromium()).launch({ headless: true });
});
after(async () => { if (browser) await browser.close(); });

test('Home at 1440 px shows no home address under an event', async () => {
  const target = { key: 'ev', id: 'ha', host: 'ha', screen: 'ha', theme: 'light', w: 1440, h: 900, columns: 3, sections: 3, sidebar: 'none' };
  const page = await openPage(browser, target, bundle);
  try {
    await mount(page, { household: 'family', target, palette: 'grafit', phase: 'day', key: target.key });
    await settle(page);
    const text = await page.evaluate(async addr => {
      const card = window.__card, sleep = ms => new Promise(r => setTimeout(r, ms));
      const d = new Date(), p = n => String(n).padStart(2, '0'), ymd = x => `${x.getFullYear()}-${p(x.getMonth() + 1)}-${p(x.getDate())}`;
      const n = new Date(d); n.setDate(n.getDate() + 1);
      const raw = (summary, location) => ({ summary, location, start: { date: ymd(d) }, end: { date: ymd(n) } });
      const plain = card._calendars().find(c => !c.waste && !c.holiday);
      card._hass.config = { ...(card._hass.config || {}), location_name: 'Haus' };
      card._hass.callApi = async (m, path) => !path.includes(plain.id) ? [] : [raw('Bin collection', addr), raw('Garden party', addr + ', Germany'), raw('Dentist', 'Elm Street 3')];
      SH.cal.clear();
      await card.fetchCalendars();
      card.invalidate();
      await sleep(700);
      return [...card.root.querySelectorAll('.agenda')].map(a => a.textContent).join(' ');
    }, ADDR);
    assert.ok(!text.includes('Sample Road'), 'the home street is nowhere on Home');
    assert.ok(text.includes('Elm Street 3'), `another place stays: ${text.replace(/\s+/g, ' ').slice(0, 700)}`);
  } finally { await page.context().close(); }
});
