// ---------- Media kinds: player and tv (contracts 10.1, spec 5); a `remote` sibling folds into the tv sheet ----------
// Registrations and private helpers only (prefix media). The sheet is the v1 Musik view for one player: volume rail,
// transport, mute, shuffle, repeat, sources and the join group; a tv adds remote keys and activities when a remote of the
// same device exists. Needs at call time: KEY_KINDS, classify, attr, clamp, GrafitElement (actions only when it exists).
const MEDIA_OFF = new Set(['off', 'standby']);
const MEDIA_REPEAT = { off: 'all', all: 'one', one: 'off' };
// shortcut: generic remote command names, integrations that name their keys otherwise (DPAD_UP, menu) get no working keys, upgrade with a config map when asked
const MEDIA_REMOTE_KEYS = [['up', 'kind.tv.up'], ['down', 'kind.tv.down'], ['left', 'kind.tv.left'], ['right', 'kind.tv.right'],
  ['select', 'kind.tv.select'], ['back', 'kind.tv.back'], ['home', 'kind.tv.home']];

// transport and mode icons in the monoline style of 06-glyphs (stroke and size come from kindmedia.css)
const mediaIcon = d => `<svg viewBox="0 0 24 24"><path d="${d}"/></svg>`;
const MEDIA_ICONS = { play: mediaIcon('M8 5v14l11-7z'), pause: mediaIcon('M8 5v14M16 5v14'), next: mediaIcon('M6 5v14l9-7zM18 5v14'),
  previous: mediaIcon('M18 5v14l-9-7zM6 5v14'), mute: mediaIcon('M4 9v6h4l5 4V5L8 9zM17 9l4 6M21 9l-4 6'),
  speaker: mediaIcon('M4 9v6h4l5 4V5L8 9zM16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12'),
  repeat_one: mediaIcon('M4 11V9a3 3 0 0 1 3-3h13M17 3l3 3-3 3M20 13v2a3 3 0 0 1-3 3H4M7 21l-3-3 3-3M11.5 10.5l1.5-1v6'),
  shuffle: mediaIcon('M3 7h3l9 10h6M3 17h3l3-3.5M15 7h6M18 4l3 3-3 3M18 14l3 3-3 3'),
  repeat: mediaIcon('M4 11V9a3 3 0 0 1 3-3h13M17 3l3 3-3 3M20 13v2a3 3 0 0 1-3 3H4M7 21l-3-3 3-3') };

const mediaPct = (kctx, v) => { const p = Math.round(v * 100); return kctx.fmt && typeof kctx.fmt.pct === 'function' ? kctx.fmt.pct(p) : `${p} %`; };
const mediaList = v => (Array.isArray(v) ? v.filter(x => typeof x === 'string' && x) : []);

// "Title · Artist", else the source, else nothing
function mediaLine(st) {
  const line = [attr(st, 'media_title'), attr(st, 'media_artist')].filter(x => typeof x === 'string' && x).join(' · ');
  return line || (typeof attr(st, 'source') === 'string' ? attr(st, 'source') : '');
}

// the volume rail (level 0 to 1: the service takes the level as it is); null when the player reports no level
function mediaVolume(kctx, id, cls, st, kind) {
  const v = Number(attr(st, 'volume_level'));
  if (!cls.caps.volume || attr(st, 'volume_level') == null || !Number.isFinite(v)) return null;
  // shortcut: the rail runs 0 to 1, so a drag shows the level as 0.3 while moving, upgrade when RailModel gets a scale
  return { id, attr: 'volume', min: 0, max: 1, step: 0.05, value: clamp(v, 0, 1), text: mediaPct(kctx, v), label: kctx.t(`kind.${kind}.volume`),
    call: { domain: 'media_player', service: 'volume_set', field: 'volume_level' } };
}

// the name as the key shows it: config name, else the friendly name without the area
function mediaName(kctx, id) {
  const pe = kctx.plan && kctx.plan.entities && kctx.plan.entities[id], room = pe && pe.area_id && kctx.plan.rooms && kctx.plan.rooms[pe.area_id];
  return entityName(kctx.hass, id, pe && pe.cfg && pe.cfg.name, room && room.name);
}

const mediaWord = (value, text, on, glyph) => ({ value, text, on: !!on, ...(glyph ? { glyph } : {}) });
const mediaRow = (id, label, action, options) => ({ id, label, options, action });

function mediaSources(kctx, id, st, kind) {
  const list = mediaList(attr(st, 'source_list'));
  if (!list.length) return null;
  const cur = attr(st, 'source');
  if (typeof cur === 'string' && cur && !list.includes(cur)) list.unshift(cur);   // a source that is playing but not offered still shows, marked
  return { ...mediaRow(id, kctx.t(`kind.${kind}.source`), 'media-source', list.map(s => mediaWord(s, s, s === attr(st, 'source')))), current: attr(st, 'source') };
}

