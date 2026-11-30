// ---------- grafit-key: one entity as one key (contracts section 10.1, spec sections 5 and 6.6) ----------
// Rows come from the grid options of the config (`grid_options.rows`, what HA writes when the card is resized):
// 1 = compact line, 2 = key, 3 and more = key with its inline control. Without grid options the card is a tile (2 rows).
// Needs at call time: GrafitElement, normalizeKey, keyModel, keyHtml, runAction, BASE_REGION.
// A key card is one key, so it is a normal tile (2 rows: glyph and LED, name, state), never the full-width line form.
// The compact line (1 row) and the inline control (3 rows and more) come only from the rows the user sets in grid_options.
const KEY_TILE_ROWS = 2;
const KEY_PREVIEW_W = 220;   // px, a key tile in the picker and the editor preview (the sections grid gives a 6 column key about this)
// ancestors in the composed tree (through slots and shadow roots) that show a card for choosing, not for living in
const KEY_PICKER_HOSTS = ['hui-card-picker', 'hui-card-preview', 'hui-dialog-edit-card'];
function keyInPicker(el, hosts = KEY_PICKER_HOSTS) {
  for (let n = el, i = 0; n && i < 64; i++, n = n.assignedSlot || n.parentNode || n.host) if (n.localName && hosts.includes(n.localName)) return true;
  return false;
}
// HA centres a card in its picker column, which is as tall as the tallest card of the row: a key (a single tile) or the music card would float far
// below its title. The key and the hui-card-preview around it (the flex item of the column) start at the top.
// shortcut: reaches into HA's own wrapper by its tag, upgrade when HA gives the preview a slot or a part to style
function pickerTop(el) {
  const chain = [];
  for (let n = el, i = 0; n && i < 64; i++, n = n.assignedSlot || n.parentNode || n.host) {
    chain.push(n);
    if (n.localName === 'hui-card-preview') break;
    if (n.localName === 'hui-card-picker') { chain.length = 1; break; }   // no wrapper found: only the key itself
  }
  // align-self covers a row preview, the auto end margin a column preview that centres on its main axis (it wins over justify-content)
  for (const n of chain) if (n.style) { n.style.alignSelf = 'flex-start'; n.style.marginBlockEnd = 'auto'; }
}
function keyPickerTop(el) {
  pickerTop(el);
  // a wrapper that shrinks to its content would give the key 0 px (icon only): the key has a tile width of its own, centred
  el.style.width = `${KEY_PREVIEW_W}px`; el.style.maxWidth = '100%'; el.style.marginInline = 'auto';
}
// the entity of the picker preview: a lit light in a room, else an available light, switch, fan or input_boolean, else the sun
function keyStubEntity(hass) {
  const states = (hass && hass.states) || {}, ents = (hass && hass.entities) || {}, devs = (hass && hass.devices) || {};
  const ids = Object.keys(states);
  const live = id => !!states[id] && states[id].state !== 'unavailable' && states[id].state !== 'unknown';
  const inArea = id => { const e = ents[id]; return !!e && !!(e.area_id || (e.device_id && devs[e.device_id] && devs[e.device_id].area_id)); };
  const lights = ids.filter(id => id.startsWith('light.'));
  return lights.find(id => states[id].state === 'on' && inArea(id)) || lights.find(live) ||
    ids.find(id => /^(switch|fan|input_boolean)\./.test(id) && live(id)) || 'sun.sun';
}
class GrafitKey extends GrafitElement {
  static normalize(raw) {
    const c = normalizeKey(raw), g = raw && raw.grid_options, n = Number(g && g.rows);
    // include: a key may name an entity the household plan would not show on its own
    // without set rows: a narrow key is a full key (glyph, name, state) in the taller cell it reports, a wide one a compact line;
    // the inline control stays for rows the user sets
    return { ...c, include: { ids: [c.entity.id] }, rows: Number.isInteger(n) && n >= 1 ? n : KEY_TILE_ROWS };
  }
  static get GRID() { return { columns: 6, min_columns: 3, max_columns: 12, rows: 1, min_rows: 1, max_rows: 4 }; }   // HA's tile width; 2 of 12 left a 60 px cap
  // HA gives a card a fixed height from numeric rows (rows * 56 + (rows - 1) * 8) and ignores 'auto'. The key reports the rows its
  // form needs: 2 (120 px), a tile at any width. Rows the user set stay as they are.
  getGridOptions() {
    const g = super.getGridOptions();
    return this.hostFixed() ? g : { ...g, rows: KEY_TILE_ROWS };
  }
  hostFixed() { return Number(this._gridOptions && this._gridOptions.rows) > 0; }
  // the key fills the cell its host gives it, the rows it reports itself as much as rows the user set; natural height stays
  // only in the card picker and the editor preview
  hostFills() { return !this.preview && !keyInPicker(this); }
  setConfig(raw) {
    this._gridOptions = raw && raw.grid_options;
    super.setConfig(raw);
  }
  render() {
    this.toggleAttribute('data-fixed', this.hostFixed());
    this.toggleAttribute('data-fill', this.hostFills());
    if (keyInPicker(this)) keyPickerTop(this);
    this.toggleAttribute('data-line', Number(this._gridOptions && this._gridOptions.rows) === 1);   // one row set by the user: the line form stays
    super.render();
  }
  static cardSize(plan, cfg) { return Math.max(1, (cfg && cfg.rows) || 1); }
  static getStubConfig(hass) { return { type: 'custom:grafit-key', entity: keyStubEntity(hass) }; }
  // the card picker offers a key for every entity
  static getEntitySuggestion(hass, entityId) {
    return typeof entityId === 'string' && /^[a-z0-9_]+\.[a-z0-9_]+$/.test(entityId) ? { type: 'custom:grafit-key', entity: entityId } : null;
  }
  watch(ctx) { return [ctx.cfg.entity.id]; }
  shell() { return BASE_REGION('key'); }
  regions(ctx) { return { key: keyHtml(this.keyOf(ctx)) }; }
  // the key of this card: its own item (name, icon, tap, hold, confirm, rows), never the plan's entry
  keyOf(ctx = this.ctx) { return keyModel(ctx.kctx, ctx.cfg.entity.id, { ...ctx.cfg.entity, rows: ctx.cfg.rows }); }
}
// the base actions read the plan's entry of the entity; this card's config wins
GrafitKey.prototype.actions = Object.assign(Object.create(GrafitElement.prototype.actions), {
  key(id) {
    const m = this.keyOf();
    if (m.confirm && m.tap && m.tap.type !== 'none') {
      if (this.armed(id) !== m.confirm) { this.arm(id, m.confirm); return; }
      this._armed = null;
    }
    runAction(this, m.tap, id);
  },
  'key-hold'(id) { runAction(this, this.keyOf().hold, id); },
});
