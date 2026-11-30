// The shared preview stage (card/src/82b-editor-preview.js) in a real browser (headless Chromium, the built bundle):
// scale and fixed stage height, the Wand frame, legible text, heading rows, the fallback of a view without Grafit cards,
// inert preview cards, no jump while a dialog-like box scrolls, debounce with stale builds dropped, contain mode.
// Run: node --test tests/editor-preview-browser.test.mjs   (builds the card)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadChromium, ROOT } from '../tools/demo-lib.mjs';

let browser, code;
before(async () => {
  const bundle = join(mkdtempSync(join(tmpdir(), 'gc-edpv-')), 'grafit-card.js');
  execFileSync('python3', [`${ROOT}tools/build-card.py`, '--out', bundle, '--code-gzip-kb', '999'], { stdio: 'ignore' });
  code = readFileSync(bundle, 'utf8');
  browser = await (await loadChromium()).launch({ headless: true });
});
after(async () => { if (browser) await browser.close(); });

// A dialog-like scroll box (header 64, footer 72, body 100dvh - 136) around a long column and a sticky column that
// holds the stage, as the editor sits in HA's dialog. fn runs in the page with window.__pv, window.__stage, window.__box.
async function run(w, h, stageW, mode, fn, { height } = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, locale: 'de-DE', timezoneId: 'Europe/Berlin' });
  const page = await ctx.newPage();
  try {
    await page.clock.setFixedTime(new Date('2026-11-29T23:28:00+01:00'));   // the card reads the time of day: pin the night phase
    await page.setContent(`<!doctype html><meta charset="utf-8"><body style="margin:0;--ge-s2:8px;--ge-s4:16px;--secondary-background-color:#eee;--primary-background-color:#fafafa">
      <div style="height:64px"></div><div id="box" style="height:calc(100dvh - 136px);overflow:auto;position:relative"><div style="display:flex;align-items:flex-start;gap:16px">
      <div style="flex:1;height:2400px"></div><div id="col" style="position:sticky;top:0;width:${stageW}px"><div id="stage" style="width:${stageW}px"></div></div></div></div><div style="height:72px"></div></body>`);
    await page.addScriptTag({ content: code });
    await page.evaluate(({ mode, height }) => {
      window.__gen = 0;
      const gen = GrafitViewStrategy.generate;
      GrafitViewStrategy.generate = async (...a) => {
        window.__gen++;
        const v = await gen.apply(GrafitViewStrategy, a);
        // the view strategy marks the Home main card for the wizard (plan §5.2); the preview must strip it
        if (window.__setup) for (const c of v.sections ? v.sections.flatMap(s => s.cards) : []) { c._grafit_setup = 1; for (const k of c.cards || []) k._grafit_setup = 1; }
        return v;
      };
      window.__cfg = [];
      for (const tag of ['grafit-card', 'grafit-room']) {
        const proto = customElements.get(tag).prototype, set = proto.setConfig;
        proto.setConfig = function (c) { window.__cfg.push(c); return set.call(this, c); };
      }
      window.__stage = document.getElementById('stage'); window.__box = document.getElementById('box');
      window.__raw = { type: 'custom:grafit', demo: 'family', wall: { view: true } };
      window.__pv = edPreview(window.__stage, { hass: { states: {}, locale: { language: 'de' } }, mode, height,
        t: (k, v) => (k === 'strategy.pv_fallback' ? `Ansicht: Startseite (für ${v.view} gibt es keine Vorschau)` : k === 'strategy.pv_loading' ? 'Vorschau wird gebaut' : k) });
    }, { mode, height });
    return await page.evaluate(fn);
  } finally { await ctx.close(); }
}
const settle = ms => new Promise(r => setTimeout(r, ms));
const upd = `(async (screen, view) => { const r = await window.__pv.update({ raw: window.__raw, view, screen }); await new Promise(x => setTimeout(x, 900)); return r; })`;

