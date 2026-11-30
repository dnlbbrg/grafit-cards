// The strategy editor's preview (plan 2026-11-28 T10 to T12): the shared stage inside the real editor, in a real browser.
// Handy and Wand scale to the stage width, the sticky column stays inside a dialog box, an opened panel shows what it
// edits, and switching the screen never marks the config changed.
// Run: node --test tests/strategy-editor-preview.test.mjs   (needs headless Chromium, builds the card)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startBrowser, withEditor } from './lib/editor-page.mjs';

let B;
before(async () => { B = await startBrowser('stpv'); });
after(async () => { if (B) await B.close(); });

// the stage the viewer sees: scale of the frame, stage box, the head line and the pressed screen word
const STAGE = `window.__stage = async (screen, ms = 1100) => {
  const r = window.__ed.shadowRoot;
  if (screen) r.querySelector('[data-a="mode"][data-k="' + screen + '"]').click();
  await new Promise(res => setTimeout(res, ms));
  const st = r.querySelector('[data-pv]'), f = st.querySelector('.pvf'), b = st.getBoundingClientRect(), fb = f.getBoundingClientRect();
  const deep = (root, out = []) => { for (const e of root.querySelectorAll('*')) { out.push(e); if (e.shadowRoot) deep(e.shadowRoot, out); } return out; };
  const z = parseFloat((f.style.transform.match(/scale\\(([\\d.]+)\\)/) || [0, 1])[1]);
  const kn = deep(f).find(e => e.matches('.homekeys .key .kn'));
  return { z, bw: b.width, bh: b.height, view: st.dataset.view, frameBottom: fb.bottom, stageBottom: b.bottom, cards: f.children.length,
    line: (r.querySelector('[data-pvv]') || {}).textContent, head: (r.querySelector('.pvh') || {}).textContent, mode: [...r.querySelectorAll('[data-a="mode"]')].map(x => x.dataset.k + ':' + x.getAttribute('aria-pressed')),
    knPx: kn ? parseFloat(getComputedStyle(kn).fontSize) * z : 0 };
};`;
const at = (w, h, o, fn) => withEditor(B, { w, h, init: STAGE, ...o }, fn);

test('T10 Handy: the frame scales to the stage width over 390 and the first key name stays readable', async () => {
  const r = await at(976, 900, {}, async () => {
    const o = await window.__stage('phone');
    o.inner = (window.__ed.shadowRoot.querySelector('[data-pv]').clientWidth - 24) / 390;
    return o;
  });
  assert.ok(Math.abs(r.z - Math.min(1, r.inner)) <= 0.002, `scale ${r.z} vs ${r.inner}`);
  assert.ok(r.cards > 0, 'the stage is never empty');
  assert.ok(r.knPx >= 10, `first key name ${r.knPx}px`);
  assert.ok(r.bh <= 760 && r.bh >= 320, `stage height ${r.bh}`);
});

test('T10 Wand: the 960x600 frame scaled to the stage width, the stage as high as the frame', async () => {
  const r = await at(976, 900, {}, async () => {
    const o = await window.__stage('wall');
    o.inner = (window.__ed.shadowRoot.querySelector('[data-pv]').clientWidth - 24) / 960;
    return o;
  });
  assert.ok(Math.abs(r.z - r.inner) <= 0.002, `scale ${r.z} vs ${r.inner}`);
  assert.ok(Math.abs(r.bh - (600 * r.z + 24)) <= 1.5, `stage height ${r.bh} for scale ${r.z}`);
  assert.ok(r.frameBottom <= r.stageBottom + 1, 'the frame is whole inside the stage');
});

for (const w of [342, 402]) {
  test(`T10 at ${w} px: the preview is a closed panel, opened the Handy scale is min(1, inner/390)`, async () => {
    const r = await at(w, 900, {}, async () => {
      const root = window.__ed.shadowRoot, d = root.querySelector('details[data-r="preview"]'), was = d.open;
      d.open = true;
      d.dispatchEvent(new Event('toggle'));
      const o = await window.__stage();
      o.was = was; o.inner = (root.querySelector('[data-pv]').clientWidth - 24) / 390; o.side = !!root.querySelector('.pvcol');
      return o;
    });
    assert.equal(r.was, false);
    assert.equal(r.side, false, 'no side column on a phone');
    assert.ok(Math.abs(r.z - Math.min(1, r.inner)) <= 0.002, `scale ${r.z} vs ${r.inner}`);
  });
}

