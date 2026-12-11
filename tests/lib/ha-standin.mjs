// Stand-in for the Home Assistant elements the editor, the wizard and their tests lean on. It models what HA draws,
// so geometry and text assertions measure the visible box and not an invented one. Defined only when undefined.
// Sources (home-assistant/frontend, read 2026-11-28, plan 2026-11-28 §0):
//   V1 ha-entity-picker shows `placeholder ?? 'Entität auswählen'` whether or not a label exists (20261125.1)
//   V2 ha-form passes `placeholder = item.required ? undefined : item.default` to every selector (20261125.1)
//   V4 ha-select shows its clear icon unless required: `clearable && !required && !disabled && value` (20250702.0)
//   the 56px field box, the 8px top margin of the multiple area picker and the 24px boolean track measured on the real
//   house; the 24px bottom margin of the number selector is the gap between the selector and the sheet end.
export const HA_STANDIN = `(() => {
if (!customElements.get('ha-form')) customElements.define('ha-form', class extends HTMLElement {
  constructor() { super(); this.attachShadow({ mode: 'open' }); this.updateComplete = Promise.resolve(); this._data = {}; }
  set schema(s) { this._s = s; this._draw(); } get schema() { return this._s; }
  set data(v) { this._data = v || {}; this._draw(); } get data() { return this._data; }
  set computeLabel(f) { this.__label = f; } get computeLabel() { return this.__label; }
  set computeHelper(f) { this.__helper = f; } get computeHelper() { return this.__helper; }
  set hass(v) {}
  _draw() {
    const s = this._s || []; if (!s.length) return;
    // HA draws values as text: a name or id never becomes markup here either
    const t = x => String(x).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const one = s[0], sel = one.selector || {}, raw = this._data[one.name], v = raw == null ? raw : t(raw);
    const place = one.required ? undefined : (one.default == null ? one.default : t(one.default));
    const multi = sel.area && sel.area.multiple, num = !!sel.number;
    const box = (inner) => '<div class="box" style="height:56px;box-sizing:border-box;display:flex;align-items:center;justify-content:space-between;padding:0 16px">' + inner + '</div>';
    let body;
    if (sel.boolean) body = '<div style="height:56px"><span class="track" style="display:block;width:40px;height:24px"></span></div>';
    else if (sel.select) body = box('<span class="val">' + (v ?? '') + '</span>' + (!one.required && v ? '<span data-clear style="display:inline-block;width:24px;height:24px">x</span>' : ''));
    else if (sel.entity) body = box('<span class="val">' + (v || (place ?? 'Entität auswählen')) + '</span>');
    else body = box('<span class="val">' + (v ?? '') + '</span>');
    this.shadowRoot.innerHTML = '<style>:host{display:block;margin-bottom:' + (num ? 24 : 0) + 'px}</style><div style="margin-top:' + (multi ? 8 : 0) + 'px">' + body + '</div>';
  }
});
if (!customElements.get('ha-switch')) customElements.define('ha-switch', class extends HTMLElement {
  constructor() { super(); this.attachShadow({ mode: 'open' }).innerHTML = '<style>:host{display:inline-block;width:36px;height:20px}.t{width:36px;height:20px;border-radius:10px;background:#888}</style><div class="t"></div>'; }
});
})();`;
