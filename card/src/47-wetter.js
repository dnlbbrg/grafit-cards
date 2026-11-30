// ---------- Wetter view: now, the next 24 hours, DWD warnings and hints, the week ----------
// Pure text and geometry helpers first (they take `now` as a parameter, never read the clock), then icons, then the view.
const wtLevel = (n, lng = 'de') => (n ? t(`wx.level_${n}`, undefined, lng) : '');
// condition id -> word ('' for an id without a word); hyphens become underscores in the key
const wtCond = (c, lng = 'de') => t(`wx.cond_${String(c).replace(/-/g, '_')}`, undefined, lng);
// plot geometry in CSS px: the plot is 736 wide, points sit 18 px inside both edges (the l class values, the fallback
// without a layout state). wtGeo() derives the other size classes; every geometry helper takes it as its last argument.
const WT_PW = 736, WT_PAD = 18, WT_N = 24, WT_PH = 252, WT_TY = 64, WT_BY = 168, WT_RAIN = 50, WT_GUT = 52;
const WT_G = { pw: WT_PW, pad: WT_PAD, ph: WT_PH, ty: WT_TY, by: WT_BY, rain: WT_RAIN, gut: WT_GUT };
// plot height per data-w; the temperature band, the rain bars and the label gutter follow from it
const WT_PH_BY_W = { xs: 190, s: 210, m: 230, l: 252, xl: 300 };
// two columns from l (the now column is max(320px, 30%), see wetter.css), one column below; the day column width
// leaves the 24 px padding and the border, the gutter holds the axis captions (not below m)
// the temperature band of a plot: without a gutter (phones) the hour axis overlays the plot top, so the highest value label keeps 60 px below it
const wtBand = (ph, gut) => ({ ph, ty: Math.max(Math.round(ph * 16 / 63), gut ? 0 : 60), by: Math.round(ph * 2 / 3), rain: Math.round(ph / 5) });
function wtGeo(size) {
  if (!size || !size.contentW || !WT_PH_BY_W[size.w]) return WT_G;
  const two = size.w === 'l' || size.w === 'xl', gut = size.w === 'xs' || size.w === 's' ? 0 : WT_GUT;
  const col = two ? size.contentW - Math.max(320, size.contentW * 0.3) - 25 : size.contentW - 32;
  const ph = WT_PH_BY_W[size.w];
  return { pw: clamp(Math.floor(col - gut), 240, 1100), pad: size.w === 'xs' ? 12 : WT_PAD, ...wtBand(ph, gut), gut };
}
// the 24 hour block fills its cell of the two-column view: wtFit() measures the spare height under the chart, the next render adds it to the plot
const wtFillKey = size => (size && (size.w === 'l' || size.w === 'xl') ? `${size.w}|${size.contentW}` : '');
// label above a rising or peak point, below a falling or low one
const wtLabelUp = (T, i) => {
  const t = T[i], a = T[i - 1] ?? t, b = T[i + 1] ?? t;
  return a < t && b < t || b >= a && !(a > t && b > t);
};
// label box top (2h x 17 px): 6 px clear of the line over its span (the drawn cubic strays from the chords) and of the now dot
function wtLabelTop(pts, i, x, up, h = 16) {
  const L = pts[0][0], R = pts[pts.length - 1][0];
  const at = px => {
    px = clamp(px, L, R);
    const j = Math.max(1, pts.findIndex(q => px <= q[0])), [x0, y0] = pts[j - 1], [x1, y1] = pts[j];
    return y0 + (y1 - y0) * (px - x0) / (x1 - x0);
  };
  const ys = [x - h, x + h].map(at).concat(pts.filter(q => Math.abs(q[0] - x) < h).map(q => q[1]), i ? [] : pts[0][1] + (up ? -6 : 6));
  return up ? Math.min(...ys) - 23 : Math.max(...ys) + 6;
}
// a value label (w px wide) takes the first free spot: its side (wtLabelUp), the other side, then shifted sideways; every
// spot keeps 4 px to the boxes already taken (sun times, hour axis, rain and warning captions, the now dot, other values)
// and stays inside the plot. null: no spot is free, the label is left out.
function wtPlace(pts, i, x, up, w, taken, g) {
  for (const dx of [0, -w / 2 - 6, w / 2 + 6, -w - 8, w + 8]) for (const u of [up, !up]) {
    const cx = clamp(x + dx, w / 2, g.pw - w / 2), t = wtLabelTop(pts, i, cx, u, w / 2);
    const b = { l: cx - w / 2, r: cx + w / 2, t, b: t + 17 };
    if (t >= 0 && b.b <= g.ph && !taken.some(o => b.l < o.r + 4 && o.l < b.r + 4 && b.t < o.b + 4 && o.t < b.b + 4)) return { x: cx, y: t, box: b };
  }
  return null;
}
const wtX = (i, g = WT_G) => g.pad + i * (g.pw - 2 * g.pad) / WT_N;

const wtClock = d => (d.getMinutes() ? `${d.getHours()}:${pad(d.getMinutes())}` : String(d.getHours()));
const wtTitle = n => String(n || '').toLowerCase().replace(/(^|[\s-])(\S)/g, (m, a, b) => a + b.toUpperCase());
const wtRound = v => { const r = Math.round(v); return r === 0 ? 0 : r; }; // never "-0"
const wtDeg = v => numText(`${wtRound(v)}°`); // a negative degree has the true minus, as on the Home card
// escaped text where a number never wraps away from its unit
// a number keeps its unit, a range with a unit stays together (a unit alone on a line reads as an error)
const wtNb = (s, lng = 'de') => esc(s).replace(LEX[lng].nbsp.unit, '$1&nbsp;$2').replace(LEX[lng].nbsp.range, '$1&nbsp;$2&nbsp;$3')
  .replace(LEX[lng].nbsp.lead, '$1&nbsp;$2'); // a lead word never stays alone at a line end before its number
// sun times padded as the header reads them: 07:05, so the column of times lines up
const wtSun = d => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const wtDayDiff = (d, now) => Math.round((dayStart(d) - dayStart(now)) / 864e5);
const wtDayWord = (d, now, lng = 'de') => { const k = wtDayDiff(d, now); return k === 0 ? t('agenda.today', undefined, lng) : k === 1 ? t('agenda.tomorrow', undefined, lng) : dayName(d, lng, true); };
// a warning name the summary can carry: the event before the joining word, the level word when that still is long
const wtShort = (w, lng = 'de') => { const e = w.title.split(LEX.de.dwd.joiner)[0]; return e.length <= 24 ? e : wtLevel(w.level, lng); };
// a rain warning already states the expected l/m²: the model total beside it needs its source named
const wtRainWarn = w => !!(w && w.main && /l\/m[²2]/.test(w.main.top));
// what falls from the sky in that hour
const wtWetId = h => (h && /^snowy-rainy/.test(h.condition) ? 'sleet' : h && /^snowy/.test(h.condition) ? 'snow' : h && h.condition === 'hail' ? 'hail' : 'rain');
const wtWetWord = (h, lng = 'de') => t(`wx.wet_${wtWetId(h)}`, undefined, lng);
// a unit inside a tracked-caps caption keeps its case (wetter.css .un)
const WT_UN = u => `<span class="un">${u}</span>`;
const wtMm = (v, lng = 'de') => (v >= 10 ? String(Math.round(v)) : num(v, 1, lng));
const wtCompass = (deg, lng = 'de') => LEX[lng].compass[Math.round((((Number(deg) || 0) % 360) + 360) % 360 / 45) % 8];

// "55-70 [km/h]" -> {text: range, top: upper bound}, "<60 [km/h]" -> up to 60 km/h, "~75 [km/h]" -> about 75 km/h (German words from wx.value_*)
function wtValue(raw, lng = 'de') {
  const T = (key, vars) => t(key, vars, lng);
  const m = /^\s*([<~]?)\s*(\d+(?:[.,]\d+)?)(?:\s*-\s*(\d+(?:[.,]\d+)?))?\s*(?:\[(.*?)\])?\s*$/.exec(String(raw ?? ''));
  if (!m) return { text: String(raw ?? ''), top: String(raw ?? '') };
  const [, pre, a, b, unit] = m, u = unit ? ` ${unit}` : '';
  if (pre === '<') return { text: T('wx.value_up_to', { value: `${a}${u}` }), top: T('wx.value_up_to', { value: `${a}${u}` }) };
  if (pre === '~') return { text: T('wx.value_about', { value: `${a}${u}` }), top: T('wx.value_about', { value: `${a}${u}` }) };
  if (b) return { text: T('wx.value_range', { from: a, to: `${b}${u}` }), top: T('wx.value_up_to', { value: `${b}${u}` }) };
  return { text: `${a}${u}`, top: `${a}${u}` };
}
// the first parameter that is neither the direction nor an exposure extra (LEX.de.dwd.skipParam) names the warning
function wtMain(params, lng = 'de') {
  for (const [k, v] of Object.entries(params || {})) {
    if (LEX.de.dwd.skipParam.test(k)) continue;
    const p = wtValue(v, lng);
    return { key: k, text: `${k} ${p.text}`, top: p.top };
  }
  return null;
}