// a remote of the same device as the tv, not offline
function mediaRemote(kctx, id) {
  const ents = kctx.hass.entities || {}, dev = ents[id] && ents[id].device_id;
  if (!dev) return null;
  return Object.keys(ents).find(r => /^remote\./.test(r) && ents[r].device_id === dev && kctx.hass.states[r] && kctx.hass.states[r].state !== 'unavailable') || null;
}

function mediaRemoteRows(kctx, id) {
  const rid = mediaRemote(kctx, id);
  if (!rid) return { words: [], rid: null };
  const rst = kctx.hass.states[rid], acts = mediaList(attr(rst, 'activity_list')), words = [];
  if (acts.length) words.push(mediaRow(rid, kctx.t('kind.tv.activity'), 'media-activity', acts.map(a => mediaWord(a, a, a === attr(rst, 'current_activity')))));
  words.push(mediaRow(rid, kctx.t('kind.tv.remote'), 'media-remote', MEDIA_REMOTE_KEYS.map(([c, k]) => mediaWord(c, kctx.t(k), false))));
  return { words, rid };
}

// the other players this one can group with
function mediaJoinRow(kctx, id, cls, st) {
  if (!cls.caps.join) return null;
  const members = mediaList(attr(st, 'group_members')), others = Object.keys(kctx.hass.states).filter(o => {
    const s = kctx.hass.states[o];
    return o !== id && /^media_player\./.test(o) && s.state !== 'unavailable' && mediaCanJoin(o, s);
  });
  if (!others.length) return null;
  // two players of one name (a speaker and its sibling entity) read the same: one option per name, a current member wins
  const byName = new Map();
  for (const o of others) {
    const n = mediaName(kctx, o), key = n.trim().toLowerCase(), had = byName.get(key);
    if (!had || (members.includes(o) && !members.includes(had.o))) byName.set(key, { o, n });
  }
  return mediaRow(id, kctx.t('kind.player.group'), 'media-join', [...byName.values()].map(({ o, n }) => mediaWord(o, n, members.includes(o))));
}
const mediaCanJoin = (o, s) => { const c = classify(o, null, s); return !!c && c.kind === 'player' && c.caps.join; };

// transport (previous, play or pause, next) as icon buttons; play or pause is the primary key, always filled; previous and next stay plain
function mediaTransport(kctx, id, cls, st) {
  const tt = kctx.t, playing = st.state === 'playing', opts = [];
  if (cls.caps.playPause && featureOn(st, 16)) opts.push(mediaWord('previous', tt('kind.player.previous'), false, MEDIA_ICONS.previous));
  if (cls.caps.playPause) opts.push(mediaWord('play_pause', tt(playing ? 'kind.player.pause' : 'kind.player.resume'), true, playing ? MEDIA_ICONS.pause : MEDIA_ICONS.play));
  if (cls.caps.next) opts.push(mediaWord('next', tt('kind.player.next'), false, MEDIA_ICONS.next));
  return opts.length ? mediaRow(id, tt('kind.player.transport'), 'media-cmd', opts) : null;
}

// mute, shuffle and repeat as icon buttons, filled while on
function mediaModes(kctx, id, cls, st) {
  const tt = kctx.t, modes = [];
  const muted = attr(st, 'is_volume_muted') === true, rep = attr(st, 'repeat');
  if (cls.caps.mute) modes.push(mediaWord('mute', tt('kind.player.mute'), muted, muted ? MEDIA_ICONS.mute : MEDIA_ICONS.speaker));
  if (cls.caps.shuffle) modes.push(mediaWord('shuffle', tt('kind.player.shuffle'), attr(st, 'shuffle') === true, MEDIA_ICONS.shuffle));
  if (cls.caps.repeat) modes.push(mediaWord('repeat', tt('kind.player.repeat'), !!rep && rep !== 'off', rep === 'one' ? MEDIA_ICONS.repeat_one : MEDIA_ICONS.repeat));
  return modes.length ? mediaRow(id, tt('kind.player.modes'), 'media-cmd', modes.map(m => ({ ...m, showText: true }))) : null;
}

// the state line of the sheet: the state word, then the title (the head joins them with a dot)
const mediaStateWord = (kctx, s) => kctx.t(s === 'playing' || s === 'buffering' ? 'kind.player.playing' : s === 'paused' ? 'kind.player.paused' : MEDIA_OFF.has(s) ? 'state.off' : 'kind.player.idle');

