// fitWords (00-util.js): data-hy marks only the text elements whose width overflows, so only they hyphenate (hyphens:auto
// is under [data-hy] in CSS). jsdom has no layout: scrollWidth and clientWidth are stubbed per element.
// Run: node --test tests/fit-words.test.mjs
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const root = new URL('..', import.meta.url).pathname;
const hasJsdom = existsSync(`${root}node_modules/jsdom`);
const { JSDOM } = hasJsdom ? require(require.resolve('jsdom', { paths: [root] })) : {};
const src = readFileSync(new URL('../card/src/00-util.js', import.meta.url), 'utf8') + '\n' + readFileSync(new URL('../card/src/04-hyph-de.js', import.meta.url), 'utf8');
const windows = [];
after(() => windows.forEach(w => w.close()));

const boot = html => {
  const w = new JSDOM(`<!doctype html><body>${html}</body>`, { runScripts: 'outside-only' }).window;
  windows.push(w);
  w.eval(`${src}\nglobalThis.fitWords = fitWords;`);
  return w;
};
const size = (el, scroll, client) => {
  Object.defineProperty(el, 'scrollWidth', { configurable: true, get: () => scroll });
  Object.defineProperty(el, 'clientWidth', { configurable: true, get: () => client });
};

test('fitWords marks an element whose word is wider than its box, and only that one', { skip: !hasJsdom }, () => {
  const w = boot('<div id="r"><span class="kn" id="a">Wohnzimmerlampe</span><span class="kn" id="b">Decke</span><span class="kn" id="c">Kellerraum</span><p id="d">other</p></div>');
  const q = id => w.document.getElementById(id);
  size(q('a'), 140, 100);   // too wide
  size(q('b'), 60, 100);    // fits
  size(q('c'), 101, 100);   // a 1 px cut is an overflow too (a name cut by one pixel must hyphenate)
  size(q('d'), 500, 100);   // not a text element of the list
  w.fitWords(q('r'));
  assert.deepEqual(['a', 'b', 'c', 'd'].map(id => q(id).hasAttribute('data-hy')), [true, false, true, false]);
});

test('fitWords drops a mark that no longer applies (resize, shorter name) and keeps one that still does', { skip: !hasJsdom }, () => {
  const w = boot('<div id="r"><h2 id="h">Haustürleuchte</h2><i class="kn" id="k">k</i></div>');
  const q = id => w.document.getElementById(id);
  size(q('h'), 200, 100);
  size(q('k'), 50, 100);
  q('k').setAttribute('data-hy', '');   // left over from a narrower box
  w.fitWords(q('r'));
  assert.equal(q('h').hasAttribute('data-hy'), true);
  assert.equal(q('k').hasAttribute('data-hy'), false);
  size(q('h'), 90, 100);
  w.fitWords(q('r'));
  assert.equal(q('h').hasAttribute('data-hy'), false);
});

test('fitWords reads every width before it writes a mark (one layout pass)', { skip: !hasJsdom }, () => {
  const w = boot('<div id="r"><span class="rm-title" id="a">a</span><span class="rm-title" id="b">b</span></div>');
  const q = id => w.document.getElementById(id), log = [];
  for (const id of ['a', 'b']) {
    Object.defineProperty(q(id), 'scrollWidth', { get: () => { log.push('read'); return 200; } });
    Object.defineProperty(q(id), 'clientWidth', { get: () => 100 });
    const set = q(id).setAttribute.bind(q(id));
    q(id).setAttribute = (k, v) => { log.push('write'); set(k, v); };
  }
  w.fitWords(q('r'));
  // reads of both, then the writes of the step (data-sm), the re-read of the stepped names, then the hyphen marks: never a read between two writes of one batch
  assert.deepEqual(log, ['read', 'read', 'write', 'write', 'read', 'read', 'write', 'write']);
});

test('fitWords tolerates a missing root', { skip: !hasJsdom }, () => {
  const w = boot('');
  assert.doesNotThrow(() => { w.fitWords(null); w.fitWords(undefined); });
});

