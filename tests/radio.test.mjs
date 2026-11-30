// Radio on Jetzt: which station Sonos is playing, what it airs, and which block the lower left shows.
// Run: node --test tests/radio.test.mjs
import { test } from 'node:test';
import { stringsFiles } from './lib/load.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const src = ['00-util', '02-config', '03-migrate', '03-i18n', ...stringsFiles('de'), '05-motion', '10-data', '18-base', '20-jetzt', '30-musik'].map(n => readFileSync(new URL(`../card/src/${n}.js`, import.meta.url), 'utf8')).join('\n');
const api = vm.runInNewContext(`${src}\n({ Data, Jetzt, Musik, normalizeConfig, stationIndex, chShow })`,
  { document: {}, window: {}, console, setTimeout: () => 0, clearTimeout: () => {} });
const { stationIndex, chShow } = api;

const PLAYER = 'media_player.demo_kueche';
// generic favourites: three stations (the last with a slogan in its source) and a playlist
const FAVS = [{ name: 'Nordwelle', meta: 'Nordsee', source: 'Nordwelle' }, { name: 'Radio Nordlicht', meta: 'Pop und Nachrichten', source: 'Radio Nordlicht' },
  { name: 'Fjordfunk', meta: 'Jazz', source: 'Fjordfunk - Der Sender am Hafen' }, { name: 'Abendlieder', kind: 'playlist', source: 'Abendlieder' }];
const STATIONS = api.normalizeConfig({ favorites: FAVS }).favorites.filter(f => f.kind === 'radio').map(f => ({ ...f, src: f.source || f.name }));

// as a player reports a station that names no source, with its show after a bullet
const LIVE = { media_channel: 'Fjordfunk • Fjordfunk am Abend', media_title: 'Gezeitenlied', media_artist: 'Hanna Brandt', volume_level: 0.16 };

const card = (state, attributes, extra = {}) => {
  const all = { [PLAYER]: { state, attributes } };
  return Object.assign(Object.create(null), api.Data, api.Jetzt, api.Musik, {
    _cfg: api.normalizeConfig({ media_player: PLAYER, favorites: FAVS }),
    st: id => all[id], sv(id) { return all[id] ? all[id].state : undefined; }, _pending: null, ...extra,
  });
};

test('a channel that carries the show after a bullet still names its station', () => {
  assert.equal(stationIndex(STATIONS, '', LIVE.media_channel), 2);
  assert.equal(stationIndex(STATIONS, undefined, 'Fjordfunk'), 2);
  assert.equal(chShow(LIVE.media_channel), 'Fjordfunk am Abend');
});

test('the favourite as source and the bare channel both match, a near name does not', () => {
  assert.equal(stationIndex(STATIONS, 'Nordwelle', 'Nordwelle'), 0);
  assert.equal(stationIndex(STATIONS, '', 'Radio Nordlicht'), 1);
  assert.equal(stationIndex(STATIONS, '', 'Fjordfunk Nacht • Elektro'), -1);
  assert.equal(stationIndex(STATIONS, 'Abendlieder', ''), -1);
  assert.equal(stationIndex(STATIONS, '', ''), -1);
});

test('a station airs its song, else its show, else itself', () => {
  const now = a => { const c = card('playing', a); return c.radioNow(c.media()); };
  assert.deepEqual({ ...now(LIVE) }, { title: 'Gezeitenlied', by: 'Hanna Brandt' });
  // no song in the stream: the title only repeats the channel
  assert.deepEqual({ ...now({ ...LIVE, media_title: LIVE.media_channel, media_artist: undefined }) }, { title: 'Fjordfunk am Abend', by: 'Jazz' });
  assert.deepEqual({ ...now({ source: 'Nordwelle', media_channel: 'Nordwelle', media_title: 'Nordwelle' }) }, { title: 'Nordwelle', by: 'Nordsee' });
});

test('every playing station gets the same view: word mark, song, Stopp and the next station', () => {
  for (const [i, a] of [[0, { source: 'Nordwelle', media_channel: 'Nordwelle', media_title: 'Wellenspiel', media_artist: 'Die Sandbänke' }],
    [1, { media_channel: 'Radio Nordlicht', media_title: 'Lichtung', media_artist: 'Nordlicht Collective' }], [2, LIVE]]) {
    const h = card('playing', a).lowerLeft();
    assert.match(h, /data-k="ll-radio"/, `station ${i}`);
    assert.match(h, /class="art wm"/, 'no logo files ship, the station name is the picture');
    assert.match(h, new RegExp(`data-k="np-stop" data-a="radio" data-p="${i}"`));
    assert.match(h, new RegExp(`data-k="np-next" data-a="radio" data-p="${(i + 1) % 3}"`));
    assert.match(h, new RegExp(`>${STATIONS[(i + 1) % 3].name}<`));
    assert.doesNotMatch(h, /media_pause/, 'a live stream has no pause key');
  }
});

test('Stopp goes back to the dial at once, before the player reports it', () => {
  const h = card('playing', LIVE, { _pending: { i: 2, t: Date.now(), stop: true } }).lowerLeft();
  assert.match(h, /data-k="ll-dial"/);
  assert.match(h, /Stoppt/);
});

test('the next station tunes on the dial until it plays', () => {
  const h = card('playing', LIVE, { _pending: { i: 0, t: Date.now(), stop: false } }).lowerLeft();
  assert.match(h, /data-k="ll-dial"/);
  assert.match(h, /needle seek/);
});

test('a paused or stopped station shows the dial, never a stuck player', () => {
  for (const state of ['paused', 'idle']) {
    const h = card(state, LIVE).lowerLeft();
    assert.match(h, /data-k="ll-dial"/, state);
    assert.doesNotMatch(h, /np-play/, state);
  }
});

test('a playlist keeps its player and gets a stop key too', () => {
  const h = card('paused', { source: 'Abendlieder', media_title: 'Küstenlicht', media_artist: 'Nordlicht Collective' }).lowerLeft();
  assert.match(h, /data-k="ll-np"/);
  assert.match(h, /data-k="np-play" data-a="mp" data-p="media_play"/);
  assert.match(h, /data-k="np-stop" data-a="music-off"/);
});

test('the now-playing play and next buttons carry an accessible name', () => {
  const h = card('paused', { source: 'Abendlieder', media_title: 'Küstenlicht', media_artist: 'Nordlicht Collective' }).lowerLeft();
  assert.match(h, /data-k="np-play"[^>]*aria-label="[^"]+"/);
  assert.match(h, /data-k="np-next" data-a="mp"[^>]*aria-label="[^"]+"/);
});

test('a paused station on Musik resumes, it never offers a Stopp that would restart it', () => {
  const c = card('paused', LIVE);
  const h = c.viewMusik().main;
  assert.match(h, /data-k="tr-play" data-a="mp" data-p="media_play"/);
  assert.doesNotMatch(h, /data-k="tr-play" data-a="radio"/);
  assert.doesNotMatch(h, /class="live"/);
  assert.match(h, /data-k="tr-next" data-a="radio" data-p="0"/);
});
