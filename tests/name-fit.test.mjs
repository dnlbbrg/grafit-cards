// Name fitting: a word that fits its line is never split, at most one break per word at a compound joint,
// equal tiles break equally, a key name stops at three lines, and keys inside a sheet are fitted like page keys.
// jsdom has no layout: scrollWidth, clientWidth and the range rect are stubbed (10 px per letter).
// Run: node --test tests/name-fit.test.mjs
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const root = new URL('..', import.meta.url).pathname;
const hasJsdom = existsSync(`${root}node_modules/jsdom`);
const { JSDOM } = hasJsdom ? require(require.resolve('jsdom', { paths: [root] })) : {};
const read = f => readFileSync(new URL(`../card/${f}`, import.meta.url), 'utf8');
const src = read('src/00-util.js') + '\n' + read('src/04-hyph-de.js');
const windows = [];
after(() => windows.forEach(w => w.close()));

const names = ['Hintergrundbeleuchtung (rechts)', 'Hintergrundbeleuchtung (links)', 'Steckdose Waschmaschine', 'Terrassenbeleuchtung (Mitte links)', 'Vitrinenbeleuchtung'];
const shown = (w, id) => w.document.getElementById(id).textContent.replace(/­/g, '|');
function boot(boxPx) {
  const w = new JSDOM(`<!doctype html><body><div id="r">${names.map((n, i) => `<span class="kn" id="n${i}">${n}</span>`).join('')}</div></body>`, { runScripts: 'outside-only' }).window;
  windows.push(w);
  w.eval(`${src}\nglobalThis.fitWords = fitWords;`);
  w.Range.prototype.getBoundingClientRect = function () { return { width: this.toString().length * 10 }; };
  names.forEach((n, i) => {
    const el = w.document.getElementById(`n${i}`);
    // the element overflows when its longest word is wider than the box (a line of its own)
    const longest = () => Math.max(...el.textContent.replace(/­/g, '').split(' ').map(x => x.length)) * 10;
    Object.defineProperty(el, 'scrollWidth', { configurable: true, get: longest });
    Object.defineProperty(el, 'clientWidth', { configurable: true, get: () => boxPx });
  });
  w.fitWords(w.document.getElementById('r'));
  return w;
}

test('a word that fits its line is never split, a wider one breaks once at its compound joint', { skip: !hasJsdom }, () => {
  const w = boot(140);
  assert.equal(shown(w, 'n2'), 'Steckdose Waschmaschine', 'both words fit 140 px: no soft hyphen at all');
  assert.equal(shown(w, 'n0'), 'Hintergrund|beleuchtung (rechts)', 'one break, at the joint');
  assert.equal(shown(w, 'n3'), 'Terrassen|beleuchtung (Mitte links)');
  assert.equal(shown(w, 'n4'), 'Vitrinen|beleuchtung');
});

test('every word gets at most one soft hyphen, and a narrow line still breaks only once', { skip: !hasJsdom }, () => {
  const w = boot(90);
  for (let i = 0; i < names.length; i++) for (const word of shown(w, `n${i}`).split(' ')) assert.ok(word.split('|').length <= 2, word);
  assert.equal(shown(w, 'n2'), 'Steckdose Wasch|maschine');
});

test('equal tiles with equal names break equally', { skip: !hasJsdom }, () => {
  const w = boot(110);
  const a = shown(w, 'n0').replace('(rechts)', ''), b = shown(w, 'n1').replace('(links)', '');
  assert.equal(a, b);
});

test('a key name stops at three lines with an ellipsis, the key title keeps the full name', () => {
  const css = read('keys.css');
  const rule = css.slice(css.indexOf('.key[data-a=key] .kn{'), css.indexOf('.key[data-a=key] .kn[data-hy]'));
  assert.match(rule, /-webkit-line-clamp:3/);
  assert.match(rule, /display:-webkit-box/);
  assert.match(read('src/40-key.js'), /title="\$\{esc\(m\.title\)\}"/);
});

test('keys inside a sheet are fitted like page keys, on open and on every update', () => {
  const sheet = read('src/42-sheet.js');
  assert.match(sheet, /appendChild\(el\);\s*fitWords\(el\);/);
  assert.match(sheet, /morphChildren\(SHEET_NOW\.el, t\.content, true\);\s*fitWords\(SHEET_NOW\.el\);/);
});
