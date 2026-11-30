// ---------- demo household 'empty' (contracts §12): no areas, no entities, masthead only ----------
HOUSES.empty = {
  id: 'empty', lang: 'de',
  floors: [], areas: [], devices: [], entities: [], labels: [], energy: null,
  calendars: {}, forecast: () => ({ hourly: [], daily: [] }), todo: {},
};
