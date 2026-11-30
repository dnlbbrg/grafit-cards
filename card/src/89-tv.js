// ---------- Tv: remote control navigation on the tv screen (spec 6.7 Large TV, guard 14) ----------
// Arrow keys move the focus spatially across keys, rails and tabs of every region and wrap at the edges. Each region
// (`[data-r]`) keeps one Tab stop (roving tabindex). OK (Enter, Space) is a tap; OK held 0.8 s is the hold action
// (the sheet). Active only while the card's screen is `tv`; attach once per mount with Tv.tvAttach(card), which returns
// its off function. Needs at call time: card.root, card._screenNow(), card.actions['key-hold'].

const TV_HOLD_MS = 800;       // OK held this long is the hold action
const TV_SEL = 'button,[role="slider"],[role="button"],[role="tab"],[tabindex]';
const TV_DIRS = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' };
const TV_CSS = '.screen[data-tv] :focus-visible{outline:4px solid var(--ink);outline-offset:2px;box-shadow:0 4px 0 0 var(--ink)}'
  + '@media (forced-colors:active){.screen[data-tv] :focus-visible{box-shadow:none;outline:4px solid Highlight}}';

// the elements that can take focus, in document order; zero-size and disabled ones are skipped
function tvFocusables(scope) {
  return Array.from(scope.querySelectorAll(TV_SEL)).filter(el => {
    if (el.hasAttribute('disabled')) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  });
}

// the next element in a direction, or null when there is only one. Spatial: the nearest centre ahead, a miss across
// the direction costs double. Without any ahead the focus wraps to the far side, in the nearest row or column.
function tvNext(items, cur, dir) {
  const c = r => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
  const o = c(cur.getBoundingClientRect());
  const horiz = dir === 'left' || dir === 'right', sign = dir === 'right' || dir === 'down' ? 1 : -1;
  let ahead = null, aheadScore = Infinity, wrap = null, wrapScore = Infinity;
  for (const el of items) {
    if (el === cur) continue;
    const p = c(el.getBoundingClientRect());
    const along = ((horiz ? p.x - o.x : p.y - o.y)) * sign, across = Math.abs(horiz ? p.y - o.y : p.x - o.x);
    if (along > 1) {
      const s = along + 2 * across;
      if (s < aheadScore) { ahead = el; aheadScore = s; }
    } else {
      const s = 8 * across + along;   // along is <= 0 here: the farthest back wins within the nearest line
      if (s < wrapScore) { wrap = el; wrapScore = s; }
    }
  }
  return ahead || wrap;
}

const Tv = {
  // one Tab stop per region: the focused element, else the one remembered, else the first
  tvRove(root, active) {
    root.querySelectorAll('[data-r]').forEach(rg => {
      const items = tvFocusables(rg);
      if (!items.length) return;
      const pick = items.includes(active) ? active : items.includes(rg._tvCur) ? rg._tvCur : items[0];
      rg._tvCur = pick;
      items.forEach(el => { const v = el === pick ? '0' : '-1'; if (el.getAttribute('tabindex') !== v) el.setAttribute('tabindex', v); });
    });
  },

  tvAttach(card) {
    const root = card.root;
    if (!root) return () => {};
    if (card.screenEl && !card.screenEl.hasAttribute('data-tv')) card.screenEl.setAttribute('data-tv', '');
    let style = null;
    if (typeof document !== 'undefined' && root.appendChild) {
      style = document.createElement('style');
      style.textContent = TV_CSS;
      root.appendChild(style);
    }
    let hold = null;   // { el, key, timer, fired }
    const cancel = () => { if (hold) { clearTimeout(hold.timer); hold = null; } };
    const live = () => card._screenNow() === 'tv';
    const down = e => {
      if (!live() || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
      const from = e.target && e.target.closest && e.target.closest(TV_SEL);
      const dir = TV_DIRS[e.key];
      if (dir) {
        if (!from || /^(INPUT|SELECT|TEXTAREA)$/.test(from.tagName)) return;
        if (from.getAttribute('role') === 'slider' && (dir === 'left' || dir === 'right')) return;   // the rail steps itself
        const next = tvNext(tvFocusables(root), from, dir);
        if (!next) return;
        e.preventDefault(); e.stopPropagation();
        next.focus();
        Tv.tvRove(root, next);
        return;
      }
      if (e.key !== 'Enter' && e.key !== ' ') return;
      const el = e.target && e.target.closest && e.target.closest('[data-hold]');
      if (!el) return;
      e.preventDefault(); e.stopPropagation();   // OK is decided on release: a tap, or the hold when it ran out
      if (e.repeat || hold) return;
      const h = hold = { el, key: e.key, fired: false, timer: 0 };
      h.timer = setTimeout(() => { h.fired = true; card.actions['key-hold'].call(card, el.dataset.hold, el); }, TV_HOLD_MS);
    };
    const up = e => {
      if (!hold || e.key !== hold.key) return;
      e.preventDefault(); e.stopPropagation();
      const h = hold;
      cancel();
      if (!h.fired) h.el.click();
    };
    root.addEventListener('keydown', down, true);
    root.addEventListener('keyup', up, true);
    root.addEventListener('focusout', cancel);
    return () => {
      cancel();
      root.removeEventListener('keydown', down, true);
      root.removeEventListener('keyup', up, true);
      root.removeEventListener('focusout', cancel);
      if (style && style.remove) style.remove();
    };
  },
};
