// ---------- demo household 'scripts': a house full of scripts and cameras (spec 8, D1 and D2) ----------
// Two floors, five areas. Home keys must be the house scenes first, then the most recently run area-less scripts up to 6 keys.
// 4 scenes (3 without area, 1 in an area), 24 plain scripts without area with staggered last_changed, 2 scripts with a phase
// word, 10 cameras and 2 image entities across areas (one is the doorbell), a lock and lights. Invented data; viewer-visible
// names are demo.scripts.* keys.
HOUSES.scripts = (() => {
  const T = key => t(`demo.scripts.${key}`, undefined, 'de');
  const AREAS = [['living', 'ground'], ['kitchen', 'ground'], ['office', 'upper'], ['bedroom', 'upper'], ['garden', null]];
  const AREA_OF_CAMERA = ['living', 'garden', 'garden', 'garden', 'garden', 'living', 'living', 'kitchen', 'office', 'bedroom', 'garden', 'garden'];
  const entities = [];
  const scene = (n, id, area) => entities.push({ id: `scene.${id}`, state: '2026-11-24T06:00:00+00:00', attributes: { friendly_name: T(`scene.${n}`) }, ...(area ? { area_id: area } : {}) });
  scene(1, 'morning'); scene(2, 'evening'); scene(3, 'good_night'); scene(4, 'cinema', 'living');
  // 24 plain scripts (numbers 1 to 24) and 2 with a phase word (25, 26); all without an area
  for (let n = 1; n <= 26; n++) entities.push({ id: `script.demo_${String(n).padStart(2, '0')}`, state: 'off', attributes: { friendly_name: T(`script.${n}`), mode: 'single' } });
  for (let n = 1; n <= 12; n++) {
    const image = n > 10, id = image ? `image.snapshot_${n}` : n === 1 ? 'camera.doorbell' : `camera.cam_${n}`;
    entities.push({ id, state: image ? '2026-11-24T07:00:00+00:00' : 'idle', attributes: { friendly_name: n === 1 ? T('doorbell') : T(`camera.${n}`), ...(image ? {} : { supported_features: 0 }) }, area_id: AREA_OF_CAMERA[n - 1] });
  }
  entities.push({ id: 'lock.front_door', state: 'locked', attributes: { friendly_name: T('lock') }, area_id: 'living' });
  for (const [id, area, on] of [['living_ceiling', 'living', true], ['living_floor', 'living', false], ['kitchen', 'kitchen', true], ['office', 'office', false], ['bedroom', 'bedroom', false]]) {
    entities.push({ id: `light.${id}`, state: on ? 'on' : 'off', attributes: { friendly_name: T(`light.${id}`), supported_color_modes: ['brightness'], ...(on ? { brightness: 200 } : {}) }, area_id: area });
  }
  return {
    id: 'scripts', lang: 'de', units: 'metric',
    floors: [{ floor_id: 'ground', name: T('floor.ground'), level: 0 }, { floor_id: 'upper', name: T('floor.upper'), level: 1 }],
    areas: AREAS.map(([id, floor]) => ({ area_id: id, name: T(`area.${id}`), floor_id: floor })),
    devices: [], entities, labels: [], energy: null, calendars: {}, todo: {},
    forecast: () => ({ hourly: [], daily: [] }),
    // script 1 ran most recently (a minute ago), every next one five minutes earlier; the phase scripts ran long ago
    sim: (world, now) => {
      for (let n = 1; n <= 26; n++) {
        const s = world.states[`script.demo_${String(n).padStart(2, '0')}`];
        if (s) s.last_changed = new Date(now.getTime() - (n <= 24 ? 60e3 + (n - 1) * 300e3 : 86400e3 * n)).toISOString();
      }
    },
  };
})();
