// Rail, dial and word row (contracts 10.2). Pure HTML builders plus the keyboard and pointer logic of the rail.
// The element answers owner.railModel(id, el) for a rail under an event (the sheet module) and routes the call itself.

// value clamped to the range and snapped to the step grid, float noise removed
function railSnap(v, m) {
  const step = m.step > 0 ? m.step : 1;
  const dec = (String(step).split('.')[1] || '').length;
  const s = m.min + Math.round((clamp(v, m.min, m.max) - m.min) / step) * step;
  return +clamp(s, m.min, m.max).toFixed(dec);
}

// the value a key press asks for, or null when the key is not a rail key or nothing would change
function railKey(e, m) {
  const range = m.max - m.min, step = m.step > 0 ? m.step : 1, k = e.key;
  let v;
  if (k === 'ArrowRight' || k === 'ArrowUp') v = m.value + step;
  else if (k === 'ArrowLeft' || k === 'ArrowDown') v = m.value - step;
  else if (k === 'PageUp') v = m.value + Math.max(step, range / 10);
  else if (k === 'PageDown') v = m.value - Math.max(step, range / 10);
  else if (k === 'Home') v = m.min;
  else if (k === 'End') v = m.max;
  else return null;
  v = railSnap(v, m);
  return v === m.value ? null : v;
}

const railPct = m => (m.max > m.min ? clamp((m.value - m.min) / (m.max - m.min), 0, 1) * 100 : 0);

// A track with fill and thumb; the caption (label left, value right) sits above it with `full` (the sheet), else the value
// sits beside the track (the inline rail of a key). The figure is plain ink, never outlined and always present.
// Optional model fields: `disabled` (dimmed, no drag, no keys, value hidden) and `ct` (colour temperature
// track: a warm to cool gradient instead of the plain track and fill).
function railHtml(m, full) {
  const p = +railPct(m).toFixed(2), off = !!m.disabled;
  const live = off ? 'tabindex="-1" aria-disabled="true"' : `tabindex="0" data-a="rail" data-p="${esc(m.id)}" data-attr="${esc(m.attr)}"`;
  return `<div class="rail-w${full ? ' full' : ''}"><span class="rail-l">${esc(m.label)}</span><span class="rail-fig">${off ? '' : esc(m.text)}</span>`
    + `<div class="rail${off ? ' off' : ''}${m.ct ? ' ct' : ''}" role="slider" ${live} data-k="rail-${esc(m.id)}-${esc(m.attr)}" `
    + `aria-label="${esc(m.label)}" aria-valuenow="${esc(m.value)}" aria-valuemin="${esc(m.min)}" aria-valuemax="${esc(m.max)}"${off || !m.text ? '' : ` aria-valuetext="${esc(m.text)}"`} style="--v:${p}%;--f:${p / 100}">`
    + `<i class="rail-fill"></i><i class="rail-thumb"></i></div></div>`;
}

