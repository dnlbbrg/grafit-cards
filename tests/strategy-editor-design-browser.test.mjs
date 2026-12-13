// The editor design (plan 2026-11-28 §9.2, T1 to T7 and T14, T15): static rules on the CSS, then the real editor in Chromium
// on the demo family house with the HA stand-in (tests/lib/ha-standin.mjs). Each test says what it guards in its first line.
// Run: node --test tests/strategy-editor-design-browser.test.mjs   (needs headless Chromium, builds the card)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { startBrowser, withEditor } from './lib/editor-page.mjs';
import { collectEditorAudit } from '../tools/lib/editor-audit.mjs';

let B;
before(async () => { B = await startBrowser('stdes'); });
after(async () => { if (B) await B.close(); });

// the two CSS template literals, read from the source (they hold no interpolation)
const cssOf = (file, name) => readFileSync(new URL(`../card/src/${file}`, import.meta.url), 'utf8').match(new RegExp(`const ${name} = \`([^\`]*)\``))[1];
const CSS = { ui: cssOf('82a-editor-ui.js', 'ED_UI_CSS'), ed: cssOf('83-strategy-editor.js', 'STRAT_ED_CSS') };
const ALL = ['views', 'home', 'rooms', 'favs', 'wall', 'look', 'hidden', 'eink'];
const OPEN = `window.__open = async (ids) => { for (const id of ids) { const d = window.__ed.shadowRoot.querySelector('details[data-r="' + id + '"]'); if (d) d.open = true; } await new Promise(r => setTimeout(r, 300)); };`;
const at = (w, o, fn) => withEditor(B, { w, init: OPEN, ...o }, fn);

// ---------- T1: the static rules ----------
test('T1 every margin, padding and gap is 0, auto or a step of the scale; font sizes 12/13/14/16, weights up to 600', () => {
  for (const [name, css] of Object.entries(CSS)) {
    const decls = [...css.matchAll(/(?:^|[;{}\s])((?:margin|padding|gap|row-gap|column-gap)(?:-(?:top|right|bottom|left))?)\s*:\s*([^;}]+)/g)];
    assert.ok(decls.length > 20, `${name}: rules found`);
    for (const [, prop, value] of decls) {
      const bad = value.replace(/var\(--ge-(?:s[1-6]|nudge)\)/g, '').replace(/\b(?:0|auto)\b/g, '').replace(/!important/g, '').trim();
      assert.equal(bad, '', `${name}: ${prop}:${value}`);
    }
    for (const [, v] of css.matchAll(/font-size\s*:\s*([\d.]+)px/g)) assert.ok(['12', '13', '14', '16'].includes(v), `${name}: font-size ${v}px`);
    for (const [, v] of css.matchAll(/font:[^;}]*?(\d+)px/g)) assert.ok(['12', '13', '14', '16'].includes(v), `${name}: font ${v}px`);
    for (const [, v] of css.matchAll(/font-weight\s*:\s*(\d+)/g)) assert.ok(Number(v) <= 600, `${name}: weight ${v}`);
    for (const [, v] of css.matchAll(/min-height\s*:\s*(\d+)px/g)) assert.ok([16, 40, 48, 56, 64].includes(Number(v)), `${name}: min-height ${v}px`);
  }
});

// ---------- T2: the DOM audit ----------
for (const w of [976, 402]) {
  test(`T2 ${w} px, every panel open: no checkbox, no marker, no underlined or pill button, no clear icon, no repeated title, no "Entität"`, async () => {
    const a = await withEditor(B, { w, init: OPEN, config: { type: 'custom:grafit', demo: 'family', favorites: ['scene.a'] } }, `(async () => { await window.__open(${JSON.stringify(ALL)});
      const sub = window.__ed.shadowRoot.querySelectorAll('details.sub'); for (const d of sub) d.open = true; await new Promise(r => setTimeout(r, 200));
      return (${collectEditorAudit})(document, 'grafit-strategy-editor'); })()`);
    assert.deepEqual(a, { checkboxes: 0, summaryMarkers: 0, underlinedButtons: 0, pillButtons: 0, clearIcons: 0, sameTitleSub: 0, entitaet: 0, haButtons: 0 });
  });
}

