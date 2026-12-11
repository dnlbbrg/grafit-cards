// Grafit card: one dependency-free custom element for the wall tablet (1280 x 800 CSS px).
// Source parts in card/src are concatenated in name order by tools/build-card.py; CSS is inlined as CSS_TEXT.

// ---------- small helpers ----------
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = n => String(n).padStart(2, '0');
const hm = d => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
// motion identity (see 05-motion.js): a stable key plus a fade in and out, so a changing part crossfades instead of cutting
const fx = k => `data-k="${esc(k)}" data-in="fade" data-out="fade"`;
const fxIcon = (k, svg) => svg.replace('<svg', `<svg ${fx(k)}`);          // the icon inside a key swaps while the key itself stays
const fxText = (k, text) => `<span ${fx(k)}>${text}</span>`;               // so does its label
// the clock as two keyed numbers: only the part that changed (usually the minute) rises in, the old one rises out
const clockSpans = (d, sep = '<i>:</i>') => `<span class="dg" data-k="h${pad(d.getHours())}" data-in="rise" data-out="rise">${pad(d.getHours())}</span>${sep}` +
  `<span class="dg" data-k="m${pad(d.getMinutes())}" data-in="rise" data-out="rise">${pad(d.getMinutes())}</span>`;
// a value that must not flap around its threshold: switches on at hi, off again only below lo
const hys = (was, v, hi, lo) => (was ? v >= lo : v >= hi);
const num = (v, d = 1, lng = 'de') => Number(v).toLocaleString(lng === 'de' ? 'de-DE' : lng, { minimumFractionDigits: d, maximumFractionDigits: d });
const RAIN_DROP = '<svg class="drop" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3c3.5 4.5 6 7.5 6 11a6 6 0 0 1-12 0c0-3.5 2.5-6.5 6-11z"/></svg>';
const EQ = '<span class="eq" aria-hidden="true"><i></i><i></i><i></i></span>'; // three bars that dance while music plays
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
// v1 views were German only: tDe reads the German table. The views below the Home view speak the card language through tv/pv.
const tDe = (key, vars) => t(key, vars, 'de');
// the language a view speaks: cfg.language, hass.locale, hass.language; else German (the v1 default) for a hass that names none,
// else the view's own lng (a bare view without hass, as in unit tests). shortcut: a hass without any language never happens in HA, upgrade never.
const viewLng = v => {
  const c = cfgOf(v), h = v.hass;
  return baseLang(c && c.language !== 'auto' ? c.language : '') || baseLang(h && h.locale && h.locale.language) || baseLang(h && h.language) || (h ? 'de' : v.lng || 'de');
};
const tv = (v, key, vars) => t(key, vars, viewLng(v));
const pv = (v, key, n, vars) => plural(key, n, vars, viewLng(v));
// DAYS and MONTHS (German names for dateLong) come from LEX.de in 04-strings-de.js; other languages go through Intl
const dateLong = (d, lng = 'de') => (lng === 'de' ? `${DAYS[d.getDay()]}, ${d.getDate()}. ${MONTHS[d.getMonth()]}`
  : new Intl.DateTimeFormat(lng, { weekday: 'long', day: 'numeric', month: 'long' }).format(d));
