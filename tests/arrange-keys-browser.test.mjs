// Arrange mode of the keys (arrange.md 8.3, 8.4, 4.6, 12.4; plan 4.7) in a real browser (headless Chromium, the built bundle): a room card shows every
// key and no "+N" while arranging, a key drags to a new slot and the pending order is what orderWrite makes of it, a lights view moves only its own keys,
// an arranged room keeps the stored order (no live sort), the Home key row shows keys of every phase (faded) and moves, and the legacy Home key hold is inert.
// The real Arrange of the bundle is driven directly (on, seg, base, phase). Run: node --test tests/arrange-keys-browser.test.mjs   (builds the card)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadChromium, ROOT } from '../tools/demo-lib.mjs';

let browser, code;
before(async () => {
  const bundle = join(mkdtempSync(join(tmpdir(), 'gc-arrkeys-')), 'grafit-card.js');
  execFileSync('python3', [`${ROOT}tools/build-card.py`, '--out', bundle, '--code-gzip-kb', '999'], { stdio: 'ignore' });
  code = readFileSync(bundle, 'utf8');
  browser = await (await loadChromium()).launch({ headless: true });
});
after(async () => { if (browser) await browser.close(); });

// a page with the bundle and one card of the family household; `arrange` switches the real Arrange on with the plan's full orders as its base
async function withCard({ tag, config, arrange = true, width = 420, dark = false }, fn) {
  const ctx = await browser.newContext({ viewport: { width: 900, height: 1000 }, locale: 'de-DE', timezoneId: 'Europe/Berlin' });
  const page = await ctx.newPage();
  try {
    await page.setContent('<!doctype html><meta charset="utf-8"><body style="margin:0"></body>');
    await page.addScriptTag({ content: code });
    await page.evaluate(async ({ tag, config, arrange, width, dark }) => {
      window.__calls = [];
      const hass = { ...demoWorld('family', {}).sync({ themes: { darkMode: dark } }), callService: async (...a) => { window.__calls.push(a); } };
      const el = document.createElement(tag);
      el.style.cssText = `display:block;width:${width}px;margin:20px`;
      el.setConfig({ type: `custom:${tag}`, _grafit_origin: 'section', ...config });
      document.body.append(el);
      el.hass = hass;
      window.__el = el;
      window.__hass = hass;
      await new Promise(r => setTimeout(r, 600));
      if (arrange) {
        const plan = el.ctx.plan, keys = {};
        for (const id of plan.roomOrder) if (plan.rooms[id]) keys[id] = plan.rooms[id].keys.slice();
        Object.assign(Arrange, { on: true, phase: 'arranging', seg: location.pathname.split('/')[1], undo: [], moved: false,
          base: { rooms: plan.roomOrder.slice(), keys, favorites: plan.home.keys.map(k => k.entity) }, pending: { rooms: null, keys: {}, favorites: null } });
        Arrange._notify();
        await new Promise(r => setTimeout(r, 400));
      }
    }, { tag, config, arrange, width, dark });
    return await fn(page);
  } finally { await ctx.close(); }
}

const ids = (page, sel) => page.evaluate(s => [...window.__el.root.querySelectorAll(s)].map(n => n.dataset.rid), sel);
// drag the key at `from` (index in the grid) to the front of the first key with the mouse
async function dragToFront(page, grid, from) {
  const keys = page.locator('grafit-room, grafit-card').locator(`${grid} > [data-rid]`);
  const a = await keys.nth(from).boundingBox(), b = await keys.nth(0).boundingBox();
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(a.x + a.width / 2 - 6, a.y + a.height / 2 - 6, { steps: 3 });
  await page.mouse.move(b.x + 4, b.y + b.height / 2, { steps: 8 });
  await page.mouse.up();
  await page.waitForTimeout(400);
}

