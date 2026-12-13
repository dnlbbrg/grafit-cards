// Shared design system of the strategy editor, the setup wizard and the arrange bar (plan 2026-11-28 §2).
// One file owns the tokens, the type scale, the controls and the row anatomy; no other file defines a token, a button
// or a row style. Every control is drawn by Grafit: nothing needs ha-button, ha-sortable or ha-expansion-panel.
// Spacing in the CSS below is only 0, auto, var(--ge-s1..s6) or var(--ge-nudge) (tests/editor-ui.test.mjs checks it).

const ED_UI_CSS = `:host{--ge-s1:4px;--ge-s2:8px;--ge-s3:12px;--ge-s4:16px;--ge-s5:24px;--ge-s6:32px;--ge-nudge:-2px;
--ge-line:var(--outline-color,var(--divider-color,rgba(127,127,127,.3)));--ge-rule:var(--divider-color,rgba(127,127,127,.2));
--ge-ink:var(--primary-text-color);--ge-ink-2:var(--secondary-text-color);--ge-ink-3:var(--disabled-text-color,color-mix(in srgb,var(--secondary-text-color) 60%,transparent));
--ge-off:color-mix(in srgb,var(--secondary-text-color) 75%,transparent);
--ge-accent:var(--primary-color);--ge-fill:var(--input-fill-color,var(--secondary-background-color));--ge-hover:color-mix(in srgb,var(--primary-text-color) 6%,transparent);
--ge-radius:var(--ha-card-border-radius,12px);--ge-warn:var(--error-color,#b83e0f);
font-family:var(--grafit-font,Archivo,system-ui,sans-serif);color:var(--ge-ink)}
.vh{position:absolute;width:1px;height:1px;margin:0;padding:0;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.ib,.hd,.tb,.bf,.ch,.esw{font-family:inherit;cursor:pointer}
.ib{display:inline-flex;align-items:center;justify-content:center;flex:none;width:40px;height:40px;margin:0;padding:0;border:0;border-radius:50%;background:transparent;color:var(--ge-ink-2)}
.ib:hover,.hd:hover{background:var(--ge-hover)}.ib.on{color:var(--ge-accent)}.ib[aria-disabled=true]{color:var(--ge-ink-3);cursor:default}.ib[aria-disabled=true]:hover{background:transparent}
.ib svg,.hd svg{display:block;width:24px;height:24px;fill:currentColor}
.hd{display:inline-flex;align-items:center;justify-content:center;flex:none;width:40px;height:48px;margin:0;padding:0;border:0;border-radius:var(--ge-s2);background:transparent;color:var(--ge-ink-2);cursor:grab;touch-action:none}
.ib:focus-visible,.hd:focus-visible,.tb:focus-visible,.pn>summary:focus-visible,.esw:focus-visible,.ch:focus-visible{outline:2px solid var(--ge-accent);outline-offset:-2px}
.ib:focus-visible{border-radius:50%}
.tb{display:inline-flex;align-items:center;gap:var(--ge-s1);height:36px;margin:0;padding:0 var(--ge-s2);border:0;border-radius:18px;background:transparent;box-shadow:none;color:var(--ge-accent);font-size:14px;line-height:20px;font-weight:500;text-decoration:none}
.tb:hover{background:var(--ge-hover)}.tb.warn{color:var(--ge-warn)}.tb:disabled{color:var(--ge-ink-3);cursor:default;background:transparent}
.tb svg{display:block;width:18px;height:18px;fill:currentColor}
.bf{position:relative;display:inline-flex;align-items:center;justify-content:center;height:40px;margin:0;padding:0 var(--ge-s5);border:0;border-radius:20px;background:var(--ge-accent);color:var(--text-primary-color,#fff);font-size:14px;line-height:20px;font-weight:500}
.bf.warn{background:var(--ge-warn)}.bf:disabled{opacity:.5;cursor:default}
@media (pointer:coarse){.ib{width:48px;height:48px}.hd{width:48px}.bf::before{content:'';position:absolute;top:-2px;bottom:-2px;left:0;right:0}}
.pn{margin:0 0 var(--ge-s2);border:1px solid var(--ge-line);border-radius:var(--ge-radius);background:transparent}
.pn>summary{display:grid;grid-template-columns:minmax(0,1fr) 24px;column-gap:var(--ge-s3);align-items:center;box-sizing:border-box;min-height:64px;margin:0;padding:var(--ge-s2) var(--ge-s4);list-style:none;cursor:pointer;border-radius:inherit}
.pn>summary::-webkit-details-marker{display:none}.pn>summary::marker{content:''}.pn>summary:hover{background:var(--ge-hover)}
.pn[open]>summary{border-bottom-left-radius:0;border-bottom-right-radius:0}
.pt{display:block;min-width:0}.pt>*{display:block;margin:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.pt>.ps{overflow:visible;text-overflow:clip;white-space:normal;overflow-wrap:anywhere}
.pn1{font-size:16px;line-height:24px;font-weight:500;color:var(--ge-ink)}.ps{font-size:14px;line-height:20px;font-weight:400;color:var(--ge-ink-2)}
.pn>summary svg{display:block;width:24px;height:24px;fill:var(--ge-ink-2);transition:transform 150ms cubic-bezier(.4,0,.2,1)}.pn[open]>summary svg{transform:rotate(180deg)}
@media (prefers-reduced-motion:reduce){.pn>summary svg{transition:none}}
.pb{padding:var(--ge-s2) var(--ge-s4) var(--ge-s4);border-top:1px solid var(--ge-rule)}
.pb>*{margin:0}.pb>*+*{margin-top:var(--ge-s4)}.pb>.gh{margin-top:var(--ge-s5)}.pb>.gh+*{margin-top:var(--ge-s2)}.pb>.gh:first-child{margin-top:0}
.gh{font-size:14px;line-height:20px;font-weight:500;color:var(--ge-ink-2)}
.ls{padding:0;list-style:none}
.li{display:grid;grid-template-columns:minmax(0,1fr) auto 40px;column-gap:var(--ge-s1);align-items:center;box-sizing:border-box;min-height:56px;margin:0;padding:0}
.li.one{min-height:48px}.li.nosort{grid-template-columns:minmax(0,1fr) auto}.li+.li{box-shadow:inset 0 1px 0 var(--ge-rule)}
@media (pointer:coarse){.li:not(.nosort){grid-template-columns:minmax(0,1fr) auto 48px}}
.li .tx{min-width:0}.li .t,.li .s{display:block;margin:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.li .t{font-size:14px;line-height:20px;font-weight:400;color:var(--ge-ink)}.li .s{font-size:12px;line-height:16px;font-weight:400;color:var(--ge-ink-2)}
.li.wrap .t,.li.wrap .s{white-space:normal;overflow-wrap:break-word;text-overflow:clip}
.li.off .t,.li.off .s,.li.empty .t,.li.empty .s{color:var(--ge-off)}
.li .tr{display:flex;align-items:center;justify-content:flex-end;min-width:0}.li .hc{display:block}
.sw{display:grid;grid-template-columns:minmax(0,1fr) auto;column-gap:var(--ge-s4);align-items:start;padding:var(--ge-s2) 0}
.sl{margin:0;font-size:14px;line-height:20px;font-weight:500}.sh{margin:var(--ge-s1) 0 0;font-size:12px;line-height:16px;font-weight:400;color:var(--ge-ink-2)}
.sc{height:24px;margin-top:var(--ge-nudge)}.sc ha-form{display:block;margin:0}
.fb>.fl{display:block;margin:0 0 var(--ge-s2);font-size:14px;line-height:20px;font-weight:500}
.fb ha-form{display:block;margin:0}.fb>.fh{margin:var(--ge-s1) 0 0;font-size:12px;line-height:16px;font-weight:400;color:var(--ge-ink-2)}
.addw{container-type:inline-size}
.addr{display:grid;grid-template-columns:96px minmax(0,1fr);column-gap:var(--ge-s4);align-items:start;box-sizing:border-box;margin:0;padding:var(--ge-s3);border:1px solid var(--ge-line);border-radius:var(--ge-radius)}
.addr .qrb{box-sizing:border-box;width:96px;height:96px;margin:0;padding:var(--ge-s2);border-radius:8px;background:#fff}.addr .qrb svg{display:block;width:100%;height:100%}
.addr .ax{min-width:0}.addr .ax>*{display:block;margin:0}.addr .ax>*+*{margin-top:var(--ge-s2)}
.addr .ax>.tb{display:inline-flex;margin-top:var(--ge-s1);padding-inline-start:0}
div:not(.tr)>.tb:only-child{padding-inline-start:0}   /* a text button alone on its line starts at the text column, like the copy button of an address */
.addr .at{font-size:14px;line-height:20px;font-weight:400}
.addr .url{font:400 13px/18px ui-monospace,SFMono-Regular,Menlo,monospace;color:var(--ge-ink)}.addr .url .nb{white-space:nowrap}
@container (max-width:399px){.addr{grid-template-columns:minmax(0,1fr)}.addr .qrb{justify-self:start}.addr .ax{margin-top:var(--ge-s2)}}
.chs{display:grid;row-gap:var(--ge-s2);padding:0}
.ch{display:grid;grid-template-columns:20px minmax(0,1fr) auto;column-gap:var(--ge-s3);align-items:center;box-sizing:border-box;width:100%;min-height:64px;margin:0;padding:var(--ge-s3) var(--ge-s4);border:1px solid var(--ge-line);border-radius:var(--ge-radius);background:transparent;color:inherit;font-size:14px;line-height:20px;text-align:start}
.ch[aria-checked=true]{border-color:var(--ge-accent);box-shadow:inset 0 0 0 1px var(--ge-accent);background:color-mix(in srgb,var(--ge-accent) 6%,transparent)}
.ch .rm{box-sizing:border-box;width:20px;height:20px;border:2px solid var(--ge-ink-2);border-radius:50%}
.ch[aria-checked=true] .rm{border-color:var(--ge-accent);background:radial-gradient(circle,var(--ge-accent) 0 4px,transparent 5px)}
.ch .ct{display:block;min-width:0}.ch .ct>*{display:block;margin:0}.ch .ct-s{font-size:12px;line-height:16px;color:var(--ge-ink-2)}.ch .ch-tr{font-size:12px;line-height:16px;color:var(--ge-ink-2)}
.esw{position:relative;flex:none;width:36px;height:20px;margin:0;padding:0;border:0;border-radius:10px;background:var(--switch-unchecked-track-color,var(--ge-ink-3))}
.esw::before{content:'';position:absolute;top:-12px;bottom:-12px;left:-6px;right:-6px}
.esw::after{content:'';position:absolute;top:2px;left:2px;width:16px;height:16px;border-radius:50%;background:var(--switch-unchecked-button-color,#fff);transition:left 150ms}
.esw[aria-checked=true]{background:var(--switch-checked-track-color,var(--ge-accent))}.esw[aria-checked=true]::after{left:18px;background:var(--switch-checked-button-color,#fff)}
@media (prefers-reduced-motion:reduce){.esw::after{transition:none}}`;