// weekday name of a date in a language: the LEX tables of that language, German when it has none
const dayName = (d, lng = 'de', short = false) => ((LEX[lng] && LEX[lng].days) ? LEX[lng] : LEX.de)[short ? 'daysShort' : 'days'][d.getDay()];
const dateIn = (v, d) => dateLong(d, viewLng(v));
// "Do. 26. bis Fr. 27. Nov." / "Thu 26 to Fri 27 Nov": a short range, the month named once when both days share it
const dateSpan = (v, a, b) => {
  const lng = viewLng(v), de = lng === 'de', f = o => new Intl.DateTimeFormat(lng, o);
  // German abbreviations are our own (Intl drops the dots depending on the ICU build); a month of four letters or fewer stays whole
  const wd = d => (de ? `${dayName(d, 'de', true)}.` : f({ weekday: 'short' }).format(d));
  const mon = d => (de ? (MONTHS[d.getMonth()].length <= 4 ? MONTHS[d.getMonth()] : `${MONTHS[d.getMonth()].slice(0, 3)}.`) : f({ month: 'short' }).format(d));
  const day = (d, month) => `${wd(d)} ${d.getDate()}${de ? '.' : ''}${month ? ` ${mon(d)}` : ''}`;
  const both = a.getMonth() !== b.getMonth() || a.getFullYear() !== b.getFullYear();
  return t('agenda.span', { from: day(a, both), to: day(b, true) }, lng);
};
const dayIn = (v, d, short = false) => dayName(d, viewLng(v), short);
const dayStart = d => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, d.getHours(), d.getMinutes());
const sameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
const isoDay = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const hours = d => d.getHours() + d.getMinutes() / 60;
function isoWeek(d) {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const day = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - day);
  const y0 = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  return Math.ceil(((t - y0) / 864e5 + 1) / 7);
}
// number text: a leading ASCII hyphen-minus of a number is the real minus U+2212; a value that rounds to zero ("-0", "-0,0") has no sign
const numText = str => String(str).replace(/^-(?=0(?:[.,]0+)?(?!\d|[.,]\d))/, '').replace(/^-(?=\d)/, '\u2212');
// number and unit never part: a narrow no-break space before °C, °F and %, a no-break space before any other unit
const unitJoin = (n, unit) => (!unit ? String(n) : `${n}${/^(°C|°F|%)$/.test(unit) ? '\u202F' : '\u00A0'}${unit}`);
// a figure and the word after it never part in a generated sentence ("14 Geräte", "50 %"); the counted words ("Sieben
// Steckdosen") are bound where they are made, in SENT count(); the noun stays breakable from what follows
const bindNum = s => String(s).replace(/(\d) (?=[\p{L}%])/gu, '$1\u00A0');
// a temperature as "20,9 °C"; short is "20,9°" (room header reading, Home masthead figure)
const tempText = (v, unit = '°C', { short = false, lng = 'de' } = {}) => {
  const n = numText(num(v, 1, lng));
  return short ? `${n}°` : unitJoin(n, unit);
};
const watts = (w, lng = 'de') => (Math.abs(w) < 1000 ? { v: String(Math.round(Math.abs(w))), u: 'W' } : { v: num(Math.abs(w) / 1000, 1, lng), u: 'kW' });
const wattsText = (w, lng = 'de') => { const x = watts(w, lng); return `${x.v} ${x.u}`; };