test('a room with more keys than fit shows every key and no "+N" while arranging, none of them clipped', async () => {
  const cfg = { area: 'living' };
  const off = await withCard({ tag: 'grafit-room', config: cfg, arrange: false, width: 260 }, async page => ({
    more: await page.evaluate(() => !!window.__el.root.querySelector('.rm-more')),
    widths: await page.evaluate(() => Object.fromEntries([...window.__el.root.querySelectorAll('.rm-grid [data-rid]')].map(k => [k.dataset.rid, k.getBoundingClientRect().width]))),
    n: await page.evaluate(() => window.__el.root.querySelectorAll('.rm-grid [data-rid]').length) }));
  await withCard({ tag: 'grafit-room', config: cfg, width: 260 }, async page => {
    const m = await page.evaluate(() => {
      const r = window.__el.root, keys = [...r.querySelectorAll('.rm-grid [data-rid]')];
      return { n: keys.length, all: window.__el._room(window.__el.ctx).keys.length, more: !!r.querySelector('.rm-more'),
        clipped: [...r.querySelectorAll('.rm-grid .kn')].filter(k => k.scrollWidth > k.clientWidth + 1).length,
        widths: Object.fromEntries(keys.map(k => [k.dataset.rid, k.getBoundingClientRect().width])),
        leds: r.querySelectorAll('.rm-grid .led').length,
        grips: [...r.querySelectorAll('.rm-grid .led')].filter(l => getComputedStyle(l).maskImage !== 'none' || getComputedStyle(l).webkitMaskImage !== 'none').length,
        roles: keys.filter(k => k.getAttribute('aria-roledescription') && k.getAttribute('aria-describedby') === 'arr-help').length };
    });
    assert.ok(off.more, 'the room has keys that do not fit when it does not arrange');
    assert.equal(m.more, false, 'no "+N" while arranging');
    assert.equal(m.n, m.all, 'every key of the room');
    assert.equal(m.clipped, 0, 'no key name is clipped');
    assert.ok(m.leds > 0 && m.grips === m.leds, 'every LED is drawn as a grip');
    const same = Object.keys(off.widths);
    assert.ok(same.length > 0 && same.every(id => m.widths[id] !== undefined), 'the keys of the unarranged room are still there');
    for (const id of same) assert.ok(Math.abs(m.widths[id] - off.widths[id]) <= 1, `key ${id} keeps its width (${off.widths[id]} before, ${m.widths[id]} while arranging)`);
    assert.equal(m.roles, m.n, 'every key carries the role word and the help description');
  });
});

test('dragging the last key to the front: the grid order and Arrange.pending.keys equal the expected order', async () => {
  await withCard({ tag: 'grafit-room', config: { area: 'living' }, width: 520 }, async page => {
    const before = await ids(page, '.rm-grid > [data-rid]');
    assert.ok(before.length >= 3, 'enough keys');
    await dragToFront(page, '.rm-grid', before.length - 1);
    const want = [before[before.length - 1], ...before.slice(0, -1)];
    assert.deepEqual(await ids(page, '.rm-grid > [data-rid]'), want, 'DOM order');
    const pend = await page.evaluate(() => Arrange.pending.keys.living);
    assert.deepEqual(pend, want, 'pending order');
    assert.equal(await page.evaluate(() => window.__calls.length), 0, 'no service call');
    assert.equal(await page.evaluate(() => Sheet.isOpen()), false, 'no sheet');
  });
});

test('keyboard: Space lifts a key, ArrowLeft moves it, Space drops it', async () => {
  await withCard({ tag: 'grafit-room', config: { area: 'living' }, width: 520 }, async page => {
    const before = await ids(page, '.rm-grid > [data-rid]');
    await page.locator('grafit-room').locator(`.rm-grid > [data-rid="${before[1]}"]`).focus();
    await page.keyboard.press('Space');
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('Space');
    await page.waitForTimeout(300);
    assert.deepEqual(await page.evaluate(() => Arrange.pending.keys.living.slice(0, 2)), [before[1], before[0]]);
  });
});

test('lights view: moving a light leaves the non-light keys at their slots', async () => {
  await withCard({ tag: 'grafit-room', config: { area: 'living', kinds: ['light'] }, width: 520 }, async page => {
    const shown = await ids(page, '.rm-grid > [data-rid]');
    const full = await page.evaluate(() => Arrange.base.keys.living.slice());
    assert.ok(shown.length >= 2 && shown.length < full.length, `the demo room has two lights beside other keys: ${shown}/${full}`);
    await dragToFront(page, '.rm-grid', shown.length - 1);
    const pend = await page.evaluate(() => Arrange.pending.keys.living);
    const set = new Set(shown);
    assert.deepEqual(pend.map((id, i) => (set.has(id) ? null : id)), full.map(id => (set.has(id) ? null : id)), 'the other keys keep their slots');
    assert.deepEqual(pend.filter(id => set.has(id)), [shown[shown.length - 1], ...shown.slice(0, -1)]);
  });
});

test('an arranged room keeps the stored key order, an unarranged one still sorts live', async () => {
  const order = async cfg => withCard({ tag: 'grafit-room', config: { area: 'living', ...cfg }, arrange: false, width: 520 }, async page => ({
    shown: await ids(page, '.rm-grid > [data-rid]'), plan: await page.evaluate(() => window.__el._room(window.__el.ctx).keys.slice()),
    arranged: await page.evaluate(() => !!window.__el._room(window.__el.ctx).arranged) }));
  const auto = await order({});
  const turned = auto.plan.slice().reverse();
  const kept = await order({ layout: { keys: { living: turned } } });
  assert.equal(kept.arranged, true);
  assert.deepEqual(kept.shown, kept.plan.filter(id => kept.shown.includes(id)), 'the plan order, no live sort');
  assert.equal(auto.arranged, false);
});

