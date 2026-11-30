// ---------- the shared card editor: <grafit-form-editor> and the pure data functions behind it (setup brief 4.0) ----------
// getConfigElement of the five cards (92-editor.js) returns it with `cardType` set. The form sees only editorDisplayData; every
// change goes through editorWriteData, which writes the difference from the defaults (P7) and keeps keys the form does not know.

// fields that take one value in YAML and a list in the form
const ED_MULTI = ['cover', 'media_player', 'temperature_outside', 'show', 'players'];
const ED_TIMES = ['phase_times.morning', 'phase_times.day', 'phase_times.evening', 'phase_times.night', 'wake_time'];
const ED_STRATEGY_YAML = 'strategy: {type: custom:grafit}';

const edClone = v => JSON.parse(JSON.stringify(v == null ? {} : v));
const edPlain = v => v != null && typeof v === 'object' && !Array.isArray(v);
const edGet = (o, path) => path.split('.').reduce((a, k) => (edPlain(a) ? a[k] : undefined), o);
const edHasV1 = c => V1_ENTITY_KEYS.some(k => c[k] != null);
// "6:30" and "06:30:00" read "06:30"
const edHm = v => String(v).replace(/^(\d{1,2}):(\d{2})(?::00)?$/, (m, h, mi) => `${h.padStart(2, '0')}:${mi}`);
// the defaults over which the config is shown; objects merge key by key, everything else the config wins
const edMerge = (def, cfg) => {
  const out = { ...cfg };
  for (const [k, d] of Object.entries(def)) out[k] = edPlain(d) && edPlain(cfg[k]) ? edMerge(d, cfg[k]) : cfg[k] == null ? d : cfg[k];
  return out;
};

// the dotted config paths a schema edits (only a named expandable nests)
const editorPaths = (schema, prefix = []) => schema.flatMap(f => (f.type === 'constant' ? [] : f.schema ? editorPaths(f.schema, f.name ? [...prefix, f.name] : prefix) : [[...prefix, f.name].join('.')]));

// `value` at a dotted path; undefined deletes the key and the parents that became empty
function edPut(root, path, value) {
  const keys = path.split('.'), chain = [root];
  for (let i = 0; i < keys.length - 1; i++) {
    let c = chain[i][keys[i]];
    if (!edPlain(c)) { if (value === undefined) return; c = chain[i][keys[i]] = {}; }
    chain.push(c);
  }
  const last = keys[keys.length - 1], leaf = chain[chain.length - 1];
  if (value === undefined) delete leaf[last]; else leaf[last] = value;
  for (let i = chain.length - 1; i > 0; i--) if (!Object.keys(chain[i]).length) delete chain[i - 1][keys[i - 1]];
}

// the value the card uses when the key is missing, in the shape of the form data (strings for every select)
function editorDefaults(cardType, config) {
  const look = { palette: DEFAULTS.palette, font: DEFAULTS.font };
  const volume = { volume_start: 'keep', volume_step: String(DEFAULTS.volume_step) };
  if (cardType === 'grafit-room') return { sentence: true, climate: true, ...look };
  if (cardType === 'grafit-glance') return { topic: 'now', ...look };
  if (cardType === 'grafit-media') return { ...look, ...volume };
  if (cardType !== 'grafit-card') return { ...look };
  return { auto: edHasV1(config || {}) ? 'manual' : 'auto', view: DEFAULTS.view, display: DEFAULTS.display, ...look, language: DEFAULTS.language, motion: DEFAULTS.motion,
    demo: false, ...volume, phase_times: { ...DEFAULTS.phase_times }, energy: { invert_grid: false, invert_battery: false } };
}

// the config as the form shows it: defaults filled in, `auto` as 'auto' or 'manual', strings for selects, lists for list fields
function editorDisplayData(cardType, config) {
  const cfg = edClone(config), out = edMerge(editorDefaults(cardType, cfg), cfg);
  if (cardType === 'grafit-card') {
    const a = cfg.auto === 'false' ? false : cfg.auto === 'true' ? true : cfg.auto;
    out.auto = a === false ? 'manual' : a === true ? 'auto' : edHasV1(cfg) ? 'manual' : 'auto';
    out.demo = !!cfg.demo;   // a household id ('flat') reads as on
  }
  for (const k of ['volume_start', 'volume_step']) if (typeof cfg[k] === 'number') out[k] = String(cfg[k]);
  if (cardType === 'grafit-key') {
    out.name_parts = edNameParts(cfg.name).filter(p => p !== 'device');
    out.name = typeof cfg.name === 'string' ? cfg.name : '';
  }
  for (const k of ED_MULTI) if (typeof out[k] === 'string') out[k] = out[k] === 'auto' ? [] : [out[k]];
  // an empty list is automatic: the card shows every part, so every part is ticked
  if (cardType === 'grafit-card' && !(Array.isArray(out.parts) && out.parts.length)) out.parts = [...CFG_PARTS];
  return out;
}

