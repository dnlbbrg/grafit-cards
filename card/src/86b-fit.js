// Width before ellipsis (contracts §9.2): narrow the Archivo wdth axis in steps before the text ellipsises.
const FIT_STEPS = [100, 92, 84, 76];
// canvas font and fontStretch accept only keywords (semi-condensed 87.5, condensed 75), so 92 and 84 cannot be measured
// there; every step is measured on one hidden DOM span per root with font-stretch N%
// shared store (14-shared.js) has no measure cache: module Map, key text|font|class, value = width per step (array)
const _measureCache = new Map();
const _fitSpans = new WeakMap();
function fitSpan(root) {
  let sp = _fitSpans.get(root);
  if (!sp) {
    sp = document.createElement('span');
    sp.setAttribute('aria-hidden', 'true');
    sp.style.cssText = 'position:absolute;visibility:hidden;white-space:nowrap;contain:layout style paint;pointer-events:none';
    _fitSpans.set(root, sp);
  }
  // the host rewrites shadowRoot.innerHTML, which drops the span: put it back when detached
  // a Document takes no second element child: light-DOM elements measure in document.body
  if (!sp.isConnected) (root.nodeType === 9 ? root.body : root).appendChild(sp);
  return sp;
}
// widths for FIT_STEPS, or null when layout is unavailable (width 0, e.g. jsdom, no root, root disconnected)
// an unknown result is never cached, so a later call can measure once layout exists
function fitWidths(text, fontSpec, sizeClass, root) {
  const key = `${text}|${fontSpec}|${sizeClass}`;
  if (_measureCache.has(key)) return _measureCache.get(key);
  let ws = null;
  if (root && root.isConnected) {
    const sp = fitSpan(root);
    sp.textContent = text;
    sp.style.font = fontSpec;
    ws = FIT_STEPS.map(s => { sp.style.fontStretch = `${s}%`; return sp.getBoundingClientRect().width; });
    if (!(ws[0] > 0)) return null;
    _measureCache.set(key, ws);
  }
  return ws;
}

// the first wdth step at which text fits maxW, else null (ellipsis at the narrowest step)
// unknown widths (no layout) return step 100 and leave the ellipsis to CSS (contract 9.2)
function fitWidth(text, fontSpec, maxW, sizeClass, root) {
  const ws = fitWidths(text, fontSpec, sizeClass, root);
  if (!ws) return FIT_STEPS[0];
  const i = ws.findIndex(w => w <= maxW);
  return i < 0 ? null : FIT_STEPS[i];
}

// sets --wd on el; when the text still ellipsises, title and aria-label carry the full text
function fitText(el, text, sizeClass) {
  const cs = getComputedStyle(el);
  const spec = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
  const wd = fitWidth(text, spec, el.clientWidth, sizeClass, el.getRootNode());
  el.style.setProperty('--wd', String(wd ?? FIT_STEPS[FIT_STEPS.length - 1]));
  if (wd == null) { el.title = text; el.setAttribute('aria-label', text); }
  else { el.removeAttribute('title'); el.removeAttribute('aria-label'); }
}

function clearFitCache() { _measureCache.clear(); }
