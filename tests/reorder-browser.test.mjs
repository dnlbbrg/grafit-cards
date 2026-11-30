// reorderAttach (card/src/17-reorder.js) in Chromium on a plain shadow-root list and grid: pointer drag by handle, touch hold,
// swipe, keyboard, Alt+Arrow, autoscroll, focus, detach. Run: node --test tests/reorder-browser.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../card/src/17-reorder.js', import.meta.url), 'utf8');
let browser, page;
before(async () => {
  try {
    const { chromium } = await import('playwright-core');
    browser = await chromium.launch({ headless: true });
    page = await browser.newPage({ viewport: { width: 600, height: 700 } });
  } catch (e) { browser = null; }
});
after(async () => { if (browser) await browser.close(); });

// builds a shadow-root list (or grid) of `n` rows with handles and attaches the primitive; results land in window.__c and window.__say
async function setup(cfg) {
  await page.setContent('<body style="margin:0"><div id="host"></div></body>');
  await page.addScriptTag({ content: src });
  await page.evaluate(cfg => {
    const sr = document.getElementById('host').attachShadow({ mode: 'open' });
    const grid = cfg.layout === 'grid';
    sr.innerHTML = `<style>.box{${cfg.box ? 'height:400px;overflow-y:auto;' : ''}}
      .list{${grid ? 'display:grid;grid-template-columns:repeat(3,100px);gap:10px' : ''}}
      .li{display:flex;gap:8px;align-items:center;height:${grid ? 60 : 48}px;margin-bottom:${grid ? 0 : 4}px;background:#eee;position:relative}
      .hd{width:40px;height:40px}</style><div class="box"><div class="list">` +
      Array.from({ length: cfg.n }, (_, i) => `<div class="li" data-k="k${i}" data-name="Row ${i}"><button class="hd" aria-label="Row ${i}">::</button><span>Row ${i}</span></div>`).join('') + '</div></div>';
    window.__c = []; window.__say = [];
    const list = sr.querySelector('.list');
    window.__list = list;
    window.__detach = reorderAttach(list, {
      items: () => [...list.querySelectorAll('.li[data-k]')], idOf: el => el.dataset.k, labelOf: el => el.dataset.name,
      handleOf: el => el.querySelector('.hd'), layout: cfg.layout, cols: () => 3, hold: cfg.hold,
      commit: o => window.__c.push(o.join()), announce: s => window.__say.push(s), t: k => ({ 'arrange.say_lift': 'lift {name} {i}/{n}', 'arrange.say_drop': 'drop {name} {i}', 'arrange.say_move': 'move {name} {i}', 'arrange.say_cancel': 'cancel {name} {i}' }[k] || k),
    });
  }, cfg);
}
const names = () => page.evaluate(() => [...window.__list.querySelectorAll('.li')].map(e => e.dataset.k).join());
const where = (sel, i = 0) => page.evaluate(([s, i]) => { const r = window.__list.querySelectorAll(s)[i].getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, [sel, i]);
const commits = () => page.evaluate(() => window.__c);
const lifted = () => page.evaluate(() => !!window.__list.querySelector('[data-arr=lifted]'));
const touch = (type, x, y, sel = '.hd', i = 0) => page.evaluate(([type, x, y, sel, i]) => {
  const el = window.__list.querySelectorAll(sel)[i];
  el.dispatchEvent(new PointerEvent(type, { bubbles: true, composed: true, cancelable: true, pointerId: 7, pointerType: 'touch', isPrimary: true, clientX: x, clientY: y, button: 0 }));
}, [type, x, y, sel, i]);
const sleep = ms => new Promise(r => setTimeout(r, ms));

test('pointer drag by the handle moves a row and commits the new order once', async t => {
  if (!browser) return t.skip('no Chromium');
  await setup({ n: 4, layout: 'list', hold: 0 });
  const a = await where('.hd', 0), c = await where('.hd', 2);
  await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(a.x, a.y + 20, { steps: 3 });
  assert.ok(await lifted(), 'lifted after the drag distance');
  await page.mouse.move(c.x, c.y + 10, { steps: 6 });
  await page.mouse.up();
  assert.deepEqual(await commits(), ['k1,k2,k0,k3']);
  assert.equal(await names(), 'k1,k2,k0,k3');
  assert.equal(await lifted(), false);
});

test('a drag that starts on the row and not on the handle does nothing when hold is 0', async t => {
  if (!browser) return t.skip('no Chromium');
  await setup({ n: 4, layout: 'list', hold: 0 });
  const a = await where('span', 0), c = await where('.hd', 3);
  await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(c.x, c.y, { steps: 8 }); await page.mouse.up();
  assert.deepEqual(await commits(), []);
  assert.equal(await names(), 'k0,k1,k2,k3');
});

test('a drop on the start slot commits nothing', async t => {
  if (!browser) return t.skip('no Chromium');
  await setup({ n: 3, layout: 'list', hold: 0 });
  const a = await where('.hd', 1);
  await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(a.x, a.y + 8, { steps: 3 }); await page.mouse.up();
  assert.deepEqual(await commits(), []);
});

test('touch on an item with hold 400 lifts after the hold and drags', async t => {
  if (!browser) return t.skip('no Chromium');
  await setup({ n: 4, layout: 'list', hold: 400 });
  const a = await where('span', 0), c = await where('span', 2);
  await touch('pointerdown', a.x, a.y, 'span', 0);
  await sleep(250);
  assert.equal(await lifted(), false, 'not lifted before the hold');
  await sleep(250);
  assert.ok(await lifted(), 'lifted after the hold');
  for (let s = 1; s <= 6; s++) await touch('pointermove', a.x, a.y + (c.y + 12 - a.y) * s / 6, 'span', 0);
  await touch('pointerup', c.x, c.y + 12, 'span', 0);
  assert.deepEqual(await commits(), ['k1,k2,k0,k3']);
});

test('a touch swipe before the hold ends scrolls instead: no lift, no commit', async t => {
  if (!browser) return t.skip('no Chromium');
  await setup({ n: 4, layout: 'list', hold: 400 });
  const a = await where('span', 0);
  await touch('pointerdown', a.x, a.y, 'span', 0);
  await touch('pointermove', a.x, a.y + 30, 'span', 0);
  await sleep(500);
  assert.equal(await lifted(), false);
  await touch('pointerup', a.x, a.y + 30, 'span', 0);
  assert.deepEqual(await commits(), []);
});

test('keyboard: Space lifts, Arrow moves, Space drops; Escape restores; focus stays on the handle', async t => {
  if (!browser) return t.skip('no Chromium');
  await setup({ n: 4, layout: 'list', hold: 0 });
  await page.evaluate(() => window.__list.querySelectorAll('.hd')[0].focus());
  await page.keyboard.press('Space');
  assert.equal(await page.evaluate(() => window.__list.querySelector('.hd[aria-pressed=true]') !== null), true);
  await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowDown');
  assert.equal(await names(), 'k1,k2,k0,k3');
  assert.equal(await page.evaluate(() => window.__list.getRootNode().activeElement === window.__list.querySelectorAll('.hd')[2]), true, 'focus follows the moved handle');
  await page.keyboard.press('Space');
  assert.deepEqual(await commits(), ['k1,k2,k0,k3']);
  assert.equal(await page.evaluate(() => window.__say.join('|')), 'lift Row 0 1/4|move Row 0 2|move Row 0 3|drop Row 0 3');
  // Escape on a second lift
  await page.keyboard.press('Space'); await page.keyboard.press('ArrowUp'); await page.keyboard.press('ArrowUp');
  assert.equal(await names(), 'k0,k1,k2,k3');
  await page.keyboard.press('Escape');
  assert.equal(await names(), 'k1,k2,k0,k3');
  assert.deepEqual(await commits(), ['k1,k2,k0,k3'], 'no second commit');
  assert.equal(await page.evaluate(() => window.__list.getRootNode().activeElement === window.__list.querySelectorAll('.hd')[2]), true);
});

test('keyboard on a grid of 3 columns: Down is three places, Left one', async t => {
  if (!browser) return t.skip('no Chromium');
  await setup({ n: 6, layout: 'grid', hold: 0 });
  await page.evaluate(() => window.__list.querySelectorAll('.hd')[0].focus());
  await page.keyboard.press('Space'); await page.keyboard.press('ArrowDown');
  assert.equal(await names(), 'k1,k2,k3,k0,k4,k5');
  await page.keyboard.press('ArrowRight'); await page.keyboard.press('End');
  assert.equal(await names(), 'k1,k2,k3,k4,k5,k0');
  await page.keyboard.press('Space');
  assert.deepEqual(await commits(), ['k1,k2,k3,k4,k5,k0']);
});

test('pointer drag on a grid moves a key across rows', async t => {
  if (!browser) return t.skip('no Chromium');
  await setup({ n: 6, layout: 'grid', hold: 0 });
  const a = await where('.hd', 0), d = await where('.li', 4);
  await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(a.x + 6, a.y + 6, { steps: 2 });
  await page.mouse.move(d.x + 20, d.y, { steps: 8 }); await page.mouse.up();
  assert.deepEqual(await commits(), ['k1,k2,k3,k4,k0,k5']);
});

test('Alt+ArrowUp on a focused handle moves one place without lifting', async t => {
  if (!browser) return t.skip('no Chromium');
  await setup({ n: 4, layout: 'list', hold: 0 });
  await page.evaluate(() => window.__list.querySelectorAll('.hd')[2].focus());
  await page.keyboard.press('Alt+ArrowUp');
  assert.deepEqual(await commits(), ['k0,k2,k1,k3']);
  assert.equal(await names(), 'k0,k2,k1,k3');
  assert.equal(await lifted(), false);
  assert.equal(await page.evaluate(() => window.__list.getRootNode().activeElement === window.__list.querySelectorAll('.hd')[1]), true);
});

test('dragging near the bottom edge of a 400px scroll box scrolls it', async t => {
  if (!browser) return t.skip('no Chromium');
  await setup({ n: 30, layout: 'list', hold: 0, box: true });
  const a = await where('.hd', 0);
  await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(a.x, a.y + 10, { steps: 2 });
  await page.mouse.move(a.x, 395, { steps: 4 });
  await sleep(600);
  const top = await page.evaluate(() => window.__list.parentNode.scrollTop);
  assert.ok(top > 60, `scrolled ${top}`);
  await page.mouse.up();
  const c = JSON.parse('[' + (await commits())[0].split(',').map(x => `"${x}"`).join() + ']');
  assert.ok(c.indexOf('k0') > 3, 'the row moved down with the scroll');
});

test('detach removes every listener: no lift and no commit afterwards, an open lift is cancelled', async t => {
  if (!browser) return t.skip('no Chromium');
  await setup({ n: 4, layout: 'list', hold: 0 });
  const a = await where('.hd', 0), c = await where('.hd', 2);
  await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(a.x, a.y + 20, { steps: 3 });
  await page.evaluate(() => window.__detach());
  assert.equal(await lifted(), false);
  await page.mouse.move(c.x, c.y, { steps: 4 }); await page.mouse.up();
  await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(c.x, c.y, { steps: 6 }); await page.mouse.up();
  await page.evaluate(() => window.__list.querySelectorAll('.hd')[0].focus());
  await page.keyboard.press('Space'); await page.keyboard.press('ArrowDown'); await page.keyboard.press('Space');
  await page.keyboard.press('Alt+ArrowDown');
  assert.deepEqual(await commits(), []);
  assert.equal(await names(), 'k0,k1,k2,k3');
});
