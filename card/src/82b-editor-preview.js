// One preview stage for the strategy editor and the setup wizard (plan 2026-11-28 §3.8): the cards the dashboard itself
// builds from an unsaved config, drawn inert inside a scaled frame.
//   const pv = edPreview(stageEl, { hass, mode: 'scroll' | 'contain', t, height, clip });
//   pv.update({ raw, view, screen: 'phone' | 'wall' | 'tablet', extras, name, phase, focus });   // debounced, a stale build is dropped
//   pv.setHass(hass); pv.destroy();
// scroll mode: the stage has a fixed height (never derived from content) and the phone screen scrolls inside it.
// contain mode: the host sizes the stage; the frame is scaled to fit it (clip: a page without a fixed height is scaled to width
// only, cut at the bottom and scrolled with the wheel or touch, a tall page scaled to the pane height would be a narrow strip; the wall
// frame is always fitted whole). The scale depends only on the stage width (and in contain mode its height); nothing reads scrollTop.
// phase pins the day phase of the drawn cards (morning, day, evening, night: the preview-only key _grafit_phase). focus is an area id:
// after the swap the stage scrolls to that room's card, or to the place it left.
// The stage is in exactly one state at a time, stage.dataset.state: loading, content, empty, error (the last two with a line of text, the
// error with a button that builds again). It is never an empty box: a frame that drew nothing is the loading line.
// update() resolves { view, fallback, note, mounted } for the head line the caller draws (note: the fallback line).
// t(key, vars) gives the lines strategy.pv_fallback, pv_loading, pv_empty, pv_error and pv_retry; the owner has them.
const ED_PV_SIZE = { phone: { w: 390 }, wall: { w: 960, h: 600 }, tablet: { w: 820 } };
const ED_PV_WALL = { w: 1280, h: 800 };   // px, the wall tablet the wall frame shows (the frame is 960x600)
const ED_PV_PAD = 12;          // px, the stage padding (--ge-s3)
const ED_PV_DEBOUNCE = 150;    // ms
const ED_PV_FADE = 40;         // px, the cut edge of a clipped strip
const ED_PV_WATCH = 6000;      // ms, a stage without a first frame after this shows the error line
const ED_PV_MIN_H = 40;        // px, a frame shorter than this has drawn nothing
const ED_PV_PHONE_H = 'clamp(320px, calc(100dvh - 320px), 720px)';

