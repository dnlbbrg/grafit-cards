// The build: one self-contained bundle, no leftovers of removed features, byte-identical on a second run.
// Run: node --test tests/build.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const build = out => execFileSync('python3', [`${root}tools/build-card.py`, '--out', out], { cwd: root, stdio: 'pipe' });
const dir = mkdtempSync(join(tmpdir(), 'grafit-build-'));
const first = join(dir, 'g.js'), second = join(dir, 'g2.js');
build(first);
const text = readFileSync(first, 'utf8');

test('the bundle passes node --check as a module', () => {
  execFileSync('node', ['--check', '--input-type=module'], { input: readFileSync(first), stdio: ['pipe', 'pipe', 'pipe'] });
});

test('the bundle registers grafit-card and embeds the font', () => {
  assert.ok(text.includes("['grafit-card', GrafitCard]") && text.includes('customElements.define(tag, cls)'));
  assert.ok(text.includes("'data:font/woff2;base64,"));
  // the bundle starts with the package.json version (the first release is 0.1.0, no longer the development 0.0.0), then the font
  const version = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version;
  assert.ok(text.startsWith(`const GRAFIT_VERSION = '${version}';\n\nconst FONT_DATA = 'data:font/woff2;base64,`));
  assert.equal(text.match(/GRAFIT_VERSION = '/g).length, 1);
});

test('no import.meta and no seed names are left', () => {
  assert.ok(!text.includes('import.meta'));
  const defined = [...text.matchAll(/customElements\.define\('([^']+)'/g)].map(m => m[1]);
  assert.deepEqual(defined, []);
  const tags = [...text.match(/const REGISTER_ELEMENTS = \[([^]*?)\n\];/)[1].matchAll(/\['([^']+)'/g)].map(m => m[1]);
  assert.equal(tags.length, 14);   // includes grafit-cameras, grafit-form-editor, grafit-columns, the arrange bar and the setup dialog
  assert.ok(tags.every(tag => /^(grafit-|ll-strategy-)/.test(tag)));
  assert.ok(!text.includes('CARD_BASE'));
});

test('the modules of removed features are not in the bundle', () => {
  for (const name of ['Durchsage', 'Kamera', 'Wohnzimmer', 'Geburtstag', 'Appliances', 'Records', 'Popup']) {
    assert.ok(!text.includes(`const ${name}`), `const ${name}`);
  }
});

test('two builds give identical bytes', () => {
  build(second);
  assert.ok(readFileSync(second).equals(readFileSync(first)));
});

test('the build prints a byte report within the budget', () => {
  const out = execFileSync('python3', [`${root}tools/build-card.py`, '--out', join(dir, 'r.js')], { cwd: root, encoding: 'utf8' });
  for (const name of ['raw', 'code gzip', 'font']) assert.match(out, new RegExp(`${name}\\s+[\\d.]+ KB of [\\d.]+ KB`));
});

test('the build fails above each budget', () => {
  for (const flag of ['--raw-kb', '--code-gzip-kb', '--font-kb']) {
    const r = spawnSync('python3', [`${root}tools/build-card.py`, '--out', join(dir, 'b.js'), flag, '1'], { cwd: root, encoding: 'utf8' });
    assert.equal(r.status, 1, flag);
    assert.match(r.stderr, /size budget exceeded/);
  }
});

test('the default budgets are 120 KB of font, 330 KB of code gzip and 1400 KB raw', () => {
  const py = readFileSync(`${root}tools/build-card.py`, 'utf8');
  const dflt = flag => Number(py.match(new RegExp(`"${flag}", type=float, default=(\\d+)`))?.[1]);
  assert.equal(dflt('--font-kb'), 120);
  assert.equal(dflt('--code-gzip-kb'), 330);
  assert.equal(dflt('--raw-kb'), 1400);
});

test('a build over budget writes no file', () => {
  const out = join(dir, 'never.js');
  const r = spawnSync('python3', [`${root}tools/build-card.py`, '--out', out, '--code-gzip-kb', '1'], { cwd: root, encoding: 'utf8' });
  assert.equal(r.status, 1);
  assert.equal(existsSync(out), false);
});

test('the bundle embeds the latin and latin-ext font subsets', () => {
  const out = join(dir, 'f.js');
  execFileSync('python3', [`${root}tools/build-card.py`, '--out', out], { cwd: root });
  const js = readFileSync(out, 'utf8');
  assert.match(js, /const FONT_DATA = 'data:font\/woff2;base64,/);
  assert.match(js, /const FONT_EXT_DATA = 'data:font\/woff2;base64,/);
});

test('the embedded font keeps the full weight and width axes', () => {
  const host = readFileSync(`${root}card/src/85-host.js`, 'utf8');
  assert.match(host, /font-weight:100 900;font-stretch:75% 125%/);
});

test('the shipped CSS carries no source comments and loses no rule or content string to the strip', () => {
  const dist = readFileSync(new URL('../dist/grafit-card.js', import.meta.url), 'utf8');
  const css = JSON.parse(dist.match(/const CSS_TEXT = (".*?");\n/s)[1]);
  assert.ok(css.length > 10000, 'CSS_TEXT found');
  assert.ok(!css.includes('/*'), 'a comment reached the bundle');
  assert.equal(css.split('{').length, css.split('}').length, 'braces stay balanced');
  for (const f of readdirSync(new URL('../card/', import.meta.url)).filter(n => n.endsWith('.css'))) {
    const src = readFileSync(new URL(`../card/${f}`, import.meta.url), 'utf8');
    for (const m of src.matchAll(/[{;]content:("[^"\n]*")/g)) assert.ok(css.includes(`content:${m[1]}`), `${f}: content:${m[1]} lost`);
  }
});
