// The shared editor primitives (card/src/82a-editor-ui.js): static design rules, pure helpers, and every primitive in a
// real shadow root at 342 and 976 px, light and dark.
// Run: node --test tests/editor-ui.test.mjs   (the browser part needs headless Chromium, no build)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { loadSrc, CORE } from './lib/load.mjs';
import { loadChromium } from '../tools/demo-lib.mjs';
import { HA_STANDIN } from './lib/ha-standin.mjs';

const api = loadSrc(['82a-editor-ui'], ['ED_UI_CSS', 'edIcon', 'edPanel', 'edRow', 'edSwitchRow', 'edFieldBlock', 'edSwitch', 'edChoice', 'edAddress', 'edRowSub', 'edHandle', 'edLook', 'edDragHelp'], { customElements: { get: () => undefined } });
const { ED_UI_CSS: CSS, edIcon, edRowSub, edLook, edRow, edHandle } = api;

// ---- T1 static: one spacing scale, one type scale -------------------------------------------------------------------

const decls = prop => [...CSS.matchAll(new RegExp(`(?:^|[;{}\\s])(${prop})\\s*:\\s*([^;}]+)`, 'g'))].map(m => [m[1], m[2].trim()]);

test('T1 every margin, padding and gap value is 0, auto or a spacing token; no calc()', () => {
  const ok = /^(0|auto|var\(--ge-s[1-6]\)|var\(--ge-nudge\))$/;
  const bad = [];
  for (const [p, v] of decls('(?:margin|padding|gap|row-gap|column-gap)(?:-[a-z]+)?')) for (const tok of v.split(/\s+/)) if (!ok.test(tok)) bad.push(`${p}: ${v}`);
  assert.deepEqual(bad, []);
  assert.ok(!/calc\(/.test(CSS.replace(/color-mix\([^)]*\)/g, '')), 'calc in the shared css');
});

test('T1 font sizes are 12, 13, 14 or 16 px and no weight is above 600', () => {
  const sizes = new Set([...CSS.matchAll(/font-size:\s*(\d+)px/g)].map(m => +m[1]));
  for (const s of sizes) assert.ok([12, 13, 14, 16].includes(s), `font-size ${s}`);
  const shorthand = [...CSS.matchAll(/font:\s*(\d+) (\d+)px/g)].map(m => [+m[1], +m[2]]);
  for (const [w, s] of shorthand) assert.ok(w <= 600 && [12, 13, 14, 16].includes(s), `font ${w} ${s}`);
  for (const m of CSS.matchAll(/font-weight:\s*(\d+)/g)) assert.ok(+m[1] <= 600, `weight ${m[1]}`);
});