function edPreview(stage, opts = {}) {
  const contain = opts.mode === 'contain';
  const tr = typeof opts.t === 'function' ? opts.t : (k, v) => t(k, v);
  let hass = opts.hass, token = 0, timer = 0, wake = null, ro = null, key = '', last = null, screen = 'phone', frame = null, watch = 0, phase = '', again = null, raf = 0, zNow = 1, barAnim = null;
  const css = (el, s) => { el.style.cssText = s; return el; };
  const box = (s, cls) => { const el = css(document.createElement('div'), s); el.className = cls; return el; };
  // the host sizes the stage: only the properties below are set, never its width
  Object.assign(stage.style, { position: 'relative', boxSizing: 'border-box', overflow: 'hidden', padding: `${ED_PV_PAD}px`, borderRadius: 'var(--ge-radius,12px)', background: 'var(--secondary-background-color)' });
  stage.textContent = '';
  if (!contain) stage.style.height = opts.height || ED_PV_PHONE_H;
  const scroll = stage.appendChild(box('height:100%;overflow:hidden;overscroll-behavior:contain;scrollbar-width:none;border-radius:8px;background:var(--lovelace-background,var(--primary-background-color))', 'pvs'));
  const sizer = scroll.appendChild(box('position:relative;margin:0 auto', 'pvz'));
  const msg = stage.appendChild(box('position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:var(--ge-s4);text-align:center;font-size:14px;line-height:20px;color:var(--ge-ink-2,var(--secondary-text-color));pointer-events:none', 'pvm'));
  const bar = stage.appendChild(box('position:absolute;left:0;right:0;top:0;height:2px;overflow:hidden;display:none;pointer-events:none', 'pvb'));
  bar.innerHTML = '<i style="display:block;width:30%;height:100%;background:var(--ge-accent,var(--primary-color))"></i>';
  const fade = opts.clip && stage.appendChild(box(`position:absolute;left:0;right:0;bottom:0;height:${ED_PV_FADE}px;pointer-events:none;background:linear-gradient(to bottom,transparent,var(--secondary-background-color))`, 'pvx'));
  const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

  // the one place that says what the stage shows; the message and the loading bar follow
  function state(s, text) {
    stage.dataset.state = s;
    msg.textContent = s === 'content' ? '' : text || '';
    msg.style.display = s === 'content' ? 'none' : 'flex';
    if (s === 'error') {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'pvr'; b.textContent = tr('strategy.pv_retry');
      b.style.cssText = 'pointer-events:auto;margin:var(--ge-s2) 0 0;padding:0 var(--ge-s3);height:36px;border:0;border-radius:18px;background:transparent;color:var(--ge-accent,var(--primary-color));font:inherit;font-weight:500;cursor:pointer';
      b.addEventListener('click', () => { key = ''; if (again) api.update(again); });
      msg.appendChild(b);
    }
    const ld = s === 'loading' && !reduced();
    bar.style.display = ld ? 'block' : 'none';
    if (ld && !barAnim && bar.firstChild.animate) barAnim = bar.firstChild.animate([{ marginLeft: '-30%' }, { marginLeft: '100%' }], { duration: 1200, iterations: Infinity });
    if (!ld && barAnim) { barAnim.cancel(); barAnim = null; }
  }
  state('loading', tr('strategy.pv_loading'));

  // the scale and the geometry that follow from it; cheap and idempotent, so the observers may call it freely
  function layout() {
    const sz = ED_PV_SIZE[screen] || ED_PV_SIZE.phone;
    if (!frame || !stage.clientWidth) return;
    const innerW = stage.clientWidth - 2 * ED_PV_PAD;
    const h = sz.h || frame.offsetHeight;
    let z = Math.min(1, innerW / sz.w);
    const cut = opts.clip && !sz.h;
    if (contain && !cut) z = Math.min(z, (stage.clientHeight - 2 * ED_PV_PAD) / Math.max(1, h));
    if (fade) fade.style.display = cut ? '' : 'none';
    z = Math.max(z, 0.01);
    zNow = z;
    frame.style.transform = `scale(${z})`;
    sizer.style.width = `${sz.w * z}px`;
    sizer.style.height = `${h * z}px`;
    scroll.style.overflowY = (!contain || cut) && !sz.h ? 'auto' : 'hidden';   // a clipped strip scrolls with the wheel or touch, the cards stay inert
    if (!contain && sz.h) stage.style.height = `${sz.h * z + 2 * ED_PV_PAD}px`;
    else if (!contain) stage.style.height = opts.height || ED_PV_PHONE_H;
  }
  // a mounted frame that draws nothing (no height, a stage of width 0 during a layout swap) is the loading line; once it has height the line goes
  function verify() {
    if (!frame || !last || !last.mounted) return;
    const drawn = stage.clientWidth > 0 && frame.offsetHeight >= ED_PV_MIN_H;
    if (drawn && stage.dataset.state !== 'content') state('content');
    else if (!drawn && stage.dataset.state === 'content') state('loading', tr('strategy.pv_loading'));
  }
  if (typeof ResizeObserver !== 'undefined') { ro = new ResizeObserver(() => { layout(); verify(); }); ro.observe(stage); }

  // heading cards are text rows, grafit cards mount, every other card type is skipped
  const isGrafit = c => String((c && c.type) || '').startsWith('custom:grafit-');
  const flat = v => (v && v.sections ? v.sections.flatMap(s => s.cards || []) : (v && v.cards) || []);
  // every card config (the ones inside a grafit-columns too) is a preview and never opens the setup
  const stamp = conf => {
    const c = { ...conf, _grafit_preview: 1 };
    delete c._grafit_setup;
    if (phase) c._grafit_phase = phase;
    if (Array.isArray(c.cards)) c.cards = c.cards.map(k => (k && typeof k === 'object' ? stamp(k) : k));
    return c;
  };
  function mount(cards, scr, id) {
    const sz = ED_PV_SIZE[scr] || ED_PV_SIZE.phone, f = box(`position:absolute;left:0;top:0;width:${sz.w}px;${sz.h ? `height:${sz.h}px;` : ''}transform-origin:0 0;pointer-events:none`, 'pvf');
    f.setAttribute('inert', ''); f.inert = true;
    // a card sets its own inline style, so the fill is a rule: the wall card is as tall as its frame
    if (sz.h) f.insertAdjacentHTML('afterbegin', '<style>.pvf>*{height:100%}</style>');
    // the wall card is laid out as a 1280x800 wall tablet and shown at 3/4 in the 960x600 frame: a 960x600 sheet would shed the energy footer by rank
    const at = scr === 'wall' ? f.appendChild(box(`width:${ED_PV_WALL.w}px;height:${ED_PV_WALL.h}px;transform:scale(${sz.w / ED_PV_WALL.w});transform-origin:0 0`, 'pvw')) : f;
    let n = 0;
    for (const conf of cards) {
      if (conf && conf.type === 'heading') {
        const row = css(document.createElement('div'), 'padding:var(--ge-s2) var(--ge-s4);font-size:14px;line-height:20px;font-weight:500;color:var(--ge-ink-2,var(--secondary-text-color))');
        row.className = 'pvh'; row.textContent = String(conf.heading || ''); f.appendChild(row);
        continue;
      }
      const tag = isGrafit(conf) ? conf.type.slice(7) : '';
      if (!tag || typeof customElements === 'undefined' || !customElements.get(tag)) continue;
      try {
        const el = document.createElement(tag), c = stamp(conf);
        // display 'wall' takes the whole page over (/wand); inside the frame the same card is drawn as a sheet of the wall screen
        // numeric rows make the card a fixed box (hostFixed): it takes the wall sheet as its height and fits by rank, as the wall does
        el.setConfig(scr === 'wall' ? { ...c, display: 'card', screen: 'wall', grid_options: { rows: 1 } } : c);
        el.hass = hass;
        el.style.display = 'block';
        if (at !== f) el.style.height = '100%';
        at.appendChild(el); n++;
      } catch (e) { sharedLog('editor-preview', e); }
    }
    return { f, n };
  }

  // the grafit cards at any depth of the frame (a wall card sits inside .pvw, the rooms inside the shadow root of a grafit-columns)
  function cardsOf(root, out = []) {
    for (const el of root.querySelectorAll('*')) {
      if (el.localName && el.localName.startsWith('grafit-')) { out.push(el); if (el.shadowRoot) cardsOf(el.shadowRoot, out); }
    }
    return out;
  }
  // where the card of an area starts inside the frame, in unscaled px; null when there is none
  function top(id) {
    if (!frame || !id) return null;
    const el = cardsOf(frame).find(c => c.localName === 'grafit-room' && c._cfg && c._cfg.area === id);
    return el ? (el.getBoundingClientRect().top - frame.getBoundingClientRect().top) / (zNow || 1) : null;
  }

  async function build(req, mine) {
    const gen = view => GrafitViewStrategy.generate({ view, options: req.raw, extras: req.extras }, hass);
    let id = req.view || 'home', note = '', cards;
    try {
      cards = flat(await gen(id));
      if (!cards.some(isGrafit) && id !== 'home') {   // a view of plain HA cards has nothing to draw
        note = tr('strategy.pv_fallback', { view: req.name || id });
        id = 'home'; cards = flat(await gen(id));
      }
    } catch (e) {
      sharedLog('editor-preview', e); key = '';
      if (mine === token) {   // the old frame goes: an error line over a stale picture would say the wrong thing
        if (frame) { frame.remove(); frame = null; last = null; }
        clearTimeout(watch);
        state('error', tr('strategy.pv_error'));
      }
      return { view: id, fallback: false, note: '', mounted: 0, error: true };
    }
    if (mine !== token || !stage.isConnected) return { stale: true };
    screen = req.screen || 'phone';
    phase = req.phase || '';
    const y0 = top(req.focus);
    const { f, n } = mount(cards, screen, id);
    if (frame) frame.remove();   // the old screen stays until this point: one swap, no collapse to zero height
    frame = sizer.appendChild(f);
    if (ro) { ro.disconnect(); ro.observe(stage); ro.observe(frame); }
    clearTimeout(watch);
    stage.dataset.view = id;
    last = { view: id, fallback: !!note, note, mounted: n };
    layout();
    if (n) state('content'); else state('empty', tr('strategy.pv_empty'));
    if (typeof requestAnimationFrame === 'function') {   // two frames later the layout has settled: a frame without height is not content
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => { raf = requestAnimationFrame(() => { if (mine === token && frame) { layout(); verify(); } }); });
    }
    if (req.focus && n) {
      const y = top(req.focus), to = y == null ? y0 : y;
      if (to != null && scroll.scrollTo) scroll.scrollTo({ top: Math.max(0, to * zNow - ED_PV_PAD), behavior: reduced() ? 'auto' : 'smooth' });
    }
    return last;
  }

  const api = {
    update(req = {}) {
      const k = JSON.stringify([req.view, req.screen, req.raw, !!req.extras, req.name, req.phase]);
      again = req;
      if (k === key && last) return Promise.resolve(last);
      key = k;
      const mine = ++token;
      if (frame) frame.style.opacity = '.6';
      else {   // no first frame yet: the loading line at once, and the error line if nothing has mounted when the watchdog fires
        state('loading', tr('strategy.pv_loading'));
        clearTimeout(watch);
        watch = setTimeout(() => {
          if (frame || mine !== token || !stage.isConnected) return;
          sharedLog('editor-preview', 'timeout');
          state('error', tr('strategy.pv_error'));
        }, ED_PV_WATCH);
      }
      clearTimeout(timer);
      if (wake) wake({ stale: true });
      return new Promise(resolve => {
        wake = resolve;
        timer = setTimeout(() => {
          wake = null;
          build(req, mine).then(r => { if (r && !r.stale && frame) frame.style.opacity = ''; resolve(r); });
        }, ED_PV_DEBOUNCE);
      });
    },
    // every grafit card of the frame at any depth gets the new hass (the wall card inside .pvw too)
    setHass(h) { hass = h; if (frame) for (const el of frame.querySelectorAll('*')) if (el.localName && el.localName.startsWith('grafit-')) el.hass = h; },
    destroy() {
      token++; clearTimeout(timer); clearTimeout(watch); if (wake) wake({ stale: true }); wake = null;
      if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(raf);
      if (barAnim) { barAnim.cancel(); barAnim = null; }
      if (ro) ro.disconnect();
      stage.textContent = ''; frame = null;
    },
  };
  return api;
}