// time words for a span; { day, text } where day is the short form the summary uses
function wtSpan(start, end, now, lng = 'de') {
  const T = (key, vars) => t(key, vars, lng);
  const evening = now.getHours() >= 17, e = wtClock(end), ke = wtDayDiff(end, now), ks = wtDayDiff(start, now);
  const lower = d => (wtDayDiff(d, now) === 1 ? T('wx.tomorrow_lc') : wtDayWord(d, now, lng));
  if (start <= now) {
    const text = ke === 0 || (ke === 1 && evening && end.getHours() < 12) ? T('wx.until_clock', { end: e }) : T('wx.until_day_clock', { day: lower(end), end: e });
    return { day: T('wx.now'), text };
  }
  const s = wtClock(start);
  if (evening && ((ks === 0 && ke === 1 && start.getHours() >= 17 && end.getHours() < 12) || (ks === 1 && ke === 1 && start.getHours() <= 6 && end.getHours() <= 12))) {
    return { day: T('wx.tonight'), text: T('wx.tonight_span', { start: s, end: e }) };
  }
  const day = wtDayWord(start, now, lng);
  return { day, text: ke === ks ? T('wx.span_same_day', { day, start: s, end: e }) : T('wx.span_days', { day, start: s, endday: lower(end), end: e }) };
}

// DWD instruction text: a notes heading, then a to-do heading, bullets after each -> { notes: [a], todo: [b] }
function wtInstr(text) {
  const out = { notes: [], todo: [] };
  let cur = out.notes;
  for (const line of String(text || '').split('\n').map(l => l.trim())) {
    if (LEX.de.dwd.todoHead.test(line)) cur = out.todo;
    else if (LEX.de.dwd.noteHead.test(line)) cur = out.notes;
    else if (line.startsWith('·')) cur.push(line.replace(/^·\s*/, ''));
  }
  return out;
}

// both DWD sensors merged: ended warnings dropped, name plus start deduped, sorted by start
function wtParseWarnings(states, now, lng = 'de') {
  const out = [], seen = new Set();
  for (const s of states) {
    const a = s && s.attributes, count = a ? Number(a.warning_count) : 0;
    if (!(count > 0)) continue;
    for (let n = 1; n <= count; n++) {
      const name = a[`warning_${n}_name`], start = new Date(a[`warning_${n}_start`]), end = new Date(a[`warning_${n}_end`]);
      if (!name || isNaN(start) || isNaN(end) || end <= now) continue;
      const k = `${name}|${start.getTime()}`;
      if (seen.has(k)) continue;
      seen.add(k);
      const level = clamp(Number(a[`warning_${n}_level`]) || 1, 1, 4), main = wtMain(a[`warning_${n}_parameters`], lng);
      out.push({ id: `w-${level}-${start.getTime()}-${String(name).toLowerCase().replace(/[^\p{L}]+/gu, '')}`, name: String(name), title: wtTitle(name), level, start, end,
        active: start <= now, wind: LEX.de.dwd.windWarn.test(name), main, span: wtSpan(start, end, now, lng),
        headline: a[`warning_${n}_headline`] || '', description: a[`warning_${n}_description`] || '', instr: wtInstr(a[`warning_${n}_instruction`]) });
    }
  }
  return out.sort((x, y) => x.start - y.start || y.level - x.level);
}

// monotone cubic through the points (never overshoots): exactly one M and n-1 C, so `d` can transition
function wtPath(pts) {
  const n = pts.length, f = v => Math.round(v * 10) / 10;
  if (n < 2) return '';
  const dx = [], sl = [];
  for (let i = 0; i < n - 1; i++) { dx.push(pts[i + 1][0] - pts[i][0]); sl.push((pts[i + 1][1] - pts[i][1]) / dx[i]); }
  const m = [sl[0]];
  for (let i = 1; i < n - 1; i++) m.push(sl[i - 1] * sl[i] <= 0 ? 0 : (sl[i - 1] + sl[i]) / 2);
  m.push(sl[n - 2]);
  for (let i = 0; i < n - 1; i++) {
    if (sl[i] === 0) { m[i] = 0; m[i + 1] = 0; continue; }
    const a = m[i] / sl[i], b = m[i + 1] / sl[i], h = Math.hypot(a, b);
    if (h > 3) { m[i] = 3 * a / h * sl[i]; m[i + 1] = 3 * b / h * sl[i]; }
  }
  let d = `M${f(pts[0][0])} ${f(pts[0][1])}`;
  for (let i = 0; i < n - 1; i++) {
    const x0 = pts[i][0], y0 = pts[i][1], x1 = pts[i + 1][0], y1 = pts[i + 1][1];
    d += `C${f(x0 + dx[i] / 3)} ${f(y0 + m[i] * dx[i] / 3)} ${f(x1 - dx[i] / 3)} ${f(y1 - m[i + 1] * dx[i] / 3)} ${f(x1)} ${f(y1)}`;
  }
  return d;
}

// rain bar: full height at 4 mm/h, at least 3 px when the chance is 30 % or more; opacity follows the chance
function wtBar(h, g = WT_G) {
  const mm = Number(h.precipitation) || 0, p = clamp((Number(h.precipitation_probability) || 0) / 100, 0, 1);
  let px = clamp(mm / 4, 0, 1) * g.rain;
  if (p >= 0.3) px = Math.max(3, px); else if (mm <= 0) px = 0;
  return { px, op: Math.round((0.25 + 0.75 * p) * 100) / 100, mm };
}

// temperature scale of the window: min and max with at least 6 degrees of span, centred
function wtScale(win) {
  const t = win.map(h => Number(h.temperature)).filter(Number.isFinite);
  const lo = Math.min(...t), hi = Math.max(...t), span = Math.max(6, hi - lo), mid = (hi + lo) / 2;
  return { lo, hi, min: mid - span / 2, span };
}
const wtY = (t, sc, g = WT_G) => g.by - (t - sc.min) / sc.span * (g.by - g.ty);

// half the width of an axis label, estimated from its characters (a day name is tracked capitals)
const wtHalf = (label, day) => (label.length * (day ? 11 : 8.5) + 4) / 2;
// axis marks: every full hour divisible by 3, "now" first, the weekday at midnight; a label already used is skipped
// The hour right after the now mark sits one slot away and would collide with it: it gets no mark. If that hour is midnight,
// the day name moves on to the next label instead ("SO" at 3), so the day change stays readable.
// With a plot geometry, when the first mark would sit too close to "Jetzt" (less than a full 3 hour gap, or its label box would
// touch it), the axis falls back to every second mark, starting with the second one: a regular pattern, never one dropped label.
// Marks that are left out have no tick and no gust value either, so the gust row follows the same ticks.
function wtAxis(win, lng = 'de', g = null) {
  const used = new Set(), out = [], cand = [];
  let day = null;
  win.forEach((h, i) => {
    const hr = h.d.getHours();
    if (i === 0) { const now = t('wx.now', undefined, lng); used.add(now); out.push({ i, ts: h.d.getTime(), label: now, day: false }); return; }
    if (hr === 0) day = dayName(h.d, lng, true);
    if (hr % 3 !== 0 || h.d.getMinutes() !== 0 || i < 2) return;
    const label = day || String(hr);
    if (used.has(label)) return;
    used.add(label);
    cand.push({ i, ts: h.d.getTime(), label, day: !!day });
    day = null;
  });
  const c0 = cand[0];
  const crowded = g && c0 && (c0.i < 3 || wtX(c0.i, g) - wtX(0, g) < wtHalf(out[0].label, false) + wtHalf(c0.label, c0.day) + 6);
  if (!crowded) return out.concat(cand);
  // a day name on a left-out midnight moves on to the next kept mark, so the day change stays readable
  let carry = null;
  return out.concat(cand.filter((m, k) => { if (m.day) carry = m.label; if (k % 2 === 0) return false; if (carry && !m.day) { m.label = carry; m.day = true; } carry = null; return true; }));
}

// warning bars on the timeline: clipped to the window, stacked in rows when they overlap
function wtBars(warns, t0, t1, g = WT_G) {
  const rows = [], out = [];
  for (const w of warns) {
    const a = Math.max(w.start, t0), b = Math.min(w.end, t1);
    if (b <= a) continue;
    let r = rows.findIndex(end => end <= a);
    if (r < 0) { r = rows.length; rows.push(0); }
    if (r > 1) { rows.pop(); continue; } // a third concurrent warning has no track: the hint list names it
    rows[r] = b;
    out.push({ w, row: r, x0: g.pad + (a - t0) / (t1 - t0) * (g.pw - 2 * g.pad), x1: g.pad + (b - t0) / (t1 - t0) * (g.pw - 2 * g.pad) });
  }
  return out;
}

const wtUv = (v, lng = 'de') => t(v < 3 ? 'wx.uv_low' : v < 6 ? 'wx.uv_moderate' : v < 8 ? 'wx.uv_high' : v < 11 ? 'wx.uv_very_high' : 'wx.uv_extreme', undefined, lng);
// pressure in 3 h from the forecast: { word, rot } (the arrow points right when steady)
function wtTrend(d, lng = 'de') {
  const T = (key, vars) => t(key, vars, lng);
  if (!Number.isFinite(d)) return { word: '–', rot: 0 };
  if (d >= 1) return { word: T('wx.trend_rising'), rot: -45 };
  if (d <= -3) return { word: T('wx.trend_falling_fast'), rot: 70 };
  if (d <= -1) return { word: T('wx.trend_falling'), rot: 40 };
  return { word: T('wx.trend_steady'), rot: 0 };
}

