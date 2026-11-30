// Sheet frame: head with glyph tile and state line, label-first rows, rails with track and thumb, key-style
// command groups, the option list above six options, the HA link as last content row, dialog from 600 px.
// Run: node --test tests/sheet-frame.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadSrc, stubContext } from './lib/load.mjs';

const css = f => readFileSync(new URL(`../card/${f}.css`, import.meta.url), 'utf8');
const S = loadSrc(['40-key', '41-rail', '42-sheet'], ['sheetHtml', 'sheetRow', 'railHtml', 'wordRowHtml', 'optionListHtml', 'optionLabel', 'railDown'], stubContext());
const owner = { lng: 'en', t: k => ({ 'sheet.more': 'More in Home Assistant', 'common.close': 'Close' }[k] || k) };
const html = m => S.sheetHtml(owner, { id: 'cover.a', title: 'Shutter', moreInfo: 'cover.a', ...m });
const words = n => ({ id: 'fan.a', label: 'Preset', action: 'fan-preset', options: Array.from({ length: n }, (_, i) => ({ value: `mode_${i}`, text: `mode_${i}`, on: i === 1 })) });

test('head: glyph tile, title, state line under the title, close in the same row', () => {
  const h = html({ glyph: '<svg viewBox="0 0 1 1"></svg>', cap: 'Closed', since: 'since 2 h' });
  assert.match(h, /<div class="sh-head">.*<span class="sh-tile"[^>]*><svg.*<\/span><div class="sh-tx"><h2 id="sheet-title">Shutter<\/h2><p class="sh-cap">Closed[ \u00a0]<span class="sg">·.(?:<span class="sv">)?since 2.h(?:<\/span>)?<\/span><\/p><\/div><button[^>]*class="sh-x"/);
  assert.ok(!html({}).includes('sh-tile'), 'no glyph, no tile');
});

test('rows put the label first and the value second; number and unit never part', () => {
  const r = S.sheetRow({ fig: '12,5 kWh', text: 'Energy' });
  assert.ok(r.indexOf('sh-text') < r.indexOf('sh-fig'));
  assert.ok(r.includes('12,5 kWh'));
});

test('the HA link is the last row of the body, not a footer outside it', () => {
  const h = html({ rows: [{ fig: 'x', text: 'y' }] });
  const body = h.slice(h.indexOf('<div class="sh-body">'));
  assert.ok(body.indexOf('sh-more') > body.indexOf('sh-rows'));
  assert.ok(body.endsWith('</button></div></div></section>'));
  assert.ok(!html({ moreInfo: null }).includes('sh-more'));
});

test('a sheet rail has a caption, track, fill and thumb; the figure is outside the track', () => {
  const m = { id: 'light.a', attr: 'brightness', min: 0, max: 100, step: 1, value: 40, text: '40 %', label: 'Brightness', call: {} };
  const h = html({ rails: [m] });
  for (const c of ['rail-w full', 'class="rail-l">Brightness', 'class="rail-fig">40 %', 'rail-fill', 'rail-thumb']) assert.ok(h.includes(c), c);
  assert.ok(!/class="rail"[^>]*>[^]*rail-fig[^]*<\/div><\/div>$/.test(S.railHtml(m, true).replace(/<span class="rail-fig".*?<\/span>/, '')), 'figure not inside the slider');
  assert.ok(!S.railHtml(m).includes('rail-w full'), 'inline rail has no caption');
});