test('Handy: scale 336/390, fixed stage height that content cannot change, rooms heading rows', async () => {
  const r = await run(1024, 900, 360, 'scroll', async () => {
    const res = await window.__pv.update({ raw: window.__raw, view: 'rooms', screen: 'phone' });
    await new Promise(x => setTimeout(x, 900));
    const st = window.__stage, f = st.querySelector('.pvf'), h0 = st.getBoundingClientRect().height;
    const z = new DOMMatrix(getComputedStyle(f).transform).a;
    const heads = [...st.querySelectorAll('.pvh')].map(e => e.textContent);
    const inner = document.createElement('div'); inner.style.height = '1000px'; f.append(inner);
    await new Promise(x => setTimeout(x, 200));
    return { res, z, h0, h1: st.getBoundingClientRect().height, want: Math.min(720, Math.max(320, innerHeight - 320)), heads, cards: f.querySelectorAll('grafit-columns,grafit-room,grafit-card').length,
      sizerH: st.querySelector('.pvz').getBoundingClientRect().height, fh: f.offsetHeight };
  });
  assert.ok(Math.abs(r.z - 336 / 390) < 0.002, `scale ${r.z}`);
  assert.ok(Math.abs(r.h0 - r.want) <= 1 && Math.abs(r.h1 - r.h0) <= 1, `stage height ${r.h0} then ${r.h1}, want ${r.want}`);
  assert.ok(r.heads.length > 0 && r.heads.every(Boolean), 'heading cards are text rows');
  assert.ok(r.cards > 0, 'grafit cards are mounted');
  assert.ok(Math.abs(r.sizerH - r.fh * r.z) <= 1, 'the sizer follows the content height');
  assert.equal(r.res.view, 'rooms');
});

test('Wand: frame 960x600, stage 234, card fills the frame, clock 7px and Handy key name 10px legible', async () => {
  const wall = await run(1024, 900, 360, 'scroll', async () => {
    await window.__pv.update({ raw: window.__raw, view: 'wall', screen: 'wall' });
    await new Promise(x => setTimeout(x, 1500));
    const st = window.__stage, f = st.querySelector('.pvf'), c = f.querySelector('grafit-card');
    const z = new DOMMatrix(getComputedStyle(f).transform).a, fb = f.getBoundingClientRect(), cb = c.getBoundingClientRect();
    const deep = (root, out = []) => { for (const e of root.querySelectorAll('*')) { out.push(e); if (e.shadowRoot) deep(e.shadowRoot, out); } return out; };
    const digits = deep(c.shadowRoot).find(e => e.matches('.digits'));
    return { z, h: st.getBoundingClientRect().height, fw: f.offsetWidth, fh: f.offsetHeight, gap: Math.abs(fb.bottom - cb.bottom), clock: digits ? parseFloat(getComputedStyle(digits).fontSize) * z : 0 };
  });
  assert.ok(Math.abs(wall.z - 0.35) < 0.002);
  assert.ok(Math.abs(wall.h - 234) <= 1, `stage ${wall.h}`);
  assert.equal(wall.fw, 960); assert.equal(wall.fh, 600);
  assert.ok(wall.gap <= 1, `wall card ends ${wall.gap}px above the frame bottom`);
  assert.ok(wall.clock >= 7, `clock label ${wall.clock}px`);
  const phone = await run(1024, 900, 360, 'scroll', async () => {
    await window.__pv.update({ raw: window.__raw, view: 'home', screen: 'phone' });
    await new Promise(x => setTimeout(x, 1500));
    const f = window.__stage.querySelector('.pvf'), z = new DOMMatrix(getComputedStyle(f).transform).a;
    const deep = (root, out = []) => { for (const e of root.querySelectorAll('*')) { out.push(e); if (e.shadowRoot) deep(e.shadowRoot, out); } return out; };
    const key = deep(f).find(e => e.matches('.key .name, .kn'));
    return { z, key: key ? parseFloat(getComputedStyle(key).fontSize) * z : 0 };
  });
  assert.ok(phone.key >= 10, `first key name ${phone.key}px`);
});

test('a view without Grafit cards falls back to home with the line; preview cards are stamped, inert and never set up', async () => {
  const r = await run(1024, 900, 360, 'scroll', async () => {
    window.__setup = true;
    const res = await window.__pv.update({ raw: window.__raw, view: 'system', screen: 'phone' });
    await new Promise(x => setTimeout(x, 900));
    const f = window.__stage.querySelector('.pvf');
    return { res, view: window.__stage.dataset.view, inert: f.hasAttribute('inert'), pe: getComputedStyle(f).pointerEvents, cfg: window.__cfg.slice() };
  });
  assert.equal(r.res.view, 'home');
  assert.equal(r.res.note, 'Ansicht: Startseite (für system gibt es keine Vorschau)');
  assert.equal(r.view, 'home');
  assert.ok(r.inert && r.pe === 'none');
  assert.ok(r.cfg.length > 0);
  assert.ok(r.cfg.every(c => c._grafit_preview === 1), 'every card config carries _grafit_preview');
  assert.ok(r.cfg.every(c => !('_grafit_setup' in c)), 'no card config keeps _grafit_setup');
});