// the config after the form changed to `value`: a default or empty value deletes the key, keys the form does not edit stay
function editorWriteData(cardType, value, config) {
  const next = edClone(config), val = value || {}, def = editorDefaults(cardType, next), key = cardType === 'grafit-key';
  for (const path of editorPaths(formSchema(cardType, undefined, next))) {
    if (path === 'auto' || (key && (path === 'name' || path === 'name_parts'))) continue;
    let v = edGet(val, path);
    if (path === 'demo' && v === true && typeof next.demo === 'string') v = next.demo;
    if (path === 'parts' && Array.isArray(v) && CFG_PARTS.every(p => v.includes(p))) v = undefined;   // all ticked is automatic
    if (path.startsWith('volume_')) v = v == null || v === 'keep' ? undefined : Number(v);
    if (typeof v === 'string' && ED_TIMES.includes(path)) v = edHm(v);
    // a lone value that was a text in the config stays a text
    if (ED_MULTI.includes(path) && Array.isArray(v) && v.length === 1 && typeof next[path] === 'string') v = v[0];
    const d = edGet(def, path), same = d !== undefined && JSON.stringify(v) === JSON.stringify(typeof v === 'number' ? Number(d) : d);
    const empty = v == null || v === '' || (Array.isArray(v) && !v.length) || (edPlain(v) && !Object.keys(v).length);
    // the glance topic is required: never deleted, a default only overwrites a stored one
    if (path === 'topic' && !empty && same && next.topic == null) continue;
    edPut(next, path, empty || (same && path !== 'topic') ? undefined : v);
  }
  if (key) {
    // one name field: a text typed now wins; else the chosen parts. A stored composed name keeps its texts between the parts that
    // stay (a separator left at either end goes), a new part is appended
    const text = typeof val.name === 'string' ? val.name : '', was = typeof next.name === 'string' ? next.name : '';
    const parts = Array.isArray(val.name_parts) ? val.name_parts : [], now = edNameParts(next.name).filter(p => p !== 'device'), t = p => (p && p.type) || p;
    if (text && text !== was) next.name = text;
    else if (text && !parts.length) { /* the stored text stays */ }
    else if (!parts.length) delete next.name;
    else if (JSON.stringify(parts) !== JSON.stringify(now)) {
      const kept = (Array.isArray(next.name) ? next.name : []).filter(p => !(t(p) in ED_NAME_PARTS) || t(p) === 'device' || parts.includes(t(p)));
      while (kept.length && !(t(kept[0]) in ED_NAME_PARTS)) kept.shift();
      while (kept.length && !(t(kept[kept.length - 1]) in ED_NAME_PARTS)) kept.pop();
      if (!kept.some(p => t(p) === 'device')) kept.unshift({ type: 'device' });
      next.name = [...kept, ...parts.filter(p => !now.includes(p)).map(type => ({ type }))];
    }
  }
  if (cardType === 'grafit-card' && val.auto != null) {
    // written only when it differs from what a missing key means
    const want = val.auto !== 'manual';
    if (want === !edHasV1(next)) delete next.auto; else next.auto = want;
  }
  return next;
}

// built on the shared design system (82a-editor-ui.js): hint rows are `.li.one.nosort` with a `.tb`, the blocks (hints, status
// line, form, note, sheet) are spaced by the block rule of the panel body (`> * + *` is one --ge-s4 step)
const FORM_ED_CSS = `${ED_UI_CSS}
:host{display:block}
/* HA sizes its edit dialog to the editor's own width (editor and preview columns share it): a form with short helper lines was 409 px and left a strip of the 1024 px dialog empty, the room card editor is 490 px, the key preview column only 487 px. Only where the dialog shows both columns. A width with max-width 100% (not a min-width) asks the dialog for 510 px but never outgrows its column: a min-width ran 20 px under the preview pane and cut the switches. */
@media (min-width:1000px){:host{width:510px;max-width:100%}}
[hidden],[data-r]:empty{display:none}
.fe{margin:0;padding:0}.fe>*{margin:0}.fe>*+*{margin-top:var(--ge-s4)}
.dim{font-size:14px;line-height:20px;font-weight:400;color:var(--ge-ink-2)}
.note{padding:var(--ge-s3);border-radius:var(--ge-radius);background:var(--secondary-background-color);color:var(--ge-ink-2);font-size:14px;line-height:20px}
.note p{margin:0}.note p+.tb{margin-top:var(--ge-s2)}
.sheet{padding:var(--ge-s3);border:1px solid var(--ge-line);border-radius:var(--ge-radius);font-size:14px;line-height:20px}
.sheet p{margin:0}.sheet pre{margin:var(--ge-s2) 0;padding:var(--ge-s2);overflow:auto;border-radius:8px;background:var(--secondary-background-color)}`;

