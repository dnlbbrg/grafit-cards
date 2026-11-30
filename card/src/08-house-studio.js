// ---------- demo household 'studio' (contracts §12): one area, three lights, nothing else ----------
// Proves tier tiny, no tabs, no dead blocks. Data only; the names a viewer sees are demo.studio.* keys.
(() => {
  const de = key => t(key, undefined, 'de');
  const light = (id, nameKey, state, brightness) => ({
    id: `light.${id}`, state, device_id: `dev_${id}`, area_id: 'studio_room',
    attributes: { friendly_name: de(nameKey), supported_features: 0, supported_color_modes: ['brightness'], ...(state === 'on' ? { brightness } : {}) },
  });
  HOUSES.studio = {
    id: 'studio', lang: 'de', units: 'metric',
    floors: [],
    areas: [{ area_id: 'studio_room', name: de('demo.studio.area'), floor_id: null }],
    devices: [
      { id: 'dev_studio_ceiling', area_id: 'studio_room', name: de('demo.studio.ceiling') },
      { id: 'dev_studio_desk', area_id: 'studio_room', name: de('demo.studio.desk') },
      { id: 'dev_studio_shelf', area_id: 'studio_room', name: de('demo.studio.shelf') },
    ],
    entities: [
      light('studio_ceiling', 'demo.studio.ceiling', 'on', 180),
      light('studio_desk', 'demo.studio.desk', 'on', 120),
      light('studio_shelf', 'demo.studio.shelf', 'off'),
    ],
    labels: [], energy: null, calendars: {}, todo: {},
    forecast: () => ({ hourly: [], daily: [] }),
  };
})();