test('the stage is never empty: the loading line shows until a card is mounted', async () => {
  const r = await run(1024, 900, 360, 'scroll', async () => {
    const msg = window.__stage.querySelector('.pvm'), before = { text: msg.textContent, shown: getComputedStyle(msg).display };
    await window.__pv.update({ raw: window.__raw, view: 'home', screen: 'phone' });
    return { before, after: getComputedStyle(msg).display };
  });
  assert.equal(r.before.text, 'Vorschau wird gebaut');
  assert.notEqual(r.before.shown, 'none');
  assert.equal(r.after, 'none');
});

for (const [w, h] of [[1024, 768], [1024, 600]]) {
  test(`no jump at ${w}x${h}: scroll the dialog box and the screen, scale, height and place stay, the column stays in the box`, async () => {
    const r = await run(w, h, 360, 'scroll', async () => {
      await window.__pv.update({ raw: window.__raw, view: 'home', screen: 'phone' });
      await new Promise(x => setTimeout(x, 900));
      const st = window.__stage, f = st.querySelector('.pvf'), box = window.__box, col = document.getElementById('col'), pvs = st.querySelector('.pvs');
      const snap = () => ({ tf: getComputedStyle(f).transform, h: st.getBoundingClientRect().height, top: Math.round(st.getBoundingClientRect().top), colBottom: col.getBoundingClientRect().bottom, boxBottom: box.getBoundingClientRect().bottom, boxTop: box.getBoundingClientRect().top });
      const spacer = document.createElement('div'); f.append(spacer);
      const out = [snap()];
      for (let i = 1; i <= 20; i++) {
        box.scrollBy(0, 100); pvs.scrollTop = i * 30; spacer.style.height = `${i}px`;   // the screen changes height: the observer runs layout again
        await new Promise(x => requestAnimationFrame(() => requestAnimationFrame(x)));
        out.push(snap());
      }
      return out;
    });
    for (const s of r) {
      assert.equal(s.tf, r[0].tf); assert.ok(Math.abs(s.h - r[0].h) <= 0.5);
      assert.ok(s.colBottom <= s.boxBottom + 0.5, `column bottom ${s.colBottom} over box bottom ${s.boxBottom}`);
    }
    assert.equal(r[r.length - 1].top, r[r.length - 2].top);
    assert.equal(r[r.length - 1].top, r[r.length - 1].boxTop);
  });
}

test('a burst of updates builds once, the stale ones resolve as dropped', async () => {
  const r = await run(1024, 900, 360, 'scroll', async () => {
    const a = window.__pv.update({ raw: window.__raw, view: 'home', screen: 'phone' });
    const b = window.__pv.update({ raw: window.__raw, view: 'rooms', screen: 'phone' });
    const c = window.__pv.update({ raw: window.__raw, view: 'home', screen: 'phone', name: 'x' });
    const all = await Promise.all([a, b, c]);
    return { gen: window.__gen, stale: all.map(x => !!x.stale), view: window.__stage.dataset.view };
  });
  assert.deepEqual(r.stale, [true, true, false]);
  assert.equal(r.gen, 1);
});

test('contain mode: a tablet frame is scaled to fit the stage width and height, a clipped strip to the width only', async () => {
  const fit = await run(1024, 900, 500, 'contain', async () => {
    window.__stage.style.height = '300px';
    await window.__pv.update({ raw: window.__raw, view: 'home', screen: 'tablet' });
    await new Promise(x => setTimeout(x, 900));
    const f = window.__stage.querySelector('.pvf'), b = f.getBoundingClientRect(), s = window.__stage.getBoundingClientRect();
    return { w: b.width, h: b.height, sw: s.width, sh: s.height };
  });
  assert.ok(fit.w <= fit.sw - 24 + 0.5 && fit.h <= fit.sh - 24 + 0.5, `frame ${fit.w}x${fit.h} in stage ${fit.sw}x${fit.sh}`);
  const strip = await run(1024, 900, 358, 'contain', async () => {
    window.__stage.remove();
    const s = document.createElement('div'); s.style.cssText = 'width:358px;height:200px'; document.body.append(s);
    const pv = edPreview(s, { hass: { states: {}, locale: { language: 'de' } }, mode: 'contain', clip: true });
    await pv.update({ raw: window.__raw, view: 'home', screen: 'phone' });
    await new Promise(x => setTimeout(x, 900));
    const f = s.querySelector('.pvf'), z = new DOMMatrix(getComputedStyle(f).transform).a;
    return { z, fade: !!s.querySelector('.pvx'), sh: s.getBoundingClientRect().height };
  });
  assert.ok(Math.abs(strip.z - 334 / 390) < 0.002, `strip scale ${strip.z}`);
  assert.ok(strip.fade && strip.sh === 200);
});