const ED_ICONS = {
  eye: 'M12,9A3,3 0 0,0 9,12A3,3 0 0,0 12,15A3,3 0 0,0 15,12A3,3 0 0,0 12,9M12,17A5,5 0 0,1 7,12A5,5 0 0,1 12,7A5,5 0 0,1 17,12A5,5 0 0,1 12,17M12,4.5C7,4.5 2.73,7.61 1,12C2.73,16.39 7,19.5 12,19.5C17,19.5 21.27,16.39 23,12C21.27,7.61 17,4.5 12,4.5Z',
  arrowExpand: 'M9,11H15V8L19,12L15,16V13H9V16L5,12L9,8V11M2,5H4V19H2V5M20,5H22V19H20V5Z',
  eyeOff: 'M11.83,9L15,12.16C15,12.11 15,12.05 15,12A3,3 0 0,0 12,9C11.94,9 11.89,9 11.83,9M7.53,9.8L9.08,11.35C9.03,11.56 9,11.77 9,12A3,3 0 0,0 12,15C12.22,15 12.44,14.97 12.65,14.92L14.2,16.47C13.53,16.8 12.79,17 12,17A5,5 0 0,1 7,12C7,11.21 7.2,10.47 7.53,9.8M2,4.27L4.28,6.55L4.73,7C3.08,8.3 1.78,10 1,12C2.73,16.39 7,19.5 12,19.5C13.55,19.5 15.03,19.2 16.38,18.66L16.81,19.08L19.73,22L21,20.73L3.27,3M12,7A5,5 0 0,1 17,12C17,12.64 16.87,13.26 16.64,13.82L19.57,16.75C21.07,15.5 22.27,13.86 23,12C21.27,7.61 17,4.5 12,4.5C10.6,4.5 9.26,4.75 8,5.2L10.17,7.35C10.74,7.13 11.35,7 12,7Z',
  close: 'M19,6.41L17.59,5L12,10.59L6.41,5L5,6.41L10.59,12L5,17.59L6.41,19L12,13.41L17.59,19L19,17.59L13.41,12L19,6.41Z',
  drag: 'M21 11H3V9H21V11M21 15H3V13H21V15Z',
  chevronDown: 'M7.41,8.58L12,13.17L16.59,8.58L18,10L12,16L6,10L7.41,8.58Z',
  openInNew: 'M14,3V5H17.59L7.76,14.83L9.17,16.24L19,6.41V10H21V3M19,19H5V5H12V3H5C3.89,3 3,3.9 3,5V19A2,2 0 0,0 5,21H19A2,2 0 0,0 21,19V12H19V19Z',
  contentCopy: 'M19,21H8V7H19M19,5H8A2,2 0 0,0 6,7V21A2,2 0 0,0 8,23H19A2,2 0 0,0 21,21V7A2,2 0 0,0 19,5M16,1H4A2,2 0 0,0 2,3V17H4V3H16V1Z',
  chevronRight: 'M8.59,16.58L13.17,12L8.59,7.41L10,6L16,12L10,18L8.59,16.58Z',
  arrowLeft: 'M20,11V13H8L13.5,18.5L12.08,19.92L4.16,12L12.08,4.08L13.5,5.5L8,11H20Z',
  undo: 'M12.5,8C9.85,8 7.45,9 5.6,10.6L2,7V16H11L7.38,12.38C8.77,11.22 10.54,10.5 12.5,10.5C16.04,10.5 19.05,12.81 20.1,16L22.47,15.22C21.08,11.03 17.15,8 12.5,8Z',
};
const ED_DRAG_HELP_ID = 'ge-drag-help';