// ---------- icons: one line set (24 viewBox, stroke only), parts carry classes so the big one can move ----------
const WT_P = {
  sun: (x, y, r, ray) => `<g class="ray"><path d="${[0, 45, 90, 135, 180, 225, 270, 315].map(a => { const c = Math.cos(a * Math.PI / 180), s = Math.sin(a * Math.PI / 180); return `M${(x + c * (r + 2.2)).toFixed(1)} ${(y + s * (r + 2.2)).toFixed(1)}L${(x + c * (r + 2.2 + ray)).toFixed(1)} ${(y + s * (r + 2.2 + ray)).toFixed(1)}`; }).join('')}"/></g><circle class="core" cx="${x}" cy="${y}" r="${r}"/>`,
  moon: (x, y, s) => `<g style="transform:translate(${x}px,${y}px) scale(${s})"><g class="moon"><path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5z" transform="translate(-12 -12)"/></g></g>`,
  cloud: (dy = 0, dx = 0) => `<g class="cl"><path class="cb" style="transform:translate(${dx}px,${dy}px)" d="M7.5 19a4 4 0 0 1-.6-7.95 5.5 5.5 0 0 1 10.6 1.45A3.3 3.3 0 0 1 17 19z"/></g>`,
  drops: n => [[8.5, 20.2], [12, 21.4], [15.5, 20.2], [10.2, 22.6], [13.8, 22.6]].slice(0, n).map(([x, y], i) => `<path class="dr d${i}" d="M${x} ${y - 1.4}l-.7 1.6"/>`).join(''),
  flakes: n => [[8.5, 20.8], [12, 21.8], [15.5, 20.8]].slice(0, n).map(([x, y], i) => `<path class="fl f${i}" d="M${x} ${y - 1}v2M${x - .9} ${y - .5}l1.8 1M${x + .9} ${y - .5}l-1.8 1"/>`).join(''),
  bolt: '<path class="bolt" d="M12.8 14.2 9.6 18.6h3l-1.4 3.6"/>',
  wind: '<path class="wl w0" d="M3 8h11a2.5 2.5 0 1 0-2.5-2.5"/><path class="wl w1" d="M3 12.5h15.5a2.5 2.5 0 1 1-2.5 2.5"/><path class="wl w2" d="M3 17h7.5a2 2 0 1 1-2 2"/>',
};
// condition -> icon markup; night swaps sun for moon
function wtIcon(cond, night = false, cls = '') {
  const P = WT_P, up = P.cloud(-2.5);
  let g;
  switch (cond) {
    case 'sunny': g = night ? P.moon(12, 12, 1.1) : P.sun(12, 12, 4.4, 2.2); break;
    case 'clear-night': g = P.moon(12, 12, 1.1); break;
    case 'partlycloudy': g = (night ? P.moon(8.6, 8.4, .62) : P.sun(8.4, 8.4, 3.2, 1.6)) + P.cloud(0, 1); break;
    case 'fog': g = P.cloud(-3.5) + `<path class="fg g1" d="M4.5 18.6h15"/><path class="fg g2" d="M7 21.8h10"/>`; break; // a cloud over two mist lines, never bare lines that read as a menu
    case 'rainy': g = up + P.drops(3); break;
    case 'pouring': g = up + P.drops(5); break;
    case 'snowy': g = up + P.flakes(3); break;
    case 'snowy-rainy': g = up + P.drops(1) + P.flakes(3).slice(P.flakes(1).length); break;
    case 'hail': g = up + [[8.5, 20.8], [12, 21.8], [15.5, 20.8]].map(([x, y], i) => `<circle class="fl f${i}" cx="${x}" cy="${y}" r=".7"/>`).join(''); break;
    case 'lightning': g = up + P.bolt; break;
    case 'lightning-rainy': g = up + P.bolt + P.drops(3).replace(/<path class="dr d1"[^>]*>/, ''); break;
    case 'windy': g = P.wind; break;
    case 'windy-variant': g = P.cloud(-3.5) + '<path class="wl w1" d="M3 17.5h11.5a2.2 2.2 0 1 1-2 2.6"/>'; break;
    case 'exceptional': g = P.wind; break;
    default: g = P.cloud(0);
  }
  return `<svg class="wi ${cls}" viewBox="0 0 24 24" aria-hidden="true">${g}</svg>`;
}
const WT_ICO = {
  frost: '<svg class="wi" viewBox="0 0 24 24"><path d="M12 3v18M4.2 7.5l15.6 9M4.2 16.5l15.6-9M9.5 4.8 12 7l2.5-2.2M9.5 19.2 12 17l2.5 2.2"/></svg>',
  umbrella: '<svg class="wi" viewBox="0 0 24 24"><path d="M3 12a9 9 0 0 1 18 0zM12 12v6.5a2 2 0 0 0 4 0"/></svg>',
  heat: '<svg class="wi" viewBox="0 0 24 24"><path d="M10 4a2 2 0 0 1 4 0v9.2a4 4 0 1 1-4 0zM12 9v7"/></svg>',
  shirt: '<svg class="wi" viewBox="0 0 24 24"><path d="M8 3 3 7l3 3 2-1v12h8V9l2 1 3-3-5-4a4 4 0 0 1-8 0z"/></svg>',
  check: '<svg class="wi chk" viewBox="0 0 24 24"><path pathLength="1" d="M4.5 12.8 9.6 18 19.5 6.5"/></svg>',
};