// the Home key row: a stand-in for the phase filter (the demo clock decides which keys a phase has) so some keys are of another phase
const home = { tag: 'grafit-card', config: { view: 'home' }, width: 520 };
test('Home key row: keys of another phase show faded with the hint line, and the row moves', async () => {
  await withCard(home, async page => {
    await page.evaluate(() => {
      const el = window.__el, keep = el.ctx.plan.home.keys.slice(0, 2);
      el.homeKeyRefs = () => keep;
      el.invalidate();
    });
    await page.waitForTimeout(500);
    const m = await page.evaluate(() => {
      const r = window.__el.root, keys = [...r.querySelectorAll('.homekeys > [data-rid]')];
      return { n: keys.length, all: window.__el.ctx.plan.home.keys.length, faded: keys.filter(k => k.style.opacity === '0.55').length,
        note: !!r.querySelector('.arr-note'), more: !!r.querySelector('.homekeys > .homemore') };
    });
    assert.equal(m.n, m.all, 'every key of the row whatever the phase');
    assert.ok(m.n > 2, 'the demo row has keys beyond the stand-in phase');
    assert.equal(m.faded, m.n - 2);
    assert.equal(m.note, true);
    assert.equal(m.more, false);
    const before = await ids(page, '.homekeys > [data-rid]');
    await dragToFront(page, '.homekeys', before.length - 1);
    assert.deepEqual(await page.evaluate(() => Arrange.pending.favorites), [before[before.length - 1], ...before.slice(0, -1)]);
    assert.equal(await page.evaluate(() => window.__calls.length), 0);
  });
});

test('Home key row: no faded key and no hint line when every key belongs to the phase', async () => {
  await withCard(home, async page => {
    await page.evaluate(() => { const el = window.__el, all = el.ctx.plan.home.keys; el.homeKeyRefs = () => all; el.invalidate(); });
    await page.waitForTimeout(500);
    const m = await page.evaluate(() => ({ note: !!window.__el.root.querySelector('.arr-note'), faded: window.__el.root.querySelectorAll('.homekeys [style*="opacity"]').length }));
    assert.deepEqual(m, { note: false, faded: 0 });
  });
});

test('the legacy Home key hold (HomeView.holdDown) is inert while the card arranges and acts when it does not', async () => {
  await withCard({ tag: 'grafit-room', config: { area: 'living' }, arrange: false }, async page => {
    const r = await page.evaluate(() => {
      const run = arr => {
        let listeners = 0;
        const self = { _arr: arr, root: { addEventListener() { listeners++; }, removeEventListener() {} } };
        HomeView.holdDown.call(self, { target: { closest: () => ({ dataset: { hold: 'light.x' } }) }, clientX: 0, clientY: 0, button: 0 });
        return listeners;
      };
      return { on: run(true), off: run(false) };
    });
    assert.equal(r.on, 0, 'no hold is armed while arranging');
    assert.ok(r.off > 0, 'a hold is armed otherwise');
  });
});

// a click, then Enter on a focused key of the real Home card: what reached the services and the sheet
const pressKey = async (page, how) => {
  await page.evaluate(() => { window.__calls.length = 0; });
  const key = await page.evaluate(() => {
    const k = window.__el.root.querySelector('.homekeys [data-a="key"]');
    return k ? k.dataset.p : null;
  });
  assert.ok(key, 'the Home card shows a key');
  const loc = page.locator(`grafit-card >> .homekeys [data-a="key"][data-p="${key}"]`);
  await page.evaluate(() => { window.__clicks = 0; window.__enterTaken = false; window.addEventListener('keydown', e => { if (e.key === 'Enter') window.__enterTaken = e.defaultPrevented; }); window.__el.root.addEventListener('click', e => { if (e.target.closest && e.target.closest('.homekeys [data-a="key"]')) window.__clicks++; }, true); });
  if (how === 'click') await loc.evaluate(k => k.click());
  else {
    await loc.focus();
    assert.equal(await page.evaluate(() => window.__el.root.activeElement === window.__el.root.querySelector('.homekeys [data-a="key"]')), true, 'the key has focus');
    await page.keyboard.press('Enter');
  }
  await page.waitForTimeout(500);
  return page.evaluate(() => ({ calls: window.__calls.length, sheet: Sheet.isOpen(), clicks: window.__clicks, taken: window.__enterTaken }));
};