test('GrafitElement runs fitWords after a render that painted and on every size change', () => {
  const base = readFileSync(new URL('../card/src/18-base.js', import.meta.url), 'utf8');
  assert.match(base, /if \(painted\) fitWords\(this\.screenEl\);/);
  assert.match(base, /document\.fonts\.addEventListener\('loadingdone', refit\)/, 'a late font changes the widths');
  // the font hook is registered on every attach (connectedCallback), not once in the first render: _offs is cleared on detach
  const attach = base.slice(base.indexOf('  connectedCallback()'), base.indexOf('  disconnectedCallback()'));
  assert.match(attach, /document\.fonts\.addEventListener\('loadingdone', refit\)/);
  assert.match(attach, /_offs\.push\(\(\) => document\.fonts\.removeEventListener/);
  assert.doesNotMatch(base.slice(base.indexOf('_rendered = true')), /document\.fonts\.addEventListener/);
  assert.match(base, /observeSize\(this\.screenEl, box => \{.*fitWords\(this\.screenEl\); \}\)\);/);
});

test('fitWords steps a room title down one size before it hyphenates, and hyphenates only what still overflows', { skip: !hasJsdom }, () => {
  const w = boot('<div id="r"><span class="rm-title" id="a">Waschmaschine</span><span class="rm-title" id="b">Spülmaschinenfach</span><span class="gh" id="c">Kopfzeile</span></div>');
  const q = id => w.document.getElementById(id);
  // a fits at the smaller step (100 px box), b overflows at both, c has no step and overflows
  const need = { a: [112, 100], b: [150, 130], c: [140] };
  for (const id of ['a', 'b', 'c']) {
    Object.defineProperty(q(id), 'scrollWidth', { configurable: true, get: () => need[id][q(id).hasAttribute('data-sm') ? 1 : 0] || need[id][0] });
    Object.defineProperty(q(id), 'clientWidth', { configurable: true, get: () => 100 });
  }
  w.fitWords(q('r'));
  assert.deepEqual(['a', 'b', 'c'].map(id => [q(id).hasAttribute('data-sm'), q(id).hasAttribute('data-hy')]), [[true, false], [false, true], [false, true]]);
  size(q('a'), 90, 100);   // later it fits at the normal size again: no step
  w.fitWords(q('r'));
  assert.equal(q('a').hasAttribute('data-sm'), false);
});

test('fitWords marks a key under 160 px as stacked (data-st) and clears it when the key grows', { skip: !hasJsdom }, () => {
  const w = boot('<div id="r"><button class="key" data-a="key" id="k"></button></div>');
  const k = w.document.getElementById('k');
  let width = 150;
  Object.defineProperty(k, 'offsetWidth', { configurable: true, get: () => width });   // the layout width (a transform does not change it)
  w.fitWords(w.document.getElementById('r'));
  assert.equal(k.hasAttribute('data-st'), true);
  width = 165;
  w.fitWords(w.document.getElementById('r'));
  assert.equal(k.hasAttribute('data-st'), false);
});

test('fitWords never sets a key name smaller than its neighbours: it hyphenates at the normal size', { skip: !hasJsdom }, () => {
  const w = boot('<div id="r"><span class="kn" id="a">Waschmaschine</span></div>');
  const a = w.document.getElementById('a');
  Object.defineProperty(a, 'scrollWidth', { configurable: true, get: () => (a.hasAttribute('data-sm') ? 100 : 112) });
  Object.defineProperty(a, 'clientWidth', { configurable: true, get: () => 100 });
  w.fitWords(w.document.getElementById('r'));
  assert.equal(a.hasAttribute('data-sm'), false);
  assert.equal(a.hasAttribute('data-hy'), true);
});

