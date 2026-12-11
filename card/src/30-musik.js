// ---------- music: now playing, the dial on Jetzt, the Musik view ----------
// A player names a playing stream either by the favourite as `source` or only by `media_channel`, and the channel may
// carry the show after a bullet: "Station • Show" while the favourite reads "Station - Slogan".
// Both sides are compared by their head, the part before " • ", " · ", " | " or " - ".
const chHead = s => String(s || '').split(/\s+[•·|-]\s+/)[0].trim().toLowerCase();
const chShow = s => { const p = String(s || '').split(/\s+[•·|]\s+/); return p.length > 1 ? p.slice(1).join(' · ').trim() : ''; };
function stationIndex(stations, src, ch) {
  if (src) return stations.findIndex(x => x.src === src);
  const h = chHead(ch);
  return h ? stations.findIndex(x => chHead(x.src) === h || chHead(x.name) === h) : -1;
}
// the longest word of a text in characters: CSS sizes a heading so that this word fits the box (never broken inside)
const longestWord = s => Math.max(4, ...String(s || '').split(/\s+/).map(w => w.length));
// the power glyph of the glyph set (06-glyphs), stroked by css (.pw); kept here so the view needs no other file
const MUSIK_POWER = '<svg class="pw" viewBox="0 0 24 24"><path d="M12 3v8M7 6.5a8 8 0 1 0 10 0"/></svg>';
const MEDIA_ROWS_MIN = 3;   // two columns: fewest players listed before '+N', the left column sets the rest
const MEDIA_ROWS = 6;   // players listed in the switcher before '+N'
const mmss = s => `${Math.floor(s / 60)}:${pad(Math.floor(s % 60))}`;