// inline mdi icon; an unknown name draws nothing
const edIcon = name => (ED_ICONS[name] ? `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="${ED_ICONS[name]}"/></svg>` : '');

// the hidden sentence every drag handle points at with aria-describedby; one per shadow root
const edDragHelp = lng => `<span class="vh" id="${ED_DRAG_HELP_ID}">${esc(t('ui.drag_help', undefined, lng))}</span>`;

// the drag handle: a button at the end of a row
function edHandle(name, lng) {
  const label = t('ui.move_n', { name }, lng), role = t('arrange.role', undefined, lng);
  return `<button type="button" class="hd" aria-label="${esc(label)}" title="${esc(label)}"${role ? ` aria-roledescription="${esc(role)}"` : ''} aria-describedby="${ED_DRAG_HELP_ID}">${edIcon('drag')}</button>`;
}

// <details class="pn" data-r="id">: title over the one-line state summary, chevron at the end. title and summary are text, body is markup
const edPanel = (id, title, summary, body, open) => `<details class="pn" data-r="${esc(id)}"${open ? ' open' : ''}><summary><span class="pt"><span class="pn1">${esc(title)}</span><span class="ps">${esc(summary)}</span></span>${edIcon('chevronDown')}</summary><div class="pb">${body}</div></details>`;

