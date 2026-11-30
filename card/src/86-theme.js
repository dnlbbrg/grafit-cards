// Theme: palette choice, the `ha` mapping, contrast fallback (contracts §9.1, spec §10.3).
const PALETTES = ['grafit-day', 'grafit-evening', 'grafit-night', 'grafit-dark', 'grafit-eink', 'ha'];
const TOKENS = ['--bg', '--cap', '--well', '--line', '--line-s', '--tick', '--edge', '--gr', '--ink', '--signal',
  '--accent', '--outline', '--filled', '--warn', '--alarm', '--cool'];
// The grafit palettes as values. card/theme.css carries the same values for the stylesheet; tests/theme.test.mjs
// keeps the two in step. The JS copy is the fallback source and the input of the contrast check.
const THEME_VALUES = {
  'grafit-day': { '--bg': '#FFFFFF', '--cap': '#FFFFFF', '--well': '#F2F2F1', '--line': '#BDBDBD', '--line-s': '#DCDCDC',
    '--tick': '#9A9A9A', '--edge': '#ADADAD', '--gr': '#4A4A4A', '--ink': '#141414', '--signal': '#E5531A',
    '--accent': '#2A5BD7', '--outline': '#1D8A56', '--filled': '#4A4A4A', '--warn': '#B35A00', '--alarm': '#C4261D',
    '--cool': '#1F6F9A' },
  'grafit-evening': { '--bg': '#FBF8F2', '--cap': '#FFFEFB', '--well': '#F1EDE5', '--line': '#C4BEB4', '--line-s': '#E2DCD2',
    '--tick': '#9C958B', '--edge': '#B0A99E', '--gr': '#4E4943', '--ink': '#1B1915', '--signal': '#E5531A',
    '--accent': '#2A5BD7', '--outline': '#1D8A56', '--filled': '#4E4943', '--warn': '#B35A00', '--alarm': '#C4261D',
    '--cool': '#1F6F9A' },
  'grafit-night': { '--bg': '#0B0B0A', '--cap': '#141413', '--well': '#161615', '--line': '#262624', '--line-s': '#1E1E1D',
    '--tick': '#3C3B39', '--edge': '#2E2E2C', '--gr': '#8A857E', '--ink': '#9B968F', '--signal': '#B4532A',
    '--accent': '#5574C2', '--outline': '#3C8A62', '--filled': '#8A857E', '--warn': '#A8743A', '--alarm': '#B8504A',
    '--cool': '#4C80A3' },
  'grafit-dark': { '--bg': '#121211', '--cap': '#1A1A19', '--well': '#1E1E1D', '--line': '#3A3A38', '--line-s': '#2A2A29',
    '--tick': '#5A5956', '--edge': '#2B2B29', '--gr': '#B3AEA7', '--ink': '#E8E5E0', '--signal': '#F0703A',
    '--accent': '#7FA2F5', '--outline': '#4FBF86', '--filled': '#B3AEA7', '--warn': '#E0A04A', '--alarm': '#F0675F',
    '--cool': '#5DB0DC' },
  'grafit-eink': { '--bg': '#FFFFFF', '--cap': '#FFFFFF', '--well': '#FFFFFF', '--line': '#000000', '--line-s': '#000000',
    '--tick': '#000000', '--edge': '#000000', '--gr': '#000000', '--ink': '#000000', '--signal': '#000000',
    '--accent': '#000000', '--outline': '#000000', '--filled': '#000000', '--warn': '#000000', '--alarm': '#000000',
    '--cool': '#000000' },
};
const THEME_TEXT = ['--ink', '--gr'];                                              // 4.5:1 on --bg
const THEME_GLYPH = ['--signal', '--accent', '--outline', '--warn', '--alarm', '--cool']; // 3:1 on --bg (glyph, LED)
// HA variables per token, first set one wins (spec §10.3)
const THEME_HA_VARS = {
  '--bg': ['--ha-card-background', '--card-background-color'],
  '--ink': ['--ha-color-text-primary', '--primary-text-color'],
  '--gr': ['--ha-color-text-secondary', '--secondary-text-color'],
  '--line': ['--ha-color-border-neutral-quiet', '--divider-color'],
  '--signal': ['--state-active-color'],
  '--accent': ['--primary-color'],
};
const THEME_PHASE = { morning: 'grafit-day', morgen: 'grafit-day', day: 'grafit-day', tag: 'grafit-day',
  evening: 'grafit-evening', abend: 'grafit-evening', night: 'grafit-night', nacht: 'grafit-night' };
const THEME_SPACES = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

function paletteOf(cfgPalette, { host, screen, phase, dark } = {}) {
  if (cfgPalette === 'ha') return 'ha';
  if (cfgPalette === 'eink' || screen === 'eink') return 'grafit-eink';
  const wall = host === 'wall' || host === 'panel' || screen === 'wall' || screen === 'tv';
  if (cfgPalette === 'phases') return THEME_PHASE[phase] || 'grafit-day';
  if (cfgPalette !== 'grafit' && wall) {
    const ph = THEME_PHASE[phase] || 'grafit-day';
    // a dark HA profile keeps the wall dark (night stays the dimmed night palette); a light profile keeps the phase colours
    return dark ? (ph === 'grafit-night' ? ph : 'grafit-dark') : ph;
  }
  return dark ? 'grafit-dark' : 'grafit-day';
}

