// The numbers and claims of the README and its guide chapters that the configuration test does not cover: the bundle size, the demo homes, the defaults it names,
// and the gallery (every image exists, is under 1 MB, is listed with its command, and carries an English alt text).
// Run: node --test tests/readme-claims.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { loadSrc, stubContext } from './lib/load.mjs';
import { GERMAN, english } from './lib/docs.mjs';

const root = new URL('..', import.meta.url).pathname;
const read = p => readFileSync(`${root}${p}`, 'utf8');
const readme = english(), listing = read('docs/images/README.md');
const { CFG_DEMO_HOUSES, DEFAULTS } = loadSrc(['00-util', '02-config'], ['CFG_DEMO_HOUSES', 'DEFAULTS'], stubContext());

test('the bundle line gives the size of dist/grafit-card.js and its gzip -9 size within 5 % (1 KB is 1024 bytes)', () => {
  const file = readFileSync(`${root}dist/grafit-card.js`);
  const gz = execFileSync('gzip', ['-9', '-c', `${root}dist/grafit-card.js`], { maxBuffer: 1 << 26 }).length;
  const m = readme.match(/The bundle is one file of about ([0-9.]+) MB \(about ([0-9]+) KB gzipped, `gzip -9`\)/);
  assert.ok(m, 'README has the bundle line');
  const near = (said, real) => Math.abs(said - real) / real <= 0.05;
  assert.ok(near(Number(m[1]), file.length / 1024 / 1024), `README says ${m[1]} MB, the file is ${(file.length / 1048576).toFixed(2)} MB`);
  assert.ok(near(Number(m[2]), gz / 1024), `README says ${m[2]} KB gzipped, it is ${Math.round(gz / 1024)} KB`);
});

test('the README names exactly the demo homes of the card', () => {
  const named = readme.match(/\?grafit-demo=family` picks one of the demo homes \(([^)]*)\)/)[1].match(/`([a-z0-9]+)`/g).map(x => x.slice(1, -1));
  assert.deepEqual(named, [...CFG_DEMO_HOUSES]);
});

test('the defaults the README names are the defaults of the code', () => {
  assert.equal(DEFAULTS.volume_step, 0.03);
  assert.ok(/`volume_step` \| number 0\.01 to 0\.2 \| `0\.03`/.test(readme));
  assert.equal(DEFAULTS.eink_refresh, 15);
  assert.ok(/\| `eink\.refresh` \| `15` \|/.test(readme));
  assert.equal(DEFAULTS.dim_after, 10);
  assert.ok(/\| `wall\.dim_after` \| `10` \|/.test(readme));
  for (const [k, v] of Object.entries(DEFAULTS.phase_times)) assert.ok(readme.includes(`| \`${k}\` | \`${v}\` |`), k);
  assert.match(read('card/src/89-tv.js'), /TV_HOLD_MS = 800;/);
  assert.match(readme, /OK held for 0\.8 seconds/);
});

test('the README says in one sentence that the screenshots show the German interface', () => {
  assert.match(read('README.md'), /All screenshots show the German interface: the demo home is German, and the card speaks German and English/);
});

test('every image of the README is a file under 1 MB with an alt text, and docs/images lists every image with a command', () => {
  const tags = [...`${readme}\n${read(GERMAN)}`.matchAll(/<img\b[^>]*>/g)].map(m => m[0]).filter(t => !t.includes('shields.io') && !t.includes('my.home-assistant.io'));
  const files = new Set();
  for (const t of tags) {
    const src = /src="https:\/\/raw\.githubusercontent\.com\/dnlbbrg\/grafit-cards\/main\/(docs\/images\/[^"]+)"/.exec(t);
    assert.ok(src, `an image with a raw URL: ${t}`);
    assert.ok(/ alt="[^"]{12,}"/.test(t), `alt text: ${src[1]}`);
    files.add(src[1]);
  }
  for (const f of ['home-day', 'home-morning', 'home-evening', 'home-night', 'rooms', 'music', 'phone', 'phone-light', 'eink', 'energy', 'wizard', 'arrange', 'no-room', 'icon'])
    assert.ok(files.has(`docs/images/${f}.png`), `${f}.png is shown`);
  for (const f of readdirSync(`${root}docs/images`).filter(n => /\.(png|svg)$/.test(n))) {
    assert.ok(statSync(`${root}docs/images/${f}`).size < 1_000_000, `${f} is under 1 MB`);
    assert.ok(listing.includes(`\`${f}\``), `${f} is listed in docs/images/README.md`);
  }
  for (const f of files) assert.ok(existsSync(`${root}${f}`), `${f} exists`);
  assert.ok(!/--language en/.test(listing), 'every command renders the German interface');
});