test('fitWords hyphenates an overflowing name at its compound joints, with soft hyphens, and takes them back when it fits', { skip: !hasJsdom }, () => {
  const w = boot('<div id="r"><span class="kn" id="a">Steckdose Waschmaschine</span><span class="kn" id="b">Dachfensterrollladen</span></div>');
  const q = id => w.document.getElementById(id);
  w.Range.prototype.getBoundingClientRect = function () { return { width: this.toString().length * 10 }; };
  size(q('a'), 230, 100);
  size(q('b'), 200, 100);
  w.fitWords(q('r'));
  assert.equal(q('a').textContent.replace(/­/g, '|'), 'Steckdose Wasch|maschine', 'Steckdose fits its line: whole');
  assert.equal(q('b').textContent.replace(/­/g, '|'), 'Dach|fensterrollladen', 'one break per word');
  assert.equal(q('b').style.getPropertyValue('hyphens'), 'manual');
  size(q('b'), 90, 100);
  w.fitWords(q('r'));
  assert.equal(q('b').textContent, 'Dachfensterrollladen');
});

test('hyphenate: compounds break at their joints, unknown words at a syllable with four letters on each side', { skip: !hasJsdom }, () => {
  const w = boot('');
  w.eval(`${src}\nglobalThis.hy = hyphenate;`);
  const h = word => w.hy(word).replace(/­/g, '-');
  const want = { Waschmaschine: 'Wasch-maschine', Dachfensterrollladen: 'Dach-fenster-rollladen', Kühlschrank: 'Kühl-schrank', Spülmaschine: 'Spül-maschine',
    Wäschetrockner: 'Wäsche-trockner', Garagentor: 'Garagen-tor', Steckdose: 'Steck-dose', Luftreiniger: 'Luft-reiniger',
    Heizkörperthermostat: 'Heiz-körper-thermostat', Bewegungsmelder: 'Bewegungs-melder', Fensterkontakt: 'Fenster-kontakt',
    Außenbeleuchtung: 'Außen-beleuchtung', Wohnzimmerlampe: 'Wohn-zimmer-lampe', Rollladen: 'Roll-laden' };
  for (const [k, v] of Object.entries(want)) assert.equal(h(k), v);
  for (const word of ['Unterputzrelais', 'Kronleuchterkabel', 'Zwischenstecker']) {
    const at = []; let n = 0;
    for (const c of w.hy(word)) { if (c === '\u00AD') at.push(n); else n++; }
    assert.ok(at.length > 0, word);
    for (const i of at) assert.ok(i >= 4 && word.length - i >= 4, `${word} breaks at ${i}`);
  }
  assert.equal(h('Unterfenstern'), 'Unter-fenstern', 'st stays together, three letters do not make a piece');
  assert.equal(h('Decke'), 'Decke');
  assert.equal(h('Zwischenstecker'), 'Zwischen-stecker');
});

test('hyphenate: a word without known joints never breaks inside a consonant cluster and keeps four letters on each side of every break', { skip: !hasJsdom }, () => {
  const w = boot('');
  w.eval(`${src}\nglobalThis.hy = hyphenate;`);
  const h = word => w.hy(word).replace(/\u00AD/g, '-');
  // the stems of these are not in the stem list: the syllable rule decides
  const want = { Gefrierschrank: 'Gefrier-schrank', Lautsprecher: 'Laut-spre-cher', Netzwerkdrucker: 'Netzwerk-drucker', Unterfenstern: 'Unter-fenstern', Fußbodenheizung: 'Fußbo-denhei-zung', Treppenhauslicht: 'Treppen-haus-licht' };
  for (const [k, v] of Object.entries(want)) assert.equal(h(k), v);
  for (const word of ['Fußbodenheizung', 'Treppenhauslicht', 'Gefrierschrank', 'Lautsprecher', 'Netzwerkdrucker', 'Durchlauferhitzer', 'Kronleuchterkabel', 'Schuhschrank']) {
    const parts = h(word).split('-');
    for (const p of parts) assert.ok(p.length >= 4, `${word}: piece ${p}`);
  }
});