// shortcut: hex and rgb()/rgba() only, a translucent or any other notation (hsl, names, var()) counts as missing and
// falls back to grafit; upgrade when a real theme ships such a value for these variables.
function themeColor(v) {
  if (typeof v !== 'string') return null;
  const s = v.trim();
  let m = /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(s);
  if (m) {
    let h = m[1];
    if (h.length === 3) h = h.replace(/./g, c => c + c);
    if (h.length === 8) { if (parseInt(h.slice(6), 16) < 255) return null; h = h.slice(0, 6); }
    return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16));
  }
  m = /^rgba?\(\s*(\d+(?:\.\d+)?)[\s,]+(\d+(?:\.\d+)?)[\s,]+(\d+(?:\.\d+)?)\s*(?:[,/]\s*(\d*\.?\d+%?)\s*)?\)$/i.exec(s);
  if (!m) return null;
  if (m[4] != null && (m[4].endsWith('%') ? parseFloat(m[4]) / 100 : parseFloat(m[4])) < 1) return null;
  const rgb = [m[1], m[2], m[3]].map(Number);
  return rgb.every(n => n <= 255) ? rgb : null;
}

function themeLum(rgb) {
  const [r, g, b] = rgb.map(c => { c /= 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(fg, bg) {
  const a = themeColor(fg), b = themeColor(bg);
  if (!a || !b) return 0;
  const [hi, lo] = [themeLum(a), themeLum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

function haTokens(hostEl) {
  if (!hostEl || typeof getComputedStyle !== 'function') return null;
  const cs = getComputedStyle(hostEl);
  const read = name => (cs.getPropertyValue(name) || '').trim();
  const out = {};
  for (const [token, names] of Object.entries(THEME_HA_VARS)) {
    const v = names.map(read).find(Boolean);
    if (v) out[token] = v;
  }
  for (const i of THEME_SPACES) {
    const v = read(`--ha-space-${i}`);
    if (v) out[`--sp-${i}`] = v;
  }
  return out;
}

// palette 'ha': HA values with the contrast fallback; any other palette: its own values.
function themeTokens(palette, haValues) {
  if (palette !== 'ha') return { ...(THEME_VALUES[palette] || THEME_VALUES['grafit-day']) };
  const ha = haValues || {};
  const bgRgb = themeColor(ha['--bg']);
  const base = THEME_VALUES[bgRgb && themeLum(bgRgb) < 0.18 ? 'grafit-dark' : 'grafit-day'];
  if (!bgRgb) return { ...base };
  const out = { ...base, '--bg': ha['--bg'], '--cap': ha['--bg'] };
  for (const [token, v] of Object.entries(ha)) if (token !== '--bg' && themeColor(v)) out[token] = v;
  for (const t of Object.keys(ha)) if (t.startsWith('--sp-')) out[t] = ha[t];
  // a token under its floor falls back to the grafit value; if that misses too (a mid-tone or loud background), the better of black and white
  // text ink that is loud itself (chroma over 25 %, a neon green) is derived too: a calm ink is part of the card's contract
  const loud = t => { const c = themeColor(out[t]); return THEME_TEXT.includes(t) && (Math.max(...c) - Math.min(...c)) / 255 > 0.25; };
  const readable = (t, min) => {
    if (contrast(out[t], out['--bg']) >= min && !loud(t)) return;
    out[t] = base[t];
    if (contrast(out[t], out['--bg']) < min) out[t] = contrast('#000000', out['--bg']) >= contrast('#FFFFFF', out['--bg']) ? '#000000' : '#FFFFFF';
  };
  for (const t of THEME_TEXT) readable(t, 4.5);
  for (const t of THEME_GLYPH) readable(t, 3);
  // filled follows the gr that survived the fallback, never the raw HA value
  if (out['--gr']) out['--filled'] = out['--gr'];
  // the grafit fallback itself may miss on a mid-tone background: then the whole grafit set replaces the theme
  const ok = THEME_TEXT.every(t => contrast(out[t], out['--bg']) >= 4.5) && THEME_GLYPH.every(t => contrast(out[t], out['--bg']) >= 3);
  return ok ? out : { ...base };
}

// true when the text ink of a grafit palette reads on the HA card colour (a loud theme can make the card element's surface unusable)
function themeInkReads(palette, haBg) {
  const v = THEME_VALUES[palette];
  return !v || !themeColor(haBg) || THEME_TEXT.every(t => contrast(v[t], haBg) >= 4.5);
}

function applyTheme(screenEl, palette, tokens) {
  screenEl.setAttribute('data-palette', palette);
  const style = screenEl.style;
  for (const t of [...TOKENS, ...THEME_SPACES.map(i => `--sp-${i}`)]) style.removeProperty(t);
  const ground = g => { if (typeof screenEl.removeAttribute !== 'function') return; if (g) screenEl.setAttribute('data-ground', g); else screenEl.removeAttribute('data-ground'); };
  if (palette !== 'ha') { ground(null); return; }
  for (const [t, v] of Object.entries(tokens || {})) style.setProperty(t, v);
  // the HA ground decides which night grey reads (card/nacht.css): #8C8780 needs a dark ground, on white it is 3.56:1
  const bg = themeColor((tokens || {})['--bg']);
  ground(bg ? (themeLum(bg) < 0.18 ? 'dark' : 'light') : null);
}
