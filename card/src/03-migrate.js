// ---------- v1 config migration: pure, never throws, returns a new object ----------
// normalizeConfig runs this first and validates afterwards. The v1 keys stay in place so v1 views keep reading them;
// the wrapped lists (covers, players, doors) sit beside them.
const V1_ENTITY_KEYS = ['weather', 'temperature_outside', 'temperature_inside', 'door', 'calendars', 'holiday_calendar',
  'scenes', 'lights', 'cover', 'media_player', 'favorites', 'night', 'warnings', 'energy', 'alarm', 'wake_time',
  'phase_entity', 'night_entity'];
const MIGRATE_DISPLAY = { fullscreen: 'wall', inline: 'card' };

function migrate(raw) {
  const src = raw != null && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const cfg = { ...src };
  const notes = [];
  if (typeof cfg.display === 'string' && Object.prototype.hasOwnProperty.call(MIGRATE_DISPLAY, cfg.display)) {
    cfg.display = MIGRATE_DISPLAY[cfg.display];
    notes.push('display_alias');
  }
  if ('aspect' in cfg) { delete cfg.aspect; notes.push('aspect'); }
  const wrap = (single, list, make) => {
    if (cfg[list] != null || cfg[single] == null) return;
    cfg[list] = Array.isArray(cfg[single]) ? cfg[single] : [make(cfg[single])];
  };
  wrap('cover', 'covers', v => v);
  wrap('media_player', 'players', v => v);
  // door_name names the one v1 door; a door that is already an object keeps its own name
  wrap('door', 'doors', v => (typeof v === 'string' && cfg.door_name != null ? { entity: v, name: cfg.door_name } : v));
  if (cfg.auto == null) cfg.auto = !V1_ENTITY_KEYS.some(k => cfg[k] != null);
  return { cfg, notes };
}