// a list row. title and sub are text, trailing is markup. handle: the name for "{name} verschieben" (true: the title), absent on hidden rows.
// nosort drops the handle column; a row that cannot move in a sortable list keeps an empty one so trailing controls line up.
function edRow({ k, title, sub, trailing, handle, off, one, nosort, wrap, empty, lng } = {}) {
  const cls = ['li', one || !sub ? 'one' : '', nosort ? 'nosort' : '', off ? 'off' : '', empty ? 'empty' : '', wrap ? 'wrap' : ''].filter(Boolean).join(' ');
  const data = k != null ? ` data-k="${esc(k)}" data-name="${esc(title)}"` : '';
  const hc = nosort ? '' : handle && !off && !empty ? edHandle(handle === true ? title : handle, lng) : '<span class="hc"></span>';
  return `<div class="${cls}"${data}><div class="tx"><span class="t">${esc(title)}</span>${sub ? `<span class="s">${esc(sub)}</span>` : ''}</div><div class="tr">${trailing || ''}</div>${hc}</div>`;
}

// a switch row: label and helper left, the ha-form boolean (markup) right, its 24px track level with the label line
const edSwitchRow = ({ label, helper, form }) => `<div class="sw"><div><div class="sl">${esc(label)}</div>${helper ? `<div class="sh">${esc(helper)}</div>` : ''}</div><div class="sc">${form}</div></div>`;

