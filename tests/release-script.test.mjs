// The pure parts of tools/release.mjs (version agreement, release notes, hacs.json keys) and of
// tools/social-preview.mjs (text chunk stripping, size check). The gh calls and the browser are not run here.
// Run: node --test tests/release-script.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { deflateSync, crc32 } from 'node:zlib';
import { readFileSync } from 'node:fs';
import { hacsProblems, notesOf, releaseCalls, releaseRunOf, releaseTitle, versionProblems } from '../tools/release.mjs';
import { notesProblems } from '../tools/release-notes-lint.mjs';
import { previewProblems, stripTextChunks, TITLE, SUBLINE } from '../tools/social-preview.mjs';

const changelog = '# Changelog\n\n## [Unreleased]\n\n## [0.1.0] - 2026-11-28\n\nFirst public release.\n\n- A line.\n\n[Unreleased]: https://example.org/compare\n[0.1.0]: https://example.org/tag\n';
const good = { version: '0.1.0', pkg: '0.1.0', changelog, bundle: "const GRAFIT_VERSION = '0.1.0';\n", today: '2026-11-28' };

test('release: a tree whose package.json, CHANGELOG and bundle agree has no problems', () => {
  assert.deepEqual(versionProblems(good), []);
});

test('release: a version that differs, a missing heading, a future or invalid date each stop the release', () => {
  assert.match(versionProblems({ ...good, pkg: '0.0.9' })[0], /package\.json has version 0\.0\.9/);
  assert.match(versionProblems({ ...good, bundle: "const GRAFIT_VERSION = '0.0.9';" })[0], /GRAFIT_VERSION = '0\.1\.0'/);
  assert.match(versionProblems({ ...good, changelog: '## [Unreleased]\n' })[0], /no "## \[0\.1\.0\]/);
  assert.match(versionProblems({ ...good, today: '2026-11-27' })[0], /in the future/);
  assert.match(versionProblems({ ...good, changelog: changelog.replace('2026-11-28', '2026-02-31') })[0], /not a valid ISO date/);
  assert.match(versionProblems({ ...good, version: '0.1' })[0], /not MAJOR\.MINOR\.PATCH/);
});

test('release: the notes are the body of the version section, missing or empty gives null', () => {
  assert.equal(notesOf(changelog, '0.1.0'), 'First public release.\n\n- A line.');
  assert.equal(notesOf(changelog, '0.2.0'), null);
  assert.equal(notesOf('## [0.1.0] - 2026-11-28\n\n## [0.0.1] - 2026-11-01\n\nOld.\n', '0.1.0'), null);
});

test('release: the title is the tag, since Home Assistant prints "# <tag>  - <title>" when they differ', () => {
  assert.equal(releaseTitle('0.1.2'), 'v0.1.2');
});

test('release: every released CHANGELOG section reads well in the Home Assistant update dialog', () => {
  const log = readFileSync(new URL('../CHANGELOG.md', import.meta.url), 'utf8');
  const versions = [...log.matchAll(/^## \[(\d+\.\d+\.\d+)\] - \d{4}-\d{2}-\d{2}$/gm)].map(m => m[1]);
  assert.ok(versions.length > 0);
  const failures = versions.flatMap(v => notesProblems(notesOf(log, v), { tag: `v${v}`, title: releaseTitle(v) }).map(p => `${v}: ${p}`));
  assert.deepEqual(failures, []);
});

test('release: notes that are one long paragraph per bullet stop step 2', () => {
  const long = changelog.replace('- A line.', `- ${'A long line. '.repeat(20)}`);
  assert.ok(notesProblems(notesOf(long, '0.1.0'), { tag: 'v0.1.0', title: releaseTitle('0.1.0') }).some(p => /visible characters/.test(p)));
});

test('release: hacs.json keys outside the schema are reported', () => {
  assert.deepEqual(hacsProblems({ name: 'x', filename: 'x.js', homeassistant: '2025.7.0', hide_default_branch: true }), []);
  assert.deepEqual(hacsProblems({ name: 'x', colour: 'red' }), ['hacs.json key colour is not in the schema']);
});

test('release: the draft carries no discussion category, publishing the draft starts the announcement', () => {
  const [create, edit] = releaseCalls('v0.1.0', 'abc', 'v0.1.0', '/tmp/notes.md');
  assert.ok(create.includes('--draft') && !create.includes('--discussion-category'));
  assert.deepEqual(edit.slice(edit.indexOf('--discussion-category')), ['--discussion-category', 'Announcements']);
});

test('release: step 10 takes the Validate run of this release commit, never the newest of an earlier release', () => {
  const runs = [
    { headSha: 'new', status: 'in_progress', conclusion: '', url: 'u-new-running' },
    { headSha: 'old', status: 'completed', conclusion: 'success', url: 'u-old' },
  ];
  assert.equal(releaseRunOf(runs, 'new'), null);
  assert.equal(releaseRunOf([{ ...runs[0], status: 'completed', conclusion: 'failure' }, runs[1]], 'new').url, 'u-new-running');
  assert.equal(releaseRunOf(runs, 'old').url, 'u-old');
  assert.equal(releaseRunOf([], 'new'), null);
});

test('release: the script without a version prints its usage and exits 2', () => {
  const r = spawnSync('node', [new URL('../tools/release.mjs', import.meta.url).pathname], { encoding: 'utf8' });
  assert.equal(r.status, 2);
  assert.match(r.stderr, /usage/);
});

const chunk = (type, data) => {
  const head = Buffer.alloc(4); head.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body));
  return Buffer.concat([head, body, crc]);
};
const png = (w, h, ...extra) => {
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), ...extra, chunk('IDAT', deflateSync(Buffer.alloc(h * (1 + 3 * w)))), chunk('IEND', Buffer.alloc(0))]);
};

test('social preview: text chunks are removed and the image chunks stay', () => {
  const dirty = png(4, 4, chunk('tEXt', Buffer.from('Comment\0private')), chunk('iTXt', Buffer.from('x\0\0\0\0\0y')));
  const clean = stripTextChunks(dirty);
  assert.ok(dirty.includes('private') && !clean.includes('private'));
  assert.deepEqual(clean, png(4, 4));
});

test('social preview: only exactly 1280 x 640 under 1 MB passes', () => {
  assert.deepEqual(previewProblems(png(1280, 640)), []);
  assert.match(previewProblems(png(1280, 800))[0], /1280 x 800, want 1280 x 640/);
  assert.match(previewProblems(Buffer.alloc(100))[0], /not a PNG/);
  assert.match(previewProblems(png(1280, 640, chunk('tEXt', Buffer.alloc(1_000_000))))[0], /not under 1 MB/);
});

test('social preview: the subline is the German sentence, with umlauts and without dashes', () => {
  assert.equal(TITLE, 'Grafit Cards');
  assert.equal(SUBLINE, 'Ein Dashboard für Home Assistant, das sich aus deinen Räumen selbst baut.');
  assert.doesNotMatch(SUBLINE, /[—–-]/);
  assert.match(SUBLINE, /ü/);
  assert.match(SUBLINE, /ä/);
  assert.doesNotMatch(SUBLINE, /ae|ue|oe/);
});
