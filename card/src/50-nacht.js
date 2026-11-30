// ---------- night view: the morning at a glance ----------
// ruler width from the box the card lives in: layout content width (the content box, padding already out; else the measured
// screen box minus its 2 x 32 padding) minus 2 x 18 ruler margin. shortcut: 1280 when nothing is measured yet (first paint), the next layout pass corrects it.
const NIGHT_MAX_SHOWN = 4;   // planned night checks show at most four rows, the rest is summarised
const NIGHT_CUT_ROWS = 1;    // rows the narrow wall keeps under 900 px of height when the list has more than two rows: the "+N weitere" row takes the room of the second (nacht.css, .state.cut1)
const rulerW = card => Math.max(160, ((card.size && card.size.contentW) || ((card.screenEl && card.screenEl.clientWidth) || 1280) - 64) - 36);
const RX = (h, w) => (clamp(h, 5, 22) - 5) / 17 * w;
const tvar = h => clamp(h, 5, 22).toFixed(3);

function sleepText(ms, v) {
  const h = ms / 3600000;
  if (h < 1) return tv(v, 'night.sleep_minutes', { n: Math.max(1, Math.round(h * 60)) });
  const half = Math.floor(h * 2) / 2, whole = Math.floor(half);
  const n = half % 1 ? `${whole}½` : String(whole);
  return tv(v, half === 1 ? 'night.sleep_hour' : 'night.sleep_hours', { n });
}

