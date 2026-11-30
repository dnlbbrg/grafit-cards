// ---------- motion: a keyed DOM morph (so plain CSS transitions run), enter and leave presets, number tweens ----------
// innerHTML rebuilt every region on each change, so no element lived long enough to transition. morph() keeps
// every node that is still there and only touches what differs.
const EASE = 'cubic-bezier(.2,.8,.2,1)';      // settle
const SPRING = 'cubic-bezier(.3,1.45,.45,1)'; // small overshoot, for things that arrive
// true while a render follows a size change (rotation): leaving nodes go at once, so no box is measured between the writes
// and the one layout the render needs
let MORPH_STILL = false;
const REDUCED = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);

// a node's identity among its siblings: data-k, else its action (data-a + data-p); unkeyed nodes match by kind
const keyOf = n => (n.nodeType === 1 ? n.getAttribute('data-k') || (n.hasAttribute('data-a') ? `${n.getAttribute('data-a')}|${n.getAttribute('data-p') || ''}` : null) : null);
const kindOf = n => (n.nodeType === 1 ? `${n.tagName}.${(n.getAttribute('class') || '').split(' ')[0]}` : `#${n.nodeType}`);

const MOTION = {
  // pin: a leaving node is lifted out of the flow (absolute, same box) so its siblings settle at once and the exit plays over them
  fade: { in: [{ opacity: 0 }, { opacity: 1 }], d: 220, out: [{ opacity: 1 }, { opacity: 0 }], od: 200, pin: true },
  rise: { in: [{ opacity: 0, transform: 'translateY(12px)' }, { opacity: 1, transform: 'none' }], d: 380,
    out: [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(-8px)' }], od: 220, pin: true },
  slide: { in: [{ opacity: 0, transform: 'translateX(28px)' }, { opacity: 1, transform: 'none' }], d: 420, e: SPRING,
    out: [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateX(28px)' }], od: 240, pin: true },
  // leaves with a pinned fade, so a swapped block or a dropped row does not just vanish
  // a popup paging to the next day: the new body settles in from the side, the old one fades where it was
  page: { in: [{ opacity: 0, transform: 'translateX(24px)' }, { opacity: 1, transform: 'none' }], d: 360 },
  gone: { out: [{ opacity: 1 }, { opacity: 0 }], od: 220, pin: true },
  grow: { in: [{ transform: 'scaleX(0)' }, { transform: 'none' }], d: 600 },
  // a picture that arrives (a station's logo): springs up from a little smaller
  pop: { in: [{ opacity: 0, transform: 'scale(.82)' }, { opacity: 1, transform: 'none' }], d: 560, e: SPRING },
  toast: { in: [{ opacity: 0, transform: 'translate(-50%,18px)' }, { opacity: 1, transform: 'translate(-50%,0)' }], d: 380, e: SPRING,
    out: [{ opacity: 1, transform: 'translate(-50%,0)' }, { opacity: 0, transform: 'translate(-50%,10px)' }], od: 200 },
  // backdrop fades, the card inside springs up
  ov: { in: [{ opacity: 0 }, { opacity: 1 }], d: 220, out: [{ opacity: 1 }, { opacity: 0 }], od: 200,
    child: { in: [{ opacity: 0, transform: 'translateY(22px) scale(.94)' }, { opacity: 1, transform: 'none' }], d: 480, e: SPRING,
      out: [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(.97)' }], od: 180 } },
};

function enter(n, quiet) {
  if (REDUCED || n.nodeType !== 1) return;
  const want = n.getAttribute('data-in');
  // a view that is just opening arrives through stagger(): keyed fade and rise nodes must not play on top of it
  if (quiet && (want === 'fade' || want === 'rise' || want === 'pop')) return;
  const m = MOTION[want || (quiet ? '' : 'fade')];
  if (!m) return;
  n.animate(m.in, { duration: m.d, easing: m.e || EASE, fill: 'backwards' });
  const c = m.child && n.firstElementChild;
  if (c) c.animate(m.child.in, { duration: m.child.d, easing: m.child.e || EASE, fill: 'backwards', delay: 40 });
}

// a node with data-out plays its exit before it goes; meanwhile morph() treats it as gone
function leave(n, box) {
  const m = n.nodeType === 1 && MOTION[n.getAttribute('data-out')];
  if (!m || !m.out || REDUCED || MORPH_STILL) { n.remove(); return; }
  n._gone = true;
  n.style.pointerEvents = 'none';
  if (box) pin(n, box);
  const c = m.child && n.firstElementChild;
  if (c) c.animate(m.child.out, { duration: m.child.od, easing: EASE, fill: 'forwards' });
  n.animate(m.out, { duration: m.od, easing: EASE, fill: 'forwards' }).onfinish = () => n.remove();
}

// the box of a leaving node inside its parent, measured before anything moves (several nodes may leave in one pass)
// a region wrapper (.rg) is display:contents and has no box: measure and pin against the first ancestor that has one
function boxParent(n) {
  let p = n.parentNode;
  while (p && p.nodeType === 1 && getComputedStyle(p).display === 'contents') p = p.parentNode;
  return p;
}
function boxOf(n) {
  const m = n.nodeType === 1 && MOTION[n.getAttribute('data-out')], p = n.parentNode && boxParent(n);
  if (!m || !m.pin || !m.out || REDUCED || !p || !n.isConnected) return null;
  const r = n.getBoundingClientRect(), pr = p.getBoundingClientRect();
  if (!r.width && !r.height) return null;
  const sx = p.offsetWidth ? pr.width / p.offsetWidth : 1, sy = p.offsetHeight ? pr.height / p.offsetHeight : 1;
  return { left: (r.left - pr.left) / sx - p.clientLeft, top: (r.top - pr.top) / sy - p.clientTop, width: r.width / sx, height: r.height / sy };
}
function pin(n, b) {
  const p = boxParent(n);
  if (getComputedStyle(p).position === 'static') p.style.position = 'relative';
  Object.assign(n.style, { position: 'absolute', margin: '0', boxSizing: 'border-box', left: `${b.left}px`, top: `${b.top}px`,
    width: `${b.width}px`, height: `${b.height}px` });
}

function morph(el, html, quiet) {
  const t = document.createElement('template');
  t.innerHTML = html;
  morphChildren(el, t.content, quiet);
}

function morphChildren(from, to, quiet) {
  const olds = [...from.childNodes].filter(n => !n._gone);
  const pool = new Map();
  for (const n of olds) { const k = keyOf(n); if (k) (pool.get(k) || pool.set(k, []).get(k)).push(n); }
  const used = new Set(), next = [];
  let i = 0;
  for (const nn of [...to.childNodes]) {
    const k = keyOf(nn), kind = kindOf(nn);
    let m = null;
    if (k) m = (pool.get(k) || []).find(n => !used.has(n) && kindOf(n) === kind) || null;
    else {
      // look a few nodes ahead, so an inserted or dropped sibling does not rebuild everything after it
      for (let j = i; j < olds.length && j < i + 4; j++) {
        const o = olds[j];
        if (!used.has(o) && !keyOf(o) && kindOf(o) === kind) { m = o; i = j + 1; break; }
      }
    }
    if (m) { used.add(m); patch(m, nn, quiet); }
    next.push(m || nn);
  }
  const gone = olds.filter(n => !used.has(n)), boxes = MORPH_STILL ? [] : gone.map(boxOf);
  gone.forEach((n, i) => leave(n, boxes[i]));
  let ref = from.firstChild;
  for (const n of next) {
    while (ref && ref._gone) ref = ref.nextSibling;
    if (n === ref) { ref = ref.nextSibling; continue; }
    from.insertBefore(n, ref);
    if (!used.has(n)) enter(n, quiet);
  }
}

function patch(a, b, quiet) {
  if (a.nodeType !== 1) { if (a.nodeValue !== b.nodeValue) a.nodeValue = b.nodeValue; return; }
  if (a.hasAttribute('data-keep')) return; // owned by code outside the render (underline, live slot)
  const first = b.hasAttribute('data-flip') ? flipFirst(a) : null; // before the attributes: a class switch moves them
  for (const { name, value } of [...b.attributes]) {
    if (a.getAttribute(name) === value) continue;
    if (name === 'src' && a.tagName === 'IMG') swapImg(a, value);
    else if (name === 'style' && a.hasAttribute('data-prog')) setProg(a, parseFloat(/width:\s*([\d.]+)/.exec(value)?.[1]) || 0);
    else a.setAttribute(name, value);
  }
  // data-row is set by homeRowKeys from a measurement: dropping it here would make the same settle write it again and measure again (one layout per render)
  for (const { name } of [...a.attributes]) if (!b.hasAttribute(name) && name !== 'data-row') a.removeAttribute(name);
  if (a.hasAttribute('data-tw') && !b.firstElementChild) { tweenText(a, b.textContent); return; }
  morphChildren(a, b, quiet);
  if (first) flipPlay(a, first);
}

// data-flip on a container: children that stay glide from their old place to the new one, instead of jumping when
// the layout changes (a justify switch, a row leaving above them). Positions are measured relative to the container,
// so nested flip containers do not add up: the outer one moves the block, the inner one only what moved inside it.
function flipFirst(a) {
  if (REDUCED || !a.isConnected) return null;
  const p = a.getBoundingClientRect(), m = new Map();
  for (const n of a.children) if (!n._gone) { const r = n.getBoundingClientRect(); m.set(n, { x: r.left - p.left, y: r.top - p.top }); }
  return m;
}
function flipPlay(a, first) {
  const pr = a.getBoundingClientRect(), s = a.offsetWidth ? pr.width / a.offsetWidth : 1;
  for (const [n, r] of first) {
    if (n._gone || n.parentNode !== a) continue;
    const q = n.getBoundingClientRect(), dx = (r.x - (q.left - pr.left)) / s, dy = (r.y - (q.top - pr.top)) / s;
    if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) continue;
    n.animate([{ transform: `translate(${dx}px,${dy}px)` }, { transform: 'none' }], { duration: 460, easing: EASE, composite: 'add' });
  }
}

// a progress bar runs forward smoothly but never rewinds over a second: a new track starts again at once
function setProg(el, pct) {
  const back = pct < (parseFloat(el.style.width) || 0);
  if (back) el.classList.add('snap');
  el.style.width = `${pct}%`;
  if (back) { void el.offsetWidth; el.classList.remove('snap'); }
}

// a new picture fades in over the old one: preload, swap underneath, fade a ghost of the old one away
function swapImg(img, url) {
  if (img._want === url) return;
  img._want = url;
  const old = img.getAttribute('src');
  const pre = new Image();
  pre.onload = () => {
    if (img._want !== url) return;
    if (!old || REDUCED || !img.isConnected || !img.offsetWidth) { img.setAttribute('src', url); return; }
    const g = img.cloneNode(false);
    g._gone = true;
    g.removeAttribute('data-cam');
    Object.assign(g.style, { position: 'absolute', margin: '0', left: `${img.offsetLeft}px`, top: `${img.offsetTop}px`,
      width: `${img.offsetWidth}px`, height: `${img.offsetHeight}px`, pointerEvents: 'none', zIndex: '1' });
    img.after(g);
    img.setAttribute('src', url);
    g.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 520, easing: 'ease', fill: 'forwards' }).onfinish = () => g.remove();
  };
  pre.onerror = () => { if (img._want === url) img.setAttribute('src', url); };
  pre.src = url;
}

// numbers count to their new value: "4,3", "830 W", "78 %"; a change of unit or precision just switches
const numParts = s => { const m = /^(-?\d+(?:,(\d+))?)(\s?\D*)$/.exec(s.trim()); return m && { v: parseFloat(m[1].replace(',', '.')), dec: (m[2] || '').length, unit: m[3] }; };
// a value written by hand (slider drag): stop a running tween and remember the end, so the next render does not replay it
function setNum(el, text) {
  cancelAnimationFrame(el._twRaf);
  el._twTo = text;
  el.textContent = text;
}
function tweenText(el, to) {
  if (el._twTo === to) return;
  const from = numParts(el.textContent), target = numParts(to);
  el._twTo = to;
  cancelAnimationFrame(el._twRaf);
  if (REDUCED || !from || !target || from.dec !== target.dec || from.unit !== target.unit || from.v === target.v) { el.textContent = to; return; }
  const t0 = performance.now(), D = 900;
  const step = t => {
    const k = Math.min(1, (t - t0) / D), e = 1 - Math.pow(1 - k, 3);
    el.textContent = k < 1 ? `${(from.v + (target.v - from.v) * e).toFixed(target.dec).replace('.', ',')}${target.unit}` : to;
    if (k < 1) el._twRaf = requestAnimationFrame(step);
  };
  el._twRaf = requestAnimationFrame(step);
}

// a view arrives column by column
function stagger(els, { y = 14, step = 45, d = 460 } = {}) {
  if (REDUCED) return;
  els.forEach((el, i) => el.animate([{ opacity: 0, transform: y ? `translateY(${y}px)` : 'none' }, { opacity: 1, transform: 'none' }],
    { duration: d, delay: i * step, easing: EASE, fill: 'backwards' }));
}
