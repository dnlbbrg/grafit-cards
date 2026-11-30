// ---------- Sheet: bottom sheet below 600 px, centred dialog from there (contracts section 10.3) ----------
// One open sheet per page. It renders into the owner's `ov` layer and owns one history entry, the way HA's own
// dialogs do: opening pushes it, a popstate closes the sheet without popping again, closing by tap pops it.
// Needs at call time: morph, esc, railHtml, dialHtml, wordRowHtml, keyHtml (and, for the head tile, classify, glyphFor, keyGlyph).
const SHEET_STATE = 'grafitSheet';   // the key of the history state this sheet pushes
const SHEET_SWIPE = 80;              // px a swipe must travel to close
const SHEET_FOCUSABLE = 'button:not([disabled]),a[href],input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';
const SHEET_NOW = { owner: null, model: null, opener: null, el: null, entry: false };

// A value with its unit: the shared key state helper joins number and unit with a no-break space (absent in a bare load)
const sheetValue = v => (typeof keyStateHtml === 'function' ? keyStateHtml(v) : esc(v));

// The title keeps a trailing number or short token with the word before it (the key name glue, absent in a bare load)
const sheetTitle = v => (typeof keyNameHtml === 'function' ? keyNameHtml(v) : esc(v));

// Label first (caption ink), value second (strong ink); r.fig is the value, r.text the label.
// An optional r.glyph (svg markup) leads the row.
const sheetRow = r => `<div class="sh-row${r.wrap ? ' sh-w' : ''}${r.mark ? ' has-mark' : ''}${r.glyph ? ' has-glyph' : ''}">${r.glyph ? `<span class="sh-rg" aria-hidden="true">${r.glyph}</span>` : ''}<span class="sh-text">${esc(r.text)}</span><span class="sh-fig">${r.dot ? '<i class="sh-dot" aria-hidden="true"></i>' : ''}${sheetValue(r.fig)}</span>${r.mark ? `<span class="sh-mark">${esc(r.mark)}</span>` : ''}</div>`;

// the icon of a key model as markup: the same the key draws
const sheetKeyIcon = km => keyIcon(km);

// the glyph of the head tile: the model's own, else the one the key of this entity shows (its configured icon included),
// so the sheet looks like the object that was pressed
// shortcut: the key is rebuilt from the owner's plan, two keys of one entity with different icons share the plan's, upgrade by passing the pressed key's model to Sheet.open
function sheetGlyph(owner, m) {
  if (m.glyph) return m.glyph;
  try {
    const k = owner.ctx && owner.ctx.kctx;
    if (!k || typeof keyModel !== 'function' || typeof keyGlyph !== 'function' || !k.hass.states[m.id]) return '';
    const ent = owner.plan && owner.plan.entities && owner.plan.entities[m.id];
    return sheetKeyIcon(keyModel(k, m.id, (ent && ent.cfg) || null));
  } catch (err) { return ''; }   // a sheet that is not about an entity has no tile
}

// an entity that is off: its modes and options stay listed but none is drawn selected (the power row stays the one filled control)
function sheetIsOff(owner, m) {
  const k = owner.ctx && owner.ctx.kctx, st = k && k.hass && k.hass.states && k.hass.states[m.id];
  return !!st && st.state === 'off';
}
const sheetDim = (w, off) => (off ? `<div class="sh-off">${wordRowHtml({ ...w, options: w.options.map(o => ({ ...o, on: false })) })}</div>` : wordRowHtml(w));

