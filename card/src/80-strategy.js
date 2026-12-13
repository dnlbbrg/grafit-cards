// ---------- dashboard strategy (contracts §16, spec §4.2, §8): the view stubs of the generated dashboard ----------
// One plan, one prefetch of the registry extras, one lazy stub per view (R2). The view strategy (81) builds the cards
// and stamps `_grafit_origin` on them (spec §2.3). generate() never throws: any failure gives a one-view dashboard.

const STRAT_ICONS = { home: 'mdi:home-outline', rooms: 'mdi:sofa-outline', lights: 'mdi:lightbulb-outline', climate: 'mdi:thermostat',
  security: 'mdi:shield-home-outline', media: 'mdi:music', energy: 'mdi:lightning-bolt-outline', weather: 'mdi:weather-partly-cloudy',
  agenda: 'mdi:calendar-month-outline', system: 'mdi:cog-outline', wall: 'mdi:tablet-dashboard' };
const STRAT_NOEXTRAS = { labels: null, energy: null, display: null, degraded: [] };

// `demo: true` or an id swaps in a demo household as the hass (the spec's demo mode); a failure keeps the real hass
function stratHass(hass, cfg) {
  if (!cfg.demo) return hass;
  try {
    const admin = !(hass && hass.user && hass.user.is_admin === false);
    return demoWorld(cfg.demo === true ? 'flat' : cfg.demo, { user: admin ? 'admin' : 'nonadmin' }).hass;
  } catch (e) { sharedLog('strategy-demo', e); return hass; }
}

// the title of a view: its string key, else the nav word of the same id, else the id
function stratTitle(v, lng) {
  return t(v.title, undefined, lng) || t(`nav.${v.id}`, undefined, lng) || v.id;
}

function stratStub(v, lng, options, extras, user) {
  const stub = { path: v.path, title: stratTitle(v, lng), icon: STRAT_ICONS[v.id] || 'mdi:view-dashboard-outline', type: v.type,
    strategy: { type: 'custom:grafit', view: v.id, options, extras } };
  // beyond R1 (folded into the Home line), a hidden Home and the wall are not header tabs, they stay reachable by path
  if (v.subview || v.folded) stub.subview = true;
  if (v.adminOnly && user) stub.visible = [{ user }];
  return stub;
}

class GrafitDashboardStrategy extends GBase {
  static async generate(config, hass) {
    let lng = 'en';
    const options = {};
    try {
      for (const k of Object.keys(config && typeof config === 'object' ? config : {})) if (k !== 'type') options[k] = config[k];
      const cfg = normalizeStrategy(options);
      hass = stratHass(hass, cfg);
      lng = lang(hass, cfg);
      let extras = STRAT_NOEXTRAS;
      try { extras = (await Shared.extras(hass)) || STRAT_NOEXTRAS; } catch (e) { sharedLog('strategy-extras', e); }
      const plan = Shared.plan(hass, planCfgOf(cfg), extras);
      const admin = !(hass.user && hass.user.is_admin === false);
      const user = hass.user && hass.user.id;
      const views = plan.views.filter(v => admin || !v.adminOnly).map(v => stratStub(v, lng, options, extras, user));
      // room sub-views exist on demand, only where Home has tabs at all (R3) and rooms are real areas
      if (cfg.room_views && plan.tier !== 'tiny' && !plan.synthetic) {
        for (const id of plan.roomOrder) {
          if (id === '_unassigned' || !plan.rooms[id]) continue;
          views.push({ path: `room-${id}`, title: plan.rooms[id].name, icon: plan.rooms[id].icon || 'mdi:door', subview: true, type: 'sections',
            strategy: { type: 'custom:grafit', view: `room-${id}`, options, extras } });
        }
      }
      if (views.length) return { title: t('dash.title', undefined, lng), views };
    } catch (e) { sharedLog('strategy', e); }
    return { title: t('dash.title', undefined, lng),
      views: [{ path: 'home', title: stratTitle({ id: 'home', title: 'view.home' }, lng), icon: STRAT_ICONS.home, type: 'sections',
        strategy: { type: 'custom:grafit', view: 'home', options, extras: STRAT_NOEXTRAS } }] };
  }
  static getConfigElement() { return typeof document !== 'undefined' ? document.createElement('grafit-strategy-editor') : null; }
  static get configRequired() { return true; }
  static getCreateSuggestions(hass) { return { title: t('dash.title', undefined, lang(hass, null)), icon: 'mdi:view-dashboard-variant' }; }
}

// HA 2026.11 has no window.customStrategies at card load and creates an empty array once the dashboards page opens
// (probed on 2026.11.3), so the array is created when absent, the way window.customCards is. A present non-array is left alone.
// shortcut: HA versions whose picker never reads the list ignore the entry, strategies still load through customElements.
// the tile image: HA's new dashboard dialog (frontend dev, dialog-new-dashboard.ts, 2026-11-26) renders custom strategies without an image and
// CustomStrategyEntry has no image field, so none is written; upgrade when HA reads one
const STRATEGY_IMAGES = false;
function strategyRegister(win) {
  if (!win) return false;
  if (win.customStrategies === undefined || win.customStrategies === null) win.customStrategies = [];
  if (!Array.isArray(win.customStrategies)) return false;
  if (win.customStrategies.some(s => s.type === 'grafit' && s.strategyType === 'dashboard')) return true;
  const lng = uiLang();
  const entry = { type: 'grafit', strategyType: 'dashboard', name: t('picker.strategy.name', undefined, lng),
    description: t('picker.strategy.description', undefined, lng), documentationURL: 'https://github.com/dnlbbrg/grafit-cards' };
  if (STRATEGY_IMAGES) entry.images = STRATEGY_IMAGES;
  win.customStrategies.push(entry);
  return true;
}