class GrafitFormEditor extends GBase {
  constructor() {
    super();
    this.cardType = 'grafit-card';
    this._config = {};
    this._hass = null;
    this._sheet = false;       // the sheet of "back to Grafit automatic"
    this._last = {};
    this._observed = new WeakSet();   // ha-form shadow roots already watched for late content
    this._root = typeof this.attachShadow === 'function' ? this.attachShadow({ mode: 'open' }) : null;
    if (this._root) {
      this._root.innerHTML = `<style>${FORM_ED_CSS}</style><div class="fe"><div class="ls" data-r="hints"></div><p class="dim" data-r="status"></p><ha-form></ha-form><div class="note" data-r="labels" hidden></div><div data-r="sheet"></div></div>`;
      this._form = this._root.querySelector('ha-form');
      this._root.addEventListener('click', e => this._click(e));
      this._form.addEventListener('value-changed', e => { e.stopPropagation();
        const v = e.detail && e.detail.value;
        this._commit(editorWriteData(this.cardType, v, this._config));
        this.render();
      });
    }
  }

  // throws for a config the form cannot edit (HA shows the YAML editor)
  setConfig(config) {
    const form = editorForm(this.cardType, this._hass, config);
    if (form.assertConfig) form.assertConfig(config || {});
    this._config = edClone(config);
    this.render();
  }
  set hass(h) {
    const old = this._hass;
    this._hass = h;
    const same = old && h && old.entities === h.entities && old.areas === h.areas && old.devices === h.devices && old.language === h.language && old.locale === h.locale;
    if (same && this._form) this._form.hass = h; else this.render();
  }
  get hass() { return this._hass; }
  connectedCallback() { this.render(); }