function sheetHtml(owner, m) {
  const more = m.moreInfo ? `<div class="sh-foot"><button type="button" class="sh-more" data-a="sheet-more" data-p="${esc(m.moreInfo)}">${esc(owner.t('sheet.more'))}${ICON.chevR}</button></div>` : '';
  // the state is said once: a row that only repeats the head's state line is dropped
  const off = sheetIsOff(owner, m);
  const rows = (m.rows || []).filter(r => !(m.cap && r.fig === m.cap));
  const body = [
    ...(m.lead || []).map(wordRowHtml),   // the primary control of a kind (power), above the rows
    rows.length ? `<div class="sh-rows${m.rowsHead ? ' sh-target' : ''}">${m.rowsHead ? `<p class="sh-rh">${esc(m.rowsHead)}</p>` : ''}${rows.map(sheetRow).join('')}</div>` : '',
    ...(m.rails || []).map(r => railHtml(r, true)),
    m.dial ? dialHtml({ ...m.dial, lang: owner.lng }) : '',
    ...(m.words || []).map(w => sheetDim(w, off)),
    m.keys && m.keys.length ? `<div class="sh-keys">${m.keys.map(keyHtml).join('')}</div>` : '',
    m.html || '',
    more,   // the last row of the content, never pinned to the bottom edge
  ].join('');
  let state = [m.cap, m.since].filter(Boolean).join(' · ');
  const g = sheetGlyph(owner, m);
  if (state === m.title) state = '';   // the state line never repeats the title
  return `<section class="sheet" role="dialog" aria-modal="true" aria-labelledby="sheet-title" tabindex="-1" data-sheet="${esc(m.id)}">` +
    `<div class="sh-head"><span class="sh-grip" aria-hidden="true"></span>${g ? `<span class="sh-tile${m.warn ? ' warn' : ''}" aria-hidden="true">${g}</span>` : ''}` +
    `<div class="sh-tx"><h2 id="sheet-title">${sheetTitle(m.title)}</h2>${state ? `<p class="sh-cap">${sheetValue(state)}</p>` : ''}</div>` +
    `<button type="button" class="sh-x" data-a="sheet-close" aria-label="${esc(owner.t('common.close'))}"><svg viewBox="0 0 18 18" aria-hidden="true"><path d="M1 1l16 16M17 1L1 17"/></svg></button></div>` +
    `<div class="sh-body">${body}</div></section>`;
}

// the ov layer of the owner (v1 overlay slot), else the screen, else the shadow root
const sheetLayer = owner => (owner.screenEl && (owner.screenEl.querySelector('[data-r="ov"]') || owner.screenEl)) || owner.root;
const sheetSection = () => SHEET_NOW.el && SHEET_NOW.el.firstElementChild;
const sheetActive = owner => (owner.root && owner.root.activeElement) || document.activeElement;

function sheetKey(e) {
  const sec = sheetSection();
  if (!sec) return;
  if (e.key === 'Escape') { e.preventDefault(); Sheet.close(SHEET_NOW.owner); return; }
  if (e.key !== 'Tab') return;
  const list = [...sec.querySelectorAll(SHEET_FOCUSABLE)];
  if (!list.length) { e.preventDefault(); return; }
  const cur = sheetActive(SHEET_NOW.owner), first = list[0], last = list[list.length - 1];
  if (e.shiftKey && (cur === first || cur === sec || !sec.contains(cur))) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && (cur === last || !sec.contains(cur))) { e.preventDefault(); first.focus(); }
}

// swipe down on the head of the bottom sheet closes; a short drag springs back; the dialog from 600 px has no swipe
function sheetDown(e) {
  const sec = sheetSection();
  if (!sec || !e.target.closest || !e.target.closest('.sh-head') || e.target.closest('button') || e.button > 0) return;
  if (typeof matchMedia === 'function' && matchMedia('(min-width:600px)').matches) return;
  const y0 = e.clientY;
  let d = 0;
  sec.style.transition = 'none';
  try { sec.setPointerCapture(e.pointerId); } catch (err) { /* no capture: the moves still arrive while over the sheet */ }
  const move = m => {
    d = Math.max(0, m.clientY - y0);
    sec.style.transform = `translateY(${d}px)`;
  };
  const up = () => {
    sec.removeEventListener('pointermove', move);
    sec.removeEventListener('pointerup', up);
    sec.removeEventListener('pointercancel', up);
    sec.style.transition = '';
    sec.style.transform = '';
    if (d > SHEET_SWIPE) Sheet.close(SHEET_NOW.owner);
  };
  sec.addEventListener('pointermove', move);
  sec.addEventListener('pointerup', up);
  sec.addEventListener('pointercancel', up);
}

// back (or a swipe back) leaves the entry the sheet pushed: close, no second pop. When the popstate lands on our own
// entry again (a more-info dialog opened from the sheet was closed), the sheet stays.
function sheetPop() {
  if (history.state && history.state[SHEET_STATE]) return;
  Sheet.close(SHEET_NOW.owner, { fromPop: true });
}