// ---------- T3: the shared rhythm at three widths ----------
for (const w of [976, 402, 342]) {
  test(`T3 ${w} px: label 8, helper 4, fields 16 apart, nothing wider than the panel, the number field adds no gap of its own`, async () => {
    const g = await at(w, {}, async () => {
      await window.__open(['wall', 'look', 'eink']);
      const r = window.__ed.shadowRoot, out = { fb: [], gaps: [], over: [], num: [] };
      for (const fb of r.querySelectorAll('.fb')) {
        const l = fb.querySelector('.fl').getBoundingClientRect(), f = fb.querySelector('ha-form').getBoundingClientRect(), h = fb.querySelector('.fh');
        out.fb.push([Math.round(f.top - l.bottom), h ? Math.round(h.getBoundingClientRect().top - f.bottom) : 4]);
        const nx = fb.nextElementSibling; if (nx && nx.classList.contains('fb')) out.gaps.push(Math.round(nx.getBoundingClientRect().top - fb.getBoundingClientRect().bottom));
        if (fb.querySelector('ha-form').shadowRoot.querySelector('.box') && /min|Min|dunkel|Neu/.test(fb.textContent) && getComputedStyle(fb.querySelector('ha-form')).marginBottom !== '0px') out.num.push(getComputedStyle(fb.querySelector('ha-form')).marginBottom);
      }
      for (const pb of r.querySelectorAll('.pb')) if (pb.offsetParent) out.over.push(pb.scrollWidth - pb.clientWidth);
      return out;
    });
    assert.ok(g.fb.length >= 7);
    for (const [l, h] of g.fb) { assert.equal(l, 8); assert.ok(h === 4 || h === 28 || h === 24 + 4, `helper gap ${h}`); }
    for (const x of g.gaps) assert.equal(x, 16);
    assert.ok(g.over.every(x => x <= 0), JSON.stringify(g.over));
    assert.deepEqual(g.num, [], 'ha-form keeps a margin inside a field block');
  });
}

// ---------- T4: the favourite placeholder ----------
test('T4 the favourite picker shows our placeholder, never "Entität auswählen"', async () => {
  const r = await at(976, {}, async () => {
    await window.__open(['favs']);
    const f = window.__ed.shadowRoot.querySelector('[data-form="favadd"]');
    return { visible: f.shadowRoot.querySelector('.val').textContent, required: f.schema[0].required, def: f.schema[0].default, all: window.__ed.shadowRoot.textContent.includes('Entität') };
  });
  assert.equal(r.visible, 'Szene, Skript oder Gerät suchen');
  assert.ok(!r.required && r.def === r.visible);
  assert.equal(r.all, false);
});

// ---------- T5: right edges ----------
for (const w of [976, 402]) {
  test(`T5 ${w} px: the trailing controls of one list share one right edge, rows never scroll sideways`, async () => {
    const g = await at(w, {}, async () => {
      await window.__open(['views', 'rooms']);
      const r = window.__ed.shadowRoot, out = [];
      for (const ls of r.querySelectorAll('.ls[data-list]')) {
        const edges = [...ls.querySelectorAll('.li:not(.off):not(.empty)')].map(li => { const c = li.querySelector('.tr > *'); return c ? Math.round(c.getBoundingClientRect().right * 2) / 2 : null; }).filter(x => x !== null);
        const hd = [...ls.querySelectorAll('.hd')].map(h => Math.round(h.getBoundingClientRect().right * 2) / 2);
        out.push({ edges: [...new Set(edges)], hd: [...new Set(hd)], over: [...ls.querySelectorAll('.li')].map(li => li.scrollWidth - li.clientWidth).filter(x => x > 0).length, pbRight: Math.round(ls.closest('.pb').getBoundingClientRect().right - 16) });
      }
      return out;
    });
    assert.ok(g.length >= 2);
    for (const x of g) {
      assert.equal(x.edges.length, 1, JSON.stringify(x));
      assert.equal(x.hd.length, 1, JSON.stringify(x));
      assert.ok(Math.abs(x.hd[0] - x.pbRight) <= 1, `handle column edge ${x.hd[0]} vs content edge ${x.pbRight}`);
      assert.equal(x.over, 0);
    }
  });
}