const Musik = {
  // ----- what plays, shared by the dial on Jetzt and the Musik view -----
  // the favourites of a kind as the views list them: src is what the player reports as its source
  favs(kind) { return this.mcfg().favorites.filter(f => f.kind === kind).map(f => ({ ...f, src: f.source || f.name })); },
  stations() { return this.favs('radio'); },
  playlists() { return this.favs('playlist'); },
  // the config the music code reads (grafit-card: the v1 one, in demo the demo one; grafit-media: its own)
  mcfg() { return cfgOf(this); },
  // viewer text: grafit-card reads German (v1), grafit-media follows the card language
  tt(key, vars) { return tDe(key, vars); },
  // the players, main first: a list in the config, or the plan's media players for `auto`
  players() {
    const c = this.mcfg();
    let list;
    if (c.players !== 'auto') list = c.players || [];
    else {
      const hm = this.plan && this.plan.home && this.plan.home.media;
      list = ((hm && hm.players) || []).map(id => ({ id, name: null }));
    }
    return list.filter((p, i) => list.findIndex(q => q.id === p.id) === i);   // one entity, one row
  },
  // the switcher rows: the playing ones first, members of a playing group hidden (the group row stands for them), at most
  // MEDIA_ROWS unless expanded; the player on show always stays. Returns the rows and how many are left out.
  shownPlayers(id) {
    const all = this.players(), stateOf = p => { const q = this.st(p.id); return q ? q.state : ''; };
    const hidden = new Set();
    for (const p of all) {
      const q = this.st(p.id), m = q && q.attributes.group_members;
      if (q && q.state === 'playing' && Array.isArray(m) && m.length > 1) for (const x of m) if (x !== p.id) hidden.add(x);
    }
    const rank = p => { const s = stateOf(p); return s === 'playing' ? 0 : s === 'paused' || s === 'buffering' ? 1 : 2; };
    // one name, one row: of two players with the same friendly name the one on show, else the playing one, else the non-group one stays
    const nameKey = p => { const q = this.st(p.id), n = q && q.attributes.friendly_name; return n ? String(n).trim().toLowerCase() : p.id; };
    const group = p => { const q = this.st(p.id), m = q && q.attributes.group_members; return Array.isArray(m) && m.length > 0; };
    const score = p => (p.id === id ? 4 : 0) + (stateOf(p) === 'playing' ? 2 : 0) + (group(p) ? 0 : 1);
    const best = new Map();
    for (const p of all) { const k = nameKey(p), b = best.get(k); if (!b || score(p) > score(b)) best.set(k, p); }
    const rows = all.filter(p => best.get(nameKey(p)) === p && (p.id === id || !hidden.has(p.id))).map((p, i) => ({ p, i })).sort((a, b) => rank(a.p) - rank(b.p) || a.i - b.i).map(x => x.p);
    const lim = this._fitRows || MEDIA_ROWS;   // two columns: as many rows as the left column is tall (fitPlayers)
    if (this._plAll || rows.length <= lim) return { rows, more: 0, total: rows.length };
    const cut = rows.slice(0, lim);
    if (!cut.some(p => p.id === id)) cut[lim - 1] = rows.find(p => p.id === id);
    return { rows: cut, more: rows.length - lim, total: rows.length };
  },
  // the player on show: the one picked in the switcher while it still exists, else the main one
  mediaId() {
    const ps = this.players();
    return ps.some(p => p.id === this._mp) ? this._mp : ps[0] ? ps[0].id : null;
  },
  mediaName() {
    const id = this.mediaId(), p = this.players().find(x => x.id === id), m = this.mcfg().media;
    return id ? this.nameOf(id, (p && p.name) || (m && m.id === id ? m.name : null)) : '';
  },
  // start a favourite: by its source when it has one, else by media content
  startFav(f) {
    const entity_id = this.mediaId();
    if (f.source) this.call('media_player', 'select_source', { entity_id, source: f.source });
    else this.call('media_player', 'play_media', { entity_id, media_content_id: f.contentId, media_content_type: f.contentType || 'music' });
    const vs = this.mcfg().volumeStart;
    if (vs != null) this.call('media_player', 'volume_set', { entity_id, volume_level: vs });
  },
  // does this favourite play right now: by source, by media_content_id or (radio) by the channel head
  favOn(f) {
    const m = this.media();
    if (!m || !m.playing) return false;
    if (f.contentId && m.a.media_content_id === f.contentId) return true;
    return m.src ? m.src === f.src : f.kind === 'radio' && chHead(m.a.media_channel) === chHead(f.src);
  },
  media() {
    const s = this.mediaId() && this.st(this.mediaId());
    if (!s) return null;
    const a = s.attributes, src = a.source || '';
    const ch = a.media_channel || '';
    const st = this.stations();
    let station = stationIndex(st, src, ch);
    if (station < 0 && a.media_content_id) station = st.findIndex(x => x.contentId && x.contentId === a.media_content_id);
    const playlist = this.playlists().find(x => x.src === src);
    return { s, a, state: s.state, playing: s.state === 'playing', active: s.state === 'playing' || s.state === 'paused', src, station, playlist,
      label: playlist ? playlist.name : station >= 0 ? st[station].name : src || a.media_channel || this.tt('nav.music') };
  },
  rooms() {
    const m = this.media();
    return m && m.active ? this.mediaName() : '';
  },
  // the picture of what plays: anything else the cover the player reports, a station without one its name set as a word mark
  mediaArt(m) {
    const x = m.station >= 0 ? this.stations()[m.station] : null;
    if (m.a.entity_picture) return { cls: m.station >= 0 ? ' logo' : '', html: `<img src="${esc(m.a.entity_picture)}" alt="">` };
    // a word mark never breaks inside a word: the longest word sets the size (eight characters fill the tile)
    const fit = x ? Math.min(1, 8 / Math.max(...x.name.split(/\s+/).map(w => w.length))).toFixed(2) : 1;
    return x ? { cls: ' wm', html: `<b style="--fit:${fit}">${esc(x.name)}</b>` } : { cls: '', html: ICON.note };
  },
  // what a station airs right now: the song when the stream names one, else the show, else the station itself.
  // A stream that names no song often repeats the station or channel as its title; that is no title.
  radioNow(m) {
    const x = this.stations()[m.station], a = m.a, show = chShow(a.media_channel);
    const t = a.media_title, heads = [x.name, x.src, a.media_channel].map(chHead);
    if (t && !heads.includes(chHead(t))) return { title: t, by: a.media_artist || show || x.meta };
    return { title: show || x.name, by: x.meta };
  },
  lowerLeft() {
    if (!this.mcfg().media) return '';
    const m = this.media();
    const playing = m && m.playing && m.station >= 0;
    // a tap is pending until the player reports the wanted state (or PENDING_MS ran out, see the tick)
    let pend = this._pending;
    if (pend && (pend.stop ? !playing || m.station !== pend.i : playing && m.station === pend.i)) pend = this._pending = null;
    // the three blocks carry their own key: switching between them crossfades instead of cutting
    if (playing && !pend) {
      // a station on air: the same view for every station, Stopp goes back to the dial at once (pending stop)
      const st = this.stations(), x = st[m.station], nx = (m.station + 1) % st.length, now = this.radioNow(m), art = this.mediaArt(m);
      const vol = m.a.volume_level != null ? ` · <span data-tw>${Math.round(m.a.volume_level * 100)} %</span>` : '';
      return `<div class="radio" data-k="ll-radio" data-in="rise" data-out="gone"><div class="lbl"><span class="cap">${EQ}<b>${this.tt('media.playing')}</b> · ${tx(fxText(`lb-${x.name}`, esc(x.name)))}</span><span class="cap">${esc(this.rooms())}${vol}</span></div>` +
        `<div class="np"><div class="art${art.cls}" data-k="art-${m.station}" data-in="pop" data-out="gone">${art.html}</div>` +
        `<div class="meta"><h4 data-k="${esc(`t-${now.title}`)}" data-in="rise" data-out="fade">${esc(now.title)}</h4>` +
        `<div class="by" data-k="${esc(`by-${now.by}`)}" data-in="rise" data-out="fade">${esc(now.by)}</div>` +
        `<div class="bot"><button type="button" class="key btn" data-k="np-stop" data-a="radio" data-p="${m.station}" aria-label="${this.tt('common.stop')}">${ICON.stop}</button>` +
        `<button type="button" class="key btn" data-k="np-next" data-a="radio" data-p="${nx}" aria-label="${this.tt('media.next_station')}">${ICON.next}</button>` +
        `<div class="next"><span class="cap">${this.tt('media.next_station')}</span><span ${fx(`nx-${nx}`)}>${esc(st[nx].name)}</span></div></div></div></div></div>`;
    }
    if (m && m.active && m.station < 0) {
      const art = this.mediaArt(m);
      return `<div class="np-wrap" data-k="ll-np" data-in="rise" data-out="gone"><div class="lbl"><span class="cap">${m.playing ? `${EQ}<b>${this.tt('media.playing')}</b>` : `<b>${this.tt('media.paused')}</b>`} · ${tx(fxText(`lb-${m.label}`, esc(m.label)))}</span><span class="cap">${esc(this.rooms())}</span></div>` +
        `<div class="np"><div class="art${art.cls}">${art.html}</div><div class="meta"><h4 data-k="${esc(`t-${m.a.media_title || m.label}`)}" data-in="rise" data-out="fade">${esc(m.a.media_title || m.label)}</h4>` +
        `<div class="by" ${by(m.a)}>${esc([m.a.media_artist, m.a.media_album_name].filter(Boolean).join(' · '))}</div>` +
        `<div class="bot"><button type="button" class="key btn" data-k="np-play" data-a="mp" data-p="${m.playing ? 'media_pause' : 'media_play'}" aria-label="${m.playing ? this.tt('media.pause') : this.tt('media.resume')}">${m.playing ? fxIcon('i-pause', ICON.pause) : fxIcon('i-play', ICON.play)}</button>` +
        `<button type="button" class="key btn" data-k="np-next" data-a="mp" data-p="media_next_track" aria-label="${this.tt('media.next')}">${ICON.next}</button>` +
        `<button type="button" class="key btn" data-k="np-stop" data-a="music-off" aria-label="${this.tt('common.stop')}">${ICON.stop}</button>` +
        `<div class="next"><span class="cap">${this.tt('nav.music')}</span><a data-a="nav" data-p="musik" href="musik">${this.tt('media.volume')}</a></div></div></div></div></div>`;
    }
    // the first four radio favourites sit on the dial, evenly spaced
    const dial = this.stations().slice(0, 4), at = i => ((2 * i + 1) / (2 * dial.length) * 100).toFixed(3);
    const idx = pend ? pend.i : m && m.station >= 0 ? m.station : this._lastStation ?? 0;
    const pos = at(Math.min(idx, dial.length - 1));
    const vol = m && m.a.volume_level != null ? Math.round(m.a.volume_level * 100) : null;
    const right = pend ? `<b>${pend.stop ? this.tt('media.stopping') : this.tt('media.starting')}</b>` : playing ? `<b>${this.tt('media.plays')}</b>${vol != null ? ` · <span data-tw>${vol} %</span>` : ''}` : this.tt('state.off'); // a live stream has no pause: stopped is off
    return `<div class="tuner" data-k="ll-dial" data-in="rise" data-out="gone"><div class="lbl"><span class="cap">${this.tt('media.radio')} · ${esc(this.mediaName())}</span><span class="cap">${right}</span></div>` +
      `<div class="dial"><div class="scale"></div>${dial.map((x, i) => `<i class="m" style="left:${at(i)}%"></i>`).join('')}` +
      `<i class="needle${pend && !pend.stop ? ' seek' : ''}" style="left:${pos}%${playing || pend ? '' : ';opacity:.35'}"></i></div><div class="stations">` +
      dial.map((x, i) => {
        const on = !pend && playing && i === idx, wait = pend && !pend.stop && i === pend.i;
        return `<button type="button" class="key st${on ? ' on' : ''}${wait ? ' wait' : ''}" data-a="radio" data-p="${i}"><span class="led${on || wait ? ' on' : ''}"></span><span class="tx">${esc(x.name)}</span></button>`;
      }).join('') +
      `</div></div>`;
  },

  progress(a) {
    if (!a.media_duration || a.media_position == null) return null;
    let pos = a.media_position;
    if (this.sv(this.mediaId()) === 'playing' && a.media_position_updated_at) pos += (Date.now() - new Date(a.media_position_updated_at)) / 1000;
    return { pos: Math.min(pos, a.media_duration), dur: a.media_duration };
  },

  viewMusik() {
    const m = this.media();
    const active = m && m.active;
    const a = active ? m.a : {};
    const art = active ? this.mediaArt(m) : { cls: '', html: ICON.note };
    const radio = active && m.station >= 0, st = this.stations(), nx = radio ? (m.station + 1) % st.length : 0;
    // a station names its song, show or itself (radioNow); a playlist its track and artist with the album
    const now = radio ? this.radioNow(m) : active ? { title: a.media_title || m.label, by: [a.media_artist, a.media_album_name].filter(Boolean).join(' · ') } : { title: this.tt('media.idle'), by: this.tt('media.idle_hint') };
    const p = active && m.station < 0 ? this.progress(a) : null;
    // a player without a position (live TV) shows no bar and leaves no gap
    const prog = !p ? '' : `<div class="prog"><div class="bar"><i data-prog style="width:${(p.pos / p.dur * 100).toFixed(2)}%"></i></div>` +
      `<div class="t"><span data-pos>${mmss(p.pos)}</span><span>${mmss(p.dur)}</span></div></div>`;
    // the keys keep their identity whatever the state: only the icon and label inside crossfade
    const playing = active && m.playing;
    // a live stream has no pause: a station stops (back to the dial on Jetzt) and steps to the next station
    // a paused station resumes: the radio action stops what plays, so Stopp would start it again
    const tr = radio
      ? `<div class="tr">${playing
          ? `<button type="button" class="key pri" data-k="tr-play" data-a="radio" data-p="${m.station}" aria-label="${this.tt('common.stop')}">${fxIcon('i-stop', ICON.stop)}${fxText('l-stop', this.tt('common.stop'))}</button>`
          : `<button type="button" class="key pri" data-k="tr-play" data-a="mp" data-p="media_play" aria-label="${this.tt('media.resume')}">${fxIcon('i-play', ICON.play)}${fxText('l-play', this.tt('media.resume'))}</button>`}` +
        `<button type="button" class="key" data-k="tr-next" data-a="radio" data-p="${nx}" aria-label="${esc(st[nx].name)}">${ICON.next}${fxText(`l-nx-${nx}`, esc(st[nx].name))}</button></div>`
      : active
      ? `<div class="tr"><button type="button" class="key pri" data-k="tr-play" data-a="mp" data-p="${playing ? 'media_pause' : 'media_play'}" aria-label="${playing ? this.tt('media.pause') : this.tt('media.resume')}">${playing ? fxIcon('i-pause', ICON.pause) : fxIcon('i-play', ICON.play)}${fxText(playing ? 'l-pause' : 'l-play', playing ? this.tt('media.pause') : this.tt('media.resume'))}</button>` +
        `<button type="button" class="key" data-k="tr-next" data-a="mp" data-p="media_next_track" aria-label="${this.tt('media.next')}">${ICON.next}<span>${this.tt('media.next')}</span></button></div>`
      : `<div class="tr"><button type="button" class="key pri busy" data-k="tr-play" disabled aria-label="${this.tt('media.resume')}">${fxIcon('i-play', ICON.play)}${fxText('l-play', this.tt('media.resume'))}</button><button type="button" class="key busy" data-k="tr-next" disabled aria-label="${this.tt('media.next')}">${ICON.next}<span>${this.tt('media.next')}</span></button></div>`;
    const shuffle = !!a.shuffle, repeat = !!(a.repeat && a.repeat !== 'off');
    // the key's on ring shows the state (no LED), the icon sits on the start side
    const modes = `<div class="modes"><button type="button" class="key mode${shuffle ? ' on' : ''}" data-k="shuffle" data-a="shuffle" data-p="${shuffle ? 0 : 1}" aria-pressed="${shuffle}" aria-label="${this.tt('media.shuffle')}">${ICON.shuffle}<span class="lb">${this.tt('media.shuffle')}</span></button>` +
      `<button type="button" class="key mode${repeat ? ' on' : ''}" data-k="repeat" data-a="repeat" data-p="${repeat ? 'off' : 'all'}" aria-pressed="${repeat}" aria-label="${this.tt('media.repeat')}">${ICON.repeat}<span class="lb">${this.tt('media.repeat')}</span></button></div>`;
    // a player that names no track: one calm line (state and name), no heading, no cover box, no empty bar
    const bare = active && !radio && !a.media_title;
    const stateWord = active ? (m.playing ? this.tt('media.now_playing') : this.tt('media.paused')) : this.tt('media.current');
    // the kicker names the source only when the heading does not already say it
    const kicker = active && chHead(m.label) !== chHead(now.title) ? `<b ${fx(`lb-${m.label}`)}>${esc(m.label)}</b>` : '';
    // no cover: no art box at all (the note icon stays for the dial blocks on Jetzt)
    const cover = art.html !== ICON.note;
    const head = bare
      ? `<p class="calm"><b>${stateWord}</b> · ${esc(m.label)}</p>`
      : `<div class="hd"><span class="cap">${active && m.playing ? EQ : ''}${stateWord}</span><span class="cap">${kicker}</span></div>` +
        (cover ? `<div class="stage"><div class="art${art.cls}" data-k="art-${radio ? m.station : 'm'}" data-in="pop" data-out="gone">${art.html}${radio && playing ? `<span class="live" aria-hidden="true"><i></i>${this.tt('media.live')}</span>` : ''}</div></div>` : '') +
        `<h2 style="--lw:${longestWord(now.title)}" data-k="${esc(`t-${now.title}`)}" data-in="rise" data-out="fade">${esc(now.title)}</h2>` +
        `<div class="by" style="--lw:${longestWord(now.by)}" data-k="${esc(`by-${now.by || '-'}`)}" data-in="rise" data-out="fade">${esc(now.by)}</div>`;
    const np = `<section class="np${bare ? ' bare' : ''}">${head}${bare ? '' : prog}<div class="keys">${tr}${modes}</div></section>`;

    const item = (x, i, kind) => {
      const on = active && (kind === 'radio' ? m.station === i : m.src === x.src);
      return `<div class="it${on ? ' on' : ''}" data-a="${kind}" data-p="${i}"><span class="led${on ? ' on' : ''}"></span><b>${esc(x.name)}</b><span class="cap">${on ? (m.playing ? this.tt('media.playing') : this.tt('media.paused')) : esc(x.meta)}</span></div>`;
    };
    const radios = this.stations(), lists = this.playlists();
    const listsHtml = `<section>${radios.length ? `<div class="hd"><span class="cap">${this.tt('media.stations')}</span><span class="cap">${this.tt('media.live')}</span></div>` +
      `<div class="list">${radios.map((x, i) => item(x, i, 'radio')).join('')}</div>` : ''}` +
      (lists.length ? `<div class="hd${radios.length ? ' grp' : ''}"><span class="cap">${this.tt('media.playlists')}</span><span class="cap"></span></div>` +
      `<div class="list">${lists.slice(0, 6).map((x, i) => item(x, i, 'playlist')).join('')}</div>` : '') + '</section>';

    // one player, one room: its volume and the steps
    const id = this.mediaId(), ps = this.st(id), v = ps && ps.attributes.volume_level != null ? Math.round(ps.attributes.volume_level * 100) : 0;
    const step = Math.round(this.mcfg().volumeStep * 100);
    const pls = this.players();
    // the players as a typographic list, one row each with its level (never a row of pills)
    const WORD = { playing: 'media.plays', paused: 'media.paused', idle: 'media.idle', off: 'state.off', unavailable: 'state.offline', unknown: 'state.offline' };
    const lvl = pid => { const q = this.st(pid), l = q && q.attributes.volume_level; return l != null ? `${Math.round(l * 100)}\u202F%` : WORD[q && q.state] ? this.tt(WORD[q.state]) : ''; };   // number and % stay together; a player without a volume says its state, never an empty slot
    const sp = this.shownPlayers(id);
    const more = sp.more ? `<button type="button" class="pmore" data-a="plmore" aria-label="${esc(this.tt('media.more_players', { n: sp.more }))}">${esc(this.tt('media.more_rows', { n: sp.more }))}</button>`
      : this._plAll && sp.rows.length > MEDIA_ROWS ? `<button type="button" class="pmore" data-a="plmore">${this.tt('media.fewer_players')}</button>` : '';
    const pick = pls.length > 1 ? `<div class="list pl" role="group" aria-label="${esc(this.tt('media.players'))}">${sp.rows.map(p => `<button type="button" class="it${p.id === id ? ' on' : ''}" data-k="${esc(`pl-${p.id}`)}" data-a="player" data-p="${esc(p.id)}" aria-pressed="${p.id === id}"><span class="led${p.id === id ? ' on' : ''}"></span><b>${esc(this.nameOf(p.id, p.name))}</b><span class="lv">${lvl(p.id)}</span></button>`).join('')}${more}</div>` : '';
    // the players and the volume are two blocks (`pcol`, `vcol`): a wide grafit-media puts the volume under the transport
    // and the players on the other side. The volume always names its player, also next to a switcher.
    const name = this.mediaName();
    const state = !active ? this.tt('media.idle') : m.playing ? this.tt('media.plays') : this.tt('media.paused');
    const room = `<div class="room">${pick ? '' : `<div class="rh"><div><h3 style="--lw:${longestWord(name)}">${esc(name)}</h3><span class="cap">${state}</span></div></div>`}` +
      `<div class="vol"><div class="n"><b data-vn="${esc(id)}" data-tw>${v}</b><u>\u202F%</u></div>` +
      `<div class="slider" data-slider="${esc(id)}" role="slider" tabindex="0" aria-label="${esc(this.tt('media.volume_of', { name }))}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${v}"><i class="trk"></i><i class="fill" style="width:${v}%"></i><div class="key th" style="left:${v}%"></div></div></div></div>`;
    const rooms = `<section>${pick ? `<div class="pcol${sp.more ? ' fill' : ''}"><div class="hd"><span class="cap">${this.tt('media.players')}</span></div>${pick}</div>` : ''}` +
      `<div class="vcol"><div class="hd"><span class="cap">${this.tt('media.volume')}</span>${pick ? `<span class="cap">${esc(name)}</span>` : ''}</div>${room}` +
      `<div class="both"><div class="stp"><div class="hd"><span class="cap">${this.tt('media.steps_each', { step })}</span></div><div class="k2">` +
      `<button type="button" class="key" data-a="vol" data-p="-1" aria-label="${this.tt('media.quieter')}">${ICON.volDown}<span class="lb">${this.tt('media.quieter')}</span></button>` +
      `<button type="button" class="key" data-a="vol" data-p="1" aria-label="${this.tt('media.louder')}">${ICON.volUp}<span class="lb">${this.tt('media.louder')}</span></button></div></div>` +
      `<button type="button" class="key off" data-a="music-off" aria-label="${this.tt('state.off')}">${MUSIK_POWER}<span class="lb">${this.tt('state.off')}</span></button></div></div></section>`;
    // the card picker's tile: art, title, artist and the transport row (a full player list and the volume made it 1200 px tall)
    return { main: `<main class="mu${pick ? ' sw' : ''}">${np}${this.pickerTile ? '' : listsHtml + rooms}</main>` };
  },

  // called every second while Musik is shown: only the progress bar moves, no re-render
  tickMusik() {
    const m = this.media();
    if (!m || !m.playing || m.station >= 0) return;
    const p = this.progress(m.a);
    if (!p) return;
    const bar = this.root.querySelector('[data-prog]'), t = this.root.querySelector('[data-pos]');
    if (bar) setProg(bar, +(p.pos / p.dur * 100).toFixed(2));
    if (t) t.textContent = mmss(p.pos);
  },

  // the release call from data attributes (default: room volume); data-zero names the service used at 0
  sliderSend(el, v) {
    const id = el.dataset.slider;
    const [dom, svc] = (v === 0 && el.dataset.zero || el.dataset.rel || 'media_player.volume_set').split('.');
    const data = { entity_id: id };
    if (!(v === 0 && el.dataset.zero)) data[el.dataset.key || 'volume_level'] = el.dataset.key ? v : v / 100;
    this.call(dom, svc, data);
  },
  // the keyboard on a slider: arrows step by 5, PageUp and PageDown by 10, Home and End jump; one call per key
  sliderKey(ev, el) {
    const d = { ArrowRight: 5, ArrowUp: 5, ArrowLeft: -5, ArrowDown: -5, PageUp: 10, PageDown: -10 }[ev.key];
    const cur = +el.getAttribute('aria-valuenow') || 0;
    const v = ev.key === 'Home' ? 0 : ev.key === 'End' ? 100 : d == null ? null : clamp(cur + d, 0, 100);
    if (v == null) return;
    ev.preventDefault();
    if (v === cur) return;
    el.querySelector('.fill').style.width = `${v}%`;
    el.querySelector('.th').style.left = `${v}%`;
    el.setAttribute('aria-valuenow', v);
    const n = this.root.querySelector(`[data-vn="${el.dataset.slider}"]`);
    if (n) setNum(n, String(v));
    this.sliderSend(el, v);
  },
  // slider drag: DOM only while dragging, one volume_set on release
  sliderDown(ev, el) {
    const id = el.dataset.slider;
    const rect = el.getBoundingClientRect();
    const set = x => {
      const v = Math.round(clamp((x - rect.left) / rect.width, 0, 1) * 100);
      el.querySelector('.fill').style.width = `${v}%`;
      el.querySelector('.th').style.left = `${v}%`;
      el.setAttribute('aria-valuenow', v);
      const n = this.root.querySelector(`[data-vn="${id}"]`);
      if (n) setNum(n, String(v));   // not tweened while dragging, and the tween target follows the finger
      return v;
    };
    this._drag = true;
    el.classList.add('drag');      // fill and thumb follow the finger without the glide
    let v = set(ev.clientX);
    try { el.setPointerCapture(ev.pointerId); } catch (e) { /* older WebView */ }
    const move = e => { v = set(e.clientX); };
    const detach = () => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      this._dragAbort = null;
      this._drag = false;
    };
    this._dragAbort = detach; // a demo switch ends the drag without the release call
    const up = () => {
      detach();
      el.classList.remove('drag');
      this.sliderSend(el, v);
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  },
};