// an option list that scrolls opens with its current option in view (the check mark is no help below the fold)
function sheetShowCurrent(el) {
  for (const list of el.querySelectorAll('.opt-list')) {
    const on = list.querySelector('.opt.on'), rows = [...list.children];
    if (rows.length <= 5) continue;
    // The window shows five whole rows (a wrapped row counts with its real height) from the row two above the current one,
    // so neither edge cuts a row at open; the list snaps to rows and the fade says more follow.
    // shortcut: a list scrolled by hand is cut at its foot when row heights differ (wrapped options), upgrade to a measured window if that shows
    const start = clamp(rows.indexOf(on) - 2, 0, rows.length - 5), pad = list.offsetHeight - list.clientHeight;
    list.style.maxHeight = `${rows.slice(start, start + 5).reduce((n, r) => n + r.offsetHeight, pad)}px`;
    list.scrollTop += rows[start].getBoundingClientRect().top - list.getBoundingClientRect().top - list.clientTop;
  }
}

// a title the header clamps at three lines is said in full at the top of the body
function sheetFullTitle(el, model) {
  const h2 = el.querySelector('h2'), body = el.querySelector('.sh-body');
  if (!h2 || !body) return;
  const old = body.querySelector('.sh-full');
  if (old) old.remove();
  if (h2.scrollHeight <= h2.clientHeight + 1) return;
  const p = document.createElement('p');
  p.className = 'sh-full';
  p.textContent = model.title;
  body.prepend(p);
}

// a row marked wrap (r.wrap) whose value needs a second line beside its label puts the value under the label instead
// shortcut: measured once per render, a window resized under an open sheet keeps the layout it opened with, upgrade to a ResizeObserver if that shows
function sheetStack(el) {
  for (const row of el.querySelectorAll('.sh-w')) {
    row.classList.remove('sh-stack');
    const v = row.querySelector('.sh-fig');
    if (v && v.getBoundingClientRect().height > 1.8 * parseFloat(getComputedStyle(v).fontSize)) row.classList.add('sh-stack');
  }
}

const Sheet = {
  open(owner, model) {
    if (SHEET_NOW.el) {                              // one sheet per page: the new one takes the place, the history entry stays
      SHEET_NOW.el.remove();
    } else {
      SHEET_NOW.opener = sheetActive(owner);
      history.pushState({ [SHEET_STATE]: true }, '');
      SHEET_NOW.entry = true;
      window.addEventListener('popstate', sheetPop);
    }
    const el = document.createElement('div');
    el.className = 'sheet-scrim';
    el.setAttribute('data-a', 'sheet-close');
    el.setAttribute('data-self', '1');
    el.innerHTML = sheetHtml(owner, model);
    el.addEventListener('keydown', sheetKey);
    el.addEventListener('pointerdown', sheetDown);
    sheetLayer(owner).appendChild(el);
    fitWords(el);
    sheetStack(el);
    sheetFullTitle(el, model);
    sheetShowCurrent(el);
    Object.assign(SHEET_NOW, { owner, model, el });
    el.firstElementChild.focus();
  },

  update(owner, model) {
    if (!SHEET_NOW.el || SHEET_NOW.model.id !== model.id) return;
    SHEET_NOW.owner = owner;
    SHEET_NOW.model = model;
    const t = document.createElement('template');
    t.innerHTML = sheetHtml(owner, model);
    morphChildren(SHEET_NOW.el, t.content, true);
    fitWords(SHEET_NOW.el);
    sheetStack(SHEET_NOW.el);
    sheetFullTitle(SHEET_NOW.el, model);
  },

  close(owner, { fromPop = false } = {}) {
    if (!SHEET_NOW.el) return;
    const { el, opener, entry } = SHEET_NOW;
    window.removeEventListener('popstate', sheetPop);
    el.remove();
    Object.assign(SHEET_NOW, { owner: null, model: null, opener: null, el: null, entry: false });
    if (entry && !fromPop) history.back();
    if (opener && opener.isConnected && opener.focus) opener.focus();
  },

  isOpen() { return !!SHEET_NOW.el; },
};

function moreInfo(el, entityId) {
  el.dispatchEvent(new CustomEvent('hass-more-info', { detail: { entityId }, bubbles: true, composed: true }));
}