KEY_KINDS.player = {
  model(kctx, base, cls, st) {
    const s = st && st.state, tt = kctx.t;
    if (!st || s === 'unavailable' || s === 'unknown') return {};
    if (s === 'playing' || s === 'buffering') {
      // the key's state is the title only (a second segment would wrap); the artist rides in the title attribute
      const title = attr(st, 'media_title'), artist = attr(st, 'media_artist');
      const line = (typeof title === 'string' && title) || (typeof attr(st, 'source') === 'string' && attr(st, 'source')) || '';
      return { state: line || tt('kind.player.playing'), on: s === 'playing', led: base.led === null ? null : true,
        title: typeof artist === 'string' && artist ? `${base.name} · ${artist}` : base.title };
    }
    if (s === 'paused') return { state: tt('kind.player.paused'), on: false };
    if (MEDIA_OFF.has(s)) return { state: tt('state.off'), on: false };
    return { state: tt('kind.player.idle'), on: false };   // on, idle: ready, nothing playing
  },
  sheet(kctx, id, cls, st) {
    if (kindIsDown(st)) return kindDownSheet(kctx, id, mediaName(kctx, id), st);
    const rails = [], words = [], lead = [], tr = mediaTransport(kctx, id, cls, st);
    if (tr) lead.push(tr);
    const vol = mediaVolume(kctx, id, cls, st, 'player');
    if (vol) rails.push(vol);
    const modes = mediaModes(kctx, id, cls, st);
    if (modes) words.push(modes);
    const src = cls.caps.source && mediaSources(kctx, id, st, 'player');
    if (src) words.push(src);
    const join = mediaJoinRow(kctx, id, cls, st);
    if (join) words.push(join);
    const active = st.state === 'playing' || st.state === 'paused';
    return { id, title: mediaName(kctx, id), cap: mediaStateWord(kctx, st.state), since: active ? mediaLine(st) : '', lead, rails, words, moreInfo: id };
  },
  inline(kctx, id, cls, st) { return st && st.state === 'playing' ? mediaVolume(kctx, id, cls, st, 'player') : null; },
};

KEY_KINDS.tv = {
  model(kctx, base, cls, st) {
    const s = st && st.state;
    if (!st || s === 'unavailable' || s === 'unknown') return {};
    if (MEDIA_OFF.has(s)) return { state: kctx.t('state.off'), on: false, led: base.led === null ? null : false };
    const src = attr(st, 'source');
    return { state: typeof src === 'string' && src ? src : kctx.t('state.on'), on: true, led: base.led === null ? null : true };
  },
  sheet(kctx, id, cls, st) {
    if (kindIsDown(st)) return kindDownSheet(kctx, id, mediaName(kctx, id), st);
    const words = [], rails = [], vol = mediaVolume(kctx, id, cls, st, 'tv');
    if (vol) rails.push(vol);
    const src = cls.caps.source && mediaSources(kctx, id, st, 'tv');
    if (src) words.push(src);
    const modes = mediaModes(kctx, id, cls, st);
    if (modes) words.push(modes);
    words.push(...mediaRemoteRows(kctx, id).words);
    return { id, title: mediaName(kctx, id), cap: kctx.t(MEDIA_OFF.has(st.state) ? 'state.off' : 'state.on'), since: typeof attr(st, 'source') === 'string' && !MEDIA_OFF.has(st.state) ? attr(st, 'source') : '', rails, words, moreInfo: id };
  },
  inline(kctx, id, cls, st) { return st && !MEDIA_OFF.has(st.state) ? mediaVolume(kctx, id, cls, st, 'tv') : null; },
};

// word row actions: the entity travels as data-e, the value as data-p; the owner marks the key waiting through call()
const MEDIA_ACTIONS = {
  'media-cmd'(p, el) {
    const id = el.dataset.e, st = this._hass.states[id], d = { entity_id: id };
    if (!st) return;
    if (p === 'play_pause') this.call('media_player', 'media_play_pause', d);
    else if (p === 'next') this.call('media_player', 'media_next_track', d);
    else if (p === 'previous') this.call('media_player', 'media_previous_track', d);
    else if (p === 'mute') this.call('media_player', 'volume_mute', { ...d, is_volume_muted: attr(st, 'is_volume_muted') !== true });
    else if (p === 'shuffle') this.call('media_player', 'shuffle_set', { ...d, shuffle: attr(st, 'shuffle') !== true });
    else if (p === 'repeat') this.call('media_player', 'repeat_set', { ...d, repeat: MEDIA_REPEAT[attr(st, 'repeat')] || 'all' });
  },
  'media-source'(p, el) { this.call('media_player', 'select_source', { entity_id: el.dataset.e, source: p }); },
  'media-join'(p, el) {
    const id = el.dataset.e, st = this._hass.states[id];
    if (mediaList(attr(st, 'group_members')).includes(p)) this.call('media_player', 'unjoin', { entity_id: p });
    else this.call('media_player', 'join', { entity_id: id, group_members: [p] });
  },
  'media-remote'(p, el) { this.call('remote', 'send_command', { entity_id: el.dataset.e, command: [p] }); },
  'media-activity'(p, el) { this.call('remote', 'turn_on', { entity_id: el.dataset.e, activity: p }); },
};
if (typeof GrafitElement !== 'undefined') Object.assign(GrafitElement.prototype.actions, MEDIA_ACTIONS);