const WeatherView = {
  // ----- data -----
  warnings(now) { const w = cfgOf(this).warn; return w ? wtParseWarnings([this.st(w.cur), w.pre && this.st(w.pre)], now, viewLng(this)) : []; },
  // the next 25 hourly points from the current hour (local hour labels, see wtAxis)
  win24(now) {
    const hs = ((this.fc && this.fc.hourly) || []).map(h => ({ ...h, d: new Date(h.datetime) })).filter(h => !isNaN(h.d)).sort((a, b) => a.d - b.d);
    let i = 0;
    while (i + 1 < hs.length && hs[i + 1].d <= now) i++;
    const w = hs.slice(i, i + WT_N + 1);
    return w.length >= 2 && w.every(h => Number.isFinite(Number(h.temperature))) ? w : [];
  },
  // next sunrise and sunset, and whether it is night now; the cycle is extended by whole days for the night bands
  sunInfo() {
    const s = this.st('sun.sun'), a = s && s.attributes;
    if (!a) return null;
    const rise = new Date(a.next_rising), set = new Date(a.next_setting);
    if (isNaN(rise) || isNaN(set)) return null;
    return { rise, set, night: rise < set };
  },
  nightBands(t0, t1) {
    const sun = this.sunInfo();
    if (!sun) return [];
    // as many days around the next sunrise as the window spans: the day popup asks for a week ahead
    const ev = [], r = sun.rise.getTime();
    for (let k = Math.floor((t0 - r) / 864e5) - 1; k <= Math.ceil((t1 - r) / 864e5) + 1; k++) { ev.push({ t: sun.rise.getTime() + k * 864e5, up: true }); ev.push({ t: sun.set.getTime() + k * 864e5, up: false }); }
    ev.sort((a, b) => a.t - b.t);
    const out = [];
    for (let i = 0; i + 1 < ev.length; i++) {
      if (ev[i].up || !ev[i + 1].up) continue;
      const a = ev[i].t, b = ev[i + 1].t;
      if (b <= t0 || a >= t1) continue;
      out.push({ from: Math.max(a, t0), to: Math.min(b, t1), setIn: a > t0, riseIn: b < t1, set: new Date(a), rise: new Date(b) });
    }
    return out;
  },
  isDay(d) {
    const sun = this.sunInfo();
    if (!sun) return d.getHours() >= 7 && d.getHours() < 19;
    // shift the known next events to the day of d
    const k = Math.round((d - sun.rise) / 864e5), r = sun.rise.getTime() + k * 864e5, s = sun.set.getTime() + Math.round((d - sun.set) / 864e5) * 864e5;
    return r < s ? d >= r && d < s : d >= r || d < s;
  },
  rainOf(win) {
    const wet = win.map(h => this.wet(h)), total = win.reduce((a, h) => a + (Number(h.precipitation) || 0), 0);
    const first = wet.indexOf(true);
    let end = -1;
    if (wet[0]) { end = wet.indexOf(false); }
    return { first, now: !!wet[0], end, endsInWindow: end > 0, total, any: first >= 0 };
  },
  // weather attributes of the entity (now): wind, gusts, pressure, visibility
  // the weather entity this card reads: the household plan's when the card runs on the plan (the strategy's weather view has no
  // `weather` option), else the configured one; the forecast subscription takes the same id
  wtId() { return this._weatherId ? this._weatherId() : cfgOf(this).weather; },
  wtState() { const id = this.wtId(); return id ? this.st(id) : undefined; },
  // the outside temperature and whether it is a measured value: the plan's outdoor readings, else the weather entity
  wtOut() {
    if (cfgOf(this).auto !== false && this.plan && this.homeOutdoor) {
      const ctx = this.ctx;
      return { v: this.homeOutdoor(ctx), measured: this.plan.home.outdoor.some(r => r.entity !== this.plan.home.weather && homeReading(ctx.hass, r) != null) }; // the weather entity's own temperature is the forecast, not a measurement
    }
    return { v: this.outTemp(), measured: cfgOf(this).tempOut.some(id => this.fnum(id) != null) };
  },
  // the plot width follows the content width (wtGeo): on the weather view a resize inside one size class (a sidebar opening) draws it again
  layoutChanged(state) {
    const o = this._size;
    return !o || o.w !== state.w || o.h !== state.h || o.shape !== state.shape || (!!this.screenEl && this.screenEl.classList.contains('v-wetter') && o.contentW !== state.contentW);
  },
  wx() { const s = this.wtState(); return s && s.attributes ? s.attributes : {}; },
  dwdKnown() { const w = cfgOf(this).warn; return !!w && [w.cur, w.pre].filter(Boolean).some(id => { const s = this.st(id); return !!s && s.state !== 'unavailable' && s.state !== 'unknown'; }); },

  // ----- text -----
  rainCap(win, now, warns = []) {
    const r = this.rainOf(win);
    if (!r.any) return tv(this, 'wx.dry');
    const word = wtWetWord(win[r.now ? 0 : r.first], viewLng(this));
    if (r.now) return r.endsInWindow ? `${word} <b>${tv(this, 'wx.until_lc', { end: wtClock(win[r.end].d) })}</b>` : `${word} <b>${tv(this, 'wx.continues')}</b>`;
    const model = warns.some(w => wtRainWarn(w) && w.start < win[win.length - 1].d && w.end > win[0].d); // beside a l/m² warning the sum is the model's
    const mm = r.total >= 0.1 ? `${model ? tv(this, 'wx.model_prefix') : ''}<b>${wtMm(r.total, viewLng(this))} ${WT_UN('mm')}</b> · ` : '';
    return `${word} ${mm}${tv(this, 'wx.from_lc')} <b>${tv(this, 'wx.clock', { clock: wtClock(win[r.first].d) })}</b>`;
  },

  // the facts of the summary sentence (numbers and clock strings, no words); SENT.de builds the text
  summary(now, win, warns) {
    const end = new Date(now.getTime() + 864e5);
    const w = warns.filter(x => x.start < end).sort((a, b) => b.level - a.level || a.start - b.start)[0];
    const facts = { warn: w ? { day: w.span.day, name: wtShort(w, viewLng(this)), top: w.main ? w.main.top : '' } : null, rain: null, tomorrow: null };
    // a l/m² warning is the rain figure already: a model total beside it reads as a contradiction (any active one counts, not only the strongest)
    const rainWarn = win.length > 0 && warns.some(x => wtRainWarn(x) && x.start < win[win.length - 1].d && x.end > win[0].d);
    if (win.length) {
      const r = this.rainOf(win);
      const wet = wtWetId(win[r.now ? 0 : Math.max(0, r.first)]), lastH = win[win.length - 1];
      if (r.now) facts.rain = { kind: 'now', wet, end: r.endsInWindow ? wtClock(win[r.end].d) : null };
      else if (r.any) facts.rain = { kind: 'ahead', wet, first: wtClock(win[r.first].d), total: r.total >= 1 && !rainWarn ? wtMm(r.total, viewLng(this)) : null };
      else facts.rain = { kind: 'dry', evening: lastH.d.getHours() >= 16 || wtDayDiff(lastH.d, now) === 0, last: wtClock(lastH.d) };
    }
    const tmr = addDays(dayStart(now), 1), dd = this.daily(tmr);
    if (dd && Number.isFinite(Number(dd.temperature))) {
      const early = this.tempAt(tmr, 7), lo = early != null ? early : dd.templow;
      facts.tomorrow = { hi: wtDeg(dd.temperature), lo: Number.isFinite(Number(lo)) ? wtDeg(lo) : null };
    }
    return bindNum(SENT[viewLng(this)].weatherSummary(facts));
  },

  // our own hints in order of urgency; a gust hint a DWD wind warning already covers is left out
  hints(now, win, warns) {
    const out = [], w = this.wx(), wetH = h => this.wet(h);
    if (!win.length) return out;
    const temps = win.map(h => Number(h.temperature)), tmin = Math.min(...temps), tmax = Math.max(...temps);
    const at = h => wtClock(h.d);
    if (tmin <= 2) {
      const night = win[temps.indexOf(tmin)].d.getHours();
      if (tmin <= 0) out.push({ k: 'frost', ico: WT_ICO.frost, title: tv(this, night < 9 || night >= 18 ? 'wx.hint_frost_night' : 'wx.hint_frost'), sub: tv(this, 'wx.hint_frost_sub', { deg: wtDeg(tmin) }) });
      else out.push({ k: 'bodenfrost', ico: WT_ICO.frost, title: tv(this, 'wx.hint_ground_frost'), sub: tv(this, 'wx.hint_up_to', { deg: wtDeg(tmin) }) });
    }
    const storm = win.find(h => /^lightning/.test(h.condition));
    if (storm) out.push({ k: 'gewitter', ico: wtIcon('lightning'), title: tv(this, 'wx.hint_storm'), sub: tv(this, 'wx.hint_around', { clock: at(storm) }) });
    const snow = win.find(h => /^snowy/.test(h.condition));
    if (snow) out.push({ k: 'schnee', ico: wtIcon('snowy'), title: tv(this, 'wx.hint_snow'), sub: tv(this, 'wx.hint_from', { clock: at(snow) }) });
    const gust = Math.max(...win.map(h => Number(h.wind_gust_speed) || 0));
    if (gust >= 60 && !warns.some(x => x.wind)) {
      out.push({ k: 'boen', ico: wtIcon('windy'), title: tv(this, 'wx.hint_secure'), sub: tv(this, 'wx.hint_gusts_sub', { gust: wtRound(gust), clock: at(win.find(h => (Number(h.wind_gust_speed) || 0) >= 60)) }) });
    }
    const day = now.getHours() < 9 ? dayStart(now) : dayStart(addDays(now, 1));
    const dh = this.hourly(day), rainEarly = dh.find(h => h.d.getHours() >= 7 && h.d.getHours() <= 9 && wetH(h) && !/^snowy|^hail/.test(h.condition));
    if (rainEarly) out.push({ k: 'schirm', ico: WT_ICO.umbrella, title: tv(this, 'wx.hint_umbrella'), sub: tv(this, 'wx.hint_rain_from', { clock: at(rainEarly) }) });
    const vis = Number(w.visibility), fog = win.slice(0, 6).some(h => h.condition === 'fog');
    if ((Number.isFinite(vis) && vis < 1) || fog) out.push({ k: 'nebel', ico: wtIcon('fog'), title: tv(this, 'wx.hint_fog'), sub: tv(this, 'wx.hint_fog_sub') });
    const uvH = win.reduce((b, h) => ((Number(h.uv_index) || 0) > (Number(b.uv_index) || 0) ? h : b), win[0]);
    if ((Number(uvH.uv_index) || 0) >= 6) out.push({ k: 'uv', ico: wtIcon('sunny'), title: tv(this, 'wx.hint_uv'), sub: tv(this, 'wx.hint_uv_sub', { uv: wtRound(uvH.uv_index), clock: at(uvH) }) });
    if (tmax >= 28) out.push({ k: 'hitze', ico: WT_ICO.heat, title: tv(this, 'wx.hint_heat'), sub: tv(this, 'wx.hint_heat_sub', { deg: wtDeg(tmax) }) });
    // the next run of daylight hours that is long enough to dry washing
    const runs = []; let cur = null;
    for (const h of win) { if (this.isDay(h.d)) { if (!cur) runs.push(cur = []); cur.push(h); } else cur = null; }
    const dry = (runs.find(r => r.length >= 6) || []).slice(0, 6);
    if (dry.length === 6 && !dry.some(wetH) && Math.max(...dry.map(h => Number(h.temperature))) >= 12 &&
      dry.reduce((a, h) => a + (Number(h.humidity) || 0), 0) / 6 < 75 && dry.every(h => (Number(h.wind_gust_speed) || 0) < 50)) {
      const last = new Date(dry[5].d.getTime() + 36e5);
      out.push({ k: 'waesche', ico: WT_ICO.shirt, title: tv(this, sameDay(dry[0].d, now) ? 'wx.hint_laundry' : 'wx.hint_laundry_tomorrow'), sub: tv(this, 'wx.hint_laundry_sub', { clock: wtClock(last) }) });
    }
    return out;
  },

  // warnings first, then hints, three rows at most
  notes(now, win, warns) { return { warns: warns.slice(0, 3), hints: this.hints(now, win, warns).slice(0, Math.max(0, 3 - warns.length)) }; },

  // seven columns from today on one shared temperature scale
  week(now) {
    const list = ((this.fc && this.fc.daily) || []).map(d => ({ ...d, d: new Date(d.datetime) })).filter(d => !isNaN(d.d)).sort((a, b) => a.d - b.d);
    const i = list.findIndex(d => sameDay(d.d, now));
    const days = (i < 0 ? [] : list.slice(i, i + 7)).filter(d => Number.isFinite(Number(d.temperature)));
    if (!days.length) return { cols: [], lo: 0, hi: 0 };
    // today's daily pair covers only the hours left (templow can sit above temperature): widen it with those hours and the measured value
    const cur = this.wtOut().v;
    const range = d => {
      const v = [Number(d.temperature), Number(d.templow)];
      if (wtDayDiff(d.d, now) === 0) v.push(...this.hourly(d.d).map(h => Number(h.temperature)), cur == null ? NaN : Number(cur));
      const ok = v.filter(Number.isFinite);
      return [Math.max(...ok), Math.min(...ok)];
    };
    const rs = days.map(range);
    const hi = Math.max(...rs.map(r => r[0])), lo = Math.min(...rs.map(r => r[1]));
    const span = Math.max(hi - lo, 4);
    const cols = days.map((d, di) => {
      const [t, l] = rs[di];
      const gust = Number(d.wind_gust_speed);
      const dayGust = Number.isFinite(gust) ? gust : Math.max(0, ...this.hourly(d.d).map(h => Number(h.wind_gust_speed) || 0));
      return { ts: d.d.getTime(), label: wtDayWord(d.d, now, viewLng(this)), date: viewLng(this) === 'de' ? `${d.d.getDate()}.${d.d.getMonth() + 1}.` : `${d.d.getMonth() + 1}/${d.d.getDate()}`,
        cond: d.condition === 'clear-night' ? 'sunny' : d.condition, hi: t, lo: l, top: (hi - t) / span, h: Math.max((t - l) / span, 0.04),
        pop: clamp(Number(d.precipitation_probability) || 0, 0, 100), mm: Number(d.precipitation) || 0, gust: dayGust, today: wtDayDiff(d.d, now) === 0 };
    });
    return { cols, lo, hi: lo + span };
  },

  // ----- header status on this tab: sunrise and sunset, then the clock -----
  wtStatus() {
    const sun = this.sunInfo(), t = wtSun;
    return this.statusItems('wt', [
      ['sc', 'span class="cap"', tv(this, 'wx.sun')],
      ['sr', 'b class="su"', `${SUN_ICON.rise}<span>${sun ? t(sun.rise) : '–'}</span>`],
      ['ss', 'b class="su"', `${SUN_ICON.set}<span>${sun ? t(sun.set) : '–'}</span>`],
      ['s', 'i class="sep"', ''], ['t', 'b class="time"', clockSpans(new Date(), ':')]]);
  },

  // ----- blocks -----
  // quiet placeholder while data is missing; leaves (fades) when the real content arrives
  skel(cls, capL, shapes, msg = false) {
    return `<section class="blk ${cls}"><div class="sx sk" data-k="sk" data-in="fade" data-out="gone"><div class="hd"><span class="cap">${capL}</span><span class="cap"></span></div>` +
      `<div class="skb">${shapes}</div>${msg ? `<p class="skm">${tv(this, 'wx.data_soon')}</p>` : ''}</div></section>`;
  },
  blk(cls, head, body) { return `<section class="blk ${cls}"><div class="sx" data-k="ok" data-in="fade" data-out="gone"><div class="hd">${head}</div>${body}</div></section>`; },

  blockNow(now, win, warns) {
    const st = this.wtState(), cond = st && st.state !== 'unavailable' && st.state !== 'unknown' ? st.state : null, out = this.wtOut(), o = out.v;
    if (cond == null && o == null) return this.skel('b-now', tv(this, 'wx.outside'), '<i class="s1"></i><i class="s2"></i><i class="s3"></i><i class="s4"></i>');
    const w = this.wx(), night = !!(this.sunInfo() || {}).night, num0 = v => (Number.isFinite(Number(v)) && v !== null && v !== '' ? Number(v) : null);
    const measured = out.measured;
    const feel = num0(w.apparent_temperature);
    const sum = this.summary(now, win, warns);
    const val = (v, f) => (v == null ? '–' : f(v)), un = u => `<u>${u}</u>`;
    // the arrow carries the trend word (no room in a 120 px cell) as its label
    const ar = (rot, label = '') => `<svg class="ar" viewBox="0 0 24 24"${label ? ` role="img" aria-label="${label}"` : ''} style="transform:rotate(${Math.round(rot)}deg)"><path d="M12 20V5M6.5 10.5 12 5l5.5 5.5"/></svg>`;
    const wind = num0(w.wind_speed), gust = num0(w.wind_gust_speed), hum = num0(w.humidity), pres = num0(w.pressure), vis = num0(w.visibility);
    const tr = win.length > 3 && num0(win[0].pressure) != null && num0(win[3].pressure) != null ? wtTrend(win[3].pressure - win[0].pressure, viewLng(this)) : null;
    const today = win.filter(h => sameDay(h.d, now)), uv = today.length ? Math.max(0, ...today.map(h => Number(h.uv_index) || 0)) : null;
    const gcls = gust == null ? '' : gust >= 62 ? ' g2' : gust >= 50 ? ' g1' : '';
    const facts = [
      ['wind', num0(w.wind_bearing) != null ? tv(this, 'wx.wind_from', { dir: wtCompass(w.wind_bearing, viewLng(this)) }) : tv(this, 'wx.wind'), `<b data-tw>${val(wind, wtRound)}</b>${wind == null ? '' : un('km/h')}${num0(w.wind_bearing) != null ? ar(Number(w.wind_bearing) + 180) : ''}`],
      ['boen', tv(this, 'wx.gusts'), `<b class="${gcls.trim()}" data-tw>${val(gust, wtRound)}</b>${gust == null ? '' : un('km/h')}`],
      ['feuchte', tv(this, 'wx.humidity'), `<b data-tw>${val(hum, wtRound)}</b>${hum == null ? '' : un('%')}`],
      ['druck', tv(this, 'wx.pressure'), `<b data-tw>${val(pres, wtRound)}</b>${pres == null ? '' : un('hPa')}${tr ? ar(90 + tr.rot, tr.word) : ''}`],
      ['uv', tv(this, 'wx.uv'), uv == null ? '<b>–</b>' : `<b data-tw>${wtRound(uv)}</b><em>${wtUv(uv, viewLng(this))}</em>`],
      ['sicht', tv(this, 'wx.visibility'), vis == null ? '<b>–</b>' : vis > 10 ? `<b data-tw>&gt; 10</b>${un('km')}` : `<b data-tw>${num(vis, vis < 10 ? 1 : 0, viewLng(this))}</b>${un('km')}`],
    ].map(([k, cap, v, sub], i) => `<div class="f" data-k="f-${k}" style="--i:${i}"><span class="cap">${cap}</span><span class="v">${v}</span>${sub ? `<em class="sb">${sub}</em>` : ''}</div>`).join('');
    const word = cond ? wtCond(cond, viewLng(this)) : '';
    const body = `<div class="nw"><div class="tmp" data-tw>${o != null ? wtDeg(o) : '–'}</div><div class="icw"><div class="ico" data-k="ic-${esc(cond || 'x')}" data-in="rise" data-out="gone">${wtIcon(cond, night, 'big')}</div></div></div>` +
      `<div class="wd"><div class="cw"><span data-k="cw-${esc(cond || 'x')}" data-in="fade" data-out="gone">${word}</span></div>${feel != null ? `<span class="fe">${tv(this, 'wx.feels_like')} <b data-tw>${wtDeg(feel)}</b></span>` : ''}</div>` +
      `<p class="sm">${wtNb(sum, viewLng(this))}</p><div class="fx">${facts}</div>`;
    return this.blk('b-now', `<span class="cap">${tv(this, 'wx.outside')}</span><span class="cap">${measured ? tv(this, 'wx.measured') : tv(this, 'wx.forecast')}</span>`, body);
  },

  blockDay(now, win, warns) {
    if (!win.length) return this.skel('b-day', tv(this, 'wx.next_24h'), '<i class="s5"></i>', true);
    const intro = !this._wtDone;
    const d = i => (intro ? i : 0);
    let g = wtGeo(this._size);
    const fill = this._wtFill, fk = wtFillKey(this._size);
    if (fill && fk && fill.k === fk && fill.px > 0) g = { ...g, ...wtBand(g.ph + fill.px, g.gut) };
    // a dry window reserves no rain band: the plot is that much shorter and the temperature band keeps its proportions
    if (!win.some(h => wtBar(h, g).px > 0)) { g = { ...g, ...wtBand(g.ph - g.rain, g.gut), rain: 0 }; }
    const wide = g.pw >= 400;
    const sc = wtScale(win), t0 = win[0].d.getTime(), t1 = t0 + WT_N * 36e5;
    const tx = t => g.pad + (t - t0) / (t1 - t0) * (g.pw - 2 * g.pad);
    const pts = win.map((h, i) => [wtX(i, g), wtY(Number(h.temperature), sc, g)]);
    const axis = wtAxis(win, viewLng(this), g);
    // value labels: the full 3-hour marks, "now" only when the next mark is not right beside it
    // on a narrow plot only the two extremes keep a label, the rest would overlap
    const lab0 = axis.filter(m => m.label && (m.i > 0 || !axis.some(x => x.i > 0 && x.i < 2)));
    const lv = lab0.map(m => Number(win[m.i].temperature)), exI = new Set([lab0[lv.indexOf(Math.max(...lv))], lab0[lv.indexOf(Math.min(...lv))]].filter(Boolean).map(m => m.i));
    const lab = wide ? lab0 : lab0.filter(m => exI.has(m.i));
    // the boxes a value label must keep clear of: the hour axis (over the plot top without a gutter, else under it), the now dot
    // with its halo, then the sun times, warning and rain captions as they are drawn
    const ay = g.gut ? g.ph + 9 : 9, taken = axis.filter(m => m.label).map(m => { const x = wtX(m.i, g), h = wtHalf(m.label, m.day); return { l: x - h, r: x + h, t: ay, b: ay + 14 }; });
    taken.push({ l: g.pad - 11, r: g.pad + 11, t: pts[0][1] - 11, b: pts[0][1] + 11 });
    const sy = g.ph * .683, sun = (d, ico, x, right) => {
      const s = wtSun(d), w = 20 + s.length * 9; // icon, gap and tracked digits
      taken.push({ l: right ? x - 6 - w : x + 6, r: right ? x - 6 : x + 6 + w, t: sy, b: sy + 16 });
      return `<span class="sl" style="${right ? `right:${Math.round(g.pw - x + 6)}px` : `left:${Math.round(x + 6)}px`}">${ico}${s}</span>`;
    };
    const bands = this.nightBands(t0, t1).map(b => {
      const x0 = tx(b.from), x1 = tx(b.to);
      const lbl = (b.setIn ? sun(b.set, SUN_ICON.set, x0, x0 > g.pw - 96) : '') + (b.riseIn ? sun(b.rise, SUN_ICON.rise, x1, x1 >= 92) : '');
      return `<div class="nb" data-k="nb-${b.set.getTime()}" style="left:${x0.toFixed(1)}px;width:${(x1 - x0).toFixed(1)}px"><i></i></div>${lbl ? `<div class="nbl" data-k="nl-${b.set.getTime()}">${lbl}</div>` : ''}`;
    }).join('');
    const wbars = wtBars(warns, t0, t1, g).map(b => (b.x1 - b.x0 >= 60 && taken.push({ l: b.x0 + 8, r: b.x1, t: b.row * 24 + 3, b: b.row * 24 + 19 }), `<div class="wb${b.w.level >= 2 ? ' hi' : ''}" data-k="wb-${esc(b.w.id)}" style="left:${b.x0.toFixed(1)}px;width:${(b.x1 - b.x0).toFixed(1)}px;top:${b.row * 24}px;max-width:${Math.round(g.pw - b.x0)}px"><i></i>${b.x1 - b.x0 >= 60 ? `<span class="cap">${esc(b.w.title)}</span>` : ''}</div>`)).join('');
    let wet = null;
    const bars = !g.rain ? '' : win.map((h, i) => {
      const b = wtBar(h, g);
      if (b.mm >= 0.3 && (!wet || b.mm > wet.mm)) wet = { mm: b.mm, i, px: b.px };
      return `<div class="rb" data-k="b-${h.d.getTime()}" style="transform:translateX(${(wtX(i, g) - 6).toFixed(1)}px)"><i class="${b.mm >= 1 ? 's' : ''}" style="transform:scaleY(${(b.px / g.rain).toFixed(3)});opacity:${b.op};--d:${d(i) * 25}ms"></i></div>`;
    }).join('');
    if (wet) taken.push({ l: wtX(wet.i, g) - 24, r: wtX(wet.i, g) + 24, t: g.ph - wet.px - 17, b: g.ph - wet.px - 5 });
    const wlab = wet ? `<div class="rl" data-k="rl" style="transform:translate(${wtX(wet.i, g).toFixed(1)}px,${(g.ph - wet.px - 17).toFixed(1)}px)"><span data-tw>${wtMm(wet.mm, viewLng(this))} mm</span></div>` : '';
    const temps = win.map(h => Number(h.temperature));
    // the end labels move inward, the first one off the now line it would sit on; the extremes pick their spot first
    const vl = [...lab.filter(m => exI.has(m.i)), ...lab.filter(m => !exI.has(m.i))].map(m => {
      const t = Number(win[m.i].temperature), ex = exI.has(m.i);
      const p = wtPlace(pts, m.i, wtX(m.i, g) + (m.i === WT_N ? -12 : m.i === 0 ? 16 : 0), wtLabelUp(temps, m.i), (String(wtRound(t)).length + 1) * 10, taken, g);
      if (!p) return '';
      taken.push(p.box);
      return `<div class="vl" data-k="l-${m.ts}" style="transform:translate(${p.x.toFixed(1)}px,${p.y.toFixed(1)}px)"><span class="${ex ? 'ex' : ''}" style="--d:${intro ? Math.round(250 + m.i / WT_N * 1200) : 0}ms" data-tw>${wtDeg(t)}</span></div>`;
    }).join('');
    // a night edge near the "Jetzt" label: the label gets an opaque chip, its text keeps 6 px to the shading
    const edgeNear = this.nightBands(t0, t1).some(b => [tx(b.from), tx(b.to)].some(e => e > 0 && e < g.pw && Math.abs(e - wtX(0, g)) < wtHalf(axis[0].label, false)));
    const ax = axis.map(m => `<div class="tk${m.i === 0 ? ' now' : ''}${m.i === 0 && edgeNear ? ' clr' : ''}${m.day ? ' day' : ''}" data-k="a-${m.ts}" style="transform:translateX(${wtX(m.i, g).toFixed(1)}px)"><i></i><span>${m.label}</span></div>`).join('');
    const wd = axis.map(m => {
      const h = win[m.i], gu = Number(h.wind_gust_speed), c = !Number.isFinite(gu) ? '' : gu >= 62 ? 'g2' : gu >= 50 ? 'g1' : '';
      return `<div class="wk" data-k="w-${m.ts}" style="transform:translateX(${wtX(m.i, g).toFixed(1)}px)"><svg class="ar" viewBox="0 0 24 24" style="transform:rotate(${Math.round((Number(h.wind_bearing) || 0) + 180)}deg)"><path d="M12 20V5M6.5 10.5 12 5l5.5 5.5"/></svg><b class="${c}" data-tw>${Number.isFinite(gu) ? wtRound(gu) : '–'}</b></div>`;
    }).join('');
    // an hour tapped on Jetzt: a rule through it with its values, for a minute
    const fo = this._wtFocus && Date.now() < this._wtFocus.until ? win.findIndex(h => h.d.getTime() === this._wtFocus.ts) : -1;
    const fh = fo < 0 ? null : win[fo], fpop = fh ? clamp(Number(fh.precipitation_probability) || 0, 0, 100) : 0;
    const focus = fh ? `<div class="fo" data-k="fo-${fh.d.getTime()}" data-in="fade" data-out="fade" style="transform:translateX(${wtX(fo, g).toFixed(1)}px)"><i></i><em style="top:${pts[fo][1].toFixed(1)}px"></em></div>` : '';
    // its values take the head of the block, the warning bars stay readable
    const cap = fh ? `<span class="cap wst" data-k="fo-cap" data-in="fade" data-out="fade"><b>${tv(this, 'wx.clock', { clock: fh.d.getHours() })}</b> · ${wtDeg(Number(fh.temperature))} · ${fpop >= 10 ? tv(this, 'wx.rain_pct', { pct: wtRound(fpop) }) : tv(this, 'wx.dry')}</span>`
      : `<span class="cap wst">${this.rainCap(win, now, warns)}</span>`;
    const plot = `<div class="plot">${bands}${wbars}${focus}<svg class="pl" viewBox="0 0 ${g.pw} ${g.ph}" width="${g.pw}" height="${g.ph}"><path class="ln" pathLength="1" d="${wtPath(pts)}" style="d:path('${wtPath(pts)}')"/></svg>` +
      `<i class="nl" style="transform:translateX(${g.pad}px)"></i>${bars}${wlab}${vl}<div class="nd2" style="transform:translate(${g.pad}px,${pts[0][1].toFixed(1)}px)"><i></i></div></div>`;
    const body = `<div class="cht" style="--pw:${g.pw}px;--ph:${g.ph}px;--rain:${g.rain}px;--gut:${g.gut}px;--pad:${g.pad}px"><div class="gt g1"><span class="cap" style="top:${Math.round((g.ty + g.by) / 2 - 7)}px">°C</span>${g.rain ? `<span class="cap" style="top:${g.ph - 30}px">mm</span>` : ''}</div>${plot}` +
      `<div class="gt"></div><div class="axr">${ax}</div><div class="gt g3"><span class="cap">${tv(this, 'wx.gusts')}</span></div><div class="wrow"><span class="wcap cap">${tv(this, 'wx.gusts')} ${WT_UN('km/h')}</span>${wd}</div></div>`;
    if (intro) clearTimeout(this._wtT), this._wtT = setTimeout(() => { this._wtDone = true; }, 2600);
    return this.blk('b-day', `<span class="cap">${tv(this, 'wx.next_24h')}</span>${cap}`, body);
  },

  blockNotes(now, win, warns) {
    if (!this.dwdKnown() && !win.length) return this.skel('b-notes', tv(this, 'wx.notes'), '<i class="s6"></i><i class="s6"></i>');
    const n = this.notes(now, win, warns), cap = !this.dwdKnown() ? tv(this, 'wx.dwd_unreachable') : warns.length ? pv(this, 'wx.dwd_warnings', warns.length) : tv(this, 'wx.no_warning');
    const rows = n.warns.map(w => {
      const lm = [1, 2, 3, 4].map(k => `<i class="${k <= w.level ? (w.level >= 2 ? 'on hi' : 'on') : ''}" style="--i:${k}"></i>`).join('');
      return `<div class="nr w" data-k="n-${esc(w.id)}" data-a="wt-note" data-p="${esc(w.id)}" data-in="slide" data-out="gone"><span class="lm">${lm}</span>` +
        `<div class="tx"><b>${esc(w.title)}</b><small>${wtNb(w.span.text, viewLng(this))}${w.main ? ` · ${wtNb(w.main.text, viewLng(this))}` : ''}</small></div>` +
        `${w.active ? `<span class="cap now"><span class="led alert"></span>${tv(this, 'wx.now')}</span>` : ICON.chev}</div>`;
    }).join('') + n.hints.map(h => `<div class="nr" data-k="n-h-${h.k}" data-in="slide" data-out="gone"><span class="ic">${h.ico}</span><div class="tx"><b>${esc(h.title)}</b><small>${wtNb(h.sub, viewLng(this))}</small></div></div>`).join('');
    const calm = rows ? '' : `<div class="calm" data-k="calm" data-in="rise" data-out="gone">${WT_ICO.check}<b>${tv(this, 'wx.nothing_to_note')}</b></div>`;
    return this.blk('b-notes', `<span class="cap">${tv(this, 'wx.notes')}</span><span class="cap wst">${cap}</span>`, `<div class="nrows" data-flip>${rows}${calm}</div>`);
  },

  blockWeek(now) {
    const wk = this.week(now);
    if (!wk.cols.length) return this.skel('b-week', tv(this, 'wx.next_days'), '<i class="s7"></i><i class="s7"></i><i class="s7"></i><i class="s7"></i><i class="s7"></i><i class="s7"></i><i class="s7"></i>');
    const cur = this.wtOut().v, drop = '<svg class="wi dp" viewBox="0 0 24 24"><path d="M12 3c3.5 4.5 6 7.5 6 11a6 6 0 0 1-12 0c0-3.5 2.5-6.5 6-11z"/></svg>';
    const span = wk.hi - wk.lo;
    const rainWarns = this.warnings(now).filter(wtRainWarn);
    const cols = wk.cols.map((c, i) => {
      const model = rainWarns.some(w => w.start.getTime() < addDays(dayStart(new Date(c.ts)), 1).getTime() && w.end.getTime() > c.ts); // a l/m² warning that day: the figure is the model's
      let dot = '';
      if (c.today && cur != null) {
        const f = clamp((wk.hi - cur) / span, c.top, c.top + c.h);
        dot = `<i class="cd" style="--f:${(f * 100).toFixed(2)}%"></i>`;
      }
      return `<button type="button" class="dc${c.today ? ' td' : ''}" data-k="d-${c.ts}" data-a="wt-day" data-p="${c.ts}" style="--i:${i}"><span class="cap dn">${c.label}</span><small class="dt">${c.date}</small>` +
        `<span class="ci">${wtIcon(c.cond, false, 'sm')}</span><b class="hi" data-tw>${wtDeg(c.hi)}</b>` +
        `<span class="cpw" style="--t:${(c.top * 100).toFixed(2)}%;--h:${(c.h * 100).toFixed(2)}%"><i class="cp"></i>${dot}</span><b class="lo" data-tw>${wtDeg(c.lo)}</b>` +
        `<span class="bl"><span class="rn">${drop}${wtRound(c.pop)} %${c.gust >= 50 ? `<span class="wm">${wtIcon('windy')}</span>` : ''}</span><span class="mm">${c.mm >= 1 ? `${model ? tv(this, 'wx.model_prefix') : ''}${wtMm(c.mm, viewLng(this))} mm` : ''}</span></span></button>`;
    }).join('');
    return this.blk('b-week', `<span class="cap">${tv(this, 'wx.next_days')}</span><span class="cap wst"><b>${wtDeg(wk.lo)}</b> ${tv(this, 'wx.to')} <b>${wtDeg(wk.hi)}</b></span>`, `<div class="cols">${cols}</div>`);
  },

  // ----- outside the Wetter tab -----
  // the nav tab: the sky as it is now, a breathing dot while DWD warns
  wtNavIcon() {
    const st = this.wtState(), cond = st && st.state !== 'unavailable' && st.state !== 'unknown' ? st.state : 'cloudy';
    const warn = this.warnings(new Date()).length ? `<span class="led alert" ${fx('nav-wt')}></span>` : '';
    const night = !!(this.sunInfo() || {}).night;
    return `${fxIcon(`nav-wx-${cond}-${night ? 'n' : 'd'}`, wtIcon(cond, night, 'nv'))}${warn}`; // a new sky crossfades in
  },
  // an empty agenda on Jetzt: every second hour of the next twelve, sky, temperature, rain
  jetztHours(now, n = 6) {
    const hs = this.win24(now).filter(h => h.d > now).filter((h, i) => i % 2 === 0).slice(0, n);
    if (hs.length < 3) return '';
    return `<div class="hl">${hs.map(h => {
      const pop = clamp(Number(h.precipitation_probability) || 0, 0, 100);
      return `<div class="hr" data-k="hr-${h.d.getTime()}" data-in="rise" data-out="fade" data-a="wt-hour" data-p="${h.d.getTime()}"><span class="h">${tv(this, 'wx.clock', { clock: h.d.getHours() })}</span>${wtIcon(h.condition, !this.isDay(h.d), 'sm')}` +
        `<b data-tw>${wtDeg(Number(h.temperature))}</b><small>${pop >= 10 ? tv(this, 'wx.rain_pct_nb', { pct: wtRound(pop) }) : tv(this, 'wx.dry')}</small></div>`;
    }).join('')}</div>`;
  },

  // `now` is a seam for the tests, the card always renders on the real clock
  viewWetter(now = new Date()) {
    if (this._later && !this._wtMeas) { this._wtMeas = true; this._later(80, () => { this._wtMeas = false; this.wtFit(); }); }
    const win = this.win24(now), warns = this.warnings(now);
    return { now: this.blockNow(now, win, warns), day24: this.blockDay(now, win, warns), notes: this.blockNotes(now, win, warns), week: this.blockWeek(now) };
  },

  // measure after the paint: the row is as tall as the now block, the chart block takes what is left under its chart
  wtFit() {
    const el = this.screenEl, k = wtFillKey(this._size);
    const blk = el && el.querySelector && el.querySelector('.b-day'), cht = blk && blk.querySelector('.cht');
    if (!k || !cht) return;
    const old = this._wtFill && this._wtFill.k === k ? this._wtFill.px : 0;
    const spare = blk.getBoundingClientRect().bottom - parseFloat(getComputedStyle(blk).paddingBottom) - cht.getBoundingClientRect().bottom;
    const px = clamp(Math.round(old + spare), 0, 240);
    if (Math.abs(px - old) < 6) return;
    this._wtFill = { k, px };
    this.invalidate();
  },

  // ----- a tapped day of the week block: facts, an hour chart, the warnings that touch it -----
  wtDayOpen(ts, now = new Date()) {
    const cols = this.week(now).cols, i = cols.findIndex(c => c.ts === ts);
    if (i < 0) return;
    const c = cols[i], d = new Date(c.ts), k = wtDayDiff(d, now);
    const sent = this.weatherSentence(d, { from: k === 0 ? now : null }).text;
    const title = sent || tv(this, 'wx.day_title', { cond: wtCond(c.cond, viewLng(this)) || tv(this, 'wx.cond_changeable'), hi: wtDeg(c.hi), lo: wtDeg(c.lo) });
    const nb = (x, prev) => (x ? `<button type="button" class="sh-btn wdb" data-a="wt-day" data-p="${x.ts}">${prev ? '<i>‹</i>' : ''}<span>${esc(dayIn(this, new Date(x.ts)))}</span>${prev ? '' : '<i>›</i>'}</button>` : '');
    // the paging keys share one row at equal widths (a lone one spans it); the sheet header's X closes, no second close key (wetter.css)
    const nav = `<div class="wdn">${nb(cols[i - 1], true)}${nb(cols[i + 1], false)}</div>`;
    const day = k === 0 ? tv(this, 'agenda.today') : k === 1 ? tv(this, 'agenda.tomorrow') : dateIn(this, d);
    this.open({ id: 'wt-day', title: day, cap: title, glyph: wtIcon(c.cond, false, ''), html: this.wtDayHtml(c, now) + nav });
  },

  // sunrise and sunset of a day: from the house position, else (today only) from the sun entity
  wtSunDay(d, now) {
    const cfg = this.hass && this.hass.config;
    if (cfg && cfg.latitude != null) { const s = sunTimes(d, cfg.latitude, cfg.longitude); if (s) return s; }
    const si = this.sunInfo();
    return si && wtDayDiff(d, now) === 0 && sameDay(si.rise, d) && sameDay(si.set, d) ? { rise: si.rise, set: si.set } : null;
  },

  wtDayHtml(c, now = new Date()) {
    const d = new Date(c.ts), day0 = dayStart(d), day1 = dayStart(addDays(d, 1));
    const hs = this.hourly(d).filter(h => Number.isFinite(Number(h.temperature)));
    const dd = this.daily(d) || {};
    const max = (a, f) => { const v = a.map(f).filter(Number.isFinite); return v.length ? Math.max(...v) : null; };
    const wind = max(hs, h => Number(h.wind_speed)) ?? (Number.isFinite(Number(dd.wind_speed)) ? Number(dd.wind_speed) : null);
    const gust = max(hs, h => Number(h.wind_gust_speed)) ?? (Number.isFinite(c.gust) ? c.gust : null);
    const hum = hs.map(h => Number(h.humidity)).filter(Number.isFinite);
    const uv = max(hs, h => Number(h.uv_index));
    const sun = this.wtSunDay(d, now);
    const un = u => `<u>${u}</u>`;
    const fact = (cap, v, sub) => `<div class="f"><span class="cap">${cap}</span><span class="v">${v}</span><em class="sb">${sub || ''}</em></div>`;   // an empty sub-line stays in the cell: every cell has the same structure and height
    const facts = [
      fact(tv(this, 'wx.rain'), `<b>${wtRound(c.pop)}</b>${un('%')}`, c.mm >= 0.1 ? `${wtMm(c.mm, viewLng(this))} mm` : tv(this, 'wx.dry_lc')),
      fact(tv(this, 'wx.wind'), wind == null ? '<b>–</b>' : `<b>${wtRound(wind)}</b>${un('km/h')}`, !(gust > 0) ? '' : tv(this, 'wx.gusts_up_to', { gust: wtRound(gust) })),
      fact(tv(this, 'wx.humidity'), hum.length ? `<b>${wtRound(hum.reduce((a, b) => a + b, 0) / hum.length)}</b>${un('%')}` : '<b>–</b>'),
      fact(tv(this, 'wx.uv_max'), uv == null ? '<b>–</b>' : `<b>${wtRound(uv)}</b>`, uv == null ? '' : wtUv(uv, viewLng(this))),
      `<div class="f sunf">${fact(tv(this, 'wx.sunrise'), `<b>${sun ? wtSun(sun.rise) : '–'}</b>`)}${fact(tv(this, 'wx.sunset'), `<b>${sun ? wtSun(sun.set) : '–'}</b>`)}</div>`,
    ].join('');
    const head = `<div class="wdh"><div class="wdt"><b class="hi">${wtDeg(c.hi)}</b><b class="lo">${wtDeg(c.lo)}</b></div><div class="wdf">${facts}</div></div>`;

    // the chart: from the current hour on today, else the whole day
    const t0 = c.today ? Math.max(day0.getTime(), Math.floor(now.getTime() / 36e5) * 36e5) : day0.getTime(), tn = c.today ? now.getTime() : t0;   // the plot starts at tn: the curve begins on the now line
    const win = hs.filter(h => h.d.getTime() >= t0 && h.d.getTime() < day1.getTime());
    let chart;
    if (win.length < 3) chart = `<p class="wdq">${tv(this, c.today ? 'wx.no_hours_left' : 'wx.not_enough_hours')}</p>`; // today late in the evening: 3 or more remaining hours draw, fewer say none are left
    else {
      const t1 = win[win.length - 1].d.getTime();   // the x scale ends at the last hour: no empty strip right of the line
      const W = 360, PAD = 14, PL = c.today ? 24 : PAD, TY = 54, BY = 120, RB = 170, RH = 40, H = 208;   // drawn at phone width: labels keep their size where the sheet is wider
      const tx = t => PL + (Math.max(t, tn) - tn) / (t1 - tn) * (W - PL - PAD);   // today keeps more air left of the now line, the right edge stays
      const sc = wtScale(win), ty = t => BY - (Number(t) - sc.min) / sc.span * (BY - TY);
      // the first hour is drawn at the current moment with its temperature between that hour and the next
      const th = win.map(h => Number(h.temperature));
      if (tn > t0) th[0] += (th[1] - th[0]) * (tn - t0) / 36e5;
      const pts = win.map((h, n) => [tx(h.d.getTime()), ty(th[n])]);
      const line = wtPath(pts), area = `M0 ${RB}L0 ${pts[0][1].toFixed(1)}${line.replace(/^M/, 'L')}L${W} ${pts[pts.length - 1][1].toFixed(1)}L${W} ${RB}Z`;   // the shade runs from frame edge to frame edge
      const bx = t => (t <= tn ? 0 : t >= t1 ? W : tx(t));   // a band reaching the window edge reaches the chart edge
      const bands = this.nightBands(t0, t1).map(b => `<rect class="nbd" x="${bx(b.from).toFixed(1)}" y="0" width="${(bx(b.to) - bx(b.from)).toFixed(1)}" height="${RB}"/>`).join('');
      const bw = Math.max(6, Math.min(10, (W - 2 * PAD) / Math.max(1, (t1 - t0) / 36e5) - 6));
      const bars = win.map((h, n) => {
        const p = clamp(Number(h.precipitation_probability) || 0, 0, 100), px = p >= 10 ? Math.max(3, p / 100 * RH) : 0;
        return px ? `<rect class="gy rbar" style="--i:${n}" x="${Math.max(0, tx(h.d.getTime()) - bw / 2).toFixed(1)}" y="${(RB - px).toFixed(1)}" width="${bw.toFixed(1)}" height="${px.toFixed(1)}" opacity="${(0.3 + 0.7 * p / 100).toFixed(2)}"/>` : '';
      }).join('');
      const iMax = th.indexOf(Math.max(...th)), iMin = th.indexOf(Math.min(...th));
      const nowx = c.today ? tx(tn) : null;
      // a value label never sits on the dashed now line: it steps aside by half its width plus air
      // and when that side runs out of the chart (the clamp would pull the label back onto the line) it takes the other side
      const lx = x => { if (nowx == null || Math.abs(x - nowx) >= 30) return x; const s = x >= nowx ? 30 : -30, a = nowx + s; return a < 18 || a > W - 18 ? nowx - s : a; };
      const lab = (n, up) => `<text class="tl" text-anchor="middle" x="${clamp(lx(pts[n][0]), 18, W - 18).toFixed(1)}" y="${(pts[n][1] + (up ? -12 : 26)).toFixed(1)}">${wtDeg(th[n])}</text>${n === 0 && nowx != null ? '' : `<circle class="pt" cx="${pts[n][0].toFixed(1)}" cy="${pts[n][1].toFixed(1)}" r="4"/>`}`;
      // hour marks every 3 hours, every 2 when the window is 6 hours or less; the now mark is named at every width
      const step = (t1 - t0) / 36e5 <= 6 ? 2 : 3;
      let marks = win.filter(h => h.d.getHours() % step === 0 && h.d.getMinutes() === 0);
      if (marks.length < 2) marks = win;   // late evening: every remaining hour gets its label
      // one column per label: the icon sits centred over its hour label (same x), "Jetzt" gets the icon of the current hour
      const nowLx = nowx;   // the label and the icon sit on the line itself
      const all = marks.map(h => ({ x: clamp(tx(h.d.getTime()), 12, W - 12), h, label: String(h.d.getHours()) }));
      // an hour label keeps the regular label spacing from "Jetzt" (a full step plus the label's extra half width); when that leaves no
      // hour label (a short window, or the every-hour fallback) it only has to clear the label
      const apart = m => all.filter(k => nowLx == null || Math.abs(k.x - nowLx) >= m);
      // fewer than two left on a window of 4 hours or more (late afternoon): the same rule with every second hour
      const slot = tx(tn + 36e5) - tx(tn);
      let strict = marks === win ? [] : apart(step * slot + 14);
      if (strict.length < 2 && step === 3 && (t1 - t0) / 36e5 >= 4) {
        const two = win.filter(h => h.d.getHours() % 2 === 0 && h.d.getMinutes() === 0).map(h => ({ x: clamp(tx(h.d.getTime()), 12, W - 12), h, label: String(h.d.getHours()) })).filter(k => nowLx == null || Math.abs(k.x - nowLx) >= 2 * slot + 14);
        if (two.length >= 2) strict = two;
      }
      // still one label (evening, a window of 4 to 6 hours on the 2 hour grid): the grid labels only have to keep an hour plus air from "Jetzt"
      if (strict.length < 2 && marks !== win && (t1 - t0) / 36e5 >= 4) { const near = apart(slot + 14); if (near.length >= 2) strict = near; }
      const cols = strict.length ? strict : apart(32);
      if (nowLx != null) cols.push({ x: nowLx, h: win[0], label: null });
      const icons = cols.map(k => wtIcon(k.h.condition, !this.isDay(nowLx != null && k.label == null ? now : k.h.d), '').replace('<svg ', `<svg x="${(k.x - 12).toFixed(1)}" y="2" width="24" height="24" `)).join('');
      const hours = cols.filter(k => k.label != null).map(k => `<text class="hl" text-anchor="middle" x="${k.x.toFixed(1)}" y="${RB + 26}">${k.label}</text>`).join('');
      const nowm = nowx == null ? '' : `<line class="nl" x1="${nowx.toFixed(1)}" x2="${nowx.toFixed(1)}" y1="32" y2="${RB}"/><circle class="nd" cx="${nowx.toFixed(1)}" cy="${RB}" r="4.5"/><circle class="pt" cx="${nowx.toFixed(1)}" cy="${pts[0][1].toFixed(1)}" r="4"/><text class="hl nt" text-anchor="middle" x="${nowLx.toFixed(1)}" y="${RB + 26}">${tv(this, 'wx.now')}</text>`;
      chart = `<svg class="wdc" viewBox="0 0 ${W} ${H}"><defs><linearGradient id="wda-g" class="wda-g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-opacity=".3"/><stop offset="1" stop-opacity="0"/></linearGradient></defs>${bands}<line class="bl" x1="0" x2="${W}" y1="${RB}" y2="${RB}"/>${bars}` +
        `<path class="wda wipe" d="${area}"/><path class="ln draw" pathLength="1" d="${line}"/>${nowm}${lab(iMax, true)}${iMin === iMax ? '' : lab(iMin, false)}${icons}${hours}</svg>`;
    }
    // warnings touching the day
    const wr = this.warnings(now).filter(w => w.start < day1 && w.end > day0).slice(0, 3).map((w, n) => {
      const lm = [1, 2, 3, 4].map(q => `<i class="${q <= w.level ? (w.level >= 2 ? 'on hi' : 'on') : ''}" style="--i:${q}"></i>`).join('');
      return `<div class="wdw" style="--i:${n}"><span class="lm">${lm}</span><b>${esc(w.title)}</b><small>${wtNb(w.span.text, viewLng(this))}${w.main ? ` · ${wtNb(w.main.text, viewLng(this))}` : ''}</small></div>`;
    }).join('');
    return `<div class="wdy">${head}${chart}${wr ? `<div class="wdl">${wr}</div>` : ''}</div>`;
  },

  // a tapped warning opens the overlay: level, title, what DWD says, what to do
  wtOpen(id) {
    const w = this.warnings(new Date()).find(x => x.id === id);
    if (!w) return;
    const list = w.instr.todo.some(Boolean) ? w.instr.todo : w.instr.notes;
    this.confirm({ cap: tv(this, 'wx.dwd_level', { level: w.level, name: wtLevel(w.level, viewLng(this)) }), title: w.title, sub: `${w.span.text}${w.main ? ` · ${w.main.text}` : ''}`, text: w.description, list, keys: [['ov-close', tv(this, 'common.close'), '']] });
  },
};

const Wetter = WeatherView; // v1 name, kept for older callers

const WETTER_ACTIONS = {
  'wt-note'(p) { this.wtOpen(p); },
  'wt-day'(p) { this.wtDayOpen(+p); },
  'wt-hour'(p) { this._wtFocus = { ts: +p, until: Date.now() + 60000 }; this.view = 'wetter'; this._overlay = null; this.invalidate(); clearTimeout(this._wtFocusT); this._wtFocusT = setTimeout(() => this.invalidate(), 60500); },
};
