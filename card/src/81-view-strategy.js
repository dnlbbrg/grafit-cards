// ---------- view strategy (contracts §16, spec §4.2, §6.8): builds the cards of one view when it opens ----------
// The dashboard strategy (80) hands out lazy stubs; this one turns a stub's `strategy` into a LovelaceView. Every card
// carries `_grafit_origin: <view id>` (spec §2.3). generate() never throws: any failure gives a view with one grafit-card.
// Needs at call time: normalizeStrategy, planCfgOf, Shared, stratHass, STRAT_NOEXTRAS, lang, t, plural, lowBatteries, batteryLabel, batteryValue.

const VW_LOOK = ['screen', 'language', 'palette', 'font'];
const VW_CARD_KEYS = ['include', 'exclude', 'switches', 'cameras', 'areas', 'layout', 'favorites_auto'];   // the strategy options a grafit-card reads for the same plan
// room sub-view groups: a key kind falls into the first group that lists it, the rest into "other"
const VW_GROUPS = [['light', ['light']], ['shading', ['cover', 'gate', 'valve']], ['climate', ['climate', 'water', 'humidifier', 'fan']],
  ['media', ['player', 'tv']], ['security', ['lock', 'alarm', 'siren', 'camera', 'doorbell']]];
const VW_CLIMATE = VW_GROUPS[2][1];
const VW_SECURITY = ['lock', 'alarm', 'gate', 'contact', 'alarm-sensor', 'camera'];

// the kinds the security glance reports on (GL_KINDS.security); a house with none of them gets no glance over its cameras
const VW_WATCH = ['lock', 'alarm', 'gate', 'contact', 'alarm-sensor'];

const VW_COLUMNS = 4;   // max_columns of every sections view (the HA default, set so a column_span has a known width)
// span: how many columns the section takes (HA clamps it to the columns the screen has), 1 = no key
const vwSection = (cards, span = 1) => (span > 1 ? { type: 'grid', column_span: span, cards } : { type: 'grid', cards });
// dense_section_placement (HA 2025.2, hacs.json floor is 2025.7): a short section moves up into the hole under a short neighbour instead of waiting for the next row
const vwView = sections => ({ type: 'sections', max_columns: VW_COLUMNS, dense_section_placement: true, sections });
// a summary (glance) on its own full-width row, so the room sections below start in the first row of columns and leave no empty column
const vwHeader = card => vwSection([card], VW_COLUMNS);
// floors and the room title are 'title' headings, the groups inside a room view 'subtitle', so the hierarchy reads top down
const vwHeading = (heading, icon, style = 'title') => ({ type: 'heading', heading, ...(icon ? { icon } : {}), heading_style: style });

// one grafit card of the view: the look, the demo and the origin of the strategy, then the card's own keys
function vwCard(env, type, extra = {}) {
  return { type: 'custom:' + type, ...env.look, ...extra, _grafit_origin: env.id };
}

function vwLook(cfg, options) {
  const look = {};
  for (const k of VW_LOOK) if (options[k] != null) look[k] = cfg[k];
  if (cfg.demo) look.demo = cfg.demo === true ? 'flat' : cfg.demo;
  return look;
}

// a room worth a card: keys, or only readings and sensors (a sensors-only house still has rooms)
const vwHasContent = r => !!(r && r.name && (r.keys.length || r.temp || r.humidity || r.contacts.length || r.air.length || r.presence.length));
const vwKindOf = (plan, id) => (plan.entities[id] && plan.entities[id].kind) || null;
// a room card always has a title: the unassigned and the synthetic room have no name and get no card
const vwRoomIds = plan => plan.roomOrder.filter(id => plan.rooms[id] && plan.rooms[id].name);
// rooms with a key of one of the kinds (a reading alone is the glance's business, not a room card)
const vwRoomsWith = (plan, kinds) => vwRoomIds(plan).filter(id => plan.rooms[id].keys.some(k => kinds.includes(vwKindOf(plan, k))));
// the devices without an area get their own card, always the last one of a view (never on Home); none without keys (of the kinds)
const vwLoose = (plan, kinds) => {
  const r = plan.rooms._unassigned;
  return r && r.keys.some(k => !kinds || kinds.includes(vwKindOf(plan, k))) ? ['_unassigned'] : [];
};
// a view's room cards: the named rooms (those of the kinds) first, the loose devices last
const vwWithLoose = (plan, ids, kinds) => [...ids, ...vwLoose(plan, kinds)];