const NightView = {
  // Jetzt at night rests on the night view; a tap on its free space (or on the Jetzt tab) brings the full controls in the
  // night theme until the screen sits untouched for IDLE_MS (the night view alone left nothing to control).
  nightRests(now = Date.now()) {
    // an open dialog holds the controls
    if (this._nightAwake && now - this._lastTouch > IDLE_MS && !this._overlay) this._nightAwake = false;
    return this.view === 'jetzt' && this.phase() === 'nacht' && !this._nightAwake;
  },
  nightTap(target) {
    if (target.closest('[data-a]') || this._overlay || !this.nightRests()) return false;
    this._nightAwake = true;
    return true;
  },

  // the checks to show: the configured ones, else the household plan's (labels, locks, exterior doors, covers, lights)
  nightChecks() {
    const own = cfgOf(this).night.checks;
    if (own.length) return { list: own, auto: false };
    const ids = this.plan && this.plan.home && this.plan.home.night && this.plan.home.night.checks;
    return { list: (Array.isArray(ids) ? ids : []).map(id => ({ id, domain: id.split('.')[0], name: null })), auto: true };
  },
  // the Gute-Nacht scene: configured, else the plan's
  nightScene() {
    const own = cfgOf(this).night.scene, id = this.plan && this.plan.home && this.plan.home.night && this.plan.home.night.scene;
    return own || (id ? { id, domain: id.split('.')[0] } : null);
  },
  nightEntity() {
    const ph = this.plan && this.plan.home && this.plan.home.phases;
    return cfgOf(this).nightEntity || (ph && ph.night_entity) || null;
  },
  // planned checks: open ones first, at most NIGHT_MAX_SHOWN rows, kept in list order; configured checks all show
  nightShown(rows) {
    if (!this.nightChecks().auto || rows.length <= NIGHT_MAX_SHOWN) return rows;
    const keep = new Set([...rows.filter(r => r.open), ...rows.filter(r => !r.open)].slice(0, NIGHT_MAX_SHOWN));
    return rows.filter(r => keep.has(r));
  },
  // the inline night summary for the lead slot of a dashboard card ("Alles zu. Wecker 6:45."); '' when there is nothing to say
  nightSummary(now = new Date()) {
    const lng = lang(this.hass, cfgOf(this)), facts = nightFacts(this.plan, this.hass, now);
    if (!facts.some(f => f.key === 'alarm_at')) {
      const w = this.wake(this.targetDay());
      if (w && w.t > now) facts.push(sentFact('night', 'alarm_at', { vars: { time: sentTime(w.t, this.hass) } }));
    }
    return sentence(lng, 'night', facts);
  },

  // the checks as rows: what is open, how its closed state reads, and the action that closes it
  houseRows() {
    return this.nightChecks().list.map((c, i) => {
      const s = this.st(c.id), a = (s && s.attributes) || {}, name = this.nameOf(c.id, c.name), has = !!s;
      let open = false, val = '–', act = '', item = tv(this, 'night.item_open', { name });
      if (has && c.domain === 'cover') { open = s.state !== 'closed' && a.current_position !== 0; val = open ? tv(this, 'state.open') : tv(this, 'state.closed'); act = tv(this, 'common.close'); }
      else if (has && c.domain === 'lock') { open = s.state !== 'locked'; val = open ? tv(this, 'state.open') : tv(this, 'state.closed'); act = tv(this, 'night.lock'); item = tv(this, 'night.item_unlocked', { name }); }
      else if (has && c.domain === 'binary_sensor') {
        open = s.state === 'on';
        const door = ['door', 'window', 'garage_door', 'opening'].includes(a.device_class);
        val = door ? (open ? tv(this, 'state.open') : tv(this, 'state.closed')) : (open ? tv(this, 'night.on') : tv(this, 'night.off'));
        item = tv(this, door ? 'night.item_open' : 'night.item_on', { name });
      } else if (has) { open = s.state === 'on'; val = open ? tv(this, 'night.on') : tv(this, 'night.off'); act = tv(this, 'night.switch_off'); item = tv(this, 'night.item_still_on', { name }); }
      return { name, open, val, act: open ? act : '', a: open && act ? 'house' : '', p: String(i), item };
    });
  },

  stateRows(rows) {
    // a row that acts is a button (focus and Enter or Space for free, the name is the row's own text: the name and its action); a plain row stays a div
    return rows.map(r => `<${r.a ? 'button type="button"' : 'div'} class="r${r.open ? ' on' : ''}" data-k="r-${r.p}"${r.a ? ` data-a="${r.a}" data-p="${r.p}"` : ''}>` +
      `<span class="nm"><span class="led sm${r.open ? ' on' : ''}"></span><span class="t">${esc(r.name)}</span></span>` +
      `<span class="vl" ${fx(r.open && r.act ? 'act' : 'val')}>${r.open && r.act ? `${r.act}${ICON.chev}` : r.val}</span></${r.a ? 'button' : 'div'}>`).join('');
  },

  // "+N weitere" under the checklist, one tap to the rooms view: the rows the list hides by its cap (variant nm-all, it takes the room of the last
  // capped row so the block keeps its height: .state.capped hides that row) and the rows the
  // narrow wall drops by rank under 900 px of height (variant nm-cut, nacht.css shows the one that applies), so the count always matches
  nightMore(rows, shownRows) {
    const rooms = this.plan && this.plan.views && this.plan.views.find(v => v.id === 'rooms');
    const open = rows.filter(r => r.open).length;
    // the label names how many of the hidden rows are still open, so it agrees with "N offen" in the Gute Nacht head above
    const row = (cls, visible) => {
      const n = rows.length - visible.length, o = open - visible.filter(r => r.open).length;
      return n > 0 ? `<button type="button" class="nmore ${cls}"${rooms ? ` data-a="nav" data-p="${esc(rooms.path)}"` : ''}>${esc(tv(this, o > 0 ? 'nav.more_open' : 'nav.more_n', { n, o }))}</button>` : '';
    };
    const capped = rows.length > shownRows.length;
    return (capped ? row('nm-all', shownRows.slice(0, -1)) : '') + (rows.length > 2 ? row('nm-cut', shownRows.slice(0, NIGHT_CUT_ROWS)) : '');
  },

  viewNacht() {
    const now = new Date(), day = this.targetDay(), isToday = sameDay(day, now);
    const word = tv(this, isToday ? 'agenda.today' : 'agenda.tomorrow');
    const w = this.wake(day);
    const wake = w
      ? `<div class="wake"><div class="t">${clockSpans(w.t, ':')}</div><p>${tv(this, isToday ? 'night.alarm_today' : 'night.alarm_tomorrow')}<strong><span class="led on sm"></span>${sleepText(w.t - now, this)}</strong></p></div>`
      : `<div class="wake"><div class="t">${this.workDay(day) ? '–' : tv(this, 'agenda.free')}</div><p>${tv(this, isToday ? 'night.no_alarm_today' : 'night.no_alarm_tomorrow')}<strong>${this.workDay(day) ? '' : tv(this, 'night.sleep_in')}</strong></p></div>`;
    const clock = this.clockBlock(now, wake);

    const cfg = cfgOf(this);
    const wkend = day.getDay() === 0 || day.getDay() === 6;
    const kind = wkend ? tv(this, 'night.kind_weekend') : this.holidayLike(day) ? tv(this, 'night.kind_holiday') : this.workDay(day) ? tv(this, 'night.kind_workday') : tv(this, 'agenda.free');
    const evs = this.agenda(day).filter(e => !e.allDay);
    const hero = evs[0];
    let wx = '';
    if (cfg.weather) {
      const ws = this.weatherSentence(day);
      const early = this.tempAt(day, 7), dd = this.daily(day);
      const et = early != null ? Math.round(early) : dd && dd.templow != null ? Math.round(dd.templow) : null;
      wx = `<div class="wx"><div class="t"><span class="cap">${tv(this, 'night.early')}</span>${et != null ? `${et}°` : '–'}</div><p>${esc(ws.text)}</p></div>`;
    }
    let first = '';
    if (cfg.calendars.length) {
      first = hero
        ? `<div class="first"><span class="cap">${tv(this, 'night.first_event')}</span><h2><span>${hm(hero.start)}</span> ${esc(hero.title)}</h2><p>${mark(hero.src)}${subLine(this, hero)}</p></div>`
        : `<div class="first"><span class="cap">${tv(this, 'night.first_event')}</span><h2>${tv(this, 'night.nothing_planned')}</h2></div>`;
    }
    // no weather and no first event: no block at all (a heading over an empty column); the segments of the caption wrap whole, the dot leads
    const tmr = wx || first ? `<section class="tmr"><div class="head"><span class="cap"><b>${word}</b><span class="sg">${dayIn(this, day)}</span><span class="sg">${kind}</span></span></div>${wx}${first}</section>` : '';

    const rows = this.houseRows();
    const openItems = rows.filter(r => r.open);
    const gn = this.nightEntity() && this.st(this.nightEntity());
    const done = gn && gn.state === 'on';
    const sub = done
      ? `<span class="ln">${tv(this, 'night.done_at', { time: hm(new Date(gn.last_changed)) })}${openItems.length ? ',' : ''}</span>${openItems.length ? `<span class="ln">${esc(openItems[0].item)}</span>` : ''}`
      : !rows.length ? '' : openItems.length ? tv(this, 'night.n_open', { n: openItems.length }) : tv(this, 'night.all_closed');
    const key = this.nightScene() ? `<button type="button" class="scene" data-a="gute-nacht">${SCENE_ICON.nacht}<div><h3>${tv(this, 'night.good_night')}</h3><p>${fxText(`sub-${sub}`, sub)}</p></div>${ICON.chev}</button>` : '';
    // the rows keep their identity; the LED is always there (it only has width while the row is open) and the value side crossfades
    const hs = key || rows.length ? `<section class="hs">${key}<div class="state${rows.length > 2 ? ' cut1' : ''}${rows.length > this.nightShown(rows).length ? ' capped' : ''}">${this.stateRows(this.nightShown(rows))}${this.nightMore(rows, this.nightShown(rows))}</div></section>` : '';

    return { clock, tmr, hs, day: this.ruler(day, word, evs, hero, w) };
  },

  ruler(day, word, evs, hero, w) {
    const parts = ['<i class="sc"></i>'];
    for (const h of [5, 6, 8, 10, 12, 14, 16, 18, 20, 22]) parts.push(`<i class="hr" style="--t:${h}"></i>`);
    const RULER_W = rulerW(this), narrow = RULER_W < 560;
    // two hours are 2/17 of the ruler: under 380 px the numbers would touch, so they stand every four hours
    const nums = RULER_W < 380 ? [6, 10, 14, 18, 22] : [6, 8, 10, 12, 14, 16, 18, 20, 22], numW = measure('00', '500 17px Archivo');
    for (const h of nums) parts.push(`<span class="hnum${h === 22 ? ' end' : ''}" style="--t:${h}">${pad(h)}</span>`);
    // a marker line that would cross an hour number stops above it (the number wins)
    const crosses = h => nums.some(n => { const c = RX(n, RULER_W), x = RX(h, RULER_W); return x >= (n === 22 ? c - numW : c - numW / 2) - 2 && x <= (n === 22 ? c : c + numW / 2) + 2; });
    const lat = this.hass.config.latitude, lon = this.hass.config.longitude;
    const sun = lat != null ? sunTimes(day, lat, lon) : null;
    let stack = false;
    if (sun) {
      const r = hours(sun.rise), s = hours(sun.set);
      const rise = tv(this, 'night.light_from', { time: hm(sun.rise) }), set = tv(this, 'night.dark_from', { time: hm(sun.set) });
      parts.push(`<i class="light" style="--a:${tvar(r)};--b:${tvar(s)}"></i>`);
      if (r >= 5) parts.push(`<span class="sun${crosses(r) ? ' cut' : ''}" style="--t:${tvar(r)}">${SUN_ICON.rise}${rise}</span>`);
      if (s <= 22) parts.push(`<span class="sun set${crosses(s) ? ' cut' : ''}" style="--t:${tvar(s)}">${SUN_ICON.set}${set}</span>`);
      // the two labels run into each other: the second one moves to a row of its own
      stack = r >= 5 && s <= 22 && RX(s, RULER_W) - measure(set, '500 17px Archivo') - 30 < RX(r, RULER_W) + measure(rise, '500 17px Archivo') + 30 + 12;
    }
    const a = dayStart(day);
    // wall-clock hours like the ticks, alarm and sun (elapsed time is an hour off on the two days clocks change)
    const hOf = d => hours(d) + Math.round((dayStart(d) - a) / 86400000) * 24;
    for (const e of evs) {
      const s = hOf(e.start), en = hOf(e.end);
      if (en < 5 || s > 22) continue;
      const cls = e.src === 'accent' ? 'accent' : e.src === 'outline' ? 'outline' : '';
      if (e.point || en - s < 0.34) parts.push(`<i class="pt${cls === 'accent' ? ' accent' : ''}" style="--t:${tvar(s)}"></i>`);
      else parts.push(`<i class="span${cls ? ` ${cls}` : ''}" style="--s:${tvar(s)};--e:${tvar(en)}"></i>`);
    }
    if (w && hours(w.t) >= 5 && hours(w.t) <= 22) parts.push(`<i class="alarm" style="--t:${tvar(hours(w.t))}"></i>`);

    // labels: track a (left or right of the stem), else track b, else track b set tighter, else "+n" on the caption line.
    // Track a stems run down through track b, so a track b label must clear them, and a track a stem must clear track b text.
    const GAP = 18, STEM = 10, trackA = [], trackB = [], stemsA = [];
    // the alarm line runs the full label height: no label text and no "+n" may sit across it (a label ending or starting on it is its own stem)
    const alarmX = w && hours(w.t) >= 5 && hours(w.t) <= 22 ? RX(hours(w.t), RULER_W) : null;
    const onAlarm = (x0, x1) => alarmX != null && alarmX > x0 + 3 && alarmX < x1 - 3;
    // real text width of title and time row (canvas, same font as .rev), padding and border included; the reserved width of a
    // title is capped, after the placement every title may grow into the free room beside it (see reach)
    // a narrow ruler (portrait, small card) caps the title so a label never fills the whole ruler
    const maxTitle = fs => Math.min(260 * fs / 22, narrow ? Math.max(96, RULER_W * 0.42) : Infinity);
    // lines a title needs in a box of w px: words fill greedily, a word wider than the box breaks over several lines
    const wrapLines = (text, font, w) => {
      let n = 1, x = 0;
      for (const word of text.split(' ')) {
        const ww = measure(word, font), need = x ? x + measure(' ', font) + ww : ww;
        if (ww > w) { n += (x ? 1 : 0) + Math.ceil(ww / w) - 1; x = ww - (Math.ceil(ww / w) - 1) * w; }
        else if (need <= w) x = need; else { n++; x = ww; }
      }
      return n;
    };
    // the box a title needs to stand in two lines at most
    const twoLine = (text, font) => { const full = measure(text, font); let w = Math.ceil(full / 2); while (w < full && wrapLines(text, font, w) > 2) w += 6; return Math.min(w, full); };
    // wide: the title reserves what it needs for two lines (so a crowded track sends it elsewhere), else only the capped width it may grow from
    const width = (e, fs, wide) => {
      const font = `650 ${fs}px Archivo`, full = measure(e.title, font);
      return Math.max(Math.min(wide ? Math.max(maxTitle(fs), twoLine(e.title, font)) : maxTitle(fs), full), measure(hm(e.start), '600 17px Archivo') + 26) + 16;
    };
    const free = (track, x0, x1) => track.every(([p, q]) => x1 + GAP <= p || x0 >= q + GAP);
    const fits = (x0, x1) => x0 >= -20 && x1 <= RULER_W;
    const placed = []; let lost = 0;
    // bins first (the pickup reminder is the one that must not end up as "+1"), then in time order
    for (const e of [...evs.filter(x => x.point), ...evs.filter(x => !x.point)]) {
      if (e === hero) continue;
      const t = hOf(e.start);
      if (t < 5 || t > 22) continue;
      const x = RX(t, RULER_W);
      const spans = wd => [[x, x + wd, false], [x - wd, x, true]];
      let done = false;
      for (const wide of [true, false]) {
        if (!done && !trackB.some(([p, q]) => x > p - STEM && x < q + STEM)) {
          for (const [x0, x1, right] of spans(width(e, 22, wide))) {
            if (fits(x0, x1) && free(trackA, x0, x1) && !onAlarm(x0, x1)) { trackA.push([x0, x1]); stemsA.push(x); placed.push({ e, t, x, x0, x1, right, track: 'a', fs: 22, span: trackA[trackA.length - 1] }); done = true; break; }
          }
        }
        for (const fs of [22, 18]) {
          if (done) break;
          for (const [x0, x1, right] of spans(width(e, fs, wide))) {
            if (fits(x0, x1) && free(trackB, x0, x1) && !onAlarm(x0, x1) && !stemsA.some(s => s > x0 - STEM && s < x1 + STEM && s !== x)) {
              trackB.push([x0, x1]); placed.push({ e, t, x, x0, x1, right, track: 'b', fs, span: trackB[trackB.length - 1] }); done = true; break;
            }
          }
        }
      }
      if (!done) lost++;
    }
    // reach: a title takes the room up to the next label of its track, a track a stem (track b), the alarm line and the ruler end
    const reach = p => {
      const track = p.track === 'a' ? trackA : trackB, stems = p.track === 'b' ? stemsA : [];
      const walls = [...track.filter(q => q !== p.span).map(q => (p.right ? q[1] + GAP : q[0] - GAP)), ...stems.map(q => (p.right ? q + STEM : q - STEM)),
        ...(alarmX != null ? [p.right ? alarmX + 6 : alarmX - 6] : []), p.right ? 0 : RULER_W];
      const ahead = walls.filter(w => (p.right ? w <= p.x0 + 1 : w >= p.x1 - 1));
      return ahead.length ? (p.right ? Math.max(...ahead) : Math.min(...ahead)) : null;
    };
    const room = q => { const lim = reach(q); return lim == null ? 0 : q.right ? q.x - lim : lim - q.x; };
    const fit = q => Math.round(Math.max(q.x1 - q.x0, room(q)) - 16);
    // track b has the room of four lines at most (it grows the ruler band by the extra lines, see --dy), track a two (its text ends above track b)
    let dy = 0;
    for (const p of placed) {
      // the title wraps at its size when it fits in two lines, else at the tighter size (the placement above chose the side of the stem)
      // shortcut: a title that needs more lines than its track has ends in an ellipsis, a shorter title or a wider screen is the way out
      p.title = fit(p);
      const lines = fs => wrapLines(p.e.title, `650 ${fs}px Archivo`, p.title);
      if (p.fs > 18 && lines(p.fs) > 2) p.fs = 18;
      const n = Math.min(p.track === 'b' ? 4 : 2, lines(p.fs));
      if (p.track === 'b') dy = Math.max(dy, Math.ceil((n - 1) * p.fs * 1.15));
      parts.push(`<div class="rev ${p.track}${p.right ? ' right' : ''}${p.fs < 22 ? ' tight' : ''}${n > 1 ? ' two' : ''}" style="--t:${tvar(p.t)}${n > 2 ? `;--ln:${n}` : ''}"><span class="tm">${mark(p.e.src)}${hm(p.e.start)}</span><b style="max-width:${p.title}px">${esc(p.e.title)}</b></div>`);
    }
    const more = lost ? `<span class="cap plus">${tv(this, 'nav.more_n', { n: lost })}</span>` : '';

    return `<section class="day${stack ? ' stack' : ''}"${dy ? ` style="--dy:${dy}px"` : ''}><div class="lbl"><span class="cap"><b>${word}</b><span class="hrs">· ${tv(this, 'night.hours_span')}</span></span>${more}<span class="cap">` +
      cfgOf(this).calendars.map(c => `<span class="src">${mark(c.mark)}<span class="sn">${esc(this.nameOf(c.id, c.name))}</span></span>`).join('') + `</span></div><div class="ruler">${parts.join('')}</div></section>`;
  },
};

