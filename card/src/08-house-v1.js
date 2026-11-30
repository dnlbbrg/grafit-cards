// ---------- demo household 'v1' (contracts §12): the v1 DemoWorld and DEMO_CONFIG as a HouseSpec ----------
// A thin spec: states, calendars and forecast come from the v1 simulation (08-demo.js), nothing is copied. The v1
// house has no areas, floors, devices or labels; it is the migration snapshot of the v1 DEMO_CONFIG.
// shortcut: services run on the generic HouseWorld handlers (on, off, toggle, cover open and close), not on the v1
// simulation (scripts, scenes, player, cover travel); upgrade when a v2 test needs those actions in the 'v1' house.
const HOUSE_V1_SIMS = new WeakMap();
const houseV1Sim = world => {
  let dw = HOUSE_V1_SIMS.get(world);
  if (!dw) HOUSE_V1_SIMS.set(world, dw = new DemoWorld('plain'));
  return dw;
};
HOUSES.v1 = {
  id: 'v1', lang: 'de',
  floors: [], areas: [], devices: [], labels: [], energy: null, todo: {},
  // the entities of one v1 simulation tick; sim() keeps them moving
  get entities() {
    const dw = new DemoWorld('plain');
    dw.refresh(new Date());
    return Object.values(dw.states).map(s => ({ id: s.entity_id, state: s.state, attributes: s.attributes }));
  },
  calendars: Object.fromEntries(Object.values(DEMO_CAL).map(id => [id, now => demoCalendars(now)[id] || []])),
  forecast: now => demoForecast(now),
  sim(world, now) {
    const dw = houseV1Sim(world);
    dw.refresh(now);
    for (const s of Object.values(dw.states)) world.put(s.entity_id, s.state, s.attributes);
  },
};
