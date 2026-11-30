// The private-data scanner: built-in patterns, external pattern file, allow file, exit codes, PNG text chunks.
// Run: node --test tests/private-scan.test.mjs
// Every planted value is invented and assembled from parts, so this file holds no hit itself.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';

const scanner = new URL('../tools/private-scan.mjs', import.meta.url).pathname;
const base = mkdtempSync(join(tmpdir(), 'grafit-scan-'));
after(() => rmSync(base, { recursive: true, force: true }));

// the environment without any GIT_* variable, so the temp repo is not mixed up with a running hook
const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')));
const git = (cwd, ...a) => execFileSync('git', a, { cwd, env, stdio: 'pipe' });
const dot = (...p) => p.join('.');

let n = 0;
function repo(files) {
  const dir = join(base, `r${n++}`);
  mkdirSync(dir);
  git(dir, 'init', '-q');
  for (const [name, body] of Object.entries(files)) {
    mkdirSync(join(dir, name, '..'), { recursive: true });
    writeFileSync(join(dir, name), body);
  }
  git(dir, 'add', '-A');
  return dir;
}
const scan = (cwd, ...a) => {
  const r = spawnSync('node', [scanner, ...a], { cwd, env, encoding: 'utf8' });
  return { code: r.status, out: r.stdout, err: r.stderr };
};

const planted = {
  'a.txt': `host ${dot('10', '1', '2', '3')}\n`,
  'b.txt': `ok\nhost ${dot('19' + '2', '168', '0', '9')}\n`,
  'c.txt': `host ${dot('172', '16', '4', '4')}\n`,
  'd.txt': `url ${dot('8', '8', '4', '4')}:8123\n`,
  'e.txt': `mail ${'someone'}@${'mail'}.${'test'}\n`,
  'f.txt': `path ${'/Us'}ers/name/x\n`,
  'g.txt': `path ${'/ho'}me/name/x\n`,
  'h.txt': `Authorization: ${'Bear'}er ${'a'.repeat(24)}\n`,
  'i.txt': `t = ${'e' + 'yJ'}${'a'.repeat(12)}.x\n`,
  'j.txt': `${'access'}_${'token'}\n`,
  'k.txt': `${'hass'}${'Tokens'}\n`,
  'l.txt': `hash ${'ab12'.repeat(10)}\n`,
};

test('every built-in pattern is reported with file and line, exit 1', () => {
  const r = scan(repo(planted), '--no-external');
  assert.equal(r.code, 1);
  for (const [name, body] of Object.entries(planted)) {
    const line = body.split('\n').findIndex(l => l && l !== 'ok') + 1;
    assert.match(r.out, new RegExp(`^${name.replace('.', '\\.')}:${line}: `, 'm'), name);
  }
});

test('a clean repository exits 0, also for noreply and example addresses', () => {
  const dir = repo({ 'a.txt': `hello\nnoreply@${'x'}.test\nme@${'example'}.org\n` });
  const r = scan(dir, '--no-external');
  assert.equal(r.code, 0);
  assert.match(r.out, /clean/);
});

test('an external pattern file adds hits, labelled by line number and never echoed', () => {
  const dir = repo({ 'a.txt': 'one\nthe flurbo room\n' });
  const pf = join(base, 'patterns-a.txt');
  writeFileSync(pf, '# invented\nnothing-here\nflurbo\n');
  const r = scan(dir, '--patterns', pf);
  assert.equal(r.code, 1);
  assert.match(r.out, /^a\.txt:2: external pattern, line 3 of the pattern file$/m);
  assert.ok(!r.out.includes('flurbo'));
});

test('a missing external pattern file exits 2 unless --no-external is given', () => {
  const dir = repo({ 'a.txt': 'hello\n' });
  const gone = join(base, 'does-not-exist.txt');
  assert.equal(scan(dir, '--patterns', gone).code, 2);
  assert.equal(scan(dir, '--patterns', gone, '--no-external').code, 0);
});

test('an invalid external regex exits 2', () => {
  const dir = repo({ 'a.txt': 'hello\n' });
  const pf = join(base, 'patterns-bad.txt');
  writeFileSync(pf, '(unclosed\n');
  assert.equal(scan(dir, '--patterns', pf).code, 2);
});

test('the allow file suppresses a matching line only', () => {
  const dir = repo({
    'a.txt': `keep ${dot('10', '0', '0', '1')} marker-ok\nbad ${dot('10', '0', '0', '2')}\n`,
    'tools/private-allow.txt': '# comment\nmarker-ok\n',
  });
  const r = scan(dir, '--no-external');
  assert.equal(r.code, 1);
  assert.equal(r.out.trim(), 'a.txt:2: private IPv4 class A');
});

test('--json lists the hits as machine readable data', () => {
  const r = scan(repo({ 'a.txt': `x\n${dot('10', '0', '0', '3')}\n` }), '--no-external', '--json');
  assert.equal(r.code, 1);
  assert.deepEqual(JSON.parse(r.out), [{ file: 'a.txt', line: 2, pattern: 'private IPv4 class A' }]);
});

test('binary files are skipped', () => {
  const dir = repo({ 'a.bin': Buffer.concat([Buffer.from([0, 1, 2]), Buffer.from(dot('10', '0', '0', '4'))]) });
  assert.equal(scan(dir, '--no-external').code, 0);
});

test('an untracked symlink to a directory is skipped, not read (node_modules linked into a fresh clone)', () => {
  const dir = repo({ 'a.txt': 'clean' });
  const target = join(base, `t${n++}`);
  mkdirSync(target);
  writeFileSync(join(target, 'x.txt'), dot('10', '0', '0', '4'));
  symlinkSync(target, join(dir, 'node_modules'));
  const r = scan(dir, '--no-external');
  assert.equal(r.err, '');
  assert.equal(r.code, 0);
});

// a minimal PNG with one tEXt chunk (the checksum is not checked by the scanner)
const chunk = (type, body) => {
  const len = Buffer.alloc(4); len.writeUInt32BE(body.length);
  return Buffer.concat([len, Buffer.from(type), body, Buffer.alloc(4)]);
};
const png = (...chunks) => Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), ...chunks, chunk('IEND', Buffer.alloc(0))]);

test('text chunks of a PNG are scanned, plain and compressed', () => {
  const plain = png(chunk('tEXt', Buffer.from(`Comment\0at ${dot('10', '0', '0', '5')}`)));
  const packed = png(chunk('zTXt', Buffer.concat([Buffer.from('Comment\0\0'), deflateSync(`at ${dot('10', '0', '0', '6')}`)])));
  const r = scan(repo({ 'docs/images/a.png': plain, 'docs/images/b.png': packed, 'docs/images/c.png': png() }), '--no-external');
  assert.equal(r.code, 1);
  assert.match(r.out, /^docs\/images\/a\.png:1: private IPv4 class A$/m);
  assert.match(r.out, /^docs\/images\/b\.png:1: private IPv4 class A$/m);
  assert.ok(!r.out.includes('c.png'));
});

test('a directory that is not a git repository exits 2', () => {
  const dir = join(base, 'plain');
  mkdirSync(dir);
  assert.equal(scan(dir, '--no-external').code, 2);
});