  // the user changed the config: stored and announced to HA when it differs
  _commit(next) {
    if (JSON.stringify(next) === JSON.stringify(this._config)) return;
    this._config = next;
    this.dispatchEvent(new CustomEvent('config-changed', { detail: { config: next }, bubbles: true, composed: true }));
    this.render();
  }
  _region(name, html) {
    if (this._last[name] === html) return;
    this._last[name] = html;
    this._root.querySelector(`[data-r="${name}"]`).innerHTML = html;
  }
  render() {
    if (!this._root) return;
    const hass = this._hass, cfg = this._config, type = this.cardType, lng = editorLang(hass), E = (k, v) => t(`editor.${k}`, v, lng);
    const form = editorForm(type, hass, cfg), data = editorDisplayData(type, cfg);
    this._region('hints', editorHints(cfg, hass).map(h => edRow({ title: h.text, one: true, nosort: true, wrap: true, trailing: `<button type="button" class="tb" data-a="${h.id}">${esc(h.action)}</button>` })).join(''));
    const auto = type === 'grafit-card' && data.auto === 'auto' && hass ? editorAuto(hass) : null;
    this._region('status', auto ? esc(E('auto_status', { devices: plural('editor.auto_devices', auto.keys, undefined, lng), rooms: plural('editor.auto_rooms', auto.rooms, undefined, lng) })) : '');
    this._root.querySelector('[data-r="status"]').hidden = !auto;
    const note = editorLabelsNote(type, cfg, hass);
    this._region('labels', note ? `<p>${esc(note.text)}</p><button type="button" class="tb" data-a="labels">${esc(note.action)}</button>` : '');
    this._root.querySelector('[data-r="labels"]').hidden = !note;
    this._region('sheet', this._sheet ? `<div class="sheet"><p>${esc(E('origin_sheet'))}</p><pre>${esc(ED_STRATEGY_YAML)}</pre>
      <button type="button" class="tb" data-a="copy">${esc(E('act_copy'))}</button> <button type="button" class="tb" data-a="close">${esc(E('act_close'))}</button></div>` : '');
    const f = this._form;
    f.hass = hass; f.schema = form.schema; f.data = data; f.computeLabel = form.computeLabel; f.computeHelper = form.computeHelper;
    this._styleHelperLines();
  }
  // Grafit's helper lines are ha-form constants (a bold .label span in their own shadow root); the walk styles them, also in nested
  // ha-form-* elements. The class is doubled because HA adopts its own sheet later; *_label constants are field labels
  // shortcut: reaches into open shadow roots (HA 2026.11), a missing root leaves the bold line, upgrade when HA draws list helpers
  _styleHelperLines() {
    const f = this._form, done = f && f.updateComplete;
    if (!done || typeof done.then !== 'function') return;
    const win = f.ownerDocument.defaultView, again = () => this._styleHelperLines();
    const deep = async root => {
      for (const c of root.querySelectorAll('*')) {
        // HA 2026.11's object selector (scenes, calendars) draws an empty 16 px list box above its add button: gone while the list is empty
        if (c.localName === 'ha-selector-object') {
          // lazy-loaded: wait for the definition and its first render, so the shadow root exists
          if (!c.shadowRoot && win && win.customElements && !win.customElements.get(c.localName)) await win.customElements.whenDefined(c.localName);
          if (c.updateComplete) await c.updateComplete;
          if (!c.shadowRoot) continue;
          let st = c.shadowRoot.querySelector('style[data-grafit]');
          if (!st) { st = c.ownerDocument.createElement('style'); st.dataset.grafit = ''; c.shadowRoot.appendChild(st); }
          const want = Array.isArray(c.value) && c.value.length ? '' : 'ha-sortable{display:none}';
          if (st.textContent !== want) st.textContent = want;   // unchanged text writes nothing, so the observer below cannot loop
          // the first added item re-renders the selector's root: look again
          if (!this._observed.has(c.shadowRoot)) { this._observed.add(c.shadowRoot); new MutationObserver(again).observe(c.shadowRoot, { childList: true, subtree: true }); }
          continue;
        }
        if (c.localName === 'ha-selector') {
          if (c.updateComplete) await c.updateComplete;
          const r = c.shadowRoot;
          if (!r) continue;
          // the selector element itself arrives later (HA lazy-loads it): its root is watched like a form's
          if (!this._observed.has(r)) { this._observed.add(r); new MutationObserver(again).observe(r, { childList: true, subtree: true }); }
          await deep(r);
          continue;
        }
        if (!c.localName.startsWith('ha-form')) continue;
        // HA lazy-loads form parts: wait for the definition, so the shadow root exists
        if (!c.shadowRoot && win && win.customElements && !win.customElements.get(c.localName)) await win.customElements.whenDefined(c.localName);
        const r = c.shadowRoot;
        if (!r) continue;
        if (c.localName !== 'ha-form-constant') {
          if (c.updateComplete) await c.updateComplete;
          // late content (an opened expandable) is styled by one observer per root
          if (!this._observed.has(r)) { this._observed.add(r); new MutationObserver(again).observe(r, { childList: true, subtree: true }); }
          await deep(r);
          continue;
        }
        if (r.querySelector('style[data-grafit]')) continue;
        const s = c.ownerDocument.createElement('style');
        s.dataset.grafit = '';
        s.textContent = c.schema && /_label$/.test(c.schema.name || '')
          ? '.label.label{display:block;font-weight:500;font-size:var(--ha-font-size-m,14px);line-height:1.4;color:var(--primary-text-color);padding:0;margin:0 0 calc(-1 * var(--ha-space-6,24px) + 8px)}'
          : ':host{margin-top:calc(-1 * var(--ha-space-6,24px))}.label.label{display:block;font-weight:400;font-size:var(--ha-font-size-s,12px);line-height:1.4;color:var(--secondary-text-color);padding:0}';
        r.appendChild(s);
      }
    };
    done.then(() => f.shadowRoot && deep(f.shadowRoot)).catch(() => {});
  }

  _click(e) {
    const b = e.target && e.target.closest && e.target.closest('[data-a]');
    if (!b) return;
    const a = b.dataset.a, cfg = this._config;
    if (a === 'aspect') { const next = edClone(cfg); delete next.aspect; this._commit(next); }
    else if (a === 'auto') this._commit(editorAutoSetup(cfg, this._hass));
    else if (a === 'labels') this._createLabels();
    else if (a === 'origin' || a === 'close') { this._sheet = a === 'origin'; this.render(); }
    else if (a === 'copy' && typeof navigator !== 'undefined' && navigator.clipboard) navigator.clipboard.writeText(ED_STRATEGY_YAML).catch(() => {});
  }
  async _createLabels() {
    for (const id of editorMissingLabels()) await createGrafitLabel(this._hass, id);
    this.render();
  }
}