const MUSIK_ACTIONS = {
  plmore() { this._plAll = !this._plAll; this.invalidate(); },
  // the switcher: another player, with nothing pending from the one before
  player(p) {
    if (!this.players().some(x => x.id === p) || p === this.mediaId()) return;
    this._mp = p;
    this._pending = null;
    this.invalidate();
  },
  radio(p) {
    const i = +p, m = this.media(), f = this.stations()[i];
    if (!f) return;
    // a stream needs a while to start: say so at once, or the second tap stops what is just starting
    this._lastStation = i;
    const stop = this.favOn(f);
    this._pending = { i, t: Date.now(), stop };
    if (stop) this.call('media_player', 'media_stop', { entity_id: this.mediaId() });
    else this.startFav(f);
  },
  playlist(p) {
    const f = this.playlists()[+p];
    if (!f) return;
    if (this.favOn(f)) this.call('media_player', 'media_stop', { entity_id: this.mediaId() });
    else this.startFav(f);
  },
  mp(p) { this.call('media_player', p, { entity_id: this.mediaId() }); },
  shuffle(p) { this.call('media_player', 'shuffle_set', { entity_id: this.mediaId(), shuffle: p === '1' }); },
  repeat(p) { this.call('media_player', 'repeat_set', { entity_id: this.mediaId(), repeat: p }); },
  // p is -1 or 1: one configured step down or up
  vol(p) {
    const s = this.st(this.mediaId()), v = s && s.attributes.volume_level != null ? s.attributes.volume_level : 0;
    this.call('media_player', 'volume_set', { entity_id: this.mediaId(), volume_level: clamp(Math.round((v + Math.sign(+p) * this.mcfg().volumeStep) * 100) / 100, 0, 1) });
  },
  'music-off'() { this.call('media_player', 'media_stop', { entity_id: this.mediaId() }); },
};