test('rail css: no outlined digits, a visible track, a thumb', () => {
  const c = css('rail');
  assert.ok(!/text-stroke|paint-order/.test(c));
  assert.match(c, /\.rail::before\{[^}]*background/);
  assert.match(c, /\.rail-thumb\{/);
});

test('dragging a sheet rail updates the figure beside the track', () => {
  const fig = { textContent: '' }, wrap = { querySelector: () => fig };
  const el = { dataset: { p: 'light.a' }, getBoundingClientRect: () => ({ left: 0, width: 200 }), closest: s => (s === '.rail-w' ? wrap : null),
    querySelector: () => null, querySelectorAll: () => [], setAttribute() {}, style: { setProperty() {} }, classList: { add() {}, remove() {} },
    setPointerCapture() {}, addEventListener() {}, removeEventListener() {} };
  const m = { id: 'light.a', min: 0, max: 100, step: 1, value: 10, text: '10 %', call: { domain: 'light', service: 'turn_on', field: 'b' } };
  S.railDown({ railModel: () => m, call() {}, invalidate() {} }, { clientX: 100, button: 0, pointerId: 1 }, el);
  assert.equal(fig.textContent, '50 %');
});

test('a command group is square key-style buttons under a caption, the current one filled', () => {
  const h = S.wordRowHtml(words(3));
  assert.ok(h.indexOf('words-l') < h.indexOf('word-g'));
  assert.equal((h.match(/class="word( on)?"/g) || []).length, 3);
  assert.ok(h.includes('class="word on"'));
  const c = css('rail');
  assert.ok(!/999px/.test(c) && !/border-radius:\s*(50%|\d{3,}px)/.test(c.replace(/\.rail-thumb\{[^}]*\}/, '')));
  assert.match(c, /\.word\{[^}]*border:1px solid var\(--line\);border-radius:10px/);   // one even hairline, no raised bottom edge
  assert.match(c, /\.word\.on\{[^}]*background:var\(--ink\)/);
});

test('more than six options become a list with a check on the current one and readable names', () => {
  assert.ok(S.wordRowHtml(words(6)).includes('class="words"'));
  const h = S.wordRowHtml(words(7));
  assert.ok(h.includes('class="opts"') && h.includes('class="opt-list"') && !/class="word( on)?"/.test(h));
  assert.equal((h.match(/class="opt( on)?"/g) || []).length, 7);
  assert.ok(h.includes('opt-ck" aria-hidden="true">✓') && h.includes('Mode 1'));
  assert.ok(h.includes('data-p="mode_1"') && h.includes('data-e="fan.a"'), 'the raw value travels to the action');
  assert.equal(S.optionLabel('color_loop'), 'Color loop');
  assert.equal(S.optionListHtml(words(2)).includes('opt-list'), true);
  assert.match(css('rail'), /\.opt-list\{[^}]*max-height:[^}]*overflow-y:auto/);
});

