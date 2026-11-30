// Glyph set (v2 contract 9.3): monoline SVG, 24 px grid, stroke and colour come from CSS (fill none, 1.75 px stroke).
// Names: every kind of the classify catalogue, device class variants ('cover-garage', 'contact-window',
// 'alarm-sensor-smoke'), the v1 scene icons under English ids, and the UI marks 'more', 'plus', 'minus', 'check'.
const glyphSvg = (body) => `<svg viewBox="0 0 24 24">${body}</svg>`;
const RAYS8 = 'M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M5.3 18.7l1.8-1.8M16.9 7.1l1.8-1.8';
const GLYPHS = Object.fromEntries(Object.entries({
  // scene icons of v1 (parts keep the classes motion.css animates: ry rays, sh shade, ar arrow, mo moon, bo bolt, sp sparks)
  morning: '<path d="M3 18h18M6.5 18a5.5 5.5 0 0 1 11 0M9 21h6"/><path class="ry" d="M12 5v3M4.6 10.6l1.8 1.4M19.4 10.6l-1.8 1.4"/>',
  away: '<path d="M13 4H6v16h7"/><path class="ar" d="M10 12h10M17 8.5l3.5 3.5-3.5 3.5"/>',
  evening: '<path class="sh" d="M9 3h6l3 9H6z"/><path d="M12 12v6M8 21h8M12 18v3"/>',
  night: '<path class="mo" d="M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5z"/>',
  sun: `<circle cx="12" cy="12" r="4"/><path class="ry" d="${RAYS8}"/>`,
  light: '<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z"/>',
  music: '<path d="M9 18V5l10-2v13"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.5" cy="16" r="2.5"/>',
  door: '<path d="M6 21V4h12v17M4 21h16"/><circle cx="15" cy="12.5" r=".8"/>',
  sofa: '<path d="M5 11V8a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v3M3 13a2 2 0 0 1 4 0v2h10v-2a2 2 0 0 1 4 0v5H3zM6 18v2M18 18v2"/>',
  cheap: '<path class="bo" d="M13 2.5 5 13.5h6l-1 8 8-11h-6z"/>',
  rec: `<circle cx="12" cy="12" r="4"/><path class="ry" d="${RAYS8}"/><g class="sp"><circle cx="20.5" cy="3.5" r=".9"/><circle cx="3.5" cy="4.5" r=".7"/><circle cx="21" cy="19.5" r=".7"/></g>`,
  // UI marks
  more: '<circle cx="5" cy="12" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="19" cy="12" r="1.2"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  generic: '<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M9 12h6"/>',
  'arrow-up': '<path d="M12 19V5M6 11l6-6 6 6"/>',
  'arrow-down': '<path d="M12 5v14M6 13l6 6 6-6"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="1" fill="currentColor"/>',
  // kinds
  outlet: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M9 9v3M15 9v3M9 15h6"/>',
  switch: '<rect x="3" y="8" width="18" height="8" rx="4"/><circle cx="16" cy="12" r="2"/>',
  flag: '<path d="M6 21V4M6 5h11l-2 4 2 4H6"/>',
  fan: '<circle cx="12" cy="12" r="1.5"/><path d="M12 10.5C10 7 11 3.5 14 4s2.5 4.5-2 6.5M13.5 12c3.5-2 7-1 6.5 2s-4.5 2.5-6.5-2M12 13.5c2 3.5 1 7-2 6.5s-2.5-4.5 2-6.5M10.5 12c-3.5 2-7 1-6.5-2s4.5-2.5 6.5 2"/>',
  cover: '<path d="M4 4h16M5 4v3h14V4M5 7v3h14V7M5 10v3h14v-3M12 13v6M10 19h4"/>',
  gate: '<path d="M3 21V9l9-5 9 5v12M7 21V12h10v9M7 15h10"/>',
  valve: '<path d="M4 17h4M16 17h4M8 14v6l4-3-4-3zM16 14v6l-4-3 4-3zM12 17V9M8 9h8"/>',
  climate: '<path d="M10 14.5V5a2 2 0 0 1 4 0v9.5a4 4 0 1 1-4 0z"/><path d="M12 9v7"/>',
  water: '<path d="M12 3c3 4 6 7 6 11a6 6 0 0 1-12 0c0-4 3-7 6-11z"/><path d="M9 15a3 3 0 0 0 3 3"/>',
  humidifier: '<path d="M12 3c3 4 6 7 6 11a6 6 0 0 1-12 0c0-4 3-7 6-11z"/><path d="M9 14h6M9 17h6"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3M12 15v2"/>',
  'lock-open': '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 7.5-2M12 15v2"/>',
  alarm: '<path d="M12 3l8 3v6c0 4.5-3.5 8-8 9-4.5-1-8-4.5-8-9V6z"/><path d="M9 12l2 2 4-4"/>',
  robot: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="2.5"/><path d="M12 4v3M5 12h1"/>',
  player: '<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M10 8.5v7l5.5-3.5z"/>',
  tv: '<rect x="3" y="5" width="18" height="12" rx="2"/><path d="M8 21h8M12 17v4"/>',
  scene: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 16v4M17 18h4"/>',
  automation: '<path d="M13 2.5L5 13.5h6l-1 8 8-11h-6z"/>',
  press: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/>',
  value: '<path d="M4 9h16M4 15h16M10 4L8 20M16 4l-2 16"/>',
  choice: '<rect x="4" y="5" width="16" height="14" rx="2"/><path d="M9 11l3 3 3-3"/>',
  temp: '<path d="M10 14.5V5a2 2 0 0 1 4 0v9.5a4 4 0 1 1-4 0z"/><path d="M12 9v7M16 6h3M16 9h2"/>',
  humidity: '<path d="M12 3c3 4 6 7 6 11a6 6 0 0 1-12 0c0-4 3-7 6-11z"/><path d="M9.5 14.5l5-3M9.5 11.5h.01M14.5 15.5h.01"/>',
  air: '<path d="M3 9h11a3 3 0 1 0-3-3M3 15h15a3 3 0 1 1-3 3M3 12h7"/>',
  power: '<path d="M12 3v8M7 6.5a8 8 0 1 0 10 0"/>',
  meter: '<circle cx="12" cy="12" r="8"/><path d="M12 12l3.5-4M7 15.5h.01M17 15.5h.01M12 7v1"/>',
  battery: '<rect x="3" y="8" width="16" height="8" rx="2"/><path d="M21 11v2M6 11v2M9 11v2"/>',
  when: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3 2"/>',
  measure: '<path d="M4 18h16M6 18v-4M10 18v-8M14 18v-5M18 18V7"/>',
  contact: '<path d="M6 21V4h12v17M4 21h16"/><path d="M15 11v2"/>',
  presence: '<circle cx="12" cy="8" r="3.5"/><path d="M5 20c0-4 3-6 7-6s7 2 7 6"/>',
  'alarm-sensor': '<path d="M12 3l9 16H3z"/><path d="M12 10v4M12 17h.01"/>',
  appliance: '<rect x="4" y="3" width="16" height="18" rx="2"/><circle cx="12" cy="13" r="4"/><path d="M8 6.5h.01M11 6.5h2"/>',
  person: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="10" r="3"/><path d="M6.5 18c1-2.5 3-3.5 5.5-3.5s4.5 1 5.5 3.5"/>',
  weather: '<path d="M7 18a4 4 0 0 1 0-8 5.5 5.5 0 0 1 10.5 1.5A3.3 3.3 0 0 1 17 18z"/>',
  calendar: '<rect x="4" y="5" width="16" height="16" rx="2"/><path d="M4 10h16M8 3v4M16 3v4"/>',
  todo: '<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M8 9l1.5 1.5L12 8M8 15l1.5 1.5L12 14M14.5 9.5H17M14.5 15.5H17"/>',
  timer: '<circle cx="12" cy="13.5" r="7.5"/><path d="M12 9v4.5l2.5 1.5M9.5 2.5h5M12 2.5v3"/>',
  plant: '<path d="M12 21v-8M12 13c0-4-3-6-7-6 0 4 3 6 7 6zM12 15c0-3 2.5-5 6-5 0 3.5-2.5 5-6 5zM8 21h8"/>',
  update: '<path d="M12 4v11M7.5 10.5L12 15l4.5-4.5M5 20h14"/>',
  doorbell: '<path d="M6 17V11a6 6 0 0 1 12 0v6l1.5 2h-15zM10 21h4"/>',
  camera: '<rect x="3" y="7" width="14" height="11" rx="2"/><path d="M17 11l4-2.5v7L17 13"/>',
  siren: '<path d="M6 19v-6a6 6 0 0 1 12 0v6M4 19h16M12 3v2M4.5 6.5l1.5 1.5M19.5 6.5L18 8"/>',
  // cover device classes (kind cover and gate)
  'cover-blind': '<path d="M4 4h16M5 4v3h14V4M5 7v3h14V7M5 10v3h14v-3M12 13v6M10 19h4"/>',
  'cover-shade': '<path d="M4 4h16M6 4v13h12V4M6 8h12M10 17v3h4v-3"/>',
  'cover-shutter': '<path d="M4 3h16M5 3v18M19 3v18M5 7h14M5 11h14M5 15h14"/>',
  'cover-curtain': '<path d="M3 4h18M6 4c0 6-1 11-3 16M6 4c1 6 2 11 2 16M18 4c0 6 1 11 3 16M18 4c-1 6-2 11-2 16"/>',
  'cover-awning': '<path d="M3 6h18l-2 7H5zM5 13a2 2 0 0 0 4 0 2 2 0 0 0 4 0 2 2 0 0 0 4 0M12 6v14"/>',
  'cover-window': '<rect x="5" y="3" width="14" height="18" rx="1"/><path d="M12 3v18M5 12h14"/>',
  'cover-garage': '<path d="M3 21V9l9-5 9 5v12M7 21V11h10v10M7 14h10M7 17h10"/>',
  'cover-gate': '<path d="M3 21V5M21 21V5M3 8h18M3 16h18M7 8v8M12 8v8M17 8v8"/>',
  'cover-door': '<path d="M6 21V4h12v17M4 21h16"/><circle cx="15" cy="12.5" r=".8"/>',
  // contact device classes, closed and open
  'contact-door': '<path d="M6 21V4h12v17M4 21h16"/><circle cx="15" cy="12.5" r=".8"/>',
  'contact-door-open': '<path d="M6 21V4h12v17M4 21h16"/><path d="M6 4l7 2v13l-7 2"/>',
  'contact-garage_door': '<path d="M3 21V9l9-5 9 5v12M7 21V11h10v10M7 14h10M7 17h10"/>',
  'contact-garage_door-open': '<path d="M3 21V9l9-5 9 5v12M7 21V11h10v10M7 14h10"/>',
  'contact-opening': '<path d="M6 21V4h12v17M4 21h16"/><path d="M10 9h4v12h-4z"/>',
  'contact-opening-open': '<path d="M6 21V4h12v17M4 21h16"/><path d="M6 4l7 2v13l-7 2"/><path d="M16 9v6"/>',
  'contact-window': '<rect x="5" y="3" width="14" height="18" rx="1"/><path d="M12 3v18M5 12h14"/>',
  'contact-window-open': '<path d="M5 3h14v18H5z"/><path d="M5 3l7 2v14l-7 2M15 12h2"/>',
  // alarm sensor device classes
  'alarm-sensor-smoke': '<path d="M6 20c-2 0-3-1.5-3-3s1.5-3 3-3c0-3 2-5 5-5 2.5 0 4.5 1.5 5 4 2.5 0 5 1 5 3.5S18.5 20 16 20zM9 5c1-1 0-2 1-3M13 5c1-1 0-2 1-3"/>',
  'alarm-sensor-gas': '<path d="M12 3c4 4 6 7 6 10a6 6 0 0 1-12 0c0-2 1-3.5 2.5-5 .5 2 1.5 3 2.5 3 0-3 .5-5 1-8z"/>',
  'alarm-sensor-moisture': '<path d="M12 3c3 4 6 7 6 11a6 6 0 0 1-12 0c0-4 3-7 6-11z"/><path d="M9 15a3 3 0 0 0 3 3"/>',
  'alarm-sensor-co': '<circle cx="12" cy="12" r="9"/><path d="M9.5 10a2.5 2.5 0 1 0 0 4M15 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z"/>',
  'alarm-sensor-safety': '<path d="M12 3l8 3v6c0 4.5-3.5 8-8 9-4.5-1-8-4.5-8-9V6z"/><path d="M12 8v5M12 16h.01"/>',
  'alarm-sensor-problem': '<circle cx="12" cy="12" r="9"/><path d="M12 7v6M12 16.5h.01"/>',
}).map(([k, v]) => [k, glyphSvg(v)]));