// A list of cards laid into columns by their measured heights (88-columns.js): one full-width section holds one container card, so HA's
// sections grid has no row to leave a hole in, and the container follows the real width and the real heights of its cards.
// flow: the cards keep the reading order of the list (the user arranged them); origin: the view id, which lets the container enter arrange mode.
// Never inferred from areas.order: a household that only used the editor lists keeps the balanced layout.
const vwColumns = (cards, { flow = false, origin = '' } = {}) =>
  vwSection([{ type: 'custom:grafit-columns', cards, ...(flow ? { flow: true } : {}), ...(origin ? { _grafit_origin: origin } : {}), ...VW_FULL }], VW_COLUMNS);
const vwRoomCards = (env, ids, extra) => ids.map(id => vwRoom(env, id, extra));

// the cards fill the section width: a grafit card asks for 6 of 12 grid columns, which leaves half of a section empty and makes names wrap letter by letter
const VW_FULL = { grid_options: { columns: 'full' } };
const vwGlance = (env, topic) => vwCard(env, 'grafit-glance', { ...env.planKeys, topic, ...VW_FULL });
// without room sub-views (room_views: false, tiny or synthetic plan) '+N' opens the room sheet instead
// the plan room an area belongs to (merged areas count for their target), null when the area is no room
const vwCamRoom = (plan, a) => (a && plan.rooms[a] ? a : (plan.roomOrder || []).find(r => (plan.rooms[r].merged || []).includes(a)) || null);
// the cameras a view shows (D10): only with cameras: true or named in include ids (an area or label include alone does not), never on an e-ink screen; `area`: one room's cameras
function vwCameras(env, area = null) {
  const { plan, cfg } = env;
  if (cfg.screen === 'eink') return [];
  return Object.values(plan.entities).filter(pe => pe.kind === 'camera' && !pe.secondaryOf && (cfg.cameras === true || cfg.include.ids.includes(pe.id))
    && (area == null || vwCamRoom(plan, pe.area_id) === area)).map(pe => pe.id);
}
// the camera card always says whether cameras are on: its own default is on (it is the ask), the strategy's is off
const vwCamCard = (env, extra = {}) => vwCard(env, 'grafit-cameras', { ...env.planKeys, cameras: env.cfg.cameras === true, ...VW_FULL, ...extra });
const vwRoom = (env, area, extra) => vwCard(env, 'grafit-room', { ...env.planKeys, area, ...(env.roomViews ? {} : { more: 'sheet' }), ...VW_FULL, ...extra });