for (const how of ['click', 'Enter']) {
  test(`Home key row: ${how} on a key calls no service and opens no sheet while arranging, and acts when not`, async () => {
    const off = await withCard({ tag: 'grafit-card', config: {}, arrange: false }, page => pressKey(page, how));
    assert.ok(off.calls > 0 || off.sheet, 'control: outside arrange mode the key acts');
    const on = await withCard({ tag: 'grafit-card', config: {} }, page => pressKey(page, how));
    // a click reaches the card guards; Enter never becomes a click, the keyboard reorder takes it (lifts the key)
    if (how === 'click') assert.ok(on.clicks > 0, 'the click reached the key, so the arrange guards are what stop it');
    else { assert.equal(on.taken, true, 'Enter is consumed by the keyboard reorder'); assert.equal(on.clicks, 0); }
    assert.deepEqual({ calls: on.calls, sheet: on.sheet }, { calls: 0, sheet: false });
  });
}

// the grip of a key is as large as the card handle's glyph (20 px), 3:1 against the key surface in every palette, in every key form (row, stacked, micro, large screen),
// on every card that shows movable keys, and the whole key (at least 44 px) is the drag target
const PALETTES = ['grafit-day', 'grafit-evening', 'grafit-night', 'grafit-dark', 'grafit-eink'];
const CARDS = [['grafit-room', { area: 'living' }, '.rm-grid [data-rid]'], ['grafit-card', {}, '.homekeys [data-a="key"]']];
// width 520 row keys, 260 narrower cells, 130 stacked, 80 micro; data-w l and xl are the large screen rules of keys.css
const FORMS = [[520, null], [260, null], [130, null], [80, null], [520, 'l'], [520, 'xl']];
for (const [tag, config, sel] of CARDS) {
  for (const [width, w] of FORMS) {
    test(`${tag} key grips are legible while arranging (width ${width}${w ? `, data-w ${w}` : ''}) in every palette: size, contrast 3:1, 44 px drag target`, async () => {
      await withCard({ tag, config, width }, async page => {
        for (const palette of PALETTES) {
          const m = await page.evaluate(async ({ palette, sel, w }) => {
            const s = window.__el.screenEl;
            s.setAttribute('data-palette', palette);
            if (w) s.setAttribute('data-w', w);
            await new Promise(r => setTimeout(r, 450));
            // the key surface fades to the new palette in .3 s (motion.css) while the grip takes the new ink at once: a timer that fires before
            // the first frame after the switch read black ink on the dark key of grafit-dark (1.21). getAnimations flushes the style first.
            await Promise.all(s.getAnimations({ subtree: true }).filter(a => a instanceof CSSTransition).map(a => a.finished.catch(() => {})));
            const parse = c => { const q = /rgba?\(([^)]+)\)/.exec(c); const p = q[1].split(/[ ,\/]+/).filter(Boolean).map(Number); return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 }; };
            const lum = c => { const f = v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }; return .2126 * f(c.r) + .7152 * f(c.g) + .0722 * f(c.b); };
            const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
            // the surface is the first opaque background up the tree
            const surface = n => { for (; n; n = n.parentElement || (n.getRootNode() && n.getRootNode().host)) { const c = parse(getComputedStyle(n).backgroundColor); if (c.a > .99) return c; } return { r: 255, g: 255, b: 255, a: 1 }; };
            return [...window.__el.root.querySelectorAll(sel)].map(k => {
              const led = k.querySelector('.led'), r = led.getBoundingClientRect(), kr = k.getBoundingClientRect();
              return { w: r.width, h: r.height, kw: kr.width, kh: kr.height, ratio: ratio(parse(getComputedStyle(led).color), surface(k)),
                grip: getComputedStyle(led).maskImage !== 'none' || getComputedStyle(led).webkitMaskImage !== 'none', inside: r.left >= kr.left - .5 && r.right <= kr.right + .5 };
            });
          }, { palette, sel, w });
          assert.ok(m.length > 0, 'the card shows keys');
          for (const g of m) {
            assert.ok(g.grip, `${palette}: the LED is a grip`);
            assert.ok(g.w >= 20 && g.h >= 20, `${palette}: grip ${g.w}x${g.h} is at least 20 px`);
            assert.ok(g.ratio >= 3, `${palette}: grip contrast ${g.ratio.toFixed(2)} is at least 3`);
            assert.ok(g.kw >= 44 && g.kh >= 44, `${palette}: key ${g.kw}x${g.kh} is a 44 px drag target`);
            assert.ok(g.inside, `${palette}: the grip sits inside its key`);
          }
        }
      });
    });
  }
}