test('T1 the nudge token is the only negative spacing and every colour reads a token or an HA variable', () => {
  assert.match(CSS, /--ge-nudge:-2px/);
  assert.ok(!/(margin|padding)[a-z-]*:[^;}]*-\d/.test(CSS), 'negative spacing outside the token');
  assert.ok(!/ha-button|type=["']?checkbox|button\.link|button\.word|input\.q/.test(CSS));
});

// ---- pure helpers ----------------------------------------------------------------------------------------------------

test('edIcon draws the named mdi path inline and nothing for an unknown name', () => {
  for (const n of ['eye', 'eyeOff', 'close', 'drag', 'chevronDown', 'openInNew', 'contentCopy', 'undo']) assert.match(edIcon(n), /^<svg viewBox="0 0 24 24"[^>]*><path d="M[^"]+"\/><\/svg>$/, n);
  assert.equal(edIcon('nope'), '');
});

test('edRowSub: favourites read "kind · room" and name the HA name in brackets when it differs', () => {
  assert.equal(edRowSub('fav', { title: 'Abend', domain: 'scene', area: 'Wohnzimmer', name: 'Abend', haName: 'Abend' }, 'de'), 'Szene · Wohnzimmer');
  assert.equal(edRowSub('fav', { title: 'Abend', domain: 'scene', area: 'Wohnzimmer', name: 'Abend', haName: 'Wohnzimmer Abendlicht' }, 'de'), 'Szene · Wohnzimmer (Abendlicht)');
  assert.equal(edRowSub('fav', { title: 'X', domain: 'switch', outlet: true, area: 'Flur' }, 'de'), 'Steckdose · Flur');
  assert.equal(edRowSub('fav', { title: 'X', domain: 'switch', area: 'Flur' }, 'de'), 'Schalter · Flur');
  assert.equal(edRowSub('fav', { title: 'X', domain: 'input_boolean' }, 'en'), 'Helper');
  assert.equal(edRowSub('fav', { title: 'X', domain: 'weird' }, 'en'), 'weird');
});

test('edRowSub: rooms, views and hidden devices; a line never equals its title', () => {
  assert.equal(edRowSub('room', { title: 'Küche', n: 1 }, 'de'), '1 Gerät');
  assert.equal(edRowSub('room', { title: 'Küche', n: 12, merged: ['Flur', 'Bad'] }, 'de'), '12 Geräte · mit Flur, Bad');
  assert.equal(edRowSub('view', { title: 'Zuhause', home: true }, 'de'), 'Startseite · öffnet zuerst');
  assert.equal(edRowSub('view', { title: 'Lichter', summary: '41 Lichter' }, 'de'), '41 Lichter');
  assert.equal(edRowSub('hidden', { title: 'Pumpe', area: 'Keller' }, 'de'), 'Keller');
  assert.equal(edRowSub('hidden', { title: 'Pumpe' }, 'en'), 'No room');
  assert.equal(edRowSub('hidden', { title: 'Keller', area: 'Keller' }, 'de'), '');
});

test('edLook lists only what differs from automatic, each with its name', () => {
  assert.equal(edLook({ type: 'custom:grafit' }, 'de'), 'Alles automatisch');
  assert.equal(edLook(undefined, 'en'), 'All automatic');
  assert.equal(edLook({ palette: 'auto', font: 'archivo', language: 'auto', switches: 'auto' }, 'de'), 'Alles automatisch');
  assert.equal(edLook({ palette: 'grafit' }, 'de'), 'Farben Wie Grafit');
  assert.equal(edLook({ palette: 'phases', font: 'ha', language: 'en', switches: 'outlets', cameras: true }, 'de'), 'Farben Nach Tageszeit · Schrift Wie HA · Sprache English · Schalter Nur Steckdosen · Kameras an');
  assert.equal(edLook({ font: 'ha' }, 'en'), 'Typeface Like HA');
});

test('edRow: a hidden row has no handle but keeps the column, a nosort row has neither, the handle names the row', () => {
  const on = edRow({ k: 'a', title: 'Küche', sub: '3 Geräte', handle: true, lng: 'de' });
  assert.match(on, /<button type="button" class="hd" aria-label="Küche verschieben"/);
  assert.match(on, /data-k="a" data-name="Küche"/);
  const off = edRow({ k: 'b', title: 'Bad', sub: 'x', handle: true, off: true });
  assert.ok(!/class="hd"/.test(off) && /class="hc"/.test(off) && /class="li off"/.test(off));
  const ns = edRow({ title: 'Bad', sub: 'x', nosort: true });
  assert.ok(!/class="hd"|class="hc"/.test(ns) && /nosort/.test(ns));
  assert.match(edRow({ title: 'T' }), /class="li one"/);
});

test('edHandle escapes the name and points at the shared hidden help', () => {
  const h = edHandle('A "B" <i>', 'en');
  assert.ok(!/<i>/.test(h) && /Move A &quot;B&quot; &lt;i&gt;/.test(h) && /aria-describedby="ge-drag-help"/.test(h));
});

// ---- the primitives in a shadow root ----------------------------------------------------------------------------------

let browser;
before(async () => { browser = await (await loadChromium()).launch({ headless: true }); });
after(async () => { if (browser) await browser.close(); });

const SRC = [...CORE.filter(n => existsSync(new URL(`../card/src/${n}.js`, import.meta.url))), '82a-editor-ui'].map(n => readFileSync(new URL(`../card/src/${n}.js`, import.meta.url), 'utf8')).join('\n');

const LIGHT = '--primary-text-color:#212121;--secondary-text-color:#727272;--primary-color:#03a9f4;--outline-color:#e0e0e0;--divider-color:#e0e0e0;--disabled-text-color:#bdbdbd;--secondary-background-color:#e5e5e5;--error-color:#db4437;background:#fff';
const DARK = '--primary-text-color:#e1e1e1;--secondary-text-color:#9b9b9b;--primary-color:#03a9f4;--outline-color:#444;--divider-color:#444;--disabled-text-color:#666;--secondary-background-color:#2b2b2b;--error-color:#ef5350;background:#111';

async function stage(w, { dark = false, standin = true } = {}, fn) {
  const ctx = await browser.newContext({ viewport: { width: w + 40, height: 1400 }, locale: 'de-DE' });
  const page = await ctx.newPage();
  try {
    await page.setContent('<!doctype html><meta charset="utf-8"><body style="margin:0"><div id="h"></div>');
    if (standin) await page.addScriptTag({ content: HA_STANDIN });
    await page.addScriptTag({ content: SRC });
    await page.evaluate(({ w, vars }) => {
      const host = document.getElementById('h');
      host.style.cssText = `display:block;width:${w}px;${vars}`;
      const root = host.attachShadow({ mode: 'open' });
      const eye = `<button type="button" class="ib" aria-label="ausblenden" title="ausblenden">${edIcon('eye')}</button>`;
      const lng = 'de';
      const rows = [
        edRow({ k: 'a', title: 'Küche', sub: '12 Geräte', trailing: eye, handle: true, lng }),
        edRow({ k: 'b', title: 'Ein sehr langer Raumname der in der Zeile abgeschnitten werden muss', sub: '3 Geräte', trailing: eye, handle: true, lng }),
        edRow({ k: 'c', title: 'Bad', sub: '1 Gerät', trailing: eye, off: true, lng }),
        edRow({ k: 'd', title: 'Flur', trailing: eye.replace('eye', 'eye'), handle: true, lng }),
      ].join('');
      const nosort = [edRow({ title: 'Garage', sub: 'Keller', trailing: '<button type="button" class="tb">Zeigen</button>', nosort: true }), edRow({ title: 'Pumpe', trailing: '<button type="button" class="tb">Zeigen</button>', nosort: true })].join('');
      const fb = (label, sel, extra = {}) => edFieldBlock({ label, helper: 'Eine Zeile Hilfe.', fallback: t('ui.controls_missing', undefined, lng), form: `<ha-form data-s='${JSON.stringify({ name: 'x', selector: sel, ...extra })}'></ha-form>` });
      const p1 = edPanel('views', 'Ansichten', '3 von 4 sichtbar · Zuhause, Räume', `<p class="gh">Etage 1</p><div class="ls" data-list="a">${rows}</div><p class="gh">Ohne Geräte</p><div class="ls">${nosort}</div>`, true);
      const p2 = edPanel('look', 'Darstellung', edLook({}, lng), `${fb('Farben', { select: {} }, { required: true })}${fb('Favorit hinzufügen', { entity: {} }, { default: 'Szene, Skript oder Gerät suchen' })}${fb('Dunkel nach', { number: {} })}${edSwitchRow({ label: 'Kameras zeigen', helper: 'Kamerabilder in den Räumen.', form: '<ha-form data-s=\'{"name":"c","selector":{"boolean":{}}}\'></ha-form>' })}`, true);
      const p3 = edPanel('wall', 'Wandtablet', 'Aus', 'x', false);
      const ch = edChoice({ group: 'look', label: 'Farben', value: 'b', options: [{ value: 'a', title: 'Hell', sub: 'Immer hell' }, { value: 'b', title: 'Dunkel', trailing: 'x' }, { value: 'c', title: 'Archivo', titleStyle: 'font-weight:600' }] });
      const addr = edAddress({ url: 'http://ha.local:8123/dash/wand?x=1', qr: '<svg viewBox="0 0 1 1"><rect width="1" height="1"/></svg>', text: 'Adresse des Wandtablets', lng });
      const btns = `<div id="btns"><button type="button" class="tb">Anordnen</button> <button type="button" class="bf">Speichern</button> <button type="button" class="bf warn">Verwerfen</button></div>`;
      const sw = `<div id="sws">${edSwitch({ on: true, label: 'Küche', action: 'room', key: 'k' })}${edSwitch({ on: false, label: 'Bad', action: 'room', key: 'b' })}</div>`;
      root.innerHTML = `<style>${ED_UI_CSS}</style>${edDragHelp(lng)}<div id="cols">${p1}${p2}${p3}</div><div id="rest" style="padding:0">${ch}${addr}${btns}${sw}</div>`;
      root.querySelectorAll('ha-form[data-s]').forEach(f => { const s = JSON.parse(f.dataset.s); f.schema = [s]; f.data = { x: s.selector.select ? 'Wert' : s.selector.number ? 5 : undefined }; });
      window.__root = root; window.__clicks = [];
      edChoiceKeys(root);
      root.addEventListener('click', e => { const r = e.target.closest && e.target.closest('.ch'); if (r) window.__clicks.push(r.dataset.v); });
    }, { w, vars: dark ? DARK : LIGHT });
    return await page.evaluate(fn);
  } finally { await ctx.close(); }
}
for (const w of [342, 976]) for (const dark of [false, true]) {
  const name = `${w}px ${dark ? 'dark' : 'light'}`;

  test(`${name}: the .tb has no underline and no border, the .bf is 40px high with radius 20 and sits outside any toggle group`, async () => {
    const r = await stage(w, { dark }, () => {
      const q = s => window.__root.querySelector(s), cs = e => getComputedStyle(e);
      const tb = q('#btns .tb'), bf = q('#btns .bf'), bw = q('#btns .bf.warn');
      return {
        tb: [cs(tb).textDecorationLine, cs(tb).borderTopWidth, cs(tb).boxShadow, cs(tb).backgroundColor, cs(tb).height],
        bf: [cs(bf).borderTopLeftRadius, cs(bf).height, cs(bf).fontWeight], warn: cs(bw).backgroundColor, acc: cs(bf).backgroundColor,
        grouped: !!bf.closest('[role=radiogroup],[role=tablist]'),
      };
    });
    assert.deepEqual(r.tb, ['none', '0px', 'none', 'rgba(0, 0, 0, 0)', '36px']);
    assert.deepEqual(r.bf, ['20px', '40px', '500']);
    assert.notEqual(r.warn, r.acc);
    assert.equal(r.grouped, false);
  });

  test(`${name}: .hd is a button with its label and a help it points at inside the same root; the choice group is a radiogroup`, async () => {
    const r = await stage(w, { dark }, () => {
      const root = window.__root, hd = root.querySelector('.hd'), g = root.querySelector('.chs');
      return { tag: hd.tagName, label: hd.getAttribute('aria-label'), help: root.getElementById(hd.getAttribute('aria-describedby'))?.textContent, cursor: getComputedStyle(hd).cursor, ta: getComputedStyle(hd).touchAction,
        w: hd.getBoundingClientRect().width, h: hd.getBoundingClientRect().height, role: g.getAttribute('role'), radios: [...g.querySelectorAll('.ch')].map(c => c.getAttribute('role') + c.getAttribute('aria-checked') + c.tabIndex) };
    });
    assert.deepEqual([r.tag, r.label, r.cursor, r.ta, r.w, r.h], ['BUTTON', 'Küche verschieben', 'grab', 'none', 40, 48]);
    assert.equal(r.help, 'Pfeiltasten verschieben, Leertaste legt ab, Escape bricht ab.');
    assert.equal(r.role, 'radiogroup');
    assert.deepEqual(r.radios, ['radiofalse-1', 'radiotrue0', 'radiofalse-1']);
  });

  test(`${name}: list rows: the right edge of the last control is the same in every sortable row and in every nosort row`, async () => {
    const r = await stage(w, { dark }, () => {
      const root = window.__root, rows = [...root.querySelectorAll('.ls')];
      const edge = row => { const tr = row.querySelector('.tr'), last = tr.lastElementChild || tr; return last.getBoundingClientRect().right; };
      const body = root.querySelector('.pb').getBoundingClientRect();
      return { sort: [...rows[0].querySelectorAll('.li')].map(edge), nosort: [...rows[1].querySelectorAll('.li')].map(edge), bodyRight: body.right, bodyPad: parseFloat(getComputedStyle(root.querySelector('.pb')).paddingRight),
        over: window.__root.host.scrollWidth - window.__root.host.clientWidth, minH: [...rows[0].querySelectorAll('.li')].map(x => x.getBoundingClientRect().height),
        titles: [...rows[0].querySelectorAll('.t')].map(e => e.scrollWidth > e.clientWidth || e.getBoundingClientRect().right <= root.querySelector('.pb').getBoundingClientRect().right) };
    });
    for (const e of r.sort) assert.ok(Math.abs(e - r.sort[0]) <= 0.5, JSON.stringify(r.sort));
    for (const e of r.nosort) assert.ok(Math.abs(e - r.nosort[0]) <= 0.5, JSON.stringify(r.nosort));
    assert.ok(Math.abs(r.nosort[0] - (r.bodyRight - r.bodyPad)) <= 0.5, `nosort edge ${r.nosort[0]} vs ${r.bodyRight - r.bodyPad}`);
    assert.ok(Math.abs(r.sort[0] - (r.bodyRight - r.bodyPad - 44)) <= 0.5, `sort edge ${r.sort[0]} (handle column 40 + gap 4)`);
    assert.deepEqual(r.minH, [56, 56, 56, 48]);
    assert.ok(r.over <= 0, `horizontal overflow ${r.over}`);
    assert.ok(r.titles.every(Boolean));
  });

  test(`${name}: field blocks: label to field 8, field to helper 4 (also for the number field), block to block 16`, async () => {
    const r = await stage(w, { dark }, () => {
      const root = window.__root, out = [];
      for (const fb of root.querySelectorAll('.look, [data-r=look] .fb, .pn[data-r=look] .fb')) {
        const lab = fb.querySelector('.fl').getBoundingClientRect(), form = fb.querySelector('ha-form'), box = form.shadowRoot.querySelector('.box').getBoundingClientRect(), help = fb.querySelector('.fh').getBoundingClientRect();
        out.push({ label: box.top - lab.bottom, help: help.top - box.bottom, bottom: fb.getBoundingClientRect().bottom, next: fb.nextElementSibling.getBoundingClientRect().top });
      }
      return out;
    });
    assert.equal(r.length, 3);
    for (const f of r) { assert.ok(Math.abs(f.label - 8) <= 1, JSON.stringify(f)); assert.ok(Math.abs(f.help - 4) <= 1, JSON.stringify(f)); assert.ok(Math.abs(f.next - f.bottom - 16) <= 1, JSON.stringify(f)); }
  });

  test(`${name}: the switch row keeps the 24px track level with its label line, and the placeholder of a non-required entity item shows`, async () => {
    const r = await stage(w, { dark }, () => {
      const root = window.__root, sw = root.querySelector('.sw'), tr = sw.querySelector('ha-form').shadowRoot.querySelector('.track').getBoundingClientRect(), lab = sw.querySelector('.sl').getBoundingClientRect();
      const ent = [...root.querySelectorAll('.fb')][1].querySelector('ha-form').shadowRoot.querySelector('.val').textContent;
      return { d: Math.abs((tr.top + tr.bottom) / 2 - (lab.top + lab.bottom) / 2), ent, h: tr.height };
    });
    assert.ok(r.d <= 1, `track centre off by ${r.d}`);
    assert.equal(r.h, 24);
    assert.equal(r.ent, 'Szene, Skript oder Gerät suchen');
  });

  test(`${name}: panels have one height, sit 8px apart, and the chevron turns only when open`, async () => {
    const r = await stage(w, { dark }, () => {
      const root = window.__root, ps = [...root.querySelectorAll('.pn')], s = ps.map(p => p.querySelector('summary').getBoundingClientRect());
      return { h: s.map(x => x.height), gap: [ps[0], ps[1]].map((p, i) => ps[i + 1].getBoundingClientRect().top - p.getBoundingClientRect().bottom), open: ps.map(p => p.open), tf: ps.map(p => getComputedStyle(p.querySelector('summary svg')).transform),
        marker: ps.map(p => getComputedStyle(p.querySelector('summary')).listStyleType + getComputedStyle(p.querySelector('summary')).display), border: getComputedStyle(ps[0]).borderTopWidth };
    });
    for (const h of r.h) assert.equal(h, r.h[0]);
    assert.equal(r.h[0], 64);
    for (const g of r.gap) assert.ok(Math.abs(g - 8) <= 0.5, JSON.stringify(r.gap));
    assert.deepEqual(r.open, [true, true, false]);
    assert.equal(r.tf[2], 'none');
    assert.match(r.tf[0], /^matrix\(-1, /);
    assert.ok(r.marker.every(m => m === 'nonegrid'), r.marker.join());
  });

  test(`${name}: the address block shows QR, URL and the copy button inside its border`, async () => {
    const r = await stage(w, { dark }, () => {
      const a = window.__root.querySelector('.addr'), b = a.getBoundingClientRect(), qr = a.querySelector('.qrb').getBoundingClientRect(), tb = a.querySelector('.tb').getBoundingClientRect(), url = a.querySelector('.url').getBoundingClientRect();
      return { in: [qr, tb, url].every(x => x.left >= b.left && x.right <= b.right + 0.5), qr: [qr.width, qr.height], stacked: tb.top >= qr.bottom || tb.left >= qr.right, copy: a.querySelector('.tb').textContent.trim() };
    });
    assert.ok(r.in && r.stacked, JSON.stringify(r));
    assert.deepEqual(r.qr, [96, 96]);
    assert.equal(r.copy, 'Kopieren');
  });
}

test('arrow keys move through a radiogroup, wrap around, move the roving tab stop and click the neighbour', async () => {
  const ctx = await browser.newContext({ viewport: { width: 500, height: 900 } });
  const page = await ctx.newPage();
  try {
    await page.setContent('<!doctype html><body><div id="h"></div>');
    await page.addScriptTag({ content: SRC });
    await page.evaluate(() => {
      const root = document.getElementById('h').attachShadow({ mode: 'open' });
      root.innerHTML = `<style>${ED_UI_CSS}</style>${edChoice({ group: 'g', label: 'G', value: 'a', options: ['a', 'b', 'c'].map(v => ({ value: v, title: v })) })}`;
      window.__root = root; window.__clicks = []; edChoiceKeys(root);
      root.addEventListener('click', e => window.__clicks.push(e.target.closest('.ch').dataset.v));
      root.querySelector('.ch').focus();
    });
    const at = () => page.evaluate(() => [window.__root.activeElement.dataset.v, [...window.__root.querySelectorAll('.ch')].map(c => c.tabIndex).join()]);
    await page.keyboard.press('ArrowDown');
    assert.deepEqual(await at(), ['b', '-1,0,-1']);
    await page.keyboard.press('ArrowUp'); await page.keyboard.press('ArrowUp');
    assert.deepEqual(await at(), ['c', '-1,-1,0']);
    await page.keyboard.press('ArrowRight');
    assert.deepEqual(await at(), ['a', '0,-1,-1']);
    assert.deepEqual(await page.evaluate(() => window.__clicks), ['b', 'a', 'c', 'a']);
  } finally { await ctx.close(); }
});

test('without ha-form and ha-switch a field block says where to set it and the switch is our own 36x20 track', async () => {
  const r = await stage(342, { standin: false }, () => {
    const root = window.__root, fb = root.querySelector('.fb'), sw = root.querySelector('#sws .esw'), off = root.querySelectorAll('#sws .esw')[1];
    const b = sw.getBoundingClientRect();
    return { fb: fb.querySelector('.fh').textContent, forms: root.querySelectorAll('.fb ha-form').length, size: [b.width, b.height], role: [sw.getAttribute('role'), sw.getAttribute('aria-checked'), off.getAttribute('aria-checked')], ha: root.querySelectorAll('ha-switch').length,
      bg: [getComputedStyle(sw).backgroundColor, getComputedStyle(off).backgroundColor] };
  });
  assert.equal(r.fb, 'Dieses Feld lässt sich im Editor einstellen.');
  assert.equal(r.forms, 0);
  assert.deepEqual(r.size, [36, 20]);
  assert.deepEqual(r.role, ['switch', 'true', 'false']);
  assert.equal(r.ha, 0);
  assert.notEqual(r.bg[0], r.bg[1]);
});

test('with ha-switch defined the switch is the HA element, with role and state', async () => {
  const r = await stage(342, { standin: true }, () => {
    const s = window.__root.querySelectorAll('#sws ha-switch');
    return { n: s.length, a: [s[0].getAttribute('role'), s[0].getAttribute('aria-checked'), s[0].hasAttribute('checked'), s[1].hasAttribute('checked')], own: window.__root.querySelectorAll('#sws .esw').length };
  });
  assert.deepEqual([r.n, r.own], [2, 0]);
  assert.deepEqual(r.a, ['switch', 'true', true, false]);
});