// ---------- T6: panels ----------
test('T6 panels by data-r: closed, equal heights, 8px apart, counts in the summary from the named config', async () => {
  const r = await at(976, { config: { type: 'custom:grafit', demo: 'family', views: { hide: ['energy'] }, favorites: ['scene.a', 'scene.b'], wall: { view: true, dim_after: 7, area: 'kitchen' }, eink: { refresh: 30 } } }, () => {
    const root = window.__ed.shadowRoot, ps = [...root.querySelectorAll('details.pn')], b = ps.map(p => p.getBoundingClientRect());
    return { ids: ps.map(p => p.dataset.r), open: ps.map(p => p.open), h: b.map(x => Math.round(x.height)), gap: b.slice(1).map((x, i) => Math.round(x.top - b[i].bottom)), ps: Object.fromEntries(ps.map(p => [p.dataset.r, p.querySelector('.ps').textContent])) };
  });
  assert.deepEqual(r.ids, ['views', 'home', 'rooms', 'favs', 'wall', 'look', 'hidden', 'eink']);
  assert.ok(r.open.every(o => !o));
  assert.equal(new Set(r.h).size, 1, JSON.stringify(r.h));
  assert.ok(r.gap.every(x => x === 8), JSON.stringify(r.gap));
  assert.match(r.ps.views, /^\d+ von \d+ sichtbar · /);
  assert.match(r.ps.home, /^Zuhause-Karte, Jetzt an, Räume: /);
  assert.match(r.ps.favs, /^2 Tasten auf der Startseite$/);
  assert.match(r.ps.wall, /^An · .* · dunkel nach 7 Min\.$/);
  assert.match(r.ps.eink, /^Neu laden alle 30 Min\.$/);
  assert.equal(r.ps.look, 'Alles automatisch');
});

// ---------- T7: Darstellung ----------
test('T7 look selects are required, draw no label of their own and show no clear icon', async () => {
  const r = await at(976, {}, async () => {
    await window.__open(['look']);
    const forms = [...window.__ed.shadowRoot.querySelectorAll('details[data-r="look"] ha-form')].filter(f => f.schema[0].selector.select);
    return { n: forms.length, required: forms.map(f => f.schema[0].required), labels: forms.map(f => f.computeLabel(f.schema[0])), clear: forms.filter(f => f.shadowRoot.querySelector('[data-clear]')).length };
  });
  assert.equal(r.n, 4);
  assert.ok(r.required.every(Boolean));
  assert.ok(r.labels.every(l => l === ''));
  assert.equal(r.clear, 0);
});

// ---------- T14 and T15 ----------
test('T14 intro: no heading, the sentence starts "Gefunden:", the actions block follows the dialog and the config', async () => {
  const dlg = 'dialog-dashboard-strategy-editor';
  const g = await at(976, { ancestor: dlg, config: { type: 'custom:grafit' } }, () => {
    const r = window.__ed.shadowRoot, fs = r.querySelector('.intro .fs');
    return { heading: r.querySelectorAll('.intro h1,.intro h2,.intro h3,.intro h4').length, sentence: fs.textContent, arrange: !!r.querySelector('[data-a="arrange"]'), rerun: !!r.querySelector('[data-a="rerun"]') };
  });
  assert.equal(g.heading, 0);
  assert.match(g.sentence, /^Gefunden: /);
  assert.ok(g.arrange && g.rerun);
  const none = await at(976, { config: { type: 'custom:grafit' } }, () => !!window.__ed.shadowRoot.querySelector('[data-a="arrange"]'));
  assert.equal(none, false, 'no arrange block outside the strategy editor dialog');
  const create = await at(976, { path: '/config/lovelace/dashboards', config: { type: 'custom:grafit' } }, () => ({ rerun: !!window.__ed.shadowRoot.querySelector('[data-a="rerun"]'), note: window.__ed.shadowRoot.querySelector('.cn') && window.__ed.shadowRoot.querySelector('.cn').textContent }));
  assert.equal(create.rerun, false);
  assert.match(create.note, /Schritten/);
});

for (const w of [976, 342]) {
  test(`T14 ${w} px: "Räume zuweisen" sits on the row of its sentence, centred within 2px`, async () => {
    const g = await at(w, { config: { type: 'custom:grafit' }, house: 'noareas' }, async () => {
      const r = window.__ed.shadowRoot, btn = r.querySelector('.intro [data-a="nav"]');
      if (!btn) return { dy: 999 };
      const row = btn.closest('.li'), t = row.querySelector('.tx').getBoundingClientRect(), b = btn.getBoundingClientRect();
      return { dy: Math.abs((t.top + t.bottom) / 2 - (b.top + b.bottom) / 2) };
    });
    assert.ok(g.dy <= 2, `button ${g.dy}px off the sentence`);
  });
}

test('T15 the look summary names only what differs, all automatic reads "Alles automatisch"', async () => {
  const r = await at(976, { config: { type: 'custom:grafit', demo: 'family', palette: 'ha', cameras: true } }, () => window.__ed.shadowRoot.querySelector('details[data-r="look"] .ps').textContent);
  assert.equal(r, 'Farben Wie Home Assistant · Kameras an');
});