test('fitWords drops the count of the home heading when it would wrap under the heading, and brings it back when it fits', { skip: !hasJsdom }, () => {
  const w = boot('<div class="home"><section class="agenda"><div class="head" id="h"><span class="cap" id="c">Heute</span><span class="cap cnt" id="n">2</span></div></section></div>');
  const q = id => w.document.getElementById(id);
  let top = 20;
  Object.defineProperty(q('c'), 'offsetTop', { configurable: true, get: () => 0 });
  Object.defineProperty(q('n'), 'offsetTop', { configurable: true, get: () => top });
  w.fitWords(w.document.body);
  assert.ok(q('h').hasAttribute('data-nocnt'));
  top = 0;
  w.fitWords(w.document.body);
  assert.ok(!q('h').hasAttribute('data-nocnt'));
});

test('fitWords marks a key name whose short word still overflows (data-bw), and no other name', { skip: !hasJsdom }, () => {
  const w = boot('<div id="r"><span class="kn" id="k">Außer Haus</span><span class="kn" id="m">Schreibtischlampe</span><span class="rm-title" id="t">Außer</span></div>');
  const q = id => w.document.getElementById(id);
  for (const id of ['k', 'm', 't']) { Object.defineProperty(q(id), 'scrollWidth', { get: () => (id === 'm' && q(id).textContent.includes('\u00AD') ? 100 : 200) }); Object.defineProperty(q(id), 'clientWidth', { get: () => 100 }); }   // the long word fits once it has its break
  w.fitWords(q('r'));
  assert.ok(q('k').hasAttribute('data-bw'), 'no break point: a last resort break');
  assert.ok(!q('m').hasAttribute('data-bw'), 'a long word hyphenates instead');
  assert.ok(!q('t').hasAttribute('data-bw'), 'only key names');
});

test('fitWords gives a room title every break point when one break still leaves a part wider than its box, a key name keeps one', { skip: !hasJsdom }, () => {
  const w = boot('<div id="r"><h3 class="rm-title" id="t">Hauswirtschaftsraum</h3><span class="kn" id="k">Hauswirtschaftsraum</span></div>');
  const q = id => w.document.getElementById(id);
  w.Range.prototype.getBoundingClientRect = function () { return { width: this.toString().length * 10 }; };
  size(q('t'), 200, 60);   // 60 px: no part of the word fits on a line after a single break (12 or 7 letters at 10 px)
  size(q('k'), 200, 60);
  w.fitWords(q('r'));
  const parts = id => q(id).textContent.split('­').length;
  assert.ok(parts('t') >= 3, `title: ${q('t').textContent.replace(/­/g, '|')}`);
  assert.equal(parts('k'), 2, 'a key name hyphenates once');
});

test('fitWords sheds the segments after the first dot of a one-line state that runs past its box, and brings them back when it fits', { skip: !hasJsdom }, () => {
  const w = boot('<div id="r"><button class="key" data-a="key" id="k"><span class="ks" id="s">21,5 °C <span class="sg">· <span class="sv">Bereit</span></span></span></button></div>');
  const q = id => w.document.getElementById(id);
  let scroll = 97;
  Object.defineProperty(q('s'), 'scrollWidth', { configurable: true, get: () => scroll });
  Object.defineProperty(q('s'), 'clientWidth', { configurable: true, get: () => 82 });
  const cs = w.getComputedStyle;
  w.getComputedStyle = el => (el === q('s') ? { whiteSpace: 'nowrap' } : cs.call(w, el));
  w.fitWords(q('r'));
  assert.equal(q('k').hasAttribute('data-nosg'), true);
  scroll = 82;
  w.fitWords(q('r'));
  assert.equal(q('k').hasAttribute('data-nosg'), false);
});

test('fitWords also marks a key name whose hyphenated head still overflows (data-bw)', { skip: !hasJsdom }, () => {
  const w = boot('<div id="r"><span class="kn" id="k">Deckenlicht</span></div>');
  const k = w.document.getElementById('k');
  Object.defineProperty(k, 'scrollWidth', { get: () => 200 });
  Object.defineProperty(k, 'clientWidth', { get: () => 100 });
  w.fitWords(k.parentElement);
  assert.ok(k.textContent.includes('­'), 'the word got its break');
  assert.ok(k.hasAttribute('data-bw'), 'the head is still too wide: last resort break');
});