// ---------- v2 robustness helpers (contracts section 1, rules 1 to 4) ----------
// rule 1: a missing state or attribute never throws, the answer is undefined
const attr = (state, k) => state?.attributes?.[k];
// rule 2: a state that is not a finite number (unavailable, unknown, empty, null) is null, never NaN or 0
const numOf = v => {
  if (typeof v === 'string') v = v.trim() === '' ? NaN : Number(v);
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
};
// battery rule (one for every surface): a battery sensor's charge 0..100, a battery binary sensor's "on" (low) as 0 and "off" as 100,
// anything else (unavailable, text, out of range, another device class) is null
const BATTERY_LOW_PCT = 15;
// phones are charged daily; evcc reads cars and storage
// a state of charge is storage, not a battery to change: "SoC", "state of charge", "Ladezustand", "Energiezustand", "evcc" and the platform "mobile_app" as whole words (the platform joins the words)
const BATTERY_STORE_RX = /\b(?:soc|state\s+of\s+charge|ladezustand|energiezustand|evcc|mobile\s+app)\b/i;
// the device of a battery entity: the registry's, else a Battery Notes attribute device_id that names a known device
const batteryDev = (hass, id, re) => {
  const a = attr(hass?.states?.[id], 'device_id');
  return (re || hass?.entities?.[id] || {}).device_id || (hass?.devices?.[a] ? a : null);
};
function batteryLevel(id, st) {
  if (!st || attr(st, 'device_class') !== 'battery') return null;
  const domain = String(id).split('.')[0];
  if (domain === 'binary_sensor') return st.state === 'on' ? 0 : st.state === 'off' ? 100 : null;
  if (domain !== 'sensor') return null;
  const v = numOf(st.state);
  return v !== null && v >= 0 && v <= 100 ? v : null;
}
// the state of charge sensors of the house storage (energy gauges): never a battery to change
const batteryGauges = energy => new Set(energy ? [energy.soc, ...((energy.batteries || []).map(b => b && b.id))].filter(Boolean) : []);
// a battery reading that is no battery to change: house storage gauges, phones, evcc, storage words, a device that also reports power or energy
// shortcut: the power scan walks every entity per call, so callers only ask for batteries that are already low
function batterySkip(hass, id, gauges, re = hass?.entities?.[id] || {}) {
  const dev = batteryDev(hass, id, re), words = [id, attr(hass?.states?.[id], 'friendly_name'), re.name, re.platform].join('|').replace(/_/g, ' ');
  const power = i => /(?:^|\s)(?:power|energy(?:_storage)?|[kMG]?Wh?)(?:\s|$)/.test(attr(hass.states[i], 'device_class') + ' ' + attr(hass.states[i], 'unit_of_measurement'));
  return !!(gauges?.has(id) || BATTERY_STORE_RX.test(words)
    || (dev && Object.entries(hass.entities || {}).some(([i, e]) => e.device_id === dev && power(i))));
}
// rule 3: a missing or odd supported_features counts as 0, so no feature bit is on
const featureOn = (state, bit) => {
  const f = numOf(attr(state, 'supported_features'));
  return f !== null && Number.isInteger(bit) && bit > 0 && (f & bit) === bit;
};
// both phase spellings (v1 German, v2 English) map to the English id, anything else is null
const PHASE_IDS = { morgen: 'morning', tag: 'day', abend: 'evening', nacht: 'night', morning: 'morning', day: 'day', evening: 'evening', night: 'night' };
const phaseId = x => (typeof x === 'string' && Object.prototype.hasOwnProperty.call(PHASE_IDS, x) ? PHASE_IDS[x] : null);
// physical CSS property to its logical twin (RTL ready); other properties pass through unchanged
const LOGICAL_PROPS = { left: 'inset-inline-start', right: 'inset-inline-end', top: 'inset-block-start', bottom: 'inset-block-end', width: 'inline-size', height: 'block-size',
  'min-width': 'min-inline-size', 'max-width': 'max-inline-size', 'min-height': 'min-block-size', 'max-height': 'max-block-size' };
for (const p of ['margin', 'padding']) for (const [s, l] of [['left', 'inline-start'], ['right', 'inline-end'], ['top', 'block-start'], ['bottom', 'block-end']]) LOGICAL_PROPS[`${p}-${s}`] = `${p}-${l}`;
const logical = prop => (Object.prototype.hasOwnProperty.call(LOGICAL_PROPS, prop) ? LOGICAL_PROPS[prop] : prop);

// text width in CSS px, measured with the card font (falls back to an estimate before the font is there)
let _ctx;
const measure = (text, font) => {
  _ctx = _ctx || document.createElement('canvas').getContext('2d');
  if (!_ctx) return text.length * 13;   // no 2d canvas (jsdom, some e-ink browsers): the estimate
  _ctx.font = `${font}, sans-serif`;
  const w = _ctx.measureText(text).width;
  return w > 0 ? w : text.length * 13;
};

// Sunrise and sunset (NOAA approximation), local Date objects, null in polar cases.
function sunTimes(day, lat, lon) {
  const rad = Math.PI / 180;
  const n = Math.floor((Date.UTC(day.getFullYear(), day.getMonth(), day.getDate()) - Date.UTC(2000, 0, 1, 12)) / 864e5) + 1;
  const Js = n - lon / 360;
  const M = (357.5291 + 0.98560028 * Js) % 360;
  const C = 1.9148 * Math.sin(M * rad) + 0.02 * Math.sin(2 * M * rad) + 0.0003 * Math.sin(3 * M * rad);
  const L = (M + C + 180 + 102.9372) % 360;
  const Jt = 2451545 + Js + 0.0053 * Math.sin(M * rad) - 0.0069 * Math.sin(2 * L * rad);
  const dec = Math.asin(Math.sin(L * rad) * Math.sin(23.4397 * rad));
  const cosw = (Math.sin(-0.833 * rad) - Math.sin(lat * rad) * Math.sin(dec)) / (Math.cos(lat * rad) * Math.cos(dec));
  if (cosw < -1 || cosw > 1) return null;
  const w = Math.acos(cosw) / rad;
  const toDate = j => new Date((j - 2440587.5) * 864e5);
  return { rise: toDate(Jt - w / 360), set: toDate(Jt + w / 360) };
}