// the host sits in an ha-dialog like scroll box (header 64, footer 72, body 100dvh - 136): the sticky column never runs under the footer
for (const [w, h] of [[1024, 768], [1024, 600]]) {
  test(`T11 ${w}x${h}: the sticky preview column ends above the dialog footer at every scroll step`, async () => {
    const r = await at(w, h, { box: 'dialog' }, async () => {
      const body = document.getElementById('body'), out = [];
      for (const top of [0, 200, 100000]) {
        body.scrollTop = top;
        await new Promise(res => setTimeout(res, 120));
        out.push({ col: window.__ed.shadowRoot.querySelector('.pvcol').getBoundingClientRect().bottom, foot: document.getElementById('foot').getBoundingClientRect().top });
      }
      return out;
    });
    for (const x of r) assert.ok(x.col <= x.foot + 0.5, `column bottom ${x.col} runs under the footer at ${x.foot}`);
  });
}

test('T12 an opened panel shows what it edits, the head line names the view, a plain-card view falls back to home', async () => {
  const r = await at(976, 900, {}, async () => {
    const root = window.__ed.shadowRoot, open = async id => { const d = root.querySelector(`details[data-r="${id}"]`); d.open = true; d.dispatchEvent(new Event('toggle')); return window.__stage(); };
    const o = {};
    o.start = await window.__stage();
    o.rooms = await open('rooms');
    o.roomsHeadings = [...root.querySelectorAll('[data-pv] .pvh')].length;
    o.wall = await open('wall');
    o.views = await open('views');
    // touching a view row of Ansichten makes the stage show that view, or home with the fallback line
    o.touched = [];
    for (const row of root.querySelectorAll('[data-list="views"] .li[data-k]')) {
      row.click();
      const st = await window.__stage(null, 500);
      o.touched.push({ id: row.dataset.k, view: st.view, line: st.line });
    }
    return o;
  });
  assert.equal(r.start.view, 'home');
  assert.match(r.start.line, /^Ansicht: /);
  assert.equal(r.rooms.view, 'rooms');
  assert.ok(r.roomsHeadings >= 1, 'heading cards are drawn as text rows');
  assert.ok(r.rooms.cards > 0 && r.wall.cards > 0, 'the stage is never empty');
  assert.deepEqual(r.wall.mode, ['phone:false', 'wall:true']);
  assert.equal(r.wall.view, 'wall');
  assert.ok(r.touched.length >= 5);
  for (const x of r.touched) assert.ok(x.view === x.id || (x.view === 'home' && /keine Vorschau\)$/.test(x.line)), JSON.stringify(x));
  assert.ok(r.touched.some(x => x.view === x.id && x.id !== 'home'), 'at least one view row shows its own view');
});

test('T12 wall off: no screen switch, the head reads Vorschau · Handy', async () => {
  const r = await at(976, 900, { config: { type: 'custom:grafit', demo: 'family', wall: { view: false } } }, async () => {
    const o = await window.__stage();
    o.buttons = window.__ed.shadowRoot.querySelectorAll('[data-a="mode"]').length;
    return o;
  });
  assert.equal(r.buttons, 0);
  assert.match(r.head, /^Vorschau · Handy/);
  assert.ok(r.cards > 0);
});

test('switching the preview screen leaves the dirty state false: no config-changed, no form handed its data again', async () => {
  const r = await at(976, 900, {}, async () => {
    const root = window.__ed.shadowRoot, forms = () => [...root.querySelectorAll('ha-form')];
    const before = forms(), base = window.__changes.length;
    for (const m of ['wall', 'phone', 'wall']) await window.__stage(m, 500);
    return { n: before.length, changed: window.__changes.length - base, same: forms().length === before.length && forms().every((f, i) => f === before[i]) };
  });
  assert.ok(r.n >= 5, `forms present: ${r.n}`);
  assert.equal(r.changed, 0);
  assert.ok(r.same, 'the forms were rebuilt');
});

test('a real change after switching screens still marks the config changed, and the stage follows it', async () => {
  const r = await at(976, 900, {}, async () => {
    await window.__stage('wall', 400);
    window.__ed.shadowRoot.querySelector('[data-form="look_palette"]').dispatchEvent(new CustomEvent('value-changed', { detail: { value: { palette: 'ha' } }, bubbles: true, composed: true }));
    await new Promise(res => setTimeout(res, 600));
    return { changes: window.__changes.length, last: window.__changes.at(-1), mounted: window.__ed.shadowRoot.querySelector('[data-pv]').querySelectorAll('.pvf > *').length };
  });
  assert.equal(r.changes, 1);
  assert.equal(r.last.palette, 'ha');
  assert.ok(r.mounted > 0);
});