// Labels come from the global t() in m.lang ('de' | 'en', optional extension of DialModel; absent means English).
function dialHtml(m) {
  const tx = k => t(k, undefined, m.lang);
  const range = m.max - m.min, N = 41, R = 46;
  const frac = v => (range > 0 ? clamp((v - m.min) / range, 0, 1) : 0);
  const pt = (f, r) => { const a = (150 + 240 * f) * Math.PI / 180; return [(50 + r * Math.cos(a)).toFixed(2), (50 + r * Math.sin(a)).toFixed(2)]; };
  let ticks = '';
  for (let i = 0; i < N; i++) {
    const f = i / (N - 1), major = i % 5 === 0, [x1, y1] = pt(f, R), [x2, y2] = pt(f, R - (major ? 6 : 3.5));
    const lit = m.value != null && f <= frac(m.value) ? ' lit' : '';
    ticks += `<line class="tick${major ? ' major' : ''}${lit}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`;
  }
  const mark = (v, cls) => {
    if (v == null) return '';
    const [x1, y1] = pt(frac(v), R + 2), [x2, y2] = pt(frac(v), R - 9);
    return `<line class="${cls}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`;
  };
  const cur = m.current != null ? `<span class="dial-cur">${esc(m.current)}${esc(m.unit || '')}</span>` : '';
  const val = m.value != null ? m.value : m.min;
  const dir = d => `data-a="rail-step" data-p="${esc(m.id)}" data-d="${d}"`;
  return `<div class="dial" data-k="dial-${esc(m.id)}">`
    + `<div class="dial-face" role="slider" tabindex="0" data-a="rail" data-p="${esc(m.id)}" data-attr="target" aria-label="${esc(tx('rail.target'))}" `
    + `aria-valuenow="${esc(val)}" aria-valuemin="${esc(m.min)}" aria-valuemax="${esc(m.max)}" aria-valuetext="${esc(m.text)}">`
    + `<svg viewBox="0 0 100 100" aria-hidden="true">${ticks}${mark(m.current, 'cur')}${mark(m.low, 'rng')}${mark(m.high, 'rng')}</svg>`
    + `<span class="dial-fig">${esc(m.text)}</span>${cur}</div>`
    + `<div class="dial-keys"><button type="button" class="key dial-key" ${dir(-1)} aria-label="${esc(tx('rail.less'))}">−</button>`
    + `<button type="button" class="key dial-key" ${dir(1)} aria-label="${esc(tx('rail.more'))}">+</button></div>`
    + (m.modes ? wordRowHtml(m.modes) : '') + `</div>`;
}

const OPTION_LIST_MAX = 6;