const ICON = {
  chev: '<svg class="chev" viewBox="0 0 24 24"><path d="M8.59 16.58 13.17 12 8.59 7.41 10 6l6 6-6 6z"/></svg>',
  chevR: '<svg viewBox="0 0 24 24"><path d="M8.59 16.58 13.17 12 8.59 7.41 10 6l6 6-6 6z"/></svg>',
  back: '<svg viewBox="0 0 24 24"><path d="M15.41,16.58L10.83,12L15.41,7.41L14,6L8,12L14,18L15.41,16.58Z"/></svg>',
  up: '<svg viewBox="0 0 24 24"><path d="M7.41,15.41L12,10.83L16.59,15.41L18,14L12,8L6,14L7.41,15.41Z"/></svg>',
  down: '<svg viewBox="0 0 24 24"><path d="M7.41,8.58L12,13.17L16.59,8.58L18,10L12,16L6,10L7.41,8.58Z"/></svg>',
  stop: '<svg viewBox="0 0 24 24"><path d="M18,18H6V6H18V18Z"/></svg>',
  note: '<svg viewBox="0 0 24 24"><path d="M12 3v10.55A4 4 0 1 0 14 17V7h4V3h-6z"/></svg>',
  pause: '<svg viewBox="0 0 24 24"><path d="M14,19H18V5H14M6,19H10V5H6V19Z"/></svg>',
  play: '<svg viewBox="0 0 24 24"><path d="M8,5.14V19.14L19,12.14L8,5.14Z"/></svg>',
  next: '<svg viewBox="0 0 24 24"><path d="M16,18H18V6H16M6,18L14.5,12L6,6V18Z"/></svg>',
  shuffle: '<svg viewBox="0 0 24 24"><path d="M14.83,13.41L13.42,14.82L16.55,17.95L14.5,20H20V14.5L17.96,16.54L14.83,13.41M14.5,4L16.54,6.04L4,18.59L5.41,20L17.96,7.46L20,9.5V4M10.59,9.17L5.41,4L4,5.41L9.17,10.58L10.59,9.17Z"/></svg>',
  repeat: '<svg viewBox="0 0 24 24"><path d="M17,17H7V14L3,18L7,22V19H19V13H17M7,7H17V10L21,6L17,2V5H5V11H7V7Z"/></svg>',
  volDown: '<svg viewBox="0 0 24 24"><path d="M3,9H7L12,4V20L7,15H3V9M14,11H22V13H14V11Z"/></svg>',
  volUp: '<svg viewBox="0 0 24 24"><path d="M3,9H7L12,4V20L7,15H3V9M14,11H17V8H19V11H22V13H19V16H17V13H14V11Z"/></svg>',
  x: '<svg viewBox="0 0 24 24"><path d="M19,6.41L17.59,5L12,10.59L6.41,5L5,6.41L10.59,12L5,17.59L6.41,19L12,13.41L17.59,19L19,17.59L13.41,12L19,6.41Z"/></svg>',
};
const SCENE_ICON = {
  // parts carry classes so motion.css can bring them to life: rays, the lamp shade, the arrow, the moon
  morgen: '<svg viewBox="0 0 24 24"><path d="M3 18h18M6.5 18a5.5 5.5 0 0 1 11 0M9 21h6"/><path class="ry" d="M12 5v3M4.6 10.6l1.8 1.4M19.4 10.6l-1.8 1.4"/></svg>',
  weg: '<svg viewBox="0 0 24 24"><path d="M13 4H6v16h7"/><path class="ar" d="M10 12h10M17 8.5l3.5 3.5-3.5 3.5"/></svg>',
  abend: '<svg viewBox="0 0 24 24"><path class="sh" d="M9 3h6l3 9H6z"/><path d="M12 12v6M8 21h8M12 18v3"/></svg>',
  nacht: '<svg viewBox="0 0 24 24"><path class="mo" d="M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5z"/></svg>',
  sun: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path class="ry" d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M5.3 18.7l1.8-1.8M16.9 7.1l1.8-1.8"/></svg>',
  light: '<svg viewBox="0 0 24 24"><path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z"/></svg>',
  music: '<svg viewBox="0 0 24 24"><path d="M9 18V5l10-2v13"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.5" cy="16" r="2.5"/></svg>',
  door: '<svg viewBox="0 0 24 24"><path d="M6 21V4h12v17M4 21h16"/><circle cx="15" cy="12.5" r=".8"/></svg>',
  sofa: '<svg viewBox="0 0 24 24"><path d="M5 11V8a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v3M3 13a2 2 0 0 1 4 0v2h10v-2a2 2 0 0 1 4 0v5H3zM6 18v2M18 18v2"/></svg>',
  cheap: '<svg viewBox="0 0 24 24"><path class="bo" d="M13 2.5 5 13.5h6l-1 8 8-11h-6z"/></svg>',
  rec: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path class="ry" d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M5.3 18.7l1.8-1.8M16.9 7.1l1.8-1.8"/><g class="sp"><circle cx="20.5" cy="3.5" r=".9"/><circle cx="3.5" cy="4.5" r=".7"/><circle cx="21" cy="19.5" r=".7"/></g></svg>',
};
const SUN_ICON = {
  rise: '<svg viewBox="0 0 24 24"><path d="M3 18h18M7 18a5 5 0 0 1 10 0M12 4v6M9 7l3-3 3 3"/></svg>',
  set: '<svg viewBox="0 0 24 24"><path d="M3 18h18M7 18a5 5 0 0 1 10 0M12 4v6M9 7l3 3 3-3"/></svg>',
};

