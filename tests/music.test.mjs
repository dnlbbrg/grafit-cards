// Music: favourites start and stop, volume steps, the dial for 1 to 4 stations, the Musik view with one room.
// Run: node --test tests/music.test.mjs
import { test } from 'node:test';
import { stringsFiles } from './lib/load.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const src = ['00-util', '02-config', '03-migrate', '03-i18n', ...stringsFiles(), '05-motion', '10-data', '18-base', '20-jetzt', '30-musik', '72-key-card'].map(n => readFileSync(new URL(`../card/src/${n}.js`, import.meta.url), 'utf8')).join('\n');
const api = vm.runInNewContext(`${src}\n({ Data, Musik, MUSIK_ACTIONS, normalizeConfig, normalizeMedia, GrafitMedia })`,
  { document: {}, window: {}, console, setTimeout: () => 0, clearTimeout: () => {} });

const PLAYER = 'media_player.demo_kueche';
const RADIO = [0, 1, 2, 3].map(i => ({ name: `Sender ${i + 1}`, meta: `Meta ${i + 1}`, source: `Sender ${i + 1}` }));
const LIST = { name: 'Abendlieder', kind: 'playlist', media_content_id: 'demo:list:1', media_content_type: 'playlist' };
const BY_ID = { name: 'Nordwelle', kind: 'radio', media_content_id: 'demo:radio:9' };

// a card with a recording fake hass: calls holds every callService as [domain, service, data]
const card = ({ favs = [...RADIO, LIST], state = 'idle', attrs = {}, extra = {}, cfg = {} } = {}) => {
  const calls = [];
  const all = { [PLAYER]: { state, attributes: attrs } };
  const c = Object.assign(Object.create(null), api.Data, api.Musik, {
    _cfg: api.normalizeConfig({ media_player: PLAYER, favorites: favs, ...cfg }),
    st: id => all[id], sv: id => all[id] && all[id].state, _pending: null,
    call(d, s, data) { calls.push([d, s, data]); }, ...extra,
  });
  c.calls = calls;
  return c;
};
const log = c => JSON.parse(JSON.stringify(c.calls));
const act = (c, name, p) => api.MUSIK_ACTIONS[name].call(c, p);

test('a favourite with a source starts by select_source', () => {
  const c = card();
  act(c, 'radio', 1);
  assert.deepEqual(log(c), [['media_player', 'select_source', { entity_id: PLAYER, source: 'Sender 2' }]]);
});

test('a favourite without a source starts by play_media', () => {
  const c = card();
  act(c, 'playlist', 0);
  assert.deepEqual(log(c), [['media_player', 'play_media', { entity_id: PLAYER, media_content_id: 'demo:list:1', media_content_type: 'playlist' }]]);
});

test('volume_start is applied after the start, and left out when unset', () => {
  const c = card({ cfg: { volume_start: 0.25 } });
  act(c, 'radio', 0);
  assert.deepEqual(c.calls.map(x => x[1]), ['select_source', 'volume_set']);
  assert.equal(c.calls[1][2].volume_level, 0.25);
  const d = card();
  act(d, 'radio', 0);
  assert.equal(d.calls.length, 1);
});

test('tapping the favourite that plays stops it, by source, by content id and by channel head', () => {
  const a = card({ state: 'playing', attrs: { source: 'Sender 3' } });
  act(a, 'radio', 2);
  assert.deepEqual(log(a), [['media_player', 'media_stop', { entity_id: PLAYER }]]);
  const b = card({ favs: [BY_ID, LIST], state: 'playing', attrs: { media_content_id: 'demo:radio:9' } });
  act(b, 'radio', 0);
  assert.equal(b.calls[0][1], 'media_stop');
  const c = card({ state: 'playing', attrs: { media_channel: 'Sender 2 • Abendshow' } });
  act(c, 'radio', 1);
  assert.equal(c.calls[0][1], 'media_stop');
  const d = card({ state: 'playing', attrs: { media_content_id: 'demo:list:1' } });
  act(d, 'playlist', 0);
  assert.equal(d.calls[0][1], 'media_stop');
});

test('a paused favourite starts again instead of stopping', () => {
  const c = card({ state: 'paused', attrs: { source: 'Sender 1' } });
  act(c, 'radio', 0);
  assert.equal(c.calls[0][1], 'select_source');
});