const wordText = v => esc(optionLabel(v)).replace(/\//g, '/<wbr>');   // a text button breaks only at a space or after a slash, never inside a word
// Machine names read as words: underscores become spaces, the first letter is a capital.
const optionLabel = v => { const s = String(v).replace(/_/g, ' ').trim(); return s.charAt(0).toUpperCase() + s.slice(1); };

// More than six options: a scrollable listbox with a check mark and aria-selected on the current one. The current one is
// the option flagged `on` or the one equal to the optional `m.current`. Same data-a, data-p and data-e as a word row.
function optionListHtml(m) {
  const e = m.id ? ` data-e="${esc(m.id)}"` : '';
  const cur = o => !!o.on || (m.current != null && String(o.value) === String(m.current));
  return `<div class="opts" role="group" aria-label="${esc(m.label)}"><span class="words-l">${esc(m.label)}</span><div class="opt-list" role="listbox" aria-label="${esc(m.label)}">`
    + m.options.map(o => `<button type="button" role="option" class="opt${cur(o) ? ' on' : ''}" data-a="${esc(m.action)}" data-p="${esc(o.value)}"${e} aria-selected="${cur(o) ? 'true' : 'false'}">`
      + `<span class="opt-t">${esc(optionLabel(o.text))}</span><span class="opt-ck" aria-hidden="true">${cur(o) ? '✓' : ''}</span></button>`).join('')
    + `</div></div>`;
}

// A command or mode group: a caption above, square key-style buttons, the current one filled. Never tabs, never pills.
// An option with a `glyph` (svg markup or glyph name) is an icon button named by its text. More than OPTION_LIST_MAX options go to the scrollable list. Optional id (entity) travels as data-e for the action.
function wordRowHtml(m) {
  if (m.options.length > OPTION_LIST_MAX) return optionListHtml(m);
  const e = m.id ? ` data-e="${esc(m.id)}"` : '';
  return `<div class="words" role="group" aria-label="${esc(m.label)}">${m.hideLabel ? '' : `<span class="words-l">${esc(m.label)}</span>`}<div class="word-g">`
    + m.options.map(o => `<button type="button" class="word${o.on ? ' on' : ''}${o.glyph ? (o.showText ? ' wi' : ' ic') : ''}"${o.disabled ? ' disabled' : ''} data-a="${esc(m.action)}" data-p="${esc(o.value)}"${e}${m.actions ? '' : ` aria-pressed="${o.on ? 'true' : 'false'}"`}`
      + `${o.glyph && o.showText ? `>${keyGlyph(o.glyph)}<span>${esc(optionLabel(o.text))}</span>` : o.glyph ? ` aria-label="${esc(optionLabel(o.text))}" title="${esc(optionLabel(o.text))}">${keyGlyph(o.glyph)}` : `>${wordText(o.text)}`}</button>`).join('')
    + `</div></div>`;
}

// the text of a dragged value: the number inside the model text is replaced, same decimal sign; words stay a plain figure
function railDragText(m, v) {
  const re = /-?\d+(?:([.,])\d+)?/, src = m.text || '', hit = re.exec(src);
  if (!hit) return String(v);
  return src.replace(re, hit[1] === ',' ? String(v).replace('.', ',') : String(v));
}

// pointer drag: DOM only while dragging, one service call on release (v1 sliderDown pattern)
function railDown(owner, e, el) {
  if (e.button > 0 || owner._arr) return;   // an arranged card is inert
  const m = owner.railModel(el.dataset.p, el);
  if (!m || m.disabled) return;
  const rect = el.getBoundingClientRect();
  if (!(rect.width > 0)) return;
  const wrap = el.closest && el.closest('.rail-w');   // the figure of a rail sits beside its track
  const fig = el.querySelector('.rail-fig, .dial-fig') || (wrap && wrap.querySelector('.rail-fig'));
  const ticks = el.querySelectorAll ? [...el.querySelectorAll('.tick')] : [];   // dial only
  const set = x => {
    const v = railSnap(m.min + clamp((x - rect.left) / rect.width, 0, 1) * (m.max - m.min), m), txt = railDragText(m, v);
    const pc = m.max > m.min ? (v - m.min) / (m.max - m.min) * 100 : 0;
    el.style.setProperty('--v', `${pc.toFixed(2)}%`);
    el.style.setProperty('--f', (pc / 100).toFixed(4));
    el.setAttribute('aria-valuenow', v);
    el.setAttribute('aria-valuetext', txt);
    if (fig) fig.textContent = txt;
    const f = m.max > m.min ? (v - m.min) / (m.max - m.min) : 0;
    ticks.forEach((t, i) => t.classList.toggle('lit', i / (ticks.length - 1) <= f));
    return v;
  };
  owner._drag = true;
  el.classList.add('drag');
  let v = set(e.clientX);
  try { el.setPointerCapture(e.pointerId); } catch (err) { /* older WebView */ }
  const move = ev => { v = set(ev.clientX); };
  const detach = () => {
    el.removeEventListener('pointermove', move);
    el.removeEventListener('pointerup', up);
    el.removeEventListener('pointercancel', cancel);
    owner._dragAbort = null;
    owner._drag = false;
    el.classList.remove('drag');
  };
  owner._dragAbort = detach;   // a demo switch ends the drag without the release call
  const up = () => {
    detach();
    if (v !== m.value) owner.call(m.call.domain, m.call.service, { entity_id: m.id, [m.call.field]: v });
    else owner.invalidate();
  };
  // the browser took the gesture (vertical scroll): nothing is sent, the render restores the old value
  const cancel = () => { detach(); owner.invalidate(); };
  el.addEventListener('pointermove', move);
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', cancel);
}

// minus and plus keys of the dial: one step from the model, one call
if (typeof GrafitElement !== 'undefined') {
  GrafitElement.prototype.actions['rail-step'] = function (p, el) {
    const m = this.railModel(p, el);
    if (!m || m.disabled) return;
    const v = railSnap(m.value + (+el.dataset.d || 0) * (m.step > 0 ? m.step : 1), m);
    if (v !== m.value) this.call(m.call.domain, m.call.service, { entity_id: m.id, [m.call.field]: v });
  };
}
