// ---------- shared header and the Jetzt view (morning, day, evening) ----------
// the count at the end of an agenda head: the number and its word apart, a narrow head keeps the number only (pages.css)
const capEnd = txt => { const m = /^(\d+)(\s[\s\S]*)$/.exec(String(txt)); return `<span class="cap cnt">${m ? `${m[1]}<span class="cw">${m[2]}</span>` : txt}</span>`; };
// 'Morgen · Mittwoch': the weekday sits in .wd, which fitWords drops (data-nowd on the head) only when the heading does not fit with it
const tomorrowHead = (v, tmr) => `${tv(v, 'agenda.tomorrow')}<span class="wd"> · <b>${dayIn(v, tmr)}</b></span>`;
// a calendar that is named like the entry or like its own heading adds nothing to the line below the title
const sameName = (a, b) => { const k = x => String(x || '').toLowerCase().replace(/\s*(kalender|calendar)$/, '').trim(); return !!k(a) && k(a) === k(b); };
// a whole degree, real minus: the Home masthead figure and the wall status pairs
// "Di 24." for a micro card: the short weekday and the day of the month, whatever the locale puts between them
const dateShort = (v, now) => new Intl.DateTimeFormat(v.lng || 'de', { weekday: 'short', day: 'numeric' }).format(now).replace(/^(\S+?)\.?,?\s+/, '$1 ');
// a number keeps its unit and the last word of a line keeps its predecessor: no '67 / %' and no lone 'an.'
const glue = t => String(t).replace(/(\d) (%|°C|°F)/g, '$1\u202F$2').replace(/ (\S+)$/, '\u00A0$1');
const wholeDeg = v => numText(String(Math.round(v)));
const mark = src => `<span class="mark ${src}"></span>`;
const srcCap = e => `<span class="src">${mark(e.src)}${sameName(e.srcName, e.title) ? '' : `<span class="cap" title="${esc(e.srcName)}">${esc(e.srcName)}</span>`}</span>`;
// agenda nodes are keyed by what they show, so a passed appointment rises out and the next one in, instead of a rewrite in place
const evId = e => `${e.title}|${e.start instanceof Date ? e.start.getTime() : e.start}`;
// every agenda entry opens its details (data-p finds it again in the agenda of its day, see evFind)
const evFx = (kind, e) => `data-k="${esc(`${kind}-${evId(e)}`)}" data-in="rise" data-out="fade" data-a="ev-open" data-p="${esc(`${e.src}|${evId(e)}`)}"`;
const by = a => `data-k="${esc(`by-${[a.media_artist, a.media_album_name].filter(Boolean).join(' · ')}`)}" data-in="rise" data-out="fade"`;
const heroH2 = e => `<h2>${e.allDay ? '' : `<span>${hm(e.start)}</span>`}<span class="tt">${esc(e.title)}</span></h2>`; // time and title are two columns: a wrapped title hangs under its own first line
// the time column of a row: the time, or the all-day mark (a list of all-day entries has no column, so its meta line carries the mark, see rowSub)
const evTime = (v, e) => (e.allDay ? tv(v, 'agenda.all_day') : hm(e.start));
// a list of all-day entries has no times to align: it drops the time column instead of indenting every title
const rowsCls = evs => (evs.some(e => !e.allDay) ? 'rows' : 'rows nt');
// the text part of a meta line sits in .tx: it shrinks and ends in an ellipsis, the marks and badges beside it keep their size
const tx = h => `<span class="tx">${h}</span>`;
// the longest start of a text (cut at a word) that fits, closed by one ellipsis: trailing punctuation goes first, a CSS ellipsis alone would follow a full stop (".…")
const clipText = (full, fits) => {
  if (fits(full)) return full;
  const cuts = [...full.matchAll(/\s+/g)].map(m => m.index), end = i => `${full.slice(0, cuts[i]).replace(/[\s.,;:!?\-\u2013\u2014]+$/, '')}…`;
  let lo = 0, hi = cuts.length - 1, best = '…';
  while (lo <= hi) { const mid = (lo + hi) >> 1; if (fits(end(mid))) { best = end(mid); lo = mid + 1; } else hi = mid - 1; }
  return best;
};
const rowSub = (v, e, nt) => `${srcCap(e)}${tx(nt && e.allDay ? `${tv(v, 'agenda.all_day')}${e.sub ? ` · ${esc(e.sub)}` : ''}` : esc(e.sub))}`;
const agendaRow = (v, e, h, nt) => `<button type="button" class="row" ${evFx('row', e)}><span class="h${e.allDay ? ' ad' : ''}">${h}</span><div><b>${esc(e.title)}</b><small>${rowSub(v, e, nt)}</small></div></button>`;
const subLine = (v, e) => tx([sameName(e.srcName, e.title) ? '' : esc(e.srcName), e.allDay ? tv(v, 'agenda.all_day') : '', esc(e.sub)].map((x, i) => x && `<span class="sg${i ? '' : ' cap'}">${x}</span>`).filter(Boolean).join(' · ')); // the calendar name is the same chip as in the rows

// one layout per agenda list of the Home card, decided from the widest need and read with the flags off (pages.css draws both forms):
// data-wr: some row's chip, calendar name and description do not fit one line, so every row puts the chip on its own line and the description under it;
// data-st: some "Fr 08:00" does not fit the label column, so every row puts the time under the day;
// --tc: a list with an all-day mark widens its label column to the widest label (the mark is longer than a clock time), one column for every row
function fitAgendaLists(root) {
  const lists = [...root.querySelectorAll('.agenda > .rows')], home = l => !!l.closest('.home');   // the flags are the Home view's (pages.css), the label column is every agenda list's
  lists.forEach(l => { l.removeAttribute('data-wr'); l.removeAttribute('data-st'); l.style.removeProperty('--tc'); });
  const over = (l, sel) => [...l.querySelectorAll(sel)].some(x => x.scrollWidth - x.clientWidth >= 1);
  // the label column first (the title width depends on it): as wide as the widest all-day label plus 12 px of air, or the time under the day
  // when that column would take more than 45% of the list. shortcut: no lower bound for a list narrower than one label, the mark then ellipsizes (.h.ad in base.css).
  const column = l => {
    l.style.removeProperty('--tc');
    const w = Math.max(0, ...[...l.querySelectorAll('.row .h.ad')].map(x => x.scrollWidth)) + 12;
    if (w > 72) l.style.setProperty('--tc', `${Math.ceil(w)}px`);
    return w;
  };
  lists.forEach(l => {
    const w = column(l), st = home(l) && (over(l, '.row .h') || (l.clientWidth > 0 && w > l.clientWidth * .45));
    if (st) { l.setAttribute('data-st', ''); column(l); }
  });
  lists.filter(home).forEach(l => l.toggleAttribute('data-wr', over(l, '.row small .tx')));
}

// Jetzt always, Musik with a media player, Wetter with a weather entity
const navOf = (cfg, v) => [['jetzt', tv(v, 'nav.now')], ...(cfg.media ? [['musik', tv(v, 'nav.music')]] : []), ...(cfg.weather ? [['wetter', tv(v, 'nav.weather')]] : [])];

