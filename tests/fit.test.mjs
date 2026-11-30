// Width before ellipsis. Run: node --test tests/fit.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadSrc } from './lib/load.mjs';

// fake DOM span: width = chars * 10 * non-linear factor of font-stretch; zero when layout is off
const FACTOR = { 100: 1, 92: 0.95, 84: 0.8, 76: 0.7 };
function setup({ layout = true } = {}) {
  const log = [];
  const mkSpan = () => {
    const sp = { style: { }, textContent: '', attrs: {}, setAttribute(k, v) { this.attrs[k] = v; },
      getBoundingClientRect() {
        const n = parseFloat(this.style.fontStretch);
        log.push({ stretch: this.style.fontStretch, font: this.style.font, text: this.textContent });
        return { width: layout ? this.textContent.length * 10 * FACTOR[n] : 0 };
      } };
    return sp;
  };
  const spans = [];
  const document = { createElement: () => { const s = mkSpan(); spans.push(s); return s; } };
  const root = { isConnected: true, appended: 0, appendChild(sp) { this.appended++; sp.isConnected = true; } };
  const api = loadSrc(['86b-fit'], ['fitWidth', 'fitText', 'clearFitCache', 'FIT_STEPS'], { document });
  api.clearFitCache();
  return { ...api, log, spans, root };
}

test('four measure calls with 100, 92, 84, 76 percent, cached per text|font|class', () => {
  const { fitWidth, log, spans, root } = setup();
  assert.equal(fitWidth('abcdefghij', '500 16px Archivo', 100, 'm', root), 100);
  assert.deepEqual(log.map(l => l.stretch), ['100%', '92%', '84%', '76%']);
  assert.ok(log.every(l => l.font === '500 16px Archivo' && l.text === 'abcdefghij'));
  assert.equal(spans.length, 1);
  fitWidth('abcdefghij', '500 16px Archivo', 90, 'm', root);
  assert.equal(log.length, 4, 'repeat hits the cache');
  fitWidth('abcdefghij', '500 16px Archivo', 90, 's', root);
  assert.equal(log.length, 8, 'another class measures again');
});

test('every step including 84 can be chosen, ellipsis after 76', () => {
  const { fitWidth, root } = setup();
  const t = 'abcdefghij'; // widths 100, 95, 80, 70
  assert.equal(fitWidth(t, 'x', 99, 'm', root), 92);
  assert.equal(fitWidth(t, 'x', 85, 'm', root), 84);
  assert.equal(fitWidth(t, 'x', 75, 'm', root), 76);
  assert.equal(fitWidth(t, 'x', 65, 'm', root), null);
});

test('zero width (no layout) returns 100 without ellipsis decision', () => {
  const { fitWidth, root } = setup({ layout: false });
  assert.equal(fitWidth('abcdefghij', 'x', 1, 'm', root), 100);
  assert.equal(fitWidth('abcdefghij', 'x', 1, 'm'), 100);
});

test('detached span is re-appended and unknown widths are not cached', () => {
  const { fitWidth, log, spans, root } = setup();
  fitWidth('abcdefghij', 'x', 85, 'm', root);
  assert.equal(root.appended, 1);
  spans[0].isConnected = false; // host did shadowRoot.innerHTML = ''
  assert.equal(fitWidth('abcdefghij', 'x', 85, 'm', root), 84, 'cached widths still served');
  assert.equal(fitWidth('klmnopqrst', 'x', 85, 'm', root), 84);
  assert.equal(root.appended, 2, 'span put back');
  assert.equal(log.length, 8);
  root.isConnected = false; // host disconnected: no measurement, no cache entry
  assert.equal(fitWidth('uvwxyzabcd', 'x', 1, 'm', root), 100);
  assert.equal(log.length, 8);
  root.isConnected = true;
  assert.equal(fitWidth('uvwxyzabcd', 'x', 1, 'm', root), null, 'measured after reconnect');
  assert.equal(log.length, 12);
});

test('zero width result is retried, not cached', () => {
  const s = setup({ layout: false });
  s.fitWidth('abcdefghij', 'x', 1, 'm', s.root);
  s.fitWidth('abcdefghij', 'x', 1, 'm', s.root);
  assert.equal(s.log.length, 8);
});

test('fitText sets --wd and labels only on ellipsis', () => {
  const s = setup();
  const g = { getComputedStyle: () => ({ fontWeight: '500', fontSize: '16px', fontFamily: 'Archivo' }) };
  const document = { createElement: () => ({ style: {}, setAttribute() {}, getBoundingClientRect() { return { width: this.textContent.length * 10 * FACTOR[parseFloat(this.style.fontStretch)] }; } }) };
  const { fitText, clearFitCache } = loadSrc(['86b-fit'], ['fitText', 'clearFitCache'], { ...g, document });
  clearFitCache();
  const mk = (w) => {
    const attrs = {}, props = {};
    return { clientWidth: w, title: '', getRootNode: () => s.root, style: { setProperty: (k, v) => { props[k] = v; } },
      setAttribute: (k, v) => { attrs[k] = v; }, removeAttribute: (k) => { delete attrs[k]; }, attrs, props };
  };
  const a = mk(85); fitText(a, 'abcdefghij', 'm');
  assert.equal(a.props['--wd'], '84'); assert.equal(a.attrs['aria-label'], undefined);
  const b = mk(40); fitText(b, 'abcdefghij', 'm');
  assert.equal(b.props['--wd'], '76'); assert.equal(b.title, 'abcdefghij'); assert.equal(b.attrs['aria-label'], 'abcdefghij');
});

test('a Document root measures in document.body; the span has no size containment', () => {
  const { fitWidth, spans } = setup();
  const body = { appended: 0, appendChild(sp) { this.appended++; sp.isConnected = true; } };
  const docRoot = { nodeType: 9, isConnected: true, body, appendChild() { throw new Error('HierarchyRequestError'); } };
  assert.equal(fitWidth('abcdefghij', 'x', 85, 'm', docRoot), 84);
  assert.equal(body.appended, 1);
  assert.doesNotMatch(spans[0].style.cssText, /contain:\s*(strict|size|content)/);
});