test('the volume step clamps at 0 and 1', () => {
  const at = (v, p, step = 0.1) => { const c = card({ state: 'playing', attrs: { volume_level: v }, cfg: { volume_step: step } }); act(c, 'vol', p); return c.calls[0][2].volume_level; };
  assert.equal(at(0.5, 1), 0.6);
  assert.equal(at(0.5, -1), 0.4);
  assert.equal(at(0.05, -1), 0);
  assert.equal(at(0.95, 1), 1);
  assert.equal(at(0.2, 1, 0.05), 0.25);
});

test('Aus sends media_stop', () => {
  const c = card({ state: 'playing', attrs: {} });
  act(c, 'music-off');
  assert.deepEqual(log(c), [['media_player', 'media_stop', { entity_id: PLAYER }]]);
});

test('the dial spaces 1 to 4 radio favourites evenly', () => {
  const at = n => {
    const h = card({ favs: [...RADIO.slice(0, n), LIST] }).lowerLeft();
    return [...h.matchAll(/<i class="m" style="left:([\d.]+)%">/g)].map(m => +m[1]);
  };
  assert.deepEqual(at(1), [50]);
  assert.deepEqual(at(2), [25, 75]);
  assert.deepEqual(at(3), [16.667, 50, 83.333]);
  assert.deepEqual(at(4), [12.5, 37.5, 62.5, 87.5]);
  assert.equal([...card({ favs: RADIO.slice(0, 4) }).lowerLeft().matchAll(/class="key st/g)].length, 4);
});

test('the dial shows only radio favourites as word marks, never a playlist or a logo', () => {
  const h = card().lowerLeft();
  assert.doesNotMatch(h, /Abendlieder/);
  assert.doesNotMatch(h, /<img/);
});

test('now playing shows the cover when the player has one, else the note', () => {
  const art = a => card({ state: 'playing', attrs: { source: 'Sender 1', ...a } }).lowerLeft();
  assert.match(art({ entity_picture: '/cover.jpg' }), /<img src="\/cover\.jpg"/);
  const none = card({ favs: [LIST], state: 'playing', attrs: { media_content_id: 'demo:list:1', media_title: 'Lied' } }).lowerLeft();
  assert.match(none, /<svg/);
  assert.doesNotMatch(none, /<img/);
});

test('the Musik view has one room with its volume and no join key', () => {
  const h = card({ state: 'playing', attrs: { source: 'Sender 1', volume_level: 0.3 }, cfg: { media_name: 'Küche' } }).viewMusik().main;
  assert.equal([...h.matchAll(/class="room"/g)].length, 1);
  assert.equal([...h.matchAll(/data-slider=/g)].length, 1);
  assert.match(h, /<h3[^>]*>Küche<\/h3>/);
  assert.match(h, /data-a="vol" data-p="-1"/);
  assert.match(h, /data-a="vol" data-p="1"/);
  assert.match(h, /data-a="music-off"/);
  assert.doesNotMatch(h, /join|data-a="room"/);
});

test('playlists render on Musik only, and an empty kind renders no list', () => {
  const full = card();
  assert.match(full.viewMusik().main, /Playlists/);
  assert.match(full.viewMusik().main, /data-a="playlist" data-p="0"/);
  assert.doesNotMatch(full.lowerLeft(), /Playlists|data-a="playlist"/);
  const radioOnly = card({ favs: RADIO }).viewMusik().main;
  assert.doesNotMatch(radioOnly, /Playlists/);
  assert.match(radioOnly, /Sender/);
  const listOnly = card({ favs: [LIST] }).viewMusik().main;
  assert.doesNotMatch(listOnly, /<span class="cap">Sender<\/span>/);
  const none = card({ favs: [] }).viewMusik().main;
  assert.doesNotMatch(none, /class="list"/);
});

// ----- N players and grafit-media -----
const BAD = 'media_player.demo_bad';
const two = (pick, cfg = {}) => {
  const c = card({ cfg: { players: [{ entity: PLAYER, name: 'Küche' }, { entity: BAD, name: 'Bad' }], ...cfg, media_player: undefined } });
  c.st = id => ({ state: id === BAD ? 'playing' : 'idle', attributes: id === BAD ? { source: 'Sender 2', volume_level: 0.5 } : {} });
  c.sv = id => c.st(id).state;
  c.invalidate = () => {};
  if (pick) act(c, 'player', pick);
  return c;
};

test('with two players the first is on show and the switcher lists both', () => {
  const c = two();
  assert.equal(c.mediaId(), PLAYER);
  const h = c.viewMusik().main;
  assert.match(h, /data-a="player" data-p="media_player.demo_kueche" aria-pressed="true"/);
  assert.match(h, /data-a="player" data-p="media_player.demo_bad" aria-pressed="false"/);
});

test('the switcher moves volume, favourites and state to the picked player', () => {
  const c = two(BAD);
  assert.equal(c.mediaId(), BAD);
  assert.equal(c.mediaName(), 'Bad');
  const h = c.viewMusik().main;
  assert.match(h, /data-slider="media_player.demo_bad"/);
  assert.doesNotMatch(h, /<h3/, 'the picked player is the marked row, not a heading');
  assert.match(h, /class="it on" data-k="pl-media_player.demo_bad"/);
  act(c, 'radio', 0);
  act(c, 'vol', 1);
  assert.ok(c.calls.length >= 2 && c.calls.every(x => x[2].entity_id === BAD));
});

test('the switcher ignores an unknown player and drops a pending tap', () => {
  const c = two();
  c._pending = { i: 0, t: 0, stop: false };
  act(c, 'player', 'media_player.nope');
  assert.equal(c.mediaId(), PLAYER);
  assert.ok(c._pending);
  act(c, 'player', BAD);
  assert.equal(c._pending, null);
});

test('one player shows no switcher', () => {
  assert.doesNotMatch(card().viewMusik().main, /data-a="player"/);
});

test('grafit-media: players auto come from the plan, main first, and follow the card language', () => {
  const c = new api.GrafitMedia();
  c._cfg = api.GrafitMedia.normalize({});
  c._hass = { states: { [PLAYER]: { state: 'idle', attributes: { friendly_name: 'Küche' } }, [BAD]: { state: 'idle', attributes: {} } }, language: 'en' };
  Object.defineProperty(c, 'plan', { value: { home: { media: { main: PLAYER, players: [PLAYER, BAD] } } } });
  assert.deepEqual([...c.watch()], [PLAYER, BAD]);
  assert.equal(c.mediaId(), PLAYER);
  const h = c.regions().main;
  assert.match(h, /aria-label="Players"/);
  assert.match(h, /Quiet/);
  assert.equal(c.constructor.GRID.max_rows, 8);
  c._cfg = api.GrafitMedia.normalize({ players: [BAD] });
  assert.equal(c.mediaId(), BAD);
  assert.doesNotMatch(c.regions().main, /data-a="player"/);
});

const mediaCss = readFileSync(new URL('../card/musik.css', import.meta.url), 'utf8');

test('every action key of the Musik view is a focusable button, toggles carry aria-pressed', () => {
  const views = [card({ state: 'playing', attrs: { source: 'Sender 1', volume_level: 0.3, shuffle: true, repeat: 'all' } }), two(), card({ state: 'off' })]
    .map(c => c.viewMusik().main);
  for (const h of views) {
    assert.doesNotMatch(h, /<div class="key(?!s")(?! th")/, 'no div.key except the slider thumb');
    assert.doesNotMatch(h, /<div[^>]*aria-pressed/);
    assert.match(h, /<button type="button" class="key[^"]*" [^>]*data-a="/);
  }
  assert.match(views[0], /<button type="button" class="key mode on"[^>]*data-a="shuffle"[^>]*aria-pressed="true"/);
  assert.match(views[0], /<button type="button" class="key mode on"[^>]*data-a="repeat"[^>]*aria-pressed="true"/);
  assert.match(views[1], /<button type="button" class="it on"[^>]*aria-pressed="true"/);
  assert.match(views[1], /<button type="button" class="it"[^>]*aria-pressed="false"/);
});

test('repeat and shuffle aria-pressed are always true or false, also without the attributes', () => {
  for (const attrs of [{ source: 'Sender 1' }, { source: 'Sender 1', repeat: 'off' }, { source: 'Sender 1', repeat: '' }]) {
    const h = card({ state: 'playing', attrs }).viewMusik().main;
    assert.match(h, /data-a="repeat"[^>]*aria-pressed="false"/);
    assert.match(h, /data-a="shuffle"[^>]*aria-pressed="false"/);
    assert.doesNotMatch(h, /aria-pressed="(?!true"|false")/);
  }
});

test('a key still waiting for the player is a disabled button', () => {
  const h = card({ state: 'unavailable' }).viewMusik().main;
  assert.match(h, /<button type="button" class="key busy"[^>]* disabled/);
  assert.match(h, /data-k="tr-play" disabled aria-label="[^"]+"/);
  assert.match(h, /data-k="tr-next" disabled aria-label="[^"]+"/);
});

test('css: a fixed grafit-media keeps its grid rows and sheds what ends below the box', () => {
  assert.match(mediaCss, /:host\(grafit-media\[data-fixed\]\)\{height:100%\}/);
  assert.match(mediaCss, /\.screen\.v-media\{height:100%;overflow:hidden\}/);
  assert.match(mediaCss, /\.pruned\{display:none!important\}/);
  assert.match(src, /hostFixed\(\) \{ return Host\.hostFixed\.call\(this\); \}[\s\S]*Host\.hostPrune\.call\(this\)/);
});

test('css: the waiting label keeps full contrast and grafit-media can shrink', () => {
  assert.match(mediaCss, /\.v-musik \.busy\{opacity:1;/);
  assert.match(mediaCss, /:host\(grafit-media\)\{display:block;min-width:0;container:gmedia\/inline-size\}/);
  assert.match(mediaCss, /\.v-media \.hd\{display:flex;flex-wrap:wrap;/);
  assert.match(mediaCss, /:where\(button\.key\)\{font:inherit;/);
});

test('media card: the players are a typographic list with a level per row, never pills', () => {
  const h = two().viewMusik().main;
  assert.doesNotMatch(h, /chip/);
  assert.equal((h.match(/class="it( on)?" data-k="pl-/g) || []).length, 2);
  assert.match(h, /<span class="lv">\d+\u202F%<\/span><\/button>/);
  assert.doesNotMatch(mediaCss, /\.chip\b/);
});

test('media card: the kicker is not repeated when the heading says the same', () => {
  const same = card({ favs: [], state: 'paused', attrs: { media_title: 'Queue', source: 'Queue' } }).viewMusik().main;
  assert.doesNotMatch(same, /<span class="cap"><b/);
  const other = card({ favs: [], state: 'paused', attrs: { media_title: 'Song', source: 'Queue' } }).viewMusik().main;
  assert.match(other, /<span class="cap"><b[^>]*>Queue<\/b>/);
});

test('media card: no cover means no art box, a paused player without a track is one calm line', () => {
  const noCover = card({ favs: [], state: 'playing', attrs: { media_title: 'Song', source: 'Queue' } }).viewMusik().main;
  assert.doesNotMatch(noCover, /class="art/);
  const cover = card({ favs: [], state: 'playing', attrs: { media_title: 'Song', source: 'Queue', entity_picture: '/x.jpg' } }).viewMusik().main;
  assert.match(cover, /class="art/);
  const bare = card({ favs: [], state: 'paused', attrs: { source: 'Music Assistant Queue' } }).viewMusik().main;
  assert.match(bare, /<section class="np bare"><p class="calm"><b>[^<]+<\/b> · Music Assistant Queue<\/p>/);
  assert.doesNotMatch(bare, /<h2|class="art|class="prog"/);
});

test('media card: the heading is sized by its longest word and never breaks inside it', () => {
  const h = card({ favs: [], state: 'playing', attrs: { media_title: 'Abendstimmung für Küchengespräche', media_artist: 'Sonntagsorchester' } }).viewMusik().main;
  assert.match(h, /<h2 style="--lw:15"/);
  assert.match(mediaCss, /\.v-musik:not\(\.v-media\) \.np h2\{[^}]*cqi[^}]*overflow-wrap:break-word/);
});

test('media card: shuffle and repeat carry the on ring and no LED, icon first, labelled for screen readers', () => {
  const on = card({ state: 'playing', attrs: { source: 'Sender 1', shuffle: true } }).viewMusik().main;
  assert.match(on, /<button type="button" class="key mode on"[^>]*data-a="shuffle"[^>]*aria-label="[^"]+"><svg/);
  assert.match(on, /<button type="button" class="key mode"[^>]*data-a="repeat"/);
  assert.doesNotMatch(on.match(/<div class="modes">.*?<\/div>/s)[0], /class="led/);
});

test('media card: a player without a position shows no progress bar', () => {
  const live = card({ favs: [], state: 'playing', attrs: { media_title: 'News', source: 'TV' } }).viewMusik().main;
  assert.doesNotMatch(live, /class="prog"/);
  const song = card({ favs: [], state: 'playing', attrs: { media_title: 'Song', source: 'Queue', media_duration: 200, media_position: 20 } }).viewMusik().main;
  assert.match(song, /class="prog"/);
});

test('media card: the switcher marks the selected row and does not repeat the player as a block of its own', () => {
  const h = two().viewMusik().main;
  assert.doesNotMatch(h, /class="rh"/);
  assert.match(h, /class="it on"/);
  assert.match(card().viewMusik().main, /class="rh"/, 'a single player keeps its heading');
});

test('media card: one volume heading, the step group is captioned as a volume change, play is the primary key', () => {
  const h = card({ state: 'playing', attrs: { source: 'Sender 1', volume_level: 0.3 } }).viewMusik().main;
  assert.equal((h.match(/<span class="cap">Lautstärke<\/span>/g) || []).length, 1);
  assert.match(h.match(/<div class="stp">.*?<\/div>/s)[0], /<div class="hd"><span class="cap">Lautstärke ±3 % je Tipp<\/span><\/div>/);
  assert.match(h, /class="key pri" data-k="tr-play"/);
  assert.doesNotMatch(h, /class="key pri" data-k="tr-next"/);
});

test('media card: Leiser and Lauter are the step group, Aus is its own labelled key with the power glyph beside it', () => {
  const h = card({ state: 'playing', attrs: { source: 'Sender 1', volume_level: 0.3 } }).viewMusik().main;
  const k2 = h.match(/<div class="k2">.*?<\/div>/s)[0];
  assert.equal((k2.match(/<button/g) || []).length, 2);
  assert.equal((k2.match(/aria-label=/g) || []).length, 2);
  const both = h.match(/<div class="both">.*<\/section>/s)[0];
  assert.match(both, /<\/div><\/div><button type="button" class="key off"[^>]*aria-label="[^"]+"><svg[^>]*class="pw"/);
  assert.match(h, /<u>\u202F%<\/u>/);
});

test('css: one slider form, a 6 px well track with a 20 px round thumb, at every width', () => {
  assert.match(mediaCss, /\.v-musik \.slider \.trk\{[^}]*height:6px;background:var\(--well\)/);
  assert.match(mediaCss, /\.v-musik \.slider \.th\{[^}]*width:20px;height:20px;[^}]*border-radius:50%/);
  assert.doesNotMatch(mediaCss, /\.slider\{[^}]*border-bottom:3px/);
  assert.doesNotMatch(mediaCss, /#CFCFCF/);
});

test('css: grafit-media keys are one grid, 4 in a row from 250 px, play and next only below 141 px', () => {
  assert.match(mediaCss, /@container gmedia \(min-width:250px\)\{\.v-media \.keys\{grid-template-columns:repeat\(4,minmax\(0,1fr\)\)\}\}/);
  assert.match(mediaCss, /@container gmedia \(max-width:140px\)\{.*\.modes\{display:none\}/);
  assert.match(mediaCss, /@container gmedia \(min-width:600px\)\{[^}]*repeat\(2,minmax\(0,1fr\)\)/);
});

test('css: a transport key shows its label by its own width (container on the key), not by the column', () => {
  assert.match(mediaCss, /\.v-media \.keys \.key\{container:gkey\/inline-size;/);
  // one threshold for the whole row: the longest label (Wiederholen, about 5.9em) decides, so the four keys are all labelled or all icon-only
  const m = mediaCss.match(/@container gkey \(min-width:([\d.]+)em\)\{\s*\.v-media \.keys \.key > :not\(svg\)\{display:block\}/);
  assert.ok(m && +m[1] >= 5.9 && +m[1] <= 7, 'one label threshold for all keys');
  assert.doesNotMatch(mediaCss, /\.keys \.mode > :not\(svg\)\{display:block/);
  assert.doesNotMatch(mediaCss, /\.keys \.tr \.key > :not\(svg\),\.v-media \.keys \[data-k=shuffle\]/);
  assert.doesNotMatch(mediaCss, /@container gcol \(min-width:440px\)/);
});

test('css: the volume slider keeps a 48 px wide hit area in the narrowest column', () => {
  assert.match(mediaCss, /@container gcol \(max-width:189px\)\{[^}]*\.vol\{[^}]*\}[^\n]*\n\s*\.v-media \.slider\{margin:0 4px\}/);
});

test('media card: a player without a volume says its state instead of an empty slot', () => {
  const h = two().viewMusik().main;
  const slot = id => new RegExp(`data-p="${id}"[^>]*>.*?<span class="lv">([^<]*)</span>`).exec(h)[1];
  assert.notEqual(slot(PLAYER), '');
  assert.match(slot(BAD), /\d+ %/);
});

test('the +N buttons name themselves starting with their visible text, in German and English', () => {
  const sv = vm.runInNewContext(`${src}\nSTRINGS`, { document: {}, window: {}, console });
  for (const l of ['de', 'en']) {
    for (const [name, vis] of [['media.more_players', 'media.more_rows'], ['room.more_aria', 'room.more_n'], ['room.open_aria', 'room.more_n']]) {
      assert.ok(sv[l][name].startsWith(sv[l][vis]), `${l} ${name} starts with ${vis}`);
    }
  }
});