const VW_VIEWS = {
  home(env) {
    const { plan } = env;
    // the card draws the "Auch:" line itself (part keys) in Grafit type; a markdown card under it showed the same links twice
    // _grafit_setup: the first open of a dashboard without a stored setup version starts the wizard (94-setup-wizard)
    const main = [vwCard(env, 'grafit-card', { ...env.cardKeys, view: 'now', display: 'card', parts: ['masthead', 'attention', 'lead', 'keys'], ...(env.options.setup == null ? { _grafit_setup: 1 } : {}) })];
    const floor = plan.floors.filter(f => f.floor_id !== null).sort((a, b) => a.level - b.level)[0];
    const ids = (floor ? floor.rooms : vwRoomIds(plan)).filter(id => id !== '_unassigned' && vwHasContent(plan.rooms[id]));
    // reading order: the Home card, the glance under it, then the rooms; the container places them by height
    return vwView([vwColumns([...main, vwGlance(env, 'now'), ...vwRoomCards(env, ids, { sentence: false })], env.cols)]);
  },
  rooms(env) {
    // a floor is a full-width heading row, then its rooms; the order between floors stays
    const { plan } = env, sections = [];
    for (const f of plan.floors) {
      const ids = f.rooms.filter(id => id !== '_unassigned' && vwHasContent(plan.rooms[id]));
      if (!ids.length) continue;
      if (f.name) sections.push(vwHeader(vwHeading(f.name)));
      sections.push(vwColumns(vwRoomCards(env, ids), env.cols));
    }
    // 'Ohne Raum' after the last floor, in a container of its own: it is no room to move among the others (88-columns pins it)
    const loose = vwLoose(plan);
    if (loose.length) sections.push(vwColumns(vwRoomCards(env, loose), env.cols));
    return vwView(sections);
  },
  lights(env) {
    const ids = vwWithLoose(env.plan, vwRoomsWith(env.plan, ['light']), ['light']);
    return vwView([vwHeader(vwGlance(env, 'lights')), ...(ids.length ? [vwColumns(vwRoomCards(env, ids, { kinds: ['light'] }), env.cols)] : [])]);
  },
  climate(env) {
    // the glance lists every reading, so a room card needs a climate key, and shows neither the reading nor the sentence again
    const ids = vwWithLoose(env.plan, vwRoomsWith(env.plan, VW_CLIMATE), VW_CLIMATE);
    return vwView([vwHeader(vwGlance(env, 'climate')), ...(ids.length ? [vwColumns(vwRoomCards(env, ids, { kinds: VW_CLIMATE, climate: false, sentence: false }), env.cols)] : [])]);
  },
  security(env) {
    const ids = vwWithLoose(env.plan, vwRoomsWith(env.plan, VW_SECURITY), VW_SECURITY), cams = vwCameras(env);
    const watched = Object.values(env.plan.entities).some(pe => VW_WATCH.includes(pe.kind) && !pe.secondaryOf);
    return vwView([
      ...(watched || !cams.length ? [vwHeader(vwGlance(env, 'security'))] : []),
      ...(ids.length ? [vwColumns(vwRoomCards(env, ids, { kinds: VW_SECURITY, sentence: false }), env.cols)] : []),
      // the camera images of the house, grouped by room, one full-width card below the rooms (D10)
      ...(cams.length ? [vwSection([vwCamCard(env)], VW_COLUMNS)] : []),
    ]);
  },
  media(env) {
    const tvs = vwWithLoose(env.plan, vwRoomsWith(env.plan, ['tv']), ['tv']);
    // the player's own sections (now playing, volume) need about 640 px side by side: three columns, the TV rooms take the last
    // one (all TV rooms stacked in a single section, so the row never exceeds max_columns); without a TV room the player takes the whole row
    const sections = [vwSection([vwCard(env, 'grafit-media', VW_FULL)], tvs.length ? VW_COLUMNS - 1 : VW_COLUMNS)];
    if (tvs.length) sections.push(vwSection(tvs.map(id => vwRoom(env, id, { kinds: ['tv'], sentence: false, climate: false }))));
    return vwView(sections);
  },
  energy: env => vwView([vwHeader(vwGlance(env, 'energy'))]),
  agenda: env => vwView([vwHeader(vwGlance(env, 'agenda'))]),
  weather: env => ({ type: 'panel', cards: [vwCard(env, 'grafit-card', { ...env.cardKeys, view: 'weather', display: 'card' })] }),
  wall: env => ({ type: 'panel', cards: [vwCard(env, 'grafit-card', { ...env.cardKeys, display: 'wall' })] }),
  // links into Home Assistant's own pages; the integration names come from the registry, so link text is stripped of markdown
  system(env) {
    const { system } = env.plan, { lng } = env, lines = [];
    if (system.updates.length) lines.push(`[${plural('view.updates_n', system.updates.length, undefined, lng)}](/config/updates)`);
    for (const [integration, n] of Object.entries(system.unavailableByIntegration)) {
      const name = String(integration).replace(/[^\w.-]/g, '');
      lines.push(`[${t('view.unavailable_n', { n, integration: name }, lng)}](/config/integrations/integration/${name})`);
    }
    const cards = [];
    if (lines.length) cards.push({ type: 'markdown', content: lines.map(l => `- ${l}`).join('\n') });
    // the low batteries from the live states: HA's own entities card on a real house (live charge, tap opens more-info),
    // a markdown list in the demo (HA cannot show demo entities); markdown characters never reach the list
    const lows = lowBatteries(env.plan, env.hass, lng), title = t('battery.list', undefined, lng);
    if (lows.length && !env.demo) cards.push({ type: 'entities', title, entities: lows.map(b => ({ entity: b.id, name: batteryLabel(b) })) });
    else if (lows.length) cards.push({ type: 'markdown', content: `**${title}**\n${lows.map(b => `- ${batteryLabel(b).replace(/[\\`*_[\]()#<>|]/g, '')}: ${batteryValue(b, lng)}`).join('\n')}` });
    if (!cards.length) cards.push({ type: 'markdown', content: t('battery.none', undefined, lng) });
    return vwView([vwSection(cards)]);
  },
};

// the room sub-view: the area's keys grouped by kind, then its automations
function vwRoomView(env, areaId) {
  const { plan, lng } = env, room = plan.rooms[areaId];
  if (!room || areaId === '_unassigned') return null;
  const groups = [...VW_GROUPS];
  const listed = new Set(VW_GROUPS.flatMap(g => g[1]));
  const other = [...new Set(room.keys.map(k => vwKindOf(plan, k)).filter(k => k && !listed.has(k)))];
  groups.push(['other', other]);
  const cards = [vwHeading(room.name, room.icon)];
  for (const [g, kinds] of groups) {
    if (!room.keys.some(k => kinds.includes(vwKindOf(plan, k)))) continue;
    cards.push(vwHeading(t(`view.group.${g}`, undefined, lng), undefined, 'subtitle'), vwRoom(env, areaId, { kinds, sentence: false, climate: false }));
  }
  if (room.automations.length) cards.push({ type: 'entities', title: t('view.automations', undefined, lng), entities: room.automations.slice() });
  const sections = [vwSection(cards)];
  // the room's camera images beside its keys (two columns where the screen has them, under them on a phone)
  if (vwCameras(env, areaId).length) sections.push(vwSection([vwCamCard(env, { area: areaId })], 2));
  return vwView(sections);
}

class GrafitViewStrategy extends GBase {
  static async generate(config, hass) {
    let id = 'home', look = {}, options = {};
    try {
      const stub = config && typeof config === 'object' ? config : {};
      id = typeof stub.view === 'string' && stub.view ? stub.view : 'home';
      options = stub.options && typeof stub.options === 'object' ? stub.options : {};
      const cfg = normalizeStrategy(options);
      look = vwLook(cfg, options);
      hass = stratHass(hass, cfg);
      const extras = stub.extras || STRAT_NOEXTRAS;
      // the cards of this view then read the same label registry and energy prefs without asking again
      if (!cfg.demo) { try { Shared.seedExtras(extras); } catch (e) { sharedLog('view-extras', e); } }
      const plan = Shared.plan(hass, planCfgOf(cfg), extras);
      const planKeys = {};
      for (const k of VW_CARD_KEYS) if (options[k] != null) planKeys[k] = options[k];
      if (options.favorites != null) planKeys.plan_favorites = options.favorites;   // a card's own `favorites` are media favourites
      const cardKeys = { ...cfg.home, ...planKeys };
      const env = { id, options, cfg, look, plan, cols: { flow: cfg.layout.flow === true, origin: id }, hass, demo: !!cfg.demo, cardKeys, planKeys, roomViews: cfg.room_views && plan.tier !== 'tiny' && !plan.synthetic, lng: lang(hass, cfg), admin: !(hass.user && hass.user.is_admin === false) };
      const build = id.startsWith('room-') ? () => vwRoomView(env, id.slice(5)) : VW_VIEWS[id] && (() => VW_VIEWS[id](env));
      const view = build && build();
      if (view && (view.type === 'panel' || view.sections.length)) return view;
    } catch (e) { sharedLog('view-strategy', e); }
    return { type: 'sections', sections: [vwSection([{ type: 'custom:grafit-card', ...look, _grafit_origin: id }])] };
  }
}
