// Strategy editor layout in a real browser: spacing of the intro, helper lines, label spacing, switch rows, QR stack,
// hidden list, merge control. HA's elements come from tests/lib/ha-standin.mjs (56 px field box, 8 px top margin of the
// multiple area picker, 24 px track of a boolean, 24 px bottom margin of a number field).
// Run: node --test tests/strategy-editor-layout.test.mjs   (needs headless Chromium, builds the card)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startBrowser, withEditor } from './lib/editor-page.mjs';

let B;
before(async () => { B = await startBrowser('sted'); });
after(async () => { if (B) await B.close(); });

// the editor on the demo family house at width w; open: panel ids opened first
const OPEN = `window.__open = async (ids) => { for (const id of ids) { const d = window.__ed.shadowRoot.querySelector('details[data-r="' + id + '"]'); if (d) d.open = true; } await new Promise(r => setTimeout(r, 250)); };`;
const at = (w, o, fn) => withEditor(B, { w, init: OPEN, ...o }, fn);
const ALL = ['views', 'rooms', 'favs', 'wall', 'look', 'hidden', 'eink'];

test('desktop: the intro and the first panel sit at normal spacing even beside a tall preview', async () => {
  const g = await at(1200, {}, () => {
    const r = window.__ed.shadowRoot;
    r.querySelector('[data-pv]').style.height = '1500px';
    const a = r.querySelector('.acts').getBoundingClientRect(), v = r.querySelector('details[data-r="views"]').getBoundingClientRect(), i = r.querySelector('.intro').getBoundingClientRect();
    return { gap: v.top - a.bottom, intro: a.top - i.bottom };
  });
  assert.ok(g.gap >= 0 && g.gap < 24, `gap between the actions and Ansichten is ${g.gap}px`);
  assert.ok(g.intro >= 0 && g.intro < 24, `gap under the intro ${g.intro}px`);
});

test('every collapsed panel has a one-line summary under its title', async () => {
  for (const w of [390, 1200]) {
    const s = await at(w, {}, () => [...window.__ed.shadowRoot.querySelectorAll('details.pn > summary')].map(d => {
      const t = d.querySelector('.pn1').getBoundingClientRect(), p = d.querySelector('.ps').getBoundingClientRect();
      return { id: d.parentNode.dataset.r, title: d.querySelector('.pn1').textContent, ps: d.querySelector('.ps').textContent, below: p.top >= t.bottom - 1, h: p.height };
    }));
    assert.ok(s.length >= 7, JSON.stringify(s));
    for (const x of s) assert.ok(x.ps && x.below && x.h <= 20.5, `${w}px: ${JSON.stringify(x)}`);
  }
});

test('favourites: the label sits above the picker, the helper below it, at the shared rhythm', async () => {
  const f = await at(390, {}, async () => {
    await window.__open(['favs']);
    const fb = window.__ed.shadowRoot.querySelector('details[data-r="favs"] .fb'), l = fb.querySelector('.fl').getBoundingClientRect(), form = fb.querySelector('ha-form').getBoundingClientRect(), h = fb.querySelector('.fh').getBoundingClientRect();
    return { lab: l.bottom, formTop: form.top, formBottom: form.bottom, helperTop: h.top, labelLeft: l.left, formLeft: form.left, helperLeft: h.left };
  });
  assert.equal(Math.round(f.formTop - f.lab), 8, 'label to field 8px');
  assert.equal(Math.round(f.helperTop - f.formBottom), 4, 'field to helper 4px');
  assert.ok(Math.abs(f.labelLeft - f.formLeft) < 1 && Math.abs(f.helperLeft - f.formLeft) < 1, 'label, field and helper share the left edge');
});

test('wall block at 390 px: the switch row has its helper below, the QR code stacks over link and Kopieren', async () => {
  const g = await at(390, {}, async () => {
    await window.__open(['wall']);
    const r = window.__ed.shadowRoot.querySelector('details[data-r="wall"]'), q = s => r.querySelector(s).getBoundingClientRect();
    return { qr: q('.qrb'), url: q('.url'), btn: q('.addr .tb'), addr: q('.addr'), sl: q('.sl'), sh: q('.sh'), overflow: r.scrollWidth - r.clientWidth };
  });
  assert.ok(g.url.top >= g.qr.bottom - 1 && g.btn.top >= g.url.bottom - 1, 'QR, then the link, then Kopieren');
  assert.ok(g.qr.left >= g.addr.left && g.url.right <= g.addr.right + 1, 'inside the address box');
  assert.equal(Math.round(g.sh.top - g.sl.bottom), 4, 'switch helper right under its label');
  assert.ok(g.overflow <= 0);
});