for (const [w, h] of [[1024, 768], [820, 1180]]) {
  test(`wall preview at night in a ${w}x${h} window: the clock is one line and the screen fills the 960x600 frame`, async () => {
    const r = await run(w, h, 700, 'contain', async () => {
      window.__stage.style.height = '500px';
      await window.__pv.update({ raw: window.__raw, view: 'wall', screen: 'wall' });
      await new Promise(x => setTimeout(x, 1500));
      const f = window.__stage.querySelector('.pvf'), c = f.querySelector('grafit-card'), sc = c.shadowRoot.querySelector('.screen');
      const digits = sc.querySelector('.digits'), z = new DOMMatrix(getComputedStyle(f).transform).a, fs = parseFloat(getComputedStyle(digits).fontSize);
      return { lines: digits.getBoundingClientRect().height / z / fs, screenH: sc.getBoundingClientRect().height / z, frameH: f.offsetHeight, host: sc.dataset.host, text: digits.textContent };
    });
    assert.equal(r.text, '23:28');
    assert.ok(r.lines < 1.2, `clock wraps: ${r.lines} lines of digits`);
    assert.ok(r.screenH <= r.frameH + 1, `screen ${r.screenH}px in a ${r.frameH}px frame`);
    assert.equal(r.host, 'panel');
  });
}

test('contain mode with clip: a tall page is scaled to the stage width (never a narrow strip), the wall frame is fitted whole', async () => {
  const r = await run(1024, 900, 700, 'contain', async () => {
    window.__stage.remove();
    const s = document.createElement('div'); s.style.cssText = 'width:700px;height:400px'; document.body.append(s);
    const pv = edPreview(s, { hass: { states: {}, locale: { language: 'de' } }, mode: 'contain', clip: true });
    const scale = async (view, screen) => {
      await pv.update({ raw: window.__raw, view, screen });
      await new Promise(x => setTimeout(x, 1200));
      return { z: new DOMMatrix(getComputedStyle(s.querySelector('.pvf')).transform).a, fade: getComputedStyle(s.querySelector('.pvx')).display };
    };
    return { tablet: await scale('rooms', 'tablet'), wall: await scale('wall', 'wall') };
  });
  assert.ok(Math.abs(r.tablet.z - 676 / 820) < 0.002, `tablet scale ${r.tablet.z}`);
  assert.notEqual(r.tablet.fade, 'none');
  assert.ok(Math.abs(r.wall.z - 376 / 600) < 0.002, `wall scale ${r.wall.z}`);
  assert.equal(r.wall.fade, 'none');
});

test('the stage is always in one state: an error with a retry button that builds again, an empty line for zero cards, and the retry key', async () => {
  const r = await run(1024, 900, 360, 'scroll', async () => {
    const st = window.__stage, gen = GrafitViewStrategy.generate, seen = [];
    const snap = () => ({ state: st.dataset.state, frame: !!st.querySelector('.pvf'), msg: st.querySelector('.pvm').textContent });
    const build = async () => { await window.__pv.update({ raw: window.__raw, view: 'home', screen: 'phone' }); await new Promise(x => setTimeout(x, 400)); };
    GrafitViewStrategy.generate = () => { throw new Error('x'); };
    await build(); seen.push(snap());
    const retry = st.querySelector('.pvr');
    GrafitViewStrategy.generate = gen;
    retry.click(); await new Promise(x => setTimeout(x, 900)); seen.push(snap());
    GrafitViewStrategy.generate = async () => ({ type: 'sections', sections: [{ cards: [] }] });
    window.__pv.update({ raw: { ...window.__raw, title: 'other' }, view: 'home', screen: 'phone' }); await new Promise(x => setTimeout(x, 600)); seen.push(snap());
    return seen;
  });
  assert.deepEqual(r.map(s => s.state), ['error', 'content', 'empty']);
  assert.equal(r[0].frame, false, 'no stale picture under the error');
  assert.match(r[0].msg, /pv_error/);
  assert.ok(r[2].msg.length > 0, 'the empty line has text');
});

test('phase pins the day phase of the drawn cards and only on preview cards', async () => {
  const r = await run(1024, 900, 360, 'scroll', async () => {
    const out = [];
    for (const phase of ['evening', 'morning']) {
      await window.__pv.update({ raw: window.__raw, view: 'home', screen: 'phone', phase });
      await new Promise(x => setTimeout(x, 900));
      const find = root => { for (const e of root.querySelectorAll('*')) { if (e.matches && e.matches('.screen[data-phase]')) return e; if (e.shadowRoot) { const f = find(e.shadowRoot); if (f) return f; } } return null; };
      out.push(find(window.__stage).getAttribute('data-phase'));
    }
    return out;
  });
  assert.deepEqual(r, ['evening', 'morning']);
});