const NACHT_ACTIONS = {
  // a house row that is open: p is the index in night.checks
  house(p) {
    const c = this.nightChecks().list[+p];
    if (!c) return;
    const name = this.nameOf(c.id, c.name), s = this.st(c.id), id = c.id;
    if (c.domain === 'cover') {
      const dc = s && s.attributes.device_class;
      const run = () => this.call('cover', 'close_cover', { entity_id: id });
      if (dc === 'garage' || dc === 'gate') this.confirm({ cap: name, title: tv(this, 'night.close_title', { name }), text: tv(this, 'night.close_hint'), go: tv(this, 'common.close'), run });
      else run();
    } else if (c.domain === 'lock') {
      this.confirm({ cap: name, title: tv(this, 'night.lock_title', { name }), go: tv(this, 'night.lock'), run: () => this.call('lock', 'lock', { entity_id: id }) });
    } else if (c.domain === 'light' || c.domain === 'switch') this.call(c.domain, 'turn_off', { entity_id: id });
    else if (c.domain !== 'binary_sensor') this.call('homeassistant', 'turn_off', { entity_id: id });
  },
  'gute-nacht'() {
    const sc = this.nightScene();
    if (!sc) return;
    this.call(sc.domain, 'turn_on', { entity_id: sc.id });
    this.toast(tv(this, 'night.good_night'));
  },
};

// v1 name kept for the element's mixin list
const Nacht = NightView;