// glyph('light', 'on') adds the css class to the svg; unknown names give the generic glyph. Never throws.
function glyph(name, cls = '') {
  const svg = Object.prototype.hasOwnProperty.call(GLYPHS, name) ? GLYPHS[name] : GLYPHS.generic;
  const c = String(cls == null ? '' : cls).replace(/[^\w -]/g, '');
  return c ? svg.replace('<svg ', `<svg class="${c}" `) : svg;
}

// glyphFor(cls, state): kind and device class variant, then the kind, then generic. Open variants only for lock and contact.
function glyphFor(cls, state) {
  const kind = (cls && cls.kind) || 'generic';
  const dc = cls && cls.dc;
  const s = state && state.state;
  const base = kind === 'gate' ? 'cover' : kind;
  const open = (kind === 'lock' && (s === 'unlocked' || s === 'open' || s === 'unlocking' || s === 'opening')) ||
    (kind === 'contact' && s === 'on');
  const names = [];
  if (dc) {
    if (open) names.push(`${base}-${dc}-open`);
    names.push(`${base}-${dc}`);
  }
  if (open) names.push(`${kind}-open`);
  names.push(kind);
  for (const n of names) if (Object.prototype.hasOwnProperty.call(GLYPHS, n)) return GLYPHS[n];
  return GLYPHS.generic;
}