const HomeView = {
  header(active) {
    const cfg = cfgOf(this);
    const nav = navOf(cfg, this).map(([k, l]) => {
      // weather is the last tab and shows only the sky as it is now (the label stays for screen readers)
      const icon = k === 'wetter' && this.wtNavIcon ? this.wtNavIcon() : '';
      const cls = [active === k ? 'on' : '', icon ? 'ic' : ''].filter(Boolean).join(' ');
      return `<a class="${cls}" data-a="nav" data-p="${k}" href="${k}"${active === k ? ' aria-current="page"' : ''}${icon ? ` aria-label="${l}"` : ''}>${icon || l}</a>`;
    }).join('');
    let status;
    if (active === 'musik') {
      const rooms = this.rooms();
      status = this.statusItems('musik', [
        ['c', 'span class="cap"', rooms ? tv(this, 'nav.playing_in') : tv(this, 'nav.music')], ['r', 'b', rooms ? esc(rooms) : tv(this, 'media.idle')], ['s', 'i class="sep"', ''],
        ['t', 'b class="time"', clockSpans(new Date(), ':')]]);
    } else if (active === 'wetter') {
      status = this.wtStatus();
    } else {
      const t = cfg.tempIn ? this.fnum(cfg.tempIn) : null, o = this.outTemp(), rain = cfg.weather ? this.rainSoon(new Date()) : null;
      const door = cfg.door && this.sv(cfg.door.entity);
      // every pair hides when its source is not configured. Rain within the hour takes the room of the indoor temperature.
      status = this.statusItems('jetzt', [
        ...(cfg.tempOut.length || cfg.weather ? [['oc', 'span class="cap"', tv(this, 'nav.outside')], ['ov', 'b data-tw', o != null ? unitJoin(wholeDeg(o), '°C') : '–']] : []),
        ...(rain ? [['rc', 'span class="cap rn"', `${RAIN_DROP}${tv(this, 'nav.rain')}`], ['rv', 'b', tv(this, 'nav.rain_from', { hour: rain.getHours() })]]
          : cfg.tempIn ? [['ic', 'span class="cap"', tv(this, 'nav.inside')], ['iv', 'b data-tw', t != null ? unitJoin(wholeDeg(t), '°C') : '–']] : []),
        ...(cfg.door ? [['dc', 'span class="cap"', esc(cfg.door.name)], ['dv', 'b', door === 'on' ? tv(this, 'state.open') : door === 'off' ? tv(this, 'state.closed') : '–']] : [])]);
    }
    return `<header class="top"><nav class="nav">${nav}<i class="ul" data-k="ul" data-keep></i></nav><div class="slot"><div class="status">${status}</div></div></header>`;
  },

  // header status as keyed items per view: switching tabs crossfades them
  statusItems(view, items) {
    return items
      .map(([k, tag, html]) => { const [name, ...rest] = tag.split(' '); return `<${name} ${rest.join(' ')} ${fx(`${view}-${k}`)}>${html}</${name}>`; }).join('');
  },

  clockBlock(now, inner) {
    const day = dayStart(now);
    const kw = tv(this, 'agenda.week', { n: isoWeek(now) });
    const cap = this.holidayLike(day) && now.getDay() % 6 ? tv(this, 'agenda.holiday_week', { week: kw }) : kw;
    return `<section class="clock"><div class="digits">${clockSpans(now)}</div>` +
      `<div class="date"><span><span class="dl">${dateIn(this, now)}</span><span class="ds">${dateShort(this, now)}</span></span><span class="cap">${cap}</span></div>${inner}</section>`;
  },

  viewJetzt(ph) {
    const cfg = cfgOf(this), now = new Date(), today = dayStart(now), tmr = dayStart(addDays(now, 1));
    // weather: today from now on; in the evening it is about tomorrow
    const evening = ph === 'abend';
    let wx = '';
    if (cfg.weather) {
      const w = evening ? this.weatherSentence(tmr, { tomorrow: true }) : this.weatherSentence(today, { from: now });
      const o = this.outTemp(), t = o != null ? Math.round(o) : null; // the same measured value as the header
      wx = `<div class="wx"><div class="t" data-tw>${t != null ? `${t}°` : ''}</div><p>${esc(w.text)}</p></div>`;
    }
    // wall and panel: the measured fit (homeSettle) drops blocks lowest rank first: energy, controls, agenda. The scenes are
    // the key row of the v1 view and stay.
    const size = this.size || {}, sig = [size.contentW, size.contentH, ph].join('|');
    if (this._v1Sig !== sig) { this._v1Sig = sig; this._v1Cut = 0; this._v1Rows = null; }
    const cut = this._v1Cut || 0;
    this._cutFloor = cut >= 3;
    const controls = cut >= 2 ? '' : [this.lowerLeft(), this.lightsBlock()].join('');
    return {
      clock: this.clockBlock(now, wx),
      agenda: cut >= 3 || !cfg.sections.agenda ? '' : !cfg.calendars.length ? this.hoursOnly(now) : evening ? this.agendaAbend(now, tmr) : this.agendaToday(now, tmr),
      scenes: this.scenes(ph),
      controls: controls ? `<section class="controls">${controls}</section>` : '',
      energy: cut >= 1 ? '' : this.energyBlock(),
    };
  },

  // ---------- Home blocks from the household plan (spec 4.1 and 6.3) ----------
  // Pure of ctx (the RenderCtx of the base element): regions are HTML per region name, '' hides one. A card without a plan
  // (the v1 element) keeps the v1 view above.
  homeEnergy() { const h = this.plan && this.plan.home; return h && h.energy ? h.energy : cfgOf(this).energy; },

  homeShell() {
    return `<div class="home">${HOME_REGIONS.map(k => `<div class="rg" data-r="${k}"${k === 'attn' ? ' aria-live="polite"' : ''}></div>`).join('')}</div>`;
  },

  // outside temperature: the median of the plan's outdoor readings, else the weather entity (rule G10)
  homeOutdoor(ctx) {
    const vals = ctx.plan.home.outdoor.map(r => homeReading(ctx.hass, r)).filter(v => v != null).sort((a, b) => a - b);
    if (vals.length) return vals.length % 2 ? vals[(vals.length - 1) / 2] : (vals[vals.length / 2 - 1] + vals[vals.length / 2]) / 2;
    return homeReading(ctx.hass, { entity: ctx.plan.home.weather, attr: 'temperature' });
  },

  // the masthead texts: the weather sentence with the outside temperature, and the house sentence
  homeMastParts(ctx) {
    const { plan, hass, now, phase, lng } = ctx, today = dayStart(now), tmr = dayStart(addDays(now, 1));
    const w = plan.home.weather ? (phase === 'evening' ? this.weatherSentence(tmr, { tomorrow: true }) : this.weatherSentence(today, { from: now })) : null;
    const split = mastPeopleSplit(lng, mastheadFacts(plan, hass, now, phase));
    let mast = split.text, mastPeople = split.people, mastRest = split.rest;
    // a wall shows a sentence under its clock even when the house has nothing to say: the greeting of the phase
    if (!mast && !w && ctx.host === 'wall') { mast = ctx.t(`nav.greet_${phase}`); mastPeople = ''; mastRest = mast; }
    return { o: this.homeOutdoor(ctx), wx: w ? w.text : null, mast, mastPeople, mastRest };
  },

  homeMasthead(ctx, parts) {
    const { o, wx, mast, mastPeople, mastRest } = parts || this.homeMastParts(ctx);
    const w = wx == null ? '' : `<div class="wx"><div class="t" data-tw>${o != null ? `${wholeDeg(o)}°` : ''}</div><p>${esc(wx)}</p></div>`;
    // the people clause opens the people sheet (plain text on e-ink); the rest of the sentence stays text
    let inner = esc(mast);
    if (mast && mastPeople) {
      const who = ctx.screen === 'eink' ? esc(mastPeople) : `<a class="mast-pp" data-a="people" role="button" tabindex="0" aria-haspopup="dialog">${esc(mastPeople)}</a>`;
      inner = who + (mastRest ? ` ${esc(mastRest)}` : '');
    }
    return this.clockBlock(ctx.now, `${w}${mast ? `<p class="mast">${inner}</p>` : ''}`);
  },

  // the attention line, re-read at most every 30 s (contracts 7.3). Items are cached with the language and phase they were built for.
  homeAttention(ctx) {
    const { plan, hass, now, phase, lng } = ctx, at = now.getTime(), c = this._attn;
    if (c && c.lng === lng && c.phase === phase && c.plan === plan && at >= c.at && at - c.at < HOME_ATTN_MS) return c.out;
    const persons = plan.home.persons.map(id => hass.states[id]).filter(Boolean);
    const rain = plan.home.weather && this.rainSoon ? !!this.rainSoon(now) : false;
    const items = attentionItems(plan, hass, now, { phase, nobodyHome: persons.length > 0 && persons.every(s => s.state !== 'home'), rainWithin1h: rain, screen: ctx.screen, todoDue: {} });
    const line = attentionLine(lng, items);
    let text = line.text, view = items[0] && items[0].view;
    if (!text && phase === 'night' && nightAllClosed(plan, hass)) text = ctx.t('attn.all_closed');
    // a battery line opens the battery sheet on the dashboard (plain text on e-ink), every other line goes to its view
    const bat = !!text && !!items[0] && items[0].kind === 'battery_low';
    const path = esc(homeViewPath(plan, view)), tag = bat ? (ctx.screen === 'eink' ? 'p' : 'a') : view && view !== 'home' ? 'a' : 'p';
    const go = bat ? (tag === 'a' ? ' data-a="batteries" role="button" tabindex="0" aria-haspopup="dialog"' : '') : tag === 'a' ? ` data-a="nav" data-p="${path}" href="${path}"` : '';
    const out = text ? `<${tag} class="attn${line.band ? ' band' : ''}" data-k="attn"${go}>${esc(text)}</${tag}>` : '';
    this._attn = { at, lng, phase, plan, out };
    return out;
  },

  // lead by phase: today's agenda (morning, day), tonight and tomorrow (evening); at night the night view takes over
  homeLead(ctx, rows) {
    const { plan, now, phase } = ctx, tmr = dayStart(addDays(now, 1));
    if (phase === 'night') return '';
    // a wall whose lead is at its estimated top may have grown more rows by measurement (homeSettle)
    this._homeLeadTop = rows >= HOME_LEAD_ROWS && ctx.host !== 'card';
    this.homeRows = this._homeLeadTop ? rows + (this._homeExtra || 0) : rows;
    this.homeMore = ctx;   // every host counts what its agenda leaves out under the list, so the head count and the list agree
    try {
      if (!plan.home.calendars.length) return this.hoursOnly(now);
      return phase === 'evening' ? this.agendaAbend(now, tmr) : this.agendaToday(now, tmr);
    } finally { this.homeRows = null; this.homeMore = null; }
  },

  // the keys of the plan that belong to the phase (KeyRef.phases null = always)
  // a phase none of the keys belongs to shows all of them: a plan with keys never renders without a key row
  homeKeyRefs(ctx) {
    const all = ctx.plan.home.keys, now = all.filter(k => !k.phases || !k.phases.length || k.phases.includes(ctx.phase));
    return now.length ? now : all;
  },

  // keys per row: the size step's count; on a wall a key keeps room for a long name ("Luftfeuchte Wohnzimmer", 9.5 body
  // sizes), so a narrow column (the right half of a square wall) or a wide step on a small panel holds fewer. Cards follow the spec's count.
  homeKeyCols(ctx) {
    const { size } = ctx, n = size.perRow[1];
    if (!(size.contentW > 0)) return n;
    const b = size.body, inner = size.contentW - 64;
    // a key needs 80 px for its name and 8 px between keys: a box of three grid columns, or a page at 200 % zoom, holds one
    const room = Math.max(1, Math.floor((inner + 8) / 88));
    if (ctx.host === 'card') return Math.min(n, room);
    const w = size.shape === 'square' ? (inner - b * 1.8) / 2 : inner;
    return Math.max(1, Math.min(n, Math.max(Math.min(2, room), Math.floor((w + b * 0.6) / (b * 9.5 + b * 0.6)))));
  },

  // sibling keys show what tells them apart (the shared leading words go but the last one)
  homeSiblings(models) {
    const shown = nameSiblings(models.map(m => m.name));
    return models.map((m, i) => (shown[i] === m.name ? m : { ...m, name: shown[i] }));
  },

  // While arranging (arrange.md 8.4) the row shows every key of the plan whatever the phase, in the order Arrange holds; keys of another phase are faded
  // and one line under the row says so. The keys are movable (keysArrange, attached after the render).
  homeKeys(ctx, rows) {
    if (this._arr && this.root && this.root.querySelector('.homekeys [data-arr="lifted"]') && this._keysHtml) return this._keysHtml;   // a lifted key stays put until the drop
    const arr = this._arr, all = ctx.plan.home.keys, now = new Set(this.homeKeyRefs(ctx).map(k => k.entity));
    let refs = arr ? all : this.homeKeyRefs(ctx);
    if (arr) {
      const ids = all.map(k => k.entity), ord = Arrange.order('favorites', null, ids);
      if (ord !== ids) refs = orderMerge(ord, ids).map(id => all.find(k => k.entity === id));
    }
    const cols = this.homeKeyCols(ctx), cap = arr ? refs.length : Math.max(1, rows) * cols;
    if (!refs.length) return '';
    // a single key over the cap shows instead of a "+1 weitere" row
    const shown = refs.slice(0, refs.length - cap === 1 ? refs.length : cap), more = refs.length - shown.length;
    const tail = more > 0 ? this.homeMoreRow(ctx, more) : '';
    const role = arr ? ctx.t('arrange.role') : '';
    const models = this.homeSiblings(shown.map(k => keyModel(ctx.kctx, k.entity))).map(m => (arr ? { ...m, arr: role, faded: !now.has(m.id) } : m));
    const fadedNote = arr && models.some(m => m.faded) ? `<p class="arr-note" style="margin:8px 0 0;font-size:13px;color:var(--secondary-text-color)">${esc(ctx.t('arrange.other_phase'))}</p>` : '';
    if (arr) this._later(0, () => keysArrange(this, {
      region: '[data-r="keys"]', grid: () => this.root.querySelector('.homekeys'), cols: () => parseInt(this.root.querySelector('.homekeys').style.getPropertyValue('--per-row'), 10) || 1,
      full: () => Arrange.order('favorites', null, (Arrange.base && Arrange.base.favorites) || all.map(k => k.entity)),
      commit: full => Arrange.commit('favorites', null, full),
    }));
    else if (this._keysOff) this._later(0, () => keysArrange(this, {}));   // arranging ended: detach
    return (this._keysHtml = `<div class="homekeys" style="--per-row:${cols}">${models.map(keyHtml).join('')}${tail}</div>${fadedNote}`);
  },

  // "Jetzt an": one line per area that has something on, open or running (room facts, sentence rules of spec 11a)
  homeOnList(ctx) {
    const { plan, hass, now, lng } = ctx, out = [];
    for (const id of plan.roomOrder) {
      const room = plan.rooms[id], text = room && sentence(lng, 'room', roomFacts(plan, room, hass, now));
      if (text) out.push({ id, name: room.name, text });
    }
    return out;
  },
  // the shared "+N weitere" row under a list or a grid, one tap to the rooms view
  homeMoreRow(ctx, n, view = 'rooms') {
    const rooms = ctx.plan.views.find(v => v.id === view);
    return `<button type="button" class="homemore"${rooms ? ` data-a="nav" data-p="${esc(rooms.path)}"` : ''}>${esc(ctx.t('nav.more_n', { n }))}</button>`;
  },
  homeOn(ctx, list, rows) {
    if (!list.length || rows < 1) return '';
    const shown = list.slice(0, rows), more = list.length - shown.length;
    const row = r => {
      const go = r.id !== 'home' && r.id[0] !== '_', path = esc(`room-${r.id}`), tag = go ? 'a' : 'div';
      return `<${tag} class="row" data-k="on-${esc(r.id)}"${go ? ` data-a="nav" data-p="${path}" href="${path}"` : ''}>` +
        `<div><b>${esc(r.name)}</b><small>${tx(esc(glue(r.text)))}</small></div></${tag}>`;
    };
    return `<section class="on"><div class="head"><span class="cap">${ctx.t('nav.on_now')}</span></div>` +
      `<div class="rows nt">${shown.map(row).join('')}</div>${more > 0 ? this.homeMoreRow(ctx, more) : ''}</section>`;
  },

  // views folded out of the header tabs (rule R1) as one line
  homeAlso(ctx) {
    const links = ctx.plan.views.filter(v => v.folded).map(v => [ctx.t(v.title), v.path]).filter(([name]) => name);
    return links.length ? `<p class="also"><span class="cap">${ctx.t('nav.also')}</span> ${links.map(([n, p]) => `<a data-a="nav" data-p="${esc(p)}" href="${esc(p)}">${esc(n)}</a>`).join('')}</p>` : '';
  },

  // wall: the word tab line (rule R4), at most five, the rest under "Mehr"
  // the wall head: the tab words and the status pairs (outside, inside) as one model for the markup and the width estimate
  homeHeadModel(ctx) {
    const { tabs, more } = homeTabs(ctx.plan);
    const o = this.homeOutdoor(ctx), inn = ctx.plan.home.indoor && homeReading(ctx.hass, ctx.plan.home.indoor);
    const read = [['oc', 'nav.outside', o], ['ic', 'nav.inside', inn]].filter(x => x[2] != null).map(([k, w, v]) => ({ k, cap: ctx.t(w), val: unitJoin(wholeDeg(v), '°C') }));
    // no reading to show: the status line names the weekday instead of staying empty
    const day = { k: 'dc', cap: ctx.t('agenda.today'), val: new Intl.DateTimeFormat(ctx.lng, { weekday: 'long' }).format(ctx.now) };
    return { tabs: [...tabs.map(v => ({ v, label: ctx.t(HOME_TAB_WORD[v.id] || v.title) })), ...(more.length ? [{ v: null, label: ctx.t('nav.more') }] : [])],
      status: read.length ? read : [day] };
  },

  // does the status line wrap under the tabs (pages.css lets .top wrap)? Glyph widths measured at 1280: a tab letter is
  // .62 body sizes, a status caption letter 13.5 px (15 px caps), a value letter .69 body sizes.
  homeHeadWraps(ctx, m) {
    const b = ctx.size.body, inner = (ctx.size.contentW || 0) - 64;
    if (!m.status.length || !(inner > 0)) return false;
    const nav = m.tabs.reduce((w, t) => w + t.label.length * b * 0.62 + b * 1.8 + 8, 0) - 8;
    const status = m.status.reduce((w, x) => w + x.cap.length * 13.5 + 12 + x.val.length * b * 0.69 + 22, 0) - 22;
    return (nav + status + b * 1.4) * 1.05 > inner;
  },

  homeHead(ctx, m) {
    if (ctx.host !== 'wall') return '';
    m = m || this.homeHeadModel(ctx);
    const a = ({ v, label }) => (v
      ? `<a class="${v.id === 'home' ? 'on' : ''}" data-a="nav" data-p="${esc(v.path)}" href="${esc(v.path)}"${v.id === 'home' ? ' aria-current="page"' : ''}>${esc(label)}</a>`
      : `<a data-a="more" href="#more">${esc(label)}</a>`);
    const status = m.status.map(x => `<span class="cap" data-k="${x.k}">${x.cap}</span><b data-tw>${x.val}</b>`).join('');
    return `<header class="top"><nav class="nav">${m.tabs.map(a).join('')}</nav><div class="slot"><div class="status">${status}</div></div></header>`;
  },

  // Estimated block heights in px from the size step (b = the body size); fillByRank decides what stays. Each block
  // carries the gap above it (.9 b, the margin of .rg in pages.css). The constants are the rendered heights of the
  // blocks measured at three body sizes, the text lines are counted from the text length at .55 em per glyph. The
  // arrangement matters: on a wide screen the lead stands beside masthead and attention, so only what it adds below
  // them costs height; on a square one it stands beside the keys (spec 6.3).
  // shortcut: the glyph width is a mean and the energy footer an upper bound, upgrade by measuring the rendered regions.
  homeFit(ctx, have) {
    const { size } = ctx, b = size.body, G = b * 0.9, flow = ctx.host === 'card';
    const wide = size.shape === 'wide' && !flow, square = size.shape === 'square' && !flow;
    const inner = Math.max(1, (size.contentW || 0) - 64);
    const colGap = b * 1.8, col = wide ? (inner - colGap) * (size.w === 'xl' ? 1 / 2.3 : 1.1 / 2.1) : inner;
    const lines = (text, px, w, max = 9) => Math.min(max, Math.max(1, Math.ceil(String(text || '').length * px * 0.55 / Math.max(1, w))));
    const txt = h => (typeof h === 'string' ? h.replace(/<[^>]*>/g, '') : '');
    // wx and mast are the masthead texts; left out, one line of each is assumed, null or '' means the line is not there
    const hasWx = have.wx !== null, hasMast = have.mast === undefined || !!have.mast;
    const mastH = size.clock * 0.8 + b * 2.5 + G + (hasWx ? b * 1.2 + Math.max(b * 2.2, lines(have.wx, b * 1.1, col - b * 5) * b * 1.43) : 0)
      + (hasMast ? b * 0.6 + lines(have.mast, b * 1.05, col) * b * 1.37 : 0);
    const attnH = have.attn ? G + Math.max(48, lines(txt(have.attn), b * 1.1, col - b, 2) * b * 1.43 + b * 0.4 + 8) : 0;
    const head = ctx.host === 'wall' ? b * 3.4 + 2 + (have.headWrap ? b * 2.4 : 0) : 0;
    const key = Math.max(size.key, 48), keyRow = key + b * 0.6, keysH = G + key;
    const row = b * 2.1 + 33, onRow = b * 2.1 + 40;
    const side = wide ? mastH + attnH : 0, cost = h => Math.max(0, h - side);
    // the lead: gap, caption, first entry (two title lines), then the rows below it
    const leadH = r => G + b * 1.6 + b * 6.1 + (r ? b + r * row : 0);
    const lead = Array.from({ length: HOME_LEAD_ROWS + 1 }, (_, r) => leadH(r));
    const leadCost = lead.map(h => (square ? Math.max(0, h - keysH) : cost(h)));
    const on = Array.from({ length: Math.min(have.on, HOME_ON_ROWS) + 1 }, (_, r) => (r ? G + b * 1.2 + r * onRow : 0));
    const footCols = typeof have.foot === 'number' ? have.foot : 3, perFoot = Math.max(1, Math.floor((inner + b * 2) / (b * 13)));
    const blocks = [{ id: 'head', rank: 0, h: head, must: true }, { id: 'masthead', rank: 1, h: mastH, must: true }, { id: 'attn', rank: 2, h: attnH, must: true },
      ...(have.lead ? [{ id: 'lead', rank: 3, h: leadCost[HOME_LEAD_ROWS], shrink: leadCost.slice(0, HOME_LEAD_ROWS) }] : []),
      ...(have.keys ? [{ id: 'keys', rank: 4, h: keysH, must: true }] : []),
      // one key over the row is never folded into a "+1 weitere" row (it would hide less than it costs): that second row stays
      ...(have.keys > this.homeKeyCols(ctx) ? [{ id: 'keys2', rank: 4, h: keyRow, must: have.keys === this.homeKeyCols(ctx) + 1 }] : []),
      ...(have.on ? [{ id: 'on', rank: 5, h: on[on.length - 1], shrink: on.slice(1, -1) }] : []),
      ...(have.also ? [{ id: 'also', rank: 6, h: G + 48 }] : []),
      ...(have.foot ? [{ id: 'foot', rank: 9, h: G + Math.ceil(footCols / perFoot) * b * 4.6 }] : [])];
    // flow (no known height): everything shows. card hosts take their height from the content, so they never cut.
    // 4 px of slack keep a rounding step from scrolling the page.
    const res = fillByRank(blocks, flow || have.full ? 0 : (size.contentH || 0) - 4);
    // the shown height tells which variant was taken; the largest row count with that height wins
    const at = id => res.shown.find(x => x.id === id), last = (list, h) => list.reduce((r, v, i) => (v === h ? i : r), 0);
    const onShown = at('on') ? last(on, at('on').h) : 0;
    return { lead: at('lead') ? last(leadCost, at('lead').h) : null, keyRows: at('keys2') ? 2 : 1, on: onShown, also: !!at('also'), foot: !!at('foot'),
      overflow: res.overflow };
  },

  // the next smaller fit: what the rank ladder drops first (lowest rank), or null when only the must blocks are left
  homeStepDown(f) {
    if (f.foot) return { ...f, foot: false };
    if (f.also) return { ...f, also: false };
    if (f.on > 0) return { ...f, on: f.on - 1 };
    if (f.keyRows > 1) return { ...f, keyRows: 1 };
    if (f.lead != null) return { ...f, lead: f.lead > 0 ? f.lead - 1 : null };
    return null;
  },

  // the estimate minus the steps the measurement asked for (homeSettle); a new situation (size, texts, counts) starts again from the estimate
  // A negative cut grows the fit again (homeSettle): the estimate is only an estimate, a view with room to spare shows more of the chain from `full`
  // (everything the card has) down to the least.
  homeCutFit(fit, sig, full) {
    // the cut of a situation seen before is remembered: a rotation back to a known size renders at the fit it settled on, one layout instead of two
    if (this._homeSig !== sig) { this._homeSig = sig; if (!this._homeCuts || this._homeCuts.size > 24) this._homeCuts = new Map(); this._homeCut = this._homeCuts.get(sig) || 0; this._homeExtra = this._homeCuts.get(`x|${sig}`) || 0; }
    if (this._homeCut < 0 && full) {
      const chain = [full];
      for (let f = this.homeStepDown(full); f; f = this.homeStepDown(f)) chain.push(f);
      const le = (a, b) => (a.lead ?? -1) <= (b.lead ?? -1) && a.keyRows <= b.keyRows && a.on <= b.on && (!a.also || b.also) && (!a.foot || b.foot);
      const at = Math.max(0, chain.findIndex(c => le(c, fit)));
      this._homeTop = at + this._homeCut <= 0;
      fit = chain[Math.max(0, at + this._homeCut)];
    } else this._homeTop = false;
    for (let i = 0; i < this._homeCut; i++) { const n = this.homeStepDown(fit); if (!n) break; fit = n; }
    this._cutFloor = !this.homeStepDown(fit);
    return fit;
  },

  // Measured fit (wall and panel). The estimate of homeFit cannot know the glyph widths of the real font or a caption that
  // wraps, so after a render the view measures itself: while its content is cut it drops one more step of the rank ladder,
  // lowest rank first, and renders again in the same frame. Nothing scrolls and no lower block stays whole above a cut one.
  // a description of the Home card cut by its two-line clamp ends in a clean ellipsis (see clipText), measured on the real box
  homeClipTexts(el) {
    for (const t of el.querySelectorAll('.home .agenda :is(.row small,.first p) .tx')) {
      const w = document.createTreeWalker(t, 4);
      let node = null;
      for (let n = w.nextNode(); n; n = w.nextNode()) if (n.nodeValue.trim()) node = n;
      if (!node) continue;
      const full = node._full != null && node.nodeValue === node._cut ? node._full : node.nodeValue;
      if (node.nodeValue !== full) node.nodeValue = full;   // an untouched text must not dirty the layout: the read below would then force one
      // the first entry's meta is one line (it ellipsizes sideways), a row's description keeps two
      const hero = !!t.closest('.first'), over = () => (hero ? t.scrollWidth - t.clientWidth : t.scrollHeight - t.clientHeight) > 1;
      if (!over()) continue;
      node._full = full;
      node.nodeValue = node._cut = clipText(full, x => { node.nodeValue = x; return !over(); });
      if (node.nodeValue === '…') node.nodeValue = full;   // the first word alone is too long: the CSS ellipsis cuts inside it
    }
  },

  // a row of keys without a state word (scenes) is one anatomy: every key takes the row form (pages.css [data-row]: glyph, name, LED, height from
  // the content). A name that needs more than two lines in it takes one key column off at a time (--per-row as homeKeys sets it), down to one
  // column, also when a word of a name would break inside; a card keeps one try: straight to one column; a lone last key keeps its column width (pages.css); a key with a state word keeps the tile form.
  homeRowKeys(el) {
    for (const g of el.querySelectorAll('.home .homekeys')) {
      const keys = [...g.querySelectorAll('.key[data-a=key]')], set = on => keys.forEach(k => k.toggleAttribute('data-row', on));
      const whole = () => keys.every(k => { const kn = k.querySelector('.kn'); return kn.scrollHeight <= parseFloat(getComputedStyle(kn).lineHeight) * 2.5; });
      const card = this.ctx.host === 'card', per = n => g.style.setProperty('--per-row', n);
      let n = this.homeKeyCols(this.ctx);
      per(n);
      g.removeAttribute('data-one');
      set(keys.every(k => k.querySelector('.kn') && !(k.querySelector('.ks') || { textContent: '' }).textContent.trim()));
      // a name must also fit without a word broken inside ("Abendstim-mung" beside another key): fitWords reads it at the width of the column. A name of one word
      // that hyphenates, or any name with a word cut at the box edge (data-bw), changes the layout; a compound in a longer name may hyphenate at a syllable, as elsewhere
      // in the card.
      // A host that is not a card (a section cell of 3 columns, a wall) goes by this only in a single column, where the tile form adds no row: a 72 px cell left the name 24 px wide and broke "Außer" letter by letter.
      // shortcut: with more columns only a card (it has the height it needs) goes by this; a wall has a measured height budget and the ladder (homeSettle) sheds a rank for a cut word (data-bw) instead:
      // the tile is 38 px taller than the row and one column adds a row, which dropped the agenda of a 390 x 560 phone wall. Upgrade when the wall's ladder can try the columns against its budget.
      const cut = () => keys.some(k => { const hy = k.querySelector('.kn[data-hy]'); return !!k.querySelector('.kn[data-bw]') || (!!hy && !/\s/.test(hy.textContent.trim())); });
      // A wall with more columns first tries columns that are as wide as the longest word of their keys (data-fit, set as a track list): the key beside a long name gives up width, the word stays whole and the row count does not change.
      // shortcut: the columns stop being equal only for this try; when the words do not fit even so, the loop takes a column off, which costs a row of height the wall ladder (homeSettle) then sheds a rank for; upgrade when that ladder can try the columns against its budget.
      const unfit = () => { g.removeAttribute('data-fit'); g.style.removeProperty('grid-template-columns'); };
      const fit = () => {
        const need = new Array(n).fill(0);
        keys.forEach((k, i) => {
          const kn = k.querySelector('.kn'), chrome = k.offsetWidth - kn.clientWidth;
          hyText(kn, t => t.replace(/\u00AD/g, '')); kn.style.width = 'min-content';
          need[i % n] = Math.max(need[i % n], Math.ceil(chrome + kn.offsetWidth));
          kn.style.removeProperty('width');
        });
        g.setAttribute('data-fit', ''); g.style.gridTemplateColumns = need.map(x => `minmax(${x}px,1fr)`).join(' ');
      };
      const split = () => {
        if (typeof fitWords !== 'function') return false;
        unfit(); fitWords(el);
        if (card || n < 2) return cut();
        if (!cut()) return false;
        fit(); fitWords(el);
        if (g.scrollWidth - g.clientWidth < 1 && !cut()) return false;
        unfit(); return true;   // the columns cannot hold the words either: one column less, as a card does
      };
      let read = false, why = 0;
      const step = () => { if (!whole()) return 1; read = true; return split() ? 2 : 0; };
      while (keys.length && keys[0].hasAttribute('data-row') && (why = step())) {
        // data-one only for a name that breaks a word: a card's grid fills by width (pages.css), --per-row alone does not make it one column, and a name that merely needs
        // three lines keeps the columns the width gives it
        if (n > 1) { per(n = card ? 1 : n - 1); if (n === 1 && why === 2) g.setAttribute('data-one', ''); } else set(false);
      }
      if (read && typeof fitWords === 'function') fitWords(el);   // the names are read again at the layout the loop ended with
    }
  },

  homeSettle() {
    const el = this.screenEl, ctx = this.ctx;
    if (el && el.querySelectorAll) { this.homeClipTexts(el); this.homeRowKeys(el); }
    if (this._settling || !el || !(ctx.host === 'wall' || ctx.host === 'panel') || !(ctx.size.contentH > 0)) return;
    const home = el.querySelector(':scope > .home'), v1 = !home && el.classList.contains('v-jetzt');
    if (!home && !v1) return;
    this._settling = true;
    try {
      const boxes = () => (home ? [home, ...home.querySelectorAll('.agenda, .rows')] : [el, ...el.querySelectorAll('main')]);
      // v1: a row of the agenda list that does not fit wraps into a column nobody sees, so the list gets one row less
      for (let i = 0; v1 && i < 6; i++) {
        const rows = el.querySelector('.agenda > .rows');
        if (!rows || rows.scrollWidth - rows.clientWidth <= 1 || !(this.agendaRows() > 0)) break;
        this._v1Rows = this.agendaRows() - 1;
        this.render();
      }
      // the phone hero stacks its time over the title (pages.css); where that costs the agenda its room it goes back to one line before the agenda is dropped
      const flatKey = `f|${this._homeSig}`;
      if (home) home.toggleAttribute('data-flat', !!(this._homeCuts && this._homeCuts.get(flatKey)));
      const unstack = () => {
        if (!home || !this._homeFit || this._homeFit.lead !== 0 || home.hasAttribute('data-flat')) return false;
        home.setAttribute('data-flat', ''); this._homeCuts.set(flatKey, 1);
        return !this.homeClipped(boxes());
      };
      for (let i = 0; i < 24 && this.homeClipped(boxes()) && !this._cutFloor; i++) {
        if (unstack()) break;
        if (home) { this._homeCut = (this._homeCut || 0) + 1; (this._homeCuts || (this._homeCuts = new Map())).set(this._homeSig, this._homeCut); } else this._v1Cut = (this._v1Cut || 0) + 1;
        this.render();
        el.querySelectorAll('*').forEach(n => { if (n._gone) n.remove(); });   // a dropped block leaves at once, its room is needed now
      }
      // room to spare: the estimate left out what the measurement shows to fit. Grow one step at a time until the view is cut, then take
      // the last whole one back; once per situation (the cuts map remembers it)
      const grown = `g|${this._homeSig}`;
      if (home && (this._homeCut || 0) <= 0 && !this._homeCuts.has(grown) && !this.homeClipped(boxes())) {
        this._homeCuts.set(grown, 1);
        while (!this._homeTop) {
          this._homeCut = (this._homeCut || 0) - 1;
          this.render();
          el.querySelectorAll('*').forEach(n => { if (n._gone) n.remove(); });
          if (this.homeClipped(boxes()) && !unstack()) { this._homeCut++; this.render(); break; }
        }
        this._homeCuts.set(this._homeSig, this._homeCut);
      }
      // the agenda lists further entries while the view stays whole and entries are still hidden ("+N weitere"); once per situation
      const more = `x|${this._homeSig}`;
      if (home && this._homeLeadTop && !this._homeCuts.has(more)) {
        while (this._homeExtra < HOME_WALL_ROWS - HOME_LEAD_ROWS && home.querySelector('.agenda .homemore')) {
          this._homeExtra++;
          this.render();
          el.querySelectorAll('*').forEach(n => { if (n._gone) n.remove(); });
          if (this.homeClipped(boxes())) { this._homeExtra--; this.render(); break; }
        }
        this._homeCuts.set(more, this._homeExtra);
      }
    } finally { this._settling = false; }
    if (!this._fontsHooked && document.fonts && document.fonts.ready) {   // glyph widths change when the face arrives: measure again then
      this._fontsHooked = true;
      document.fonts.ready.then(() => { this._homeSig = this._v1Sig = null; this._homeCuts = null; this.invalidate(); });
    }
  },

  // is anything of the boxes cut below its bottom edge? Arriving nodes sit shifted and leaving ones are pinned over the
  // rest, so for the measurement every animation shows its end state and the leaving nodes are out of the layout.
  homeClipped(boxes) {
    // a first look as it stands: arriving nodes only sit lower and leaving ones only add height, so a view that is not cut now
    // is not cut at the end state either, and nothing was touched (no second layout, none after restoring the animations)
    // a key name that can only be shown with a word broken inside (a 50 px key, data-bw) counts as cut: the ladder sheds a rank, the key leaves with it
    if (boxes[0] && typeof boxes[0].querySelectorAll === 'function' && [...boxes[0].querySelectorAll('.homekeys .kn[data-bw]')].some(brokenWord)) return true;   // stand-in boxes in tests have no DOM methods
    if (!boxes.some(b => b.scrollHeight - b.clientHeight > 1)) return false;
    const root = this.screenEl, as = root.getAnimations ? root.getAnimations({ subtree: true }) : [];
    const end = a => { const e = a.effect && a.effect.getComputedTiming().endTime; return Number.isFinite(e) ? e : null; };
    const was = as.map(a => a.currentTime), gone = [...root.querySelectorAll('*')].filter(n => n._gone), shown = gone.map(n => n.style.display);
    as.forEach(a => { const e = end(a); if (e != null) a.currentTime = e; });
    gone.forEach(n => { n.style.display = 'none'; });
    try { return boxes.some(b => b.scrollHeight - b.clientHeight > 1); }
    finally {
      gone.forEach((n, i) => { n.style.display = shown[i]; });
      as.forEach((a, i) => { if (end(a) != null) a.currentTime = was[i]; });
    }
  },

  homeRegions(ctx) {
    const plan = ctx.plan;
    if (!plan) return {};
    const attn = this.homeAttention(ctx), onList = this.homeOnList(ctx), refs = this.homeKeyRefs(ctx), also = this.homeAlso(ctx);
    const energy = ctx.phase === 'night' ? '' : this.energyBlock();
    const parts = this.homeMastParts(ctx), head = ctx.host === 'wall' ? this.homeHeadModel(ctx) : null;
    const footCols = (energy.match(/<div class="batts"|<div><(?:span class="cap now"|div class="mh")/g) || []).length;
    const sig = [ctx.size.contentW, ctx.size.contentH, ctx.phase, ctx.lng, attn, parts.wx, parts.mast, refs.length, onList.length, !!also, footCols, this.agenda ? Math.min(this.remaining(ctx.now).length, HOME_WALL_ROWS + 1) : 0].join('|');   // the entries today: a calendar that answers late asks for a new measurement
    const have = { attn, lead: ctx.phase !== 'night', keys: refs.length, on: onList.length, also: !!also, foot: energy ? Math.max(1, footCols) : 0,
      wx: parts.wx, mast: parts.mast, headWrap: !!head && this.homeHeadWraps(ctx, head) };
    const fit = this.homeCutFit(this.homeFit(ctx, have), sig, this.homeFit(ctx, { ...have, full: true }));
    this._homeFit = fit;
    return {
      head: head ? this.homeHead(ctx, head) : '',
      masthead: this.homeMasthead(ctx, parts),
      attn,
      lead: fit.lead == null ? '' : this.homeLead(ctx, fit.lead),
      keys: this.homeKeys(ctx, fit.keyRows),
      on: this.homeOn(ctx, onList, fit.on),
      also: fit.also ? also : '',
      foot: fit.foot ? energy : '',
    };
  },

  // no calendar configured: the agenda column shows the next hours of the weather, 3 + the rank fit's rows (homeLead)
  hoursOnly(now, right = '') {
    const hrs = this.jetztHours ? this.jetztHours(now, 3 + (this.homeRows ?? HOME_LEAD_ROWS)) : '';
    return hrs ? `<section class="agenda hrs" data-flip><div class="head"><span class="cap">${tv(this, 'agenda.next_hours')}</span>${capEnd(right)}</div>${hrs}</section>` : '';
  },

  // rows below the first entry: the canvas share, five when a missing lower band leaves the main band taller than 520 px
  // (the list clips whole rows, so a row that does not fit never shows half)
  agendaRows() {
    if (Number.isInteger(this.homeRows)) return this.homeRows; // the rank fill of the plan blocks decided (homeRegions)
    const sec = cfgOf(this).sections, base = (this.canvas && this.canvas.rows) || 3;
    const rows = sec.controls && sec.energy ? base : Math.max(base, 5);
    return Number.isInteger(this._v1Rows) ? Math.min(rows, this._v1Rows) : rows; // the measured fit of a wall (homeSettle) took rows off
  },

  // "+N weitere" under the agenda rows of the Home card, one tap to the agenda view; '' on the wall and wherever the list shows every entry
  agendaMore(listed, shown) {
    // a wall whose list is down to the first entry has no room for the count either: the measured fit drops the whole lead before it drops the first entry
    return this.homeMore && listed > shown && (this.homeMore.host === 'card' || this.homeRows > 0) ? this.homeMoreRow(this.homeMore, listed - shown, 'agenda') : '';
  },

  remaining(now) { return this.agenda(dayStart(now)).filter(e => e.allDay || (e.point ? e.start > now : e.end > now)); },

  agendaToday(now, tmr) {
    const left = this.remaining(now);
    const timed = left.filter(e => !e.allDay), allDay = left.filter(e => e.allDay);
    if (!left.length) {
      // nothing left today: no empty list, tomorrow takes the room, and if that is free too, what comes next or the sky
      const t = this.agenda(tmr);
      if (t.length) return this.dayBlock(tomorrowHead(this, tmr), tv(this, 'agenda.free_today'), [...t.filter(e => !e.allDay), ...t.filter(e => e.allDay)]);
      return this.spare(now, tv(this, 'agenda.free_today'), tv(this, 'agenda.nothing_today'));
    }
    const first = timed[0] || allDay[0];
    const rest = [...timed.slice(timed[0] ? 1 : 0), ...allDay.filter(e => e !== first)].slice(0, this.agendaRows());
    const nt = rowsCls(rest) !== 'rows', rows = rest.map(e => agendaRow(this, e, evTime(this, e), nt)).join('');
    const n = left.length;
    return `<section class="agenda" data-flip><div class="head"><span class="cap">${tv(this, 'agenda.today')}</span>${capEnd(pv(this, 'agenda.count', n))}</div>` +
      `<button type="button" class="first" ${evFx('first', first)}>${heroH2(first)}<p>${mark(first.src)}${subLine(this, first)}${this.soon(first, now)}</p></button>` +
      `<div class="${rowsCls(rest)}" data-flip>${rows}</div>${this.agendaMore(n, 1 + rest.length)}</section>`;
  },

  // the next appointment counts down in its last 90 minutes
  soon(e, now) {
    if (e.allDay) return '';
    const m = Math.ceil((e.start - now) / 60000);
    if (m <= 0) return !e.point && e.end > now ? `<b class="soon">${tv(this, 'agenda.running_now')}</b>` : '';
    return m <= 90 ? `<b class="soon">${tv(this, 'agenda.in_time', { when: `<span data-tw>${tv(this, 'agenda.minutes', { n: m })}</span>` })}</b>` : '';
  },

  agendaAbend(now, tmr) {
    const tonight = this.remaining(now).filter(e => !e.allDay).map(e => ({ ...e, today: true }));
    const all = this.agenda(tmr);
    // tonight first (if anything is left), then tomorrow as the main block
    if (tonight.length) {
      const f = tonight[0];
      // an entry that runs into tomorrow is in both days: it is listed once, tonight (the hero is never repeated below it)
      const t = all.filter(e => !tonight.some(o => o.src === e.src && evId(o) === evId(e)));
      const rows = [...tonight.slice(1), ...t].slice(0, this.agendaRows()).map(e => agendaRow(this, e, e.today || sameDay(e.start, now) ? evTime(this, e) : `${dayIn(this, e.start, true)} <span class="ht">${evTime(this, e)}</span>`)).join('');
      return `<section class="agenda" data-flip><div class="head"><span class="cap">${tv(this, 'agenda.this_evening')}</span>${capEnd(pv(this, 'agenda.count', tonight.length))}</div>` +
        `<button type="button" class="first" ${evFx('first', f)}>${heroH2(f)}<p>${mark(f.src)}${subLine(this, f)}${this.soon(f, now)}</p></button><div class="rows" data-flip>${rows}</div>${this.agendaMore(tonight.length + t.length, 1 + Math.min(tonight.length - 1 + t.length, this.agendaRows()))}</section>`;
    }
    const t = all;
    if (!t.length) return this.spare(now, tv(this, 'agenda.free_tomorrow'), tv(this, 'agenda.nothing_tomorrow'));
    return this.dayBlock(tomorrowHead(this, tmr), pv(this, 'agenda.count', t.length), [...t.filter(e => !e.allDay), ...t.filter(e => e.allDay)]);
  },

  // the entry behind a tapped agenda row, from today to a week ahead
  evFind(key) {
    for (let i = 0; i <= 7; i++) {
      const day = dayStart(addDays(new Date(), i)), e = this.agenda(day).find(x => `${x.src}|${evId(x)}` === key);
      if (e) return { e, day };
    }
    return null;
  },
  evOpen(key) {
    const f = this.evFind(key);
    if (!f) return;
    const { e, day } = f, now = new Date(), plain = s => String(s || '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
    const multi = e.allDay && dayStart(addDays(e.end, -1)) > dayStart(e.start); // by calendar day: 25.10. has 25 hours
    // date and time are two rows (label first), the time range joined with no-break spaces so '18:30' never stands alone
    const range = (a, b) => tv(this, 'nav.ev_range', { from: a, to: b }).replace(/ /g, '\u00A0');
    // a timed entry past midnight names both days, the day it was found on is neither its start nor its end
    const sameSpan = sameDay(e.start, e.end) || hm(e.end) === '00:00' && sameDay(addDays(e.start, 1), e.end), over = !e.allDay && !e.point && !sameSpan;
    const keep = s => s.replace(/(\d\.) (?=\p{L})/gu, '$1\u00A0'); // "29. November" never breaks after the day number
    const date = keep(e.allDay ? (multi ? dateSpan(this, e.start, addDays(e.end, -1)) : dateIn(this, day))
      : e.point ? dateIn(this, day)
        : !over ? dateIn(this, e.start)
          : tv(this, 'agenda.span', { from: dateIn(this, e.start), to: dateIn(this, e.end) }));
    // the clock times of an entry over two days carry their weekday, so the end never reads as before the start
    const time = e.allDay ? (multi ? '' : tv(this, 'agenda.all_day')) : e.point ? hm(e.start) : over ? range(`${dayIn(this, e.start, true)} ${hm(e.start)}`, `${dayIn(this, e.end, true)} ${hm(e.end)}`) : range(hm(e.start), hm(e.end));
    // an address with line breaks reads as its lines joined by commas, never run together
    const text = plain(e.desc).slice(0, 360), loc = String(e.loc || '').split(/\r?\n|<br\s*\/?>/i).map(plain).filter(Boolean).join(', ');
    const rows = [{ text: tv(this, 'nav.ev_date'), fig: date, wrap: true }, ...(time ? [{ text: tv(this, 'nav.ev_time'), fig: time }] : []), ...(!e.allDay && !e.point && e.start <= now && e.end > now ? [{ text: tv(this, 'agenda.status'), fig: tv(this, 'agenda.running_now'), dot: true }] : []), ...(loc ? [{ text: tv(this, 'nav.ev_place'), fig: loc, wrap: true }] : [])];
    this.open({ id: 'ev', glyph: glyph('calendar'), title: e.title, cap: e.srcName || tv(this, 'agenda.event'), rows,
      html: `${text && text !== loc ? `<p class="ev-txt">${esc(text)}</p>` : ''}<button type="button" class="sh-btn" data-a="sheet-close">${esc(tv(this, 'common.close'))}</button>` });
  },

  // one day as the agenda: the first appointment large, up to three rows below
  dayBlock(head, right, list) {
    const f = list[0];
    const shown = list.slice(1, 1 + this.agendaRows()), nt = rowsCls(shown) !== 'rows', rows = shown.map(e => agendaRow(this, e, evTime(this, e), nt)).join('');
    return `<section class="agenda" data-flip><div class="head"><span class="cap">${head}</span>${capEnd(right)}</div>` +
      `<button type="button" class="first" ${evFx('first', f)}>${heroH2(f)}<p>${mark(f.src)}${subLine(this, f)}</p></button><div class="${rowsCls(shown)}" data-flip>${rows}</div>${this.agendaMore(list.length, 1 + Math.min(list.length - 1, this.agendaRows()))}</section>`;
  },

  // appointments of the coming week after tomorrow, each once (a holiday week is one entry, on its first day here)
  upcoming(now) {
    const seen = new Set(), out = [];
    for (let i = 2; i <= 7; i++) {
      const day = dayStart(addDays(now, i)), evs = this.agenda(day).filter(e => !e.point);
      for (const e of [...evs.filter(x => !x.allDay), ...evs.filter(x => x.allDay)]) {
        const id = `${e.src}|${evId(e)}`;
        if (seen.has(id)) continue;
        seen.add(id);
        out.push({ ...e, day });
      }
    }
    return out;
  },

  // the room of an empty agenda: the next appointments, else the next hours outside, else one quiet line
  spare(now, right, quiet) {
    const next = this.upcoming(now);
    if (next.length) {
      const f = next[0], when = e => `${dayIn(this, e.day)}${e.allDay ? '' : ` · ${hm(e.start)}`}`;
      const rows = next.slice(1, 1 + this.agendaRows()).map(e => `<button type="button" class="row" ${evFx('row', e)}><span class="h">${dayIn(this, e.day, true)}</span><div><b>${esc(e.title)}</b>` +
        `<small>${srcCap(e)}${tx(e.allDay ? tv(this, 'agenda.all_day') : hm(e.start))}</small></div></button>`).join('');
      return `<section class="agenda" data-flip><div class="head"><span class="cap">${tv(this, 'agenda.upcoming')}</span>${capEnd(right)}</div>` +
        `<button type="button" class="first" ${evFx('first', f)}><h2>${esc(f.title)}</h2><p>${mark(f.src)}${tx(`${esc(when(f))} · ${esc(f.srcName)}`)}</p></button><div class="rows" data-flip>${rows}</div></section>`;
    }
    return this.hoursOnly(now, right) || `<section class="agenda" data-flip><div class="head"><span class="cap">${right === tv(this, 'agenda.free_today') ? tv(this, 'agenda.today') : tv(this, 'agenda.tomorrow')}</span>${capEnd(tv(this, 'agenda.free'))}</div><div class="free" ${fx('free')}>${quiet}</div></section>`;
  },

  // ----- scenes -----
  // what the second line says: running (script on), on (switch, input_boolean), else the configured line
  sceneLine(sc) {
    const st = this.st(sc.id), on = st && st.state === 'on';
    if (on && sc.domain === 'script') return { run: true, text: tv(this, 'state.running') };
    if (on && (sc.domain === 'switch' || sc.domain === 'input_boolean')) return { run: true, text: tv(this, 'state.on') };
    return { run: false, text: sc.sub };
  },
  scene(sc, i) {
    const line = this.sceneLine(sc);
    return `<button type="button" class="scene${line.run ? ' run' : ''}" data-a="scene" data-p="${i}">${SCENE_ICON[sc.icon]}<div><h3>${esc(this.nameOf(sc.id, sc.name))}</h3>` +
      `<p>${line.run ? '<span class="led on sm"></span>' : ''}${esc(line.text)}</p></div>${ICON.chev}</button>`;
  },
  scenes(ph) {
    const cap = (this.canvas && this.canvas.scenes) || 3;
    const list = cfgOf(this).scenes.map((sc, i) => [sc, i]).filter(([sc]) => sc.phases.has(ph)).slice(0, cap);
    return list.length ? `<section class="scenes">${list.map(([sc, i]) => this.scene(sc, i)).join('')}</section>` : '';
  },

  // ----- lower band -----
  // light keys, then the cover keys; the two groups share one caption line
  lightsBlock() {
    const cfg = cfgOf(this);
    if (!cfg.lights.length && !cfg.cover) return '';
    let rl = '–', rollo = '';
    if (cfg.cover) {
      const r = this.st(cfg.cover.id);
      if (r) {
        const p = r.attributes.current_position;
        rl = r.state === 'opening' ? tv(this, 'home.cover_opening') : r.state === 'closing' ? tv(this, 'home.cover_closing') : p === 100 || (p == null && r.state === 'open') ? tv(this, 'state.open') : p === 0 || r.state === 'closed' ? tv(this, 'state.closed') : p != null && p !== '' && Number.isFinite(Number(p)) ? `${Math.round(Number(p))} %` : '–';
      }
      const moving = r && (r.state === 'opening' || r.state === 'closing');
      const rk = (dir, icon, label) => `<button type="button" class="key sw narrow" data-k="rollo-${dir}" data-a="rollo" data-p="${moving ? 'stop' : dir}">${moving ? fxIcon('i-stop', ICON.stop) : fxIcon(`i-${dir}`, icon)}<div class="name">${fxText(moving ? 'l-stop' : `l-${dir}`, moving ? tv(this, 'common.stop') : label)}</div></button>`;
      rollo = rk('open', ICON.up, tv(this, 'home.cover_up')) + rk('close', ICON.down, tv(this, 'home.cover_down'));
    }
    const keys = cfg.lights.slice(0, (this.canvas && this.canvas.lights) || 4).map(l => {
      const on = this.on(l.id), s = this.st(l.id);
      const b = s && s.attributes.brightness ? `${Math.round(s.attributes.brightness / 2.55)} %` : on ? tv(this, 'state.on') : tv(this, 'state.off');
      return `<button type="button" class="key sw${on ? ' on' : ''}${this.waiting(l.id) ? ' wait' : ''}" data-a="light" data-p="${esc(l.id)}" data-hold="${esc(l.id)}"><div class="ind"><span class="led${on ? ' on' : ''}"></span><span class="cap">${s && s.state === 'unavailable' ? tv(this, 'state.offline') : b}</span></div><div class="name">${esc(this.nameOf(l.id, l.name))}<small>${esc(l.sub)}</small></div></button>`;
    }).join('');
    const cap = `${cfg.lights.length ? `<span class="cap">${tv(this, 'home.lights')}</span>` : ''}${cfg.cover ? `<span class="cap">${tv(this, 'home.cover')} · <b>${rl}</b></span>` : ''}`;
    return `<div class="lights"><div class="lbl">${cap}</div><div class="switches">${keys}${rollo}</div></div>`;
  },

  // ----- hold on a light key: the brightness overlay -----
  // pointer down on a [data-hold] key: after 500 ms without moving more than 12 px it opens the overlay, and the click
  // that follows the release is swallowed
  holdDown(e) {
    const el = e.target.closest && e.target.closest('[data-hold]');
    if (this._arr || !el || (e.button != null && e.button > 0)) return;   // an arranged card is inert
    const x0 = e.clientX, y0 = e.clientY, id = el.dataset.hold;
    let timer = null;
    const end = () => {
      clearTimeout(timer);
      this.root.removeEventListener('pointermove', move);
      this.root.removeEventListener('pointerup', up);
      this.root.removeEventListener('pointercancel', up);
    };
    const move = ev => { if (Math.hypot(ev.clientX - x0, ev.clientY - y0) > 12) end(); };
    const up = () => { end(); setTimeout(() => { this._swallow = false; }, 400); };
    timer = setTimeout(() => {
      if (!this._arr && this.brightnessOverlay(id)) this._swallow = true;
    }, 500);
    this.root.addEventListener('pointermove', move);
    this.root.addEventListener('pointerup', up);
    this.root.addEventListener('pointercancel', up);
  },
  // a light with more than on and off gets the slider; every other entity does nothing
  brightnessOverlay(id) {
    const s = this.st(id), modes = s && s.attributes && s.attributes.supported_color_modes;
    if (id.split('.')[0] !== 'light' || !Array.isArray(modes) || !modes.some(m => m !== 'onoff')) return false;
    const l = cfgOf(this).lights.find(x => x.id === id);
    const v = s.state === 'on' && s.attributes.brightness ? Math.round(s.attributes.brightness / 2.55) : 0;
    this.confirm({ cap: this.nameOf(id, l && l.name), title: tv(this, 'home.brightness'),
      html: `<div class="vol"><div class="n"><b data-vn="${esc(id)}" data-tw>${v}</b><u>%</u></div>` +
        `<div class="slider" data-slider="${esc(id)}" role="slider" tabindex="0" aria-label="${esc(tv(this, 'home.brightness'))}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${v}" data-rel="light.turn_on" data-key="brightness_pct" data-zero="light.turn_off"><i class="trk"></i><i class="fill" style="width:${v}%"></i><div class="key th" style="left:${v}%"></div></div></div>`,
      keys: [['light-off', tv(this, 'state.off'), '', id], ['ov-close', tv(this, 'common.close'), '']] });
    return true;
  },

  // Power right now, never a daily sum: what the house draws, where it comes from, and how full each battery is.
  // Everything comes from cfg.energy; a column without a source is not rendered.
  energyBlock() {
    const e = this.homeEnergy();
    if (!e) return '';
    // energy statistics (kWh, Wh) are sums, never the power right now
    const w = id => { const st = id ? this.st(id) : null, u = st && st.attributes && st.attributes.unit_of_measurement; return u === 'kWh' || u === 'Wh' ? null : powerW(st); };
    // a source with from and to rates (prefs): the signed rates summed, all batteries together; else the single net sensor
    const flow = (parts, id, inv) => {
      if (parts && parts.length) { const v = parts.map(p => [w(p.id), p.sign]).filter(([x]) => x != null); return v.length ? v.reduce((t, [x, s]) => t + x * s, 0) : null; }
      return w(id) == null ? null : inv ? -w(id) : w(id);
    };
    const grid = flow(e.gridParts, e.grid, e.invGrid);
    const batt = flow(e.batteryParts, e.battery, e.invBatt);
    const plantW = e.solar.map(p => w(p.id));
    const pv = w(e.solarTotal) != null ? w(e.solarTotal) : plantW.some(v => v != null) ? plantW.reduce((t, v) => t + (v || 0), 0) : null;
    // a home sensor that reports 0 W now and then while the house clearly draws power: balance it from the sources
    let h = w(e.home);
    if ((h == null || h < 1) && grid != null) h = Math.max(0, grid + (pv || 0) + (batt || 0));
    // thresholds with hysteresis: a value hovering around one must not flap the plants, the segments or the legend
    const hy = this._hy = this._hy || {};
    const sunny = hy.sunny = pv != null && hys(hy.sunny, pv, 50, 30);
    const fromBatt = Math.max(0, batt || 0), fromGrid = Math.max(0, grid || 0);
    // more than two plants are one legend entry 'Solar'
    const plants = e.solar.length > 2 ? [['d', tv(this, 'energy.solar'), Math.max(0, pv || 0)]] : e.solar.map((p, i) => ['dbz'[i], p.name, Math.max(0, plantW[i] || 0)]);
    // supply mix: solar plants (green), battery (graphite), grid (pale); a battery that charges is not a source
    const mix = [...plants.map(([c, n, v]) => [c, n, sunny ? v : 0]), ...(e.battery ? [['a', tv(this, 'energy.battery'), fromBatt]] : []), ...(e.grid ? [['g', tv(this, 'energy.grid'), fromGrid]] : [])];
    const total = Math.max(mix.reduce((t, [, , v]) => t + v, 0), h || 0, 1);
    const hv = h != null ? watts(h) : { v: '–', u: '' };
    const live = hy.seg = hy.seg || {};
    const shown = mix.filter(([c, , v]) => (live[c] = hys(live[c], v, 1.5, 0.5)));
    // every segment stays in the bar: below the threshold it only has no width, so it grows and shrinks instead of popping
    const split = mix.map(([c, , v]) => { const on = live[c]; return `<i class="${c}${on ? '' : ' off'}" data-k="${c}" style="width:${on ? (v / total * 100).toFixed(1) : 0}%"></i>`; }).join('') + '<i class="n" data-k="n" style="flex:1"></i>';
    const legend = !mix.length ? '' : (shown.length ? shown : [mix[0]])
      .map(([c, n, v]) => `<span data-k="lg-${c}" data-in="fade" data-out="fade"><i class="sq ${c}"></i><span class="cap">${esc(n)}</span><b data-tw>${wattsText(v)}</b></span>`).join('');
    // one value per source: the legend carries Solar, Battery and Grid; the heading only adds what the legend cannot show (the export)
    const ex = grid == null || !(grid < -30) ? '' : `<b data-tw>${wattsText(grid)}</b> ${tv(this, 'energy.to_grid')}`;
    const mixCap = `<div class="mh"><span class="cap">${tv(this, pv != null && sunny ? 'energy.source' : 'energy.origin')}</span><span class="cap">${pv != null && !sunny ? tv(this, 'energy.no_solar') : ex}</span></div>`;
    const cols = [];
    if (h != null || e.home) {
      cols.push(`<div><span class="cap now"><span class="led on sm"></span>${tv(this, 'energy.consumption_now')}</span><div class="val"><b data-tw>${hv.v}</b><u>${hv.u}</u></div></div>`);
    }
    // each battery as a thin gauge; a battery without a value shows an empty track, never 0 %
    if (e.batteries.length || e.soc) {
      // a state of charge is a percentage in 0..100: a watt sensor that slipped in is no value, never a gauge reading
      const socOf = id => { const st = this.st(id), v = this.fnum(id), u = st && st.attributes && st.attributes.unit_of_measurement; return v != null && v >= 0 && v <= 100 && u !== 'W' && u !== 'kW' && u !== 'kWh' ? v : null; };
      const vals = e.batteries.map(b => socOf(b.id));
      const known = vals.filter(v => v != null);
      const sv = e.soc ? socOf(e.soc) : null;
      const soc = sv != null ? sv : known.length ? known.reduce((t, v) => t + v, 0) / known.length : null;
      const flow = batt == null ? '' : batt > 30 ? `${tv(this, 'energy.discharging')} <span data-tw>${wattsText(batt)}</span>` : batt < -30 ? `${tv(this, 'energy.charging')} <span data-tw>${wattsText(batt)}</span>` : tv(this, 'energy.idle');
      // at most three gauges, the rest is counted
      const GAUGES = 3;
      const cells = e.batteries.slice(0, GAUGES).map((b, i) => {
        const v = vals[i];
        return `<div class="bt${v == null ? ' off' : ''}"><span class="cap" title="${esc(b.name)}">${esc(b.name)}</span><i class="gauge"><i style="width:${v == null ? 0 : clamp(v, 0, 100)}%"></i></i><b data-tw>${v == null ? '–' : `${Math.round(v)} %`}</b></div>`;
      }).join('') + (e.batteries.length > GAUGES ? `<div class="bt more"><span class="cap">+${e.batteries.length - GAUGES}</span></div>` : '');
      cols.push(`<div class="batts"><div class="mh"><span class="cap">${tv(this, 'energy.battery')} <b data-tw>${soc != null ? `${Math.round(soc)} %` : '–'}</b></span><span class="cap">${flow}</span></div>${cells}</div>`);
    }
    if (mix.length) cols.push(`<div>${mixCap}<div class="split">${split}</div><div class="legend${shown.length < 3 ? ' few' : ''}" data-flip>${legend}</div></div>`);
    return cols.length ? `<footer class="energy">${cols.join('')}</footer>` : '';
  },
};

// ---------- Home from the plan: constants and helpers ----------
const HOME_REGIONS = ['head', 'masthead', 'attn', 'lead', 'keys', 'on', 'also', 'foot'];
const HOME_ATTN_MS = 30000;      // the attention line re-reads at most this often
const HOME_LEAD_ROWS = 3;        // agenda rows below the first entry (v1 canvas share, and the most a card lists before "+N weitere")
const HOME_WALL_ROWS = 6;        // the most a wall lists below the first entry: the measured fit adds rows to the estimate while there is room
const HOME_ON_ROWS = 3;          // "Jetzt an" lines before "+N"
const HOME_WALL_TABS = 5;        // tabs of the wall line, the fifth is "Mehr" when views are left over
// the tab word of a view id (nav namespace); media and weather reuse the v1 words
const HOME_TAB_WORD = { home: 'nav.now', rooms: 'nav.rooms', lights: 'nav.lights', climate: 'nav.climate', security: 'nav.security',
  media: 'nav.music', energy: 'nav.energy', weather: 'nav.weather', agenda: 'nav.agenda', system: 'nav.system' };

// a number from a plan Reading ({entity, attr}), null when missing, offline or not numeric
function homeReading(hass, r) {
  const st = r && r.entity && hass && hass.states && hass.states[r.entity];
  const v = st && parseFloat(r.attr ? st.attributes && st.attributes[r.attr] : st.state);
  return Number.isFinite(v) ? v : null;
}
// the dashboard path of a strategy view id ('security' -> 'security', 'wall' -> 'wand'), from the plan's own list
const homeViewPath = (plan, id) => { const v = plan.views.find(x => x.id === id); return v ? v.path : id; };
// header views: no sub-views, nothing for admins only, nothing folded into the "Auch:" line; five at most, the last slot "Mehr"
function homeTabs(plan, max = HOME_WALL_TABS) {
  const list = plan.views.filter(v => !v.subview && !v.adminOnly && !v.folded);
  return list.length > max ? { tabs: list.slice(0, max - 1), more: list.slice(max - 1) } : { tabs: list, more: [] };
}

const Jetzt = HomeView; // v1 name, kept for older callers

const JETZT_ACTIONS = {
  // the views left over under "Mehr" (wall): one sheet of links
  more() {
    if (!this.plan) return;
    const { more } = homeTabs(this.plan);
    if (!more.length) return;
    this.open({ id: 'more', title: this.t('nav.more'), html: `<div class="sh-rows">${more.map(v => `<div class="sh-row"><a data-a="nav" data-p="${esc(v.path)}" href="${esc(v.path)}">${esc(this.t(HOME_TAB_WORD[v.id] || v.title))}</a></div>`).join('')}</div>` });
  },
  // a scene key: p is the index in cfg.scenes
  scene(p) {
    const sc = cfgOf(this).scenes[+p];
    if (!sc) return;
    const name = this.nameOf(sc.id, sc.name), st = this.st(sc.id);
    if (sc.domain === 'script' && st && st.state === 'on') {
      this.confirm({ cap: name, title: tv(this, 'home.stop_title', { name }), go: tv(this, 'home.stop'), run: () => this.call('script', 'turn_off', { entity_id: sc.id }) });
      return;
    }
    const run = () => (sc.domain === 'input_boolean' || sc.domain === 'switch' ? this.call('homeassistant', 'toggle', { entity_id: sc.id })
      : this.call(sc.domain, sc.domain === 'automation' ? 'trigger' : 'turn_on', { entity_id: sc.id }));
    if (sc.confirm) this.confirm({ cap: name, title: name, text: sc.confirm, go: tv(this, 'common.go'), run });
    else run();
  },
  'ev-open'(p) { this.evOpen(p); },
  light(p) { this._wait[p] = Date.now(); this.call('homeassistant', 'toggle', { entity_id: p }); },
  'light-off'(p) { this._overlay = null; this.call('light', 'turn_off', { entity_id: p }); this.invalidate(); },
  rollo(p) { this.call('cover', `${p}_cover`, { entity_id: cfgOf(this).cover.id }); },
};