// label, field, helper. form is the ha-form markup; without ha-form the fallback sentence stands in for the field
function edFieldBlock({ label, form, helper, fallback }) {
  const has = typeof customElements !== 'undefined' && customElements && customElements.get('ha-form');
  return `<div class="fb"><span class="fl">${esc(label)}</span>${has ? form : `<p class="fh">${esc(fallback || '')}</p>`}${helper ? `<p class="fh">${esc(helper)}</p>` : ''}</div>`;
}

// ha-switch when HA defined it, else a 36x20 track of our own with HA's switch colours. mixed: some of a group are on, the switch shows off and says "mixed"
function edSwitch({ on, label, action, key, mixed }) {
  const a = `${action ? ` data-a="${esc(action)}"` : ''}${key != null ? ` data-k="${esc(key)}"` : ''} role="switch" aria-checked="${mixed ? 'mixed' : on ? 'true' : 'false'}" aria-label="${esc(label)}"`;
  const has = typeof customElements !== 'undefined' && customElements && customElements.get('ha-switch');
  return has ? `<ha-switch${a}${on ? ' checked' : ''}></ha-switch>` : `<button type="button" class="esw"${a}></button>`;
}

// radio rows, one group: full-width bordered rows. options: { value, title, sub, trailing, titleStyle }; titleStyle is a style attribute value
function edChoice({ group, label, value, options }) {
  const on = options.some(o => o.value === value) ? value : options[0] && options[0].value;
  const rows = options.map(o => `<button type="button" class="ch" role="radio" aria-checked="${o.value === on ? 'true' : 'false'}" tabindex="${o.value === on ? 0 : -1}" data-g="${esc(group)}" data-v="${esc(o.value)}"><span class="rm"></span><span class="ct"><span class="ct-t"${o.titleStyle ? ` style="${esc(o.titleStyle)}"` : ''}>${esc(o.title)}</span>${o.sub ? `<span class="ct-s">${esc(o.sub)}</span>` : ''}</span>${o.trailing ? `<span class="ch-tr">${o.trailing}</span>` : ''}</button>`);
  return `<div class="chs" role="radiogroup" aria-label="${esc(label)}" data-g="${esc(group)}">${rows.join('')}</div>`;
}

