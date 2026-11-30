// E-ink: value rounding, the refresh stamp, the still route and its ready signal (spec 6.7, contracts section 16).
const EINK_READY_TITLE = 'grafit-ready';

const Eink = {
  // ?grafit-still on the address; any value counts, the bare flag is the documented form
  isStill(search) {
    try { return new URLSearchParams(search || '').has('grafit-still'); } catch { return false; }
  },
  // whole numbers only: a slow display must not flicker over a tenth of a degree
  round(v) {
    const n = typeof v === 'string' && v.trim() !== '' ? Number(v.replace(',', '.')) : v;
    return typeof n === 'number' && isFinite(n) ? Math.round(n) : null;
  },
  // rounded down to a multiple of `refresh` minutes since midnight: "14:37" with 15 gives "14:30"
  stamp(now, refresh = 15) {
    const step = Math.max(1, Math.min(1440, Math.floor(Number(refresh)) || 15));
    const d = now instanceof Date ? now : new Date(now);
    const m = Math.floor((d.getHours() * 60 + d.getMinutes()) / step) * step;
    const p = n => String(n).padStart(2, '0');
    return `${p(Math.floor(m / 60))}:${p(m % 60)}`;
  },
  // "Stand 14:30"
  label(now, refresh, lng) { return t('eink.stand', { time: Eink.stamp(now, refresh) }, lng); },
  // Authenticated means HA gave this page a user and a state table. Without it the page is HA's login (or a card that
  // never got data) and a pipeline must time out, not capture it.
  authenticated(hass) {
    return !!(hass && hass.user && hass.user.id && hass.states && Object.keys(hass.states).length > 0);
  },
  // the still route is done: authenticated and all data in (`loaded`: the element finished its first full render)
  ready(hass, loaded) { return !!loaded && Eink.authenticated(hass); },
  // sets the title once ready; returns whether the signal is set. Never touches the title otherwise.
  signal(doc, hass, loaded, search) {
    if (!doc || !Eink.isStill(search) || !Eink.ready(hass, loaded)) return false;
    doc.title = EINK_READY_TITLE;
    return true;
  },
};