// ---------- T13: contrast ----------
// HA themes, without --disabled-text-color so the editor's own ink-3 fallback is what gets measured
const THEMES = { dark: { bg: '#1c1c1c', ink: '#e1e1e1', ink2: '#9b9b9b' }, light: { bg: '#ffffff', ink: '#212121', ink2: '#727272' } };
for (const [mode, th] of Object.entries(THEMES)) {
  test(`T13 976 px ${mode}: row secondary, helper and summary line read at 4.5:1, hidden rows at 3:1`, async () => {
    const g = await at(976, { config: { type: 'custom:grafit', demo: 'family', views: { hide: ['weather'] } } }, `(async () => {
      const th = ${JSON.stringify(th)}, ed = window.__ed, r = ed.shadowRoot;
      document.body.style.background = th.bg;
      ed.style.setProperty('--primary-text-color', th.ink); ed.style.setProperty('--secondary-text-color', th.ink2);
      await window.__open(['views', 'rooms', 'wall', 'look', 'eink']);
      const cv = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
      const rgba = c => { cv.clearRect(0, 0, 1, 1); cv.fillStyle = '#000'; cv.fillStyle = c; cv.fillRect(0, 0, 1, 1); const d = cv.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
      const bg = rgba(th.bg), lum = ([R, G, B]) => [R, G, B].map(v => { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }).reduce((s, v, i) => s + v * [.2126, .7152, .0722][i], 0);
      const ratio = el => { const c = rgba(getComputedStyle(el).color), a = c[3], f = [0, 1, 2].map(i => c[i] * a + bg[i] * (1 - a)), l1 = lum(f), l2 = lum(bg); return (Math.max(l1, l2) + .05) / (Math.min(l1, l2) + .05); };
      const min = sel => { const els = [...r.querySelectorAll(sel)].filter(e => e.offsetParent && e.textContent.trim()); return { n: els.length, min: Math.min(...els.map(ratio)) }; };
      return { sec: min('.li:not(.off):not(.empty) .s'), help: min('.fh, .sh, .hp'), sum: min('.ps'), off: min('.li.off .t, .li.off .s') };
    })()`);
    for (const k of ['sec', 'help', 'sum']) { assert.ok(g[k].n > 0, `${k}: found`); assert.ok(g[k].min >= 4.5, `${k} ${g[k].min.toFixed(2)}`); }
    assert.ok(g.off.n > 0, 'hidden rows found');
    assert.ok(g.off.min >= 3, `off ${g.off.min.toFixed(2)}`);
  });
}

// ---------- T16: a hidden group names its reason in full (house round 2026-12-11: "1 von einer Art, die Grafit nicht von selbst …" cut on a phone) ----------
for (const w of [976, 342]) {
  test(`T16 ${w} px: every hidden group heading wraps instead of ending in an ellipsis`, async () => {
    const r = await at(w, { config: { type: 'custom:grafit', demo: 'family' } }, `(async () => { await window.__open(['hidden']);
      const heads = [...window.__ed.shadowRoot.querySelectorAll('details.sub > summary .t')];
      return { n: heads.length, cut: heads.filter(t => t.scrollWidth - t.clientWidth >= 1 || getComputedStyle(t).textOverflow === 'ellipsis').map(t => t.textContent) }; })()`);
    assert.ok(r.n > 0, 'the demo house has hidden groups');
    assert.deepEqual(r.cut, []);
  });
}

// ---------- T17: a text button standing alone on its line starts at the text column (house round 2026-12-11: "Räume zusammenlegen" 8 px in) ----------
for (const w of [976, 402]) {
  test(`T17 ${w} px: a lone text button lines its label up with the text above it`, async () => {
    const r = await at(w, { config: { type: 'custom:grafit', demo: 'family' } }, `(async () => { await window.__open(${JSON.stringify(ALL)});
      const root = window.__ed.shadowRoot, out = [];
      for (const b of root.querySelectorAll('.tb')) {
        const p = b.parentElement;
        if (p.children.length !== 1 || p.matches('.tr') || !b.offsetWidth) continue;
        const rg = document.createRange(); rg.selectNodeContents(b);
        const text = rg.getBoundingClientRect().left, col = p.getBoundingClientRect().left;
        out.push({ k: b.dataset.a, d: Math.round((text - col) * 10) / 10 });
      }
      return out; })()`);
    assert.ok(r.some(x => x.k === 'merge-open'), 'the merge button is there');
    assert.deepEqual(r.filter(x => Math.abs(x.d) > 0.5), []);
  });
}