// arrow keys inside every radiogroup of root: focus moves to the neighbour and it is clicked (the owner's click handler selects). Returns the detach function.
function edChoiceKeys(root) {
  const on = e => {
    const r = e.target && e.target.closest && e.target.closest('.ch');
    if (!r || !['ArrowDown', 'ArrowRight', 'ArrowUp', 'ArrowLeft'].includes(e.key)) return;
    const all = [...r.parentNode.querySelectorAll('.ch')], to = all[(all.indexOf(r) + (e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : -1) + all.length) % all.length];
    e.preventDefault();
    all.forEach(x => { x.tabIndex = x === to ? 0 : -1; });
    to.focus(); to.click();
  };
  root.addEventListener('keydown', on);
  return () => root.removeEventListener('keydown', on);
}

// the wall address: QR on white at the left, text, URL and copy at the right. qr is the svg markup, text the sentence above the URL
function edAddress({ url, qr, copied, text, lng }) {
  // the last segment stays glued to the one before it, so the URL never ends in a lone word on a line of its own
  const parts = String(url).split(/(?<=[/?])/), last = parts.length > 2 ? parts.splice(-2).join('') : '';
  const u = (last ? [...parts, last] : parts).map(x => `<span class="nb">${esc(x)}</span>`).join('<wbr>');
  return `<div class="addw"><div class="addr"><div class="qrb">${qr || ''}</div><div class="ax">${text ? `<span class="at">${esc(text)}</span>` : ''}<span class="url">${u}</span><button type="button" class="tb" data-a="copy">${edIcon('contentCopy')}${esc(t(copied ? 'ui.copied' : 'ui.copy', undefined, lng))}</button></div></div></div>`;
}

// the secondary line of a list row, by row kind; never the title again.
//   fav:    { title, domain, outlet, area, name, haName }  "Szene · Wohnzimmer", the HA name in brackets when a name was set
//   room:   { title, n, merged: [names] }                  "12 Geräte · mit Flur"
//   view:   { title, home, summary }                       the view summary, "Startseite · immer da" for home
//   hidden: { title, area }                                the room, else "Ohne Raum"
function edRowSub(kind, a = {}, lng) {
  let s = '';
  if (kind === 'fav') {
    const d = a.domain === 'input_boolean' ? 'helper' : a.domain === 'switch' && a.outlet ? 'outlet' : a.domain;
    const k = t(`ui.kind_${d}`, undefined, lng) || d || '';
    s = [k, a.area].filter(Boolean).join(' · ');
    if (a.name && a.haName && a.name !== a.haName) {
      const bare = a.area && a.haName.startsWith(`${a.area} `) ? a.haName.slice(a.area.length + 1) : a.haName;
      s += ` (${bare})`;
    }
  } else if (kind === 'room') {
    s = plural('ui.room_devices', a.n || 0, undefined, lng);
    if (a.merged && a.merged.length) s += ` · ${t('ui.with_merged', { names: a.merged.join(', ') }, lng)}`;
  } else if (kind === 'view') s = a.home ? t('strategy.view_home_first', undefined, lng) : a.summary || '';
  else if (kind === 'hidden') s = a.area || t('ui.no_area', undefined, lng);
  return s === a.title ? '' : s;
}

// the Darstellung panel summary: only the values that differ from automatic, each with its name
function edLook(raw, lng) {
  const r = raw || {}, p = [];
  if (r.palette && r.palette !== 'auto') p.push(t('ui.look_palette_v', { v: t(`strategy.o_palette_${r.palette}`, undefined, lng) || r.palette }, lng));
  if (r.font && r.font !== 'archivo') p.push(t('ui.look_font_v', { v: t(`ui.font_short_${r.font}`, undefined, lng) || r.font }, lng));
  if (r.language && r.language !== 'auto') p.push(t('ui.look_lang_v', { v: t(`strategy.o_language_${r.language}`, undefined, lng) || r.language }, lng));
  if (r.switches && r.switches !== 'auto') p.push(t('ui.look_switch_v', { v: t(`strategy.o_switches_${r.switches}`, undefined, lng) || r.switches }, lng));
  if (r.cameras === true) p.push(t('ui.look_cam_on', undefined, lng));
  return p.length ? p.join(' · ') : t('ui.look_all_auto', undefined, lng);
}