test('sheet css: bottom sheet below 600 px, centred dialog without handle from 600 px, no side panel', () => {
  const c = css('sheet');
  assert.match(c, /max-height:85dvh/);
  assert.match(c, /@media \(min-width:600px\)\{[^@]*width:min\(560px,92vw\)[^@]*max-height:85dvh[^@]*\.sh-grip\{display:none\}/);
  assert.ok(!/min-width:900px|sheet-in/.test(c));
  assert.match(c, /\.sheet-scrim\{position:fixed;inset:0/);
});

test('the dialog height uses the dynamic viewport, never vh (guard 16: the iOS address bar counts in vh)', () => {
  const css = readFileSync(new URL('../card/sheet.css', import.meta.url), 'utf8');
  assert.ok(!/\d\s*vh\b/.test(css), 'no vh unit in sheet.css');
  assert.match(css, /@media[^{]*600px[^{]*\{[^@]*max-height:85dvh/);
});

test('rows are two columns, label left and value right, no label cap, even padding', () => {
  const c = css('sheet');
  assert.match(c, /\.sh-row\{[^}]*grid-template-columns:fit-content\(60%\) minmax\(0,1fr\);[^}]*align-items:baseline[^}]*padding:12px 0/);
  assert.ok(!/38%|40%/.test(c.match(/\.sh-row\{[^}]*\}/)[0]), 'no percentage cap on the label');
  assert.match(c, /\.sh-fig\{text-align:end/);
  assert.match(c, /\.sh-row\.has-mark\{grid-template-columns:fit-content\(60%\) minmax\(0,1fr\) auto\}/);   // the label column fits its text, the value takes the rest and wraps
  assert.ok(S.sheetRow({ fig: '1', text: 'a', mark: '!' }).includes('sh-row has-mark'));
  assert.match(S.sheetRow({ fig: 'On', text: 'Status', dot: true }), /<span class="sh-fig"><i class="sh-dot" aria-hidden="true"><\/i>On<\/span>/);
  assert.ok(!S.sheetRow({ fig: '1', text: 'a' }).includes('sh-dot'));
  assert.ok(!S.sheetRow({ fig: '1', text: 'a' }).includes('has-mark'), 'no empty third track without a mark');
  assert.match(c, /\.sh-row:last-child\{padding-bottom:0\}/);
});

test('the title never leaves a trailing number alone on a line', () => {
  const h = html({ title: 'Mowing Garten schedule 1' });
  assert.match(h, /schedule 1<\/h2>/);
  assert.match(html({ title: 'Shutter (2)' }), /Shutter \(2\)<\/h2>/);
});

test('equal top and bottom padding when the HA link closes the dialog', () => {
  const c = css('sheet');
  assert.match(c, /\.sheet:has\(\.sh-foot\)\{--sh-pb:6px\}/);
  assert.match(c, /\.sheet \.sh-body\{padding-bottom:var\(--sh-pb,24px\)\}/);   // the dialog's bottom air lives at the end of the scroll area
});

test('the option list marks the current entry, shows it scrolls and keeps its rounded border', () => {
  const h = S.optionListHtml({ ...words(8), options: words(8).options.map(o => ({ ...o, on: false })), current: 'mode_3' });
  assert.equal((h.match(/aria-selected="true"/g) || []).length, 1);
  assert.match(h, /class="opt on"[^>]*data-p="mode_3"[^>]*aria-selected="true"/);
  assert.match(h, /role="listbox"/);
  assert.equal((h.match(/✓/g) || []).length, 1);
  const c = css('rail');
  assert.match(c, /\.opt-list\{[^}]*max-height:calc\(5\.5 \* 49px\)[^}]*border-radius:10px/);
});

test('a disabled rail is dimmed, has no drag hooks and hides its value; the caption stays otherwise', () => {
  const m = { id: 'light.a', attr: 'brightness', min: 0, max: 100, step: 1, value: 40, text: '40 %', label: 'Brightness', call: {} };
  const off = S.railHtml({ ...m, disabled: true }, true);
  assert.match(off, /class="rail off"/);
  assert.ok(off.includes('aria-disabled="true"') && !off.includes('data-a="rail"') && !off.includes('40 %'));
  assert.match(S.railHtml(m), /class="rail-fig">40 %/, 'inline rail shows its value');
  assert.match(css('rail'), /\.rail\.off\{opacity/);
  let called = 0;
  S.railDown({ railModel: () => ({ ...m, disabled: true }), call() { called++; }, invalidate() {} }, { clientX: 5, button: 0 },
    { dataset: { p: 'light.a' }, getBoundingClientRect: () => { called++; return { left: 0, width: 100 }; } });
  assert.equal(called, 0);
});

test('a colour temperature rail draws a warm to cool gradient', () => {
  const m = { id: 'light.a', attr: 'color_temp', min: 2000, max: 6500, step: 100, value: 2000, text: '2000 K', label: 'Colour temperature', call: {}, ct: true };
  assert.match(S.railHtml(m, true), /class="rail ct"/);
  assert.ok(!S.railHtml({ ...m, ct: false }).includes('rail ct'));
  assert.match(css('rail'), /\.rail\.ct::before\{background:linear-gradient\(90deg,/);
});

test('a row that only repeats the head state line is dropped, other rows stay', () => {
  const h = html({ cap: 'Unknown', rows: [{ fig: 'Unknown', text: 'State' }] });
  assert.ok(!h.includes('sh-rows') && !h.includes('sh-row'), 'state said once');
  assert.ok(html({ cap: 'Unknown', rows: [{ fig: '21 °C', text: 'Now' }] }).includes('sh-row'));
});

test('a row can lead with a glyph', () => {
  assert.match(S.sheetRow({ fig: 'Open', text: 'Shutter', glyph: '<svg></svg>' }), /has-glyph"><span class="sh-rg" aria-hidden="true"><svg><\/svg><\/span><span class="sh-text">/);
});

test('close button: its glyph sits flush with the right content edge, the option text is tight with even padding', () => {
  assert.match(css('sheet'), /\.sheet \.sh-x\{[^}]*justify-content:flex-end/);
  assert.match(html({}), /class="sh-x"[^>]*><svg viewBox="0 0 18 18"[^>]*><path d="M1 1l16 16M17 1L1 17"/);
  assert.match(css('kindmedia'), /\.sheet \.opt\{padding-block:12px;line-height:1\.25\}/);
});