const MediaView = Musik;
const MEDIA_PENDING_MS = 45000;   // longest wait for a stream to start or stop before the hint goes away

// grafit-media: the Musik view as a card on any dashboard, N players with a switcher (spec 5, 6.6)
class GrafitMedia extends GrafitElement {
  static normalize(raw) { return normalizeMedia(raw); }
  static get GRID() { return { columns: 12, min_columns: 6, max_columns: 12, rows: 'auto', min_rows: 3, max_rows: 8 }; }   // a full section column; the content sets the height (4 fixed rows clipped it)
  static cardSize() { return 4; }
  static getStubConfig() { return { type: 'custom:grafit-media' }; }
  // numeric rows in the grid options (what HA writes when the card is resized) give the card a box of known height (85-host.js)
  setConfig(raw) { this._gridOptions = raw && raw.grid_options; super.setConfig(raw); }
  hostFixed() { return Host.hostFixed.call(this); }
  get pickerTile() { return keyInPicker(this, ['hui-card-picker']); }
  watch() { return this.players().map(p => p.id); }
  shell() { return BASE_REGION('main'); }
  regions() { return { main: this.viewMusik().main }; }
  render() { if (this.pickerTile) pickerTop(this); this.toggleAttribute('data-fixed', this.hostFixed()); super.render(); this.fitPlayers(); Host.hostPrune.call(this); }
  // two columns: the player list shows as many rows as the left column is tall ('+N' only for the rest); the rows
  // then share the few pixels left over. One column, or an expanded list: the default count.
  fitPlayers() {
    const pc = this.root.querySelector('.pcol'), np = this.root.querySelector('.np'), pl = pc && pc.querySelector('.pl');
    if (!pl || this._plAll) return;
    const fill = pc.classList.contains('fill'), rows = [...pl.querySelectorAll('button.it')];
    pc.classList.remove('fill');   // measure the natural row height, not the stretched one
    const box = e => e.getBoundingClientRect(), fav = this.root.querySelector('.mu > section:nth-child(2) > :last-child');
    let want;
    if (rows.length > 1 && box(pc).left > box(np).left + 100) {
      const pitch = (box(rows[rows.length - 1]).bottom - box(rows[0]).top + 8) / rows.length;
      const avail = Math.max(box(this.root.querySelector('.both')).bottom, fav ? box(fav).bottom : 0) - box(rows[0]).top - 4;
      const total = this.shownPlayers(this.mediaId()).total;
      want = total * pitch - 8 <= avail ? total : Math.max(MEDIA_ROWS_MIN, Math.floor(avail / pitch) - 1);   // one row of the room is the '+N' row
    }
    if (fill) pc.classList.add('fill');
    if (want !== this._fitRows && want !== this._fitPrev) { this._fitPrev = this._fitRows; this._fitRows = want; this.invalidate(); }
  }
  started() {
    this.screenEl.classList.add('v-musik', 'v-media');
    const down = e => { const s = e.target.closest && e.target.closest('[data-slider]'); if (s) { e.preventDefault(); this.sliderDown(e, s); } };
    this.root.addEventListener('pointerdown', down);
    const key = e => { const s = e.target.closest && e.target.closest('[data-slider]'); if (s) this.sliderKey(e, s); };
    this.root.addEventListener('keydown', key);
    const tick = setInterval(() => {
      this.tickMusik();
      if (this._pending && Date.now() - this._pending.t > MEDIA_PENDING_MS) { this._pending = null; this.invalidate(); }
    }, 1000);
    this._offs.push(() => { this.root.removeEventListener('pointerdown', down); this.root.removeEventListener('keydown', key); clearInterval(tick); });
  }
}
// the mixin first, then what is specific to this card (own config, card language)
Object.assign(GrafitMedia.prototype, Musik, { st: Data.st, sv: Data.sv, nameOf: Data.nameOf, mcfg() { return this._cfg; }, tt(key, vars) { return this.t(key, vars); } });
GrafitMedia.prototype.actions = Object.assign(Object.create(GrafitElement.prototype.actions), MUSIK_ACTIONS);