test('every helper line shares one font size and colour, the switch helper hugs its label', async () => {
  const s = await at(976, {}, async () => {
    await window.__open(['views', 'rooms', 'favs', 'wall', 'look', 'hidden']);
    const r = window.__ed.shadowRoot, f = e => { const c = getComputedStyle(e); return `${c.fontSize}/${c.fontWeight}/${c.color}`; };
    return [...r.querySelectorAll('.fh, .sh, .pb > .hp, .subb > .hp')].map(f);
  });
  assert.ok(s.length >= 12);
  assert.equal(new Set(s).size, 1, [...new Set(s)].join(' | '));
  assert.match(s[0], /^12px\/400\//);
});

test('hidden list at 390 px: names take the width, the action is one round icon button, no sideways scroll', async () => {
  const g = await at(390, { config: { type: 'custom:grafit', demo: 'estate' } }, async () => {
    await window.__open(['hidden']);
    const r = window.__ed.shadowRoot;
    for (const d of r.querySelectorAll('details.sub')) d.open = true;
    await new Promise(x => setTimeout(x, 200));
    const rows = [...r.querySelectorAll('details[data-r="hidden"] .li[title]')].filter(x => x.querySelector('.ib'));
    const b = rows[0].querySelector('.ib').getBoundingClientRect(), t = rows[0].querySelector('.tx').getBoundingClientRect(), row = rows[0].getBoundingClientRect();
    const pb = r.querySelector('details[data-r="hidden"] .pb');
    return { n: rows.length, bw: b.width, bh: b.height, tw: t.width, rw: row.width, radius: getComputedStyle(rows[0].querySelector('.ib')).borderRadius, border: getComputedStyle(rows[0].querySelector('.ib')).borderTopWidth, overflow: pb.scrollWidth - pb.clientWidth };
  });
  assert.ok(g.n >= 1, 'the estate has hidden devices that can be shown');
  assert.ok(g.bw >= 40 && g.bh >= 40 && g.radius === '50%' && g.border === '0px', JSON.stringify(g));
  assert.ok(g.tw > g.rw * 0.6, `name column ${g.tw} of ${g.rw}`);
  assert.ok(g.overflow <= 0);
});

test('look fields: each helper starts at its field edge, the first row of a panel is spaced from the title', async () => {
  const g = await at(976, {}, async () => {
    await window.__open(['look', 'wall']);
    const r = window.__ed.shadowRoot, out = { off: [], first: [] };
    for (const fb of r.querySelectorAll('details[data-r="look"] .fb')) out.off.push(Math.abs(fb.querySelector('.fh').getBoundingClientRect().left - fb.querySelector('ha-form').getBoundingClientRect().left));
    for (const d of r.querySelectorAll('details.pn[open]')) out.first.push(d.querySelector('.pb').firstElementChild.getBoundingClientRect().top - d.querySelector('summary').getBoundingClientRect().bottom);
    return out;
  });
  assert.ok(g.off.length === 4 && g.off.every(x => x < 1), JSON.stringify(g.off));
  assert.ok(g.first.every(x => x >= 8 && x <= 20), JSON.stringify(g.first));
});

for (const [w, cols] of [[976, 2], [342, 1]]) {
  test(`merge control at ${w} px: ${cols === 2 ? 'two equal fields side by side' : 'fields stacked at full width'}, the buttons right under them`, async () => {
    const g = await at(w, {}, async () => {
      await window.__open(['rooms']);
      const r = window.__ed.shadowRoot;
      r.querySelector('[data-a="merge-open"]').click();
      await new Promise(x => setTimeout(x, 250));
      const a = r.querySelector('[data-form="merge_from"]').getBoundingClientRect(), b = r.querySelector('[data-form="merge_into"]').getBoundingClientRect(), add = r.querySelector('[data-a="merge-add"]').getBoundingClientRect();
      const pb = r.querySelector('details[data-r="rooms"] .pb').getBoundingClientRect();
      return { a: [a.left, a.top, a.width, a.bottom], b: [b.left, b.top, b.width, b.bottom], addTop: add.top, addRight: add.right, pbRight: pb.right };
    });
    if (cols === 2) {
      assert.equal(Math.round(g.a[1]), Math.round(g.b[1]), 'both fields share one top edge');
      assert.equal(Math.round(g.a[3]), Math.round(g.b[3]), 'and one bottom edge');
      assert.ok(Math.abs(g.a[2] - g.b[2]) <= 1, 'equal widths');
    } else {
      assert.ok(g.b[1] >= g.a[3], 'stacked');
      assert.ok(g.a[2] > 250, `full width ${g.a[2]}`);
    }
    assert.ok(g.addTop >= Math.max(g.a[3], g.b[3]), 'the buttons sit under the fields');
    assert.ok(g.addRight <= g.pbRight + 0.5);
  });
}

test('switch rows: spaced from the field above, the helper right under its label, the track centred on the label line', async () => {
  const g = await at(976, {}, async () => {
    await window.__open(['look', 'wall']);
    const r = window.__ed.shadowRoot, sw = r.querySelector('details[data-r="look"] .sw'), prev = sw.previousElementSibling, sl = sw.querySelector('.sl').getBoundingClientRect(), sh = sw.querySelector('.sh').getBoundingClientRect();
    const track = sw.querySelector('ha-form').shadowRoot.querySelector('.track'), tr = track.getBoundingClientRect(), wall = r.querySelector('details[data-r="wall"] .sw');
    return { gap: sw.getBoundingClientRect().top - prev.getBoundingClientRect().bottom, help: sh.top - sl.bottom, centre: (tr.top + tr.bottom) / 2 - (sl.top + sl.bottom) / 2,
      wallFirst: wall.getBoundingClientRect().top - r.querySelector('details[data-r="wall"] summary').getBoundingClientRect().bottom, wallLabel: wall.querySelector('.sl').textContent, title: r.querySelector('details[data-r="wall"] .pn1').textContent };
  });
  assert.ok(g.gap >= 8 && g.gap <= 24, `gap above the toggle row ${g.gap}`);
  assert.equal(Math.round(g.help), 4);
  assert.ok(Math.abs(g.centre) <= 2, `track centre is ${g.centre}px off the label line`);
  assert.notEqual(g.wallLabel, g.title, 'the toggle label does not repeat the panel title');
  assert.ok(g.wallFirst >= 8 && g.wallFirst <= 20);
});