// Break points of a German word. A compound breaks at its joints (Wasch-maschine, Dach-fenster-rollladen) when the stems are known; a word without
// known joints breaks at a syllable boundary with at least four letters on each side, never inside a cluster (Fen-ster, not Fens-ter).
// shortcut: a stem list of household words, not a dictionary; a name of unknown stems gets the syllable rule, extend the list when one reads badly.
const HY_LINK = ['', 's', 'n', 'en', 'e', 'er'];
// the longest consonant group that may open a syllable (it stays together): Fen-ster, Gefrier-schrank, Laut-sprecher, Netzwerk-drucker
const HY_ONSET = /(sch[lrwmn]|spr|spl|str|sch|ch|ck|ph|th|pf|qu|zw|sp|st|sk|[bcdfgkptv][rl]|.)$/i;
function hyBreaks(word) {
  const w = word.toLowerCase(), n = w.length;
  // joints: the shortest cover of the whole word by stems (+ a linking element), as end offsets of every part but the last
  const best = new Array(n + 1).fill(null);
  best[0] = [];
  for (let i = 0; i < n; i++) {
    if (!best[i]) continue;
    for (const st of HY_STEMS) {
      if (!w.startsWith(st, i)) continue;
      for (const l of HY_LINK) {
        const e = i + st.length + l.length;
        if (e <= n && w.startsWith(l, i + st.length) && (!best[e] || best[e].length > best[i].length + 1)) best[e] = best[i].concat(e);
      }
    }
  }
  if (best[n] && best[n].length > 1) return best[n].slice(0, -1);
  // no joint known: a break sits before the onset of each syllable that follows a vowel, with at least four letters on each side of every break
  const out = [];
  let last = 0, r = 0;
  while (r < n) {
    if (HY_VOWEL.test(w[r]) || r === 0) { r++; continue; }
    let j = r;
    while (j < n && !HY_VOWEL.test(w[j])) j++;
    if (j < n && HY_VOWEL.test(w[r - 1])) {
      const at = j - w.slice(r, j).match(HY_ONSET)[0].length;
      if (at - last >= 4 && n - at >= 4) { out.push(at); last = at; }
    }
    r = j;
  }
  return out;
}
// A short hyphenated token ("4-wl.", "E-Mail", "Kita-Opa-Tag") never breaks after its hyphen: a word joiner (U+2060, zero width, no glyph, so the
// Archivo subset needs no extra range) follows each inner hyphen. A token is short at 12 characters or fewer with a part of fewer than 4.
// shortcut: a longer token ("Kita-Opa-Wochenende") stays breakable at its hyphens, upgrade if one of those leaves an orphan.
const bindHyphens = s => String(s).replace(/[^\s\u00A0]+/g, t => (t.length <= 12 && /[^-]-[^-]/.test(t) && t.split('-').some(p => p && p.length < 4) ? t.replace(/(?<=[^-])-(?=[^-])/g, '-\u2060') : t));
// the word with a soft hyphen at each break point
const hyphenate = word => {
  const at = hyBreaks(word);
  return at.length ? [...word].map((c, i) => (at.includes(i) ? '­' + c : c)).join('') : word;
};
// Whole words first: text that may hyphenate is hyphens:manual in CSS, and only an element whose longest word does not
// fit its box on a line of its own gets data-hy, which switches hyphens:auto on (a name first tries one size down, data-sm).
// Marks off, every width read, marks on, then one more read for the names that stepped down. shortcut: block and flex items only (an inline element has no
// scrollWidth) and one pass per render, resize and font load.
const FIT_WORDS = '.kn,.gh,.gl,.gs,.gn,.gv,.rm-title,.cap,h2,.tt,h3,b,.by,.lv,.lb,.pmore';
const FIT_STEP = '.rm-title';   // the names that may step down a size before they hyphenate; a key name never does: it wraps and hyphenates at the size of its neighbours
const hyText = (el, fn) => { for (const n of el.childNodes) { if (n.nodeType === 3) { const v = fn(n.nodeValue); if (v !== n.nodeValue) n.nodeValue = v; } else if (n.nodeType === 1) hyText(n, fn); } };
function fitWords(root) {
  if (!root || !root.querySelectorAll) return;
  // a head gives up its optional part (.wd, the weekday after 'Morgen') only when the heading does not fit with it: the
  // same rule at every width, read before the word marks below so those see the final heading
  const heads = [...root.querySelectorAll('.agenda .head')].filter(h => h.querySelector('.wd'));
  for (const h of heads) h.removeAttribute('data-nowd');
  const cut = heads.map(h => { const c = h.firstElementChild; return !!c && c.scrollWidth - c.clientWidth >= 1; });
  heads.forEach((h, i) => { if (cut[i]) h.setAttribute('data-nowd', ''); });
  // the count of the one-line home heading goes when it would wrap under the heading: the one-line box would cut it half way (the list says the count)
  const lead = [...root.querySelectorAll('.home .agenda .head')];
  for (const h of lead) h.removeAttribute('data-nocnt');
  const wrapped0 = lead.map(h => { const c = h.firstElementChild, n = h.querySelector('.cnt'); return !!c && !!n && n !== c && n.offsetTop > c.offsetTop + 1; });
  lead.forEach((h, i) => { if (wrapped0[i]) h.setAttribute('data-nocnt', ''); });
  // a key under 160 px wide is the stacked form (keys.css: its content is 138 px or less), which anchors its text at the top
  const keys = [...root.querySelectorAll('.key[data-a=key]')], narrow = keys.map(k => k.offsetWidth < 159.98);   // the layout width: a transform (HA's dialog opens scaled) must not read as a narrow key
  keys.forEach((k, i) => k.toggleAttribute('data-st', narrow[i]));
  // a name that wraps beside its state moves the state under it (data-wr, keys.css): read with the flag off, set after, so a width reads one layout
  keys.forEach(k => k.removeAttribute('data-wr'));
  const wrapped = keys.map(k => { const n = k.querySelector('.kn'); return !!n && n.offsetHeight > parseFloat(getComputedStyle(n).lineHeight) * 1.5; });
  // one layout per list: when any name of a list (the keys of one parent) wraps, every key of that list stacks its state, so sibling rows share one anatomy
  keys.forEach((k, i) => k.toggleAttribute('data-wr', keys.some((o, j) => wrapped[j] && o.parentElement === k.parentElement)));
  // a one-line state (a fixed one-row key keeps it on one line) that runs past its box sheds the segments after the first dot (data-nosg, keys.css) instead of
  // sticking out of the card: read with the flag off, set after
  keys.forEach(k => k.removeAttribute('data-nosg'));
  const long = keys.map(k => { const s = k.querySelector('.ks'); return !!s && !!s.querySelector('.sg') && getComputedStyle(s).whiteSpace === 'nowrap' && s.scrollWidth - s.clientWidth >= 1; });
  keys.forEach((k, i) => { if (long[i]) k.setAttribute('data-nosg', ''); });
  // a row of mode buttons (.word-g) keeps every label inside its padding: the column minimum (5.5em in rail.css) grows to the
  // widest label plus its padding ("Abwesend" in four phone columns ran into the border), so the grid takes fewer columns instead.
  // A label measures at the current column width (a label with a space may wrap), so a later resize refits through the screen's
  // ResizeObserver; every width is read before the first write
  const groups = [...root.querySelectorAll('.word-g')];
  const need = groups.map(g => Math.max(0, ...[...g.children].filter(b => b.matches('.word:not(.ic)')).map(b => {
    const cs = getComputedStyle(b), r = b.ownerDocument.createRange(); r.selectNodeContents(b);
    if (typeof r.getBoundingClientRect !== 'function') return 0;   // a DOM without layout (jsdom) measures nothing
    return Math.ceil(r.getBoundingClientRect().width + parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight) + parseFloat(cs.borderLeftWidth) + parseFloat(cs.borderRightWidth));
  })));
  groups.forEach((g, i) => g.style.setProperty('--wmin', `${need[i]}px`));
  if (typeof fitAgendaLists === "function") fitAgendaLists(root);   // 20-jetzt.js (absent when a test loads only the util files)
  const els = [...root.querySelectorAll(FIT_WORDS)];
  for (const el of els) { el.removeAttribute('data-hy'); el.removeAttribute('data-sm'); el.removeAttribute('data-bw'); hyText(el, t => t.replace(/\u00AD/g, '')); el.style.removeProperty('hyphens'); }
  const over = els.map(el => el.scrollWidth - el.clientWidth >= 1);
  // a name that does not fit first steps down one size (data-sm, a 10 % zoom in CSS): "Waschmaschine" whole at the smaller
  // step beats "Waschma-schine" at the larger one. Only what still overflows after the step hyphenates, at the normal size.
  const sm = els.filter((el, i) => over[i] && el.matches(FIT_STEP));
  sm.forEach(el => el.setAttribute('data-sm', ''));
  const still = sm.map(el => el.scrollWidth - el.clientWidth >= 1);
  sm.forEach((el, i) => { if (still[i]) el.removeAttribute('data-sm'); });
  // the break points come from hyphenate (joints first), not from the browser's dictionary: hyphens:manual breaks only at the soft hyphens set here
  // a word is split only when it alone is wider than its line, and at one break when that suffices, at every break point when it does not: every width is read before the first write
  const hy = els.filter((el, i) => over[i] && (!el.matches(FIT_STEP) || still[sm.indexOf(el)]));
  const plans = hy.map(hyPlan);
  hy.forEach((el, i) => {
    el.setAttribute('data-hy', ''); el.style.setProperty('hyphens', 'manual'); el.style.setProperty('-webkit-hyphens', 'manual');
    for (const [node, words] of plans[i]) node.nodeValue = node.nodeValue.replace(/\p{L}{8,}/gu, (m, off) => words.get(off) || m);
    // a word under 8 letters, or one with no break point, that still overflows (an 84 px card): break it where the box ends as a last resort (data-bw, CSS)
    if (el.matches('.kn') && ![...plans[i]].some(([, words]) => words.size)) el.setAttribute('data-bw', '');
  });
  // the one break may leave its head (with the hyphen glyph) wider than a narrow key ("Decken-" in a 3 column grid): that key breaks at the box edge too
  hy.forEach(el => { if (el.matches('.kn') && !el.hasAttribute('data-bw') && el.scrollWidth - el.clientWidth >= 1) el.setAttribute('data-bw', ''); });
}
// A name that holds a part (a word, or what stands between two soft hyphens) wider than its own box or broken over two lines: it can only be shown with a word broken inside.
function brokenWord(el) {
  const walk = n => {
    for (const c of n.childNodes) {
      if (c.nodeType === 1 ? walk(c) : c.nodeType === 3 && [...c.nodeValue.matchAll(/[^\s\u00AD]+/g)].some(m => {
        const r = el.ownerDocument.createRange(); r.setStart(c, m.index); r.setEnd(c, m.index + m[0].length);
        return r.getBoundingClientRect().width - el.clientWidth >= 1 || [...r.getClientRects()].filter(q => q.width > 0).length > 1;   // wider than the box, or already on two lines (break-word)
      })) return true;
    }
    return false;
  };
  return walk(el);
}
// The words of an element that need a break, per text node: offset -> the word with one soft hyphen. A word that fits the
// line stays whole. Of the break points (joints of a compound, else syllables) the latest one whose first part still fits
// wins, preferring one where the rest fits too. shortcut: part widths are estimated from the word's average letter width,
// upgrade to a measured range per part if a name with very uneven letters breaks badly. A box that cannot measure a word
// (no layout) breaks every long word at the break point nearest its middle.
const mid = (at, word) => at.reduce((a, b) => (Math.abs(b - word.length / 2) < Math.abs(a - word.length / 2) ? b : a));
function hyPlan(el) {
  const box = el.clientWidth, plan = new Map();
  const walk = n => {
    for (const c of n.childNodes) {
      if (c.nodeType === 1) { walk(c); continue; }
      if (c.nodeType !== 3) continue;
      for (const m of c.nodeValue.matchAll(/\p{L}{8,}/gu)) {
        const word = m[0], r = el.ownerDocument.createRange();
        r.setStart(c, m.index); r.setEnd(c, m.index + word.length);
        const w = r.getBoundingClientRect ? r.getBoundingClientRect().width : NaN;
        if (w <= box) continue;
        const at = hyBreaks(word);
        if (!at.length) continue;
        const cw = w / word.length;
        const fits = at.filter(i => i * cw <= box), both = fits.filter(i => (word.length - i) * cw <= box);
        // one break when it leaves both parts on a line; a room title still too wide after one break (a long compound in a micro card) gets every break point and wraps at as many as it needs (a key name keeps its one break: it wraps beside its state)
        const all = !isNaN(cw) && at.length > 1 && (!fits.length || (!both.length && el.matches(FIT_STEP)));   // a key name too gets every break point when not even the head of one break fits its box (a 50 px key)
        const pick = both.length ? Math.max(...both) : fits.length ? Math.max(...fits) : isNaN(cw) ? mid(at, word) : Math.min(...at);
        if (!plan.has(c)) plan.set(c, new Map());
        plan.get(c).set(m.index, all ? [...word].map((ch, k) => (at.includes(k) ? '\u00AD' + ch : ch)).join('') : word.slice(0, pick) + '\u00AD' + word.slice(pick));
      }
    }
  };
  walk(el);
  return plan;
}

