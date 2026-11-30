// The media card in a narrow section column: which players the switcher lists, and how tall the card is in ha-mix.
// Run: node --test tests/media-narrow.test.mjs   (the layout test needs headless Chromium and builds the cards)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import vm from 'node:vm';
import { stringsFiles } from './lib/load.mjs';
import { loadChromium, ROOT } from '../tools/demo-lib.mjs';
import { cases, openPage, mount, settle, pick } from './lib/layout-matrix.mjs';
import { ALLOW, guards } from './lib/layout-guards.mjs';

const src = ['00-util', '02-config', '03-migrate', '03-i18n', ...stringsFiles(), '05-motion', '10-data', '18-base', '20-jetzt', '30-musik'].map(n => readFileSync(new URL(`../card/src/${n}.js`, import.meta.url), 'utf8')).join('\n');
const api = vm.runInNewContext(`${src}\n({ Data, Musik, normalizeMedia, MUSIK_ACTIONS })`, { document: {}, window: {}, console, setTimeout: () => 0, clearTimeout: () => {} });

const id = n => `media_player.${n}`;
// a card of the given players: [name, state, extra attributes]
const world = (list, { cfgPlayers = null } = {}) => {
  const states = {};
  for (const [n, state, extra] of list) states[id(n)] = { state, attributes: { friendly_name: n, volume_level: 0.3, ...extra } };
  const ids = cfgPlayers || list.map(x => ({ id: id(x[0]), name: null }));
  return Object.assign(Object.create(null), api.Data, api.Musik, { _cfg: { players: ids, volumeStep: 0.03, favorites: [], media: null }, st: p => states[p], sv: p => states[p] && states[p].state, _plAll: false, nameOf: (p) => p });
};
const names = rows => rows.map(p => p.id.replace('media_player.', ''));

test('shownPlayers: one entity is one row even when the config lists it twice', () => {
  const c = world([['a', 'idle'], ['b', 'idle']], { cfgPlayers: [{ id: id('a') }, { id: id('b') }, { id: id('a') }] });
  assert.deepEqual(names(c.shownPlayers(id('a')).rows), ['a', 'b']);
});

test('shownPlayers: members of a playing group are hidden, those of an idle group stay', () => {
  const g = n => ['g', n, { group_members: [id('g'), id('a'), id('b')] }];
  assert.deepEqual(names(world([g('playing'), ['a', 'idle'], ['b', 'idle'], ['c', 'idle']]).shownPlayers(id('g')).rows), ['g', 'c']);
  assert.deepEqual(names(world([g('idle'), ['a', 'idle'], ['b', 'idle']]).shownPlayers(id('g')).rows), ['g', 'a', 'b']);
});

test('shownPlayers: two entities with one friendly name are one row, the playing or non-group one stays', () => {
  const dup = (a, b) => world([['x', ...a], ['x_2', ...b], ['y', 'idle']].map(([n, s, e]) => [n, s, { friendly_name: 'Bath', ...e }]).map(r => r[0] === 'y' ? ['y', 'idle', { friendly_name: 'Kitchen' }] : r));
  const self = { group_members: [id('x')] };
  assert.deepEqual(names(dup(['idle', self], ['idle', {}]).shownPlayers(id('y')).rows), ['x_2', 'y'], 'the group of itself loses against the plain player');
  assert.deepEqual(names(dup(['playing', self], ['idle', {}]).shownPlayers(id('y')).rows), ['x', 'y'], 'the playing one stays');
  assert.deepEqual(names(dup(['idle', {}], ['idle', {}]).shownPlayers(id('x_2')).rows), ['x_2', 'y'], 'the one on show stays');
});

test('shownPlayers: at most 6, the playing ones first, the rest as +N', () => {
  const list = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8'].map((n, i) => [n, i === 6 ? 'playing' : i === 7 ? 'paused' : 'idle']);
  const r = world(list).shownPlayers(id('p1'));
  assert.deepEqual(names(r.rows), ['p7', 'p8', 'p1', 'p2', 'p3', 'p4']);
  assert.equal(r.more, 2);
});

test('shownPlayers: the player on show stays listed when it ranks below the cut, expanded lists all', () => {
  const list = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8'].map(n => [n, 'idle']);
  const c = world(list);
  assert.ok(names(c.shownPlayers(id('p8')).rows).includes('p8'));
  assert.equal(c.shownPlayers(id('p8')).rows.length, 6);
  c._plAll = true;
  assert.deepEqual([c.shownPlayers(id('p8')).rows.length, c.shownPlayers(id('p8')).more], [8, 0]);
});

test('the switcher renders the +N button with its accessible name, and the step keys keep a text label', () => {
  const list = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8'].map(n => [n, 'idle']);
  const c = world(list);
  c.tt = k => k; c.media = () => null; c.mediaName = () => 'p1'; c.stations = () => []; c.playlists = () => [];
  const h = c.viewMusik().main;
  assert.match(h, /data-a="plmore" aria-label="media.more_players">media.more_rows</);
  assert.equal([...h.matchAll(/data-a="player"/g)].length, 6);
  assert.match(h, /<span class="lb">state.off<\/span>/);
});

// ---- ha-mix: the media card is a column of the section, not a tower ----
let browser, bundle;
before(async () => {
  bundle = join(mkdtempSync(join(tmpdir(), 'gc-media-')), 'grafit-card.js');
  execFileSync('python3', [`${ROOT}tools/build-card.py`, '--out', bundle, '--code-gzip-kb', '999'], { stdio: 'ignore' });
  browser = await (await loadChromium()).launch({ headless: true });
});
after(async () => { if (browser) await browser.close(); });

for (const c of cases().filter(c => c.mix)) {
  test(`ha-mix at ${c.target.w} px: the media card is under 900 px tall, trips guards 17, 18 and 19 never, lists at most 6 players with whole names`, async () => {
    const page = await openPage(browser, c.target, bundle);
    try {
      await mount(page, c);
      await pick(page, 3);   // grafit-media (the tile is no card of the composition)
      await settle(page);
      const r = await page.evaluate(guards, { allow: ALLOW, target: c.target, c });
      assert.deepEqual(r.fails.filter(f => [17, 18, 19].includes(f.g)), []);
      const m = await page.evaluate(() => {
        const root = window.__card.root, rows = [...root.querySelectorAll('button.it')];
        const key = root.querySelector('.tr .key').getBoundingClientRect();
        return { tag: window.__card.localName, h: window.__card.getBoundingClientRect().height, rows: rows.length, font: parseFloat(getComputedStyle(rows[0].querySelector('b')).fontSize), name: rows[0].querySelector('b').textContent.length,
          shown: rows[0].querySelector('b').clientWidth >= rows[0].querySelector('b').scrollWidth - 1 || rows[0].querySelector('b').textContent.length >= 10, keyH: key.height };
      });
      assert.equal(m.tag, 'grafit-media');
      assert.ok(m.h < 900, `height ${m.h}`);
      assert.equal(m.rows, 6);
      assert.ok(m.font <= 17, `list font ${m.font}`);
      assert.ok(m.shown);
      assert.ok(m.keyH >= 48, `key ${m.keyH}`);
    } finally { await page.context().close(); }
  });
}
