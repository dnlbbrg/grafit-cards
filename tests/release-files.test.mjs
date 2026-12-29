// The files a release needs: HACS metadata, licences, funding, README images, the workflow, a bundle that matches the sources.
// Run: node --test tests/release-files.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { GERMAN, english } from './lib/docs.mjs';

const root = new URL('..', import.meta.url).pathname;
const read = p => readFileSync(join(root, p), 'utf8');

test('hacs.json has name, filename and a minimum Home Assistant version', () => {
  const h = JSON.parse(read('hacs.json'));
  assert.equal(h.name, 'Grafit Cards');
  assert.equal(h.filename, 'grafit-card.js');
  assert.match(h.homeassistant, /^\d{4}\.\d{1,2}\.\d+$/);
  assert.ok(!('content_in_root' in h));
});

test('LICENSE is MIT', () => {
  assert.ok(read('LICENSE').startsWith('MIT License'));
});

test('the font licence is the SIL Open Font License 1.1 with the Archivo copyright line', () => {
  const t = read('card/fonts/OFL.txt');
  assert.ok(t.includes('SIL OPEN FONT LICENSE Version 1.1'));
  assert.ok(t.includes('Copyright 2020 The Archivo Project Authors (https://github.com/Omnibus-Type/Archivo)'));
});

test('FUNDING.yml names Ko-fi and the channel membership', () => {
  const t = read('.github/FUNDING.yml');
  assert.equal(t, 'ko_fi: allesautomatisch\ncustom: ["https://www.youtube.com/@alles-automatisch/join"]\n');
});

test('every image in the README, the chapters and the German page lives under docs/images/', () => {
  const text = `${english()}\n${read(GERMAN)}`;
  const raw = 'https://raw.githubusercontent.com/dnlbbrg/grafit-cards/main/';
  const imgs = [...text.matchAll(/!\[[^\]]*\]\(([^)]+)\)/g), ...text.matchAll(/<img[^>]*\ssrc="([^"]+)"/g)]
    .map(m => m[1]).filter(u => u.startsWith(raw) || !/^https?:/.test(u)).map(u => u.replace(raw, ''));
  assert.ok(imgs.length >= 4);
  for (const u of imgs) assert.match(u, /^docs\/images\/[a-z-]+\.(png|webp)$/, u);
});

test('the validate workflow runs the HACS action for plugins on ubuntu without a schedule', () => {
  const t = read('.github/workflows/validate.yml');
  assert.match(t, /^name: Validate$/m);
  assert.match(t, /uses: hacs\/action@[0-9a-f]{40} # main/);
  assert.match(t, /category: plugin/);
  assert.match(t, /runs-on: ubuntu-latest/);
  assert.match(t, /workflow_dispatch/);
  assert.ok(!/schedule|cron/.test(t));
  assert.match(t, /^permissions:\n  contents: read$/m);
});

test('the pre-commit hook clears the git environment before it runs anything', () => {
  const lines = read('.githooks/pre-commit').split('\n').filter(l => l && !l.startsWith('#'));
  const body = lines.filter(l => !l.startsWith('#!')), at = body.indexOf('unset $(git rev-parse --local-env-vars)');
  assert.ok(at >= 0, 'the hook unsets the local git variables');
  // before the unset only plain variable copies may run (the index git hands the hook), never a command
  assert.ok(body.slice(0, at).every(l => /^[a-z_]+=\$\{GIT_[A-Z_]+:-\}$/.test(l)), body.slice(0, at).join(' | '));
  // git add in the hook writes to the index git handed it, else commit -a fails on the locked main index
  assert.match(body.join('\n'), /GIT_INDEX_FILE=\$idx git add dist\/grafit-card\.js/);
});

test('dist/grafit-card.js equals a fresh build of the sources', () => {
  const dir = mkdtempSync(join(tmpdir(), 'grafit-release-'));
  try {
    const out = join(dir, 'g.js');
    execFileSync('python3', [join(root, 'tools/build-card.py'), '--out', out], { cwd: root, stdio: 'pipe' });
    assert.ok(readFileSync(out).equals(readFileSync(join(root, 'dist/grafit-card.js'))),
      'dist/grafit-card.js is stale: run python3 tools/build-card.py and commit dist/grafit-card.js');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