// Names in one card: siblings that start with the same two or more words ("Nordlicht Smart Star Projector Laser" and
// "... Background") drop that shared prefix except its last word ("Projector Laser"), so the word that tells them apart
// is shown with one word of context. A single shared word is never cut. Returns the shown names in the order given; the caller keeps the full
// name as the title.
function nameSiblings(names) {
  const w = names.map(n => String(n || '').trim().split(/\s+/).filter(Boolean));
  const same = (a, b) => a.toLowerCase() === b.toLowerCase();
  return names.map((n, i) => {
    if (w[i].length < 2) return n;
    const mates = w.filter(x => x.length >= 2 && same(x[0], w[i][0]) && same(x[1], w[i][1]));
    if (mates.length < 2) return n;
    let k = 0;
    while (k < Math.min(...mates.map(x => x.length)) - 1 && mates.every(x => same(x[k], w[i][k]))) k++;
    return k >= 2 ? w[i].slice(k - 1).join(' ').replace(/^./u, c => c.toUpperCase()) : n;   // the last shared word stays as context
  });
}

// A member key inside the sheet of its group drops the words it shares with the group's name ("Spot Linde (oben)" under
// "Linde" is "Spot (oben)"). Never to nothing: a name left with no word outside brackets stays whole.
function nameInGroup(name, group) {
  const bare = x => x.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  const gw = new Set(String(group || '').split(/\s+/).map(bare).filter(Boolean));
  const kept = String(name || '').trim().split(/\s+/).filter(x => !gw.has(bare(x)));
  return kept.some(x => !/^\(.*\)$/.test(x) && bare(x)) ? kept.join(' ') : name;
}
