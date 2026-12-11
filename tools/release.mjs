#!/usr/bin/env node
// Makes a release of Grafit Cards from a clone of the public repository: local, with gh, never in Actions.
//
//   node tools/release.mjs 0.1.0            dry run: checks everything, prints the notes and the gh calls
//   node tools/release.mjs 0.1.0 --publish  does it
//
// Steps, each one a hard stop: 1 account, clean tree, main equals origin/main. 2 version in package.json, CHANGELOG and
// bundle, valid heading date, no placeholder date, tag free, notes that pass tools/release-notes-lint.mjs. 3 fresh build equals dist/. 4 npm test, layout, browser
// (the two browser commands behind GRAFIT_TEST_WRAPPER when it is set). 5 private scan. 6 hacs.json keys, green Validate
// run on HEAD. 7 to 10 draft release with the asset, hash check, publish, Validate run of the release event.
// A dry run in a clone that does not come from the public repository reports steps 1 and 6 as "not pushed" and goes on.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { notesProblems } from './release-notes-lint.mjs';

const OWNER = 'dnlbbrg', REPO = 'grafit-cards';
const HACS_KEYS = ['name', 'content_in_root', 'zip_release', 'filename', 'hide_default_branch', 'homeassistant', 'country', 'persistent_directory', 'render_readme'];
// the placeholder is spelled in two pieces so this file never holds it itself
const PLACEHOLDER = 'RELEASE' + '-DATE';

// 2: the problems of the version strings and the heading date; `today` is an ISO date
export function versionProblems({ version, pkg, changelog, bundle, today }) {
  const problems = [];
  if (!/^\d+\.\d+\.\d+$/.test(version)) return [`${version} is not MAJOR.MINOR.PATCH`];
  if (pkg !== version) problems.push(`package.json has version ${pkg}, not ${version}`);
  if (!bundle.includes(`GRAFIT_VERSION = '${version}'`)) problems.push(`the bundle does not contain GRAFIT_VERSION = '${version}'`);
  const head = changelog.match(new RegExp(`^## \\[${version.replace(/\./g, '\\.')}\\] - (\\S+)\\s*$`, 'm'));
  if (!head) problems.push(`CHANGELOG.md has no "## [${version}] - YYYY-MM-DD" heading`);
  else if (!/^\d{4}-\d{2}-\d{2}$/.test(head[1]) || new Date(head[1] + 'T00:00:00Z').toISOString().slice(0, 10) !== head[1]) problems.push(`the heading date ${head[1]} is not a valid ISO date`);
  else if (head[1] > today) problems.push(`the heading date ${head[1]} is in the future`);
  return problems;
}

// the body of a version's CHANGELOG section, null when the heading is missing or the body is empty
export function notesOf(changelog, version) {
  const m = changelog.match(new RegExp(`^## \\[${version.replace(/\./g, '\\.')}\\] - .*\\n([\\s\\S]*?)(?=^## |^\\[[^\\]]+\\]: |(?![\\s\\S]))`, 'm'));
  const body = m?.[1].trim();
  return body || null;
}

export const hacsProblems = hacs => Object.keys(hacs).filter(k => !HACS_KEYS.includes(k)).map(k => `hacs.json key ${k} is not in the schema`);

const sha256 = buf => createHash('sha256').update(buf).digest('hex');

function main(argv) {
  const version = argv.find(a => !a.startsWith('--'));
  const publish = argv.includes('--publish');
  if (!version || argv.some(a => a.startsWith('--') && a !== '--publish')) { console.error('usage: node tools/release.mjs <x.y.z> [--publish]'); process.exit(2); }
  const root = fileURLToPath(new URL('..', import.meta.url));
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')));
  const run = (cmd, args, opts = {}) => spawnSync(cmd, args, { cwd: root, encoding: 'utf8', env, maxBuffer: 1 << 28, ...opts });
  const out = (cmd, args) => (run(cmd, args).stdout ?? '').trim();
  const stop = (step, msg) => { console.error(`step ${step} failed: ${msg}`); process.exit(1); };
  const ok = (step, msg) => console.log(`step ${step}: ${msg}`);
  const read = p => readFileSync(join(root, p), 'utf8');
  const wrapper = process.env.GRAFIT_TEST_WRAPPER?.trim() ? process.env.GRAFIT_TEST_WRAPPER.trim().split(/\s+/) : [];
  const origin = out('git', ['remote', 'get-url', 'origin']);
  const pushed = new RegExp(`github\\.com[/:]${OWNER}/${REPO}(\\.git)?$`).test(origin);
  const sha = out('git', ['rev-parse', 'HEAD']);

  // 1
  if (!pushed && publish) stop(1, `origin is ${origin || 'not set'}, not the public repository`);
  if (!pushed) ok(1, 'not pushed (origin is not the public repository), skipped in a dry run');
  else {
    const user = run('gh', ['api', 'user', '--jq', '.login']);
    if (user.status !== 0 || user.stdout.trim() !== OWNER) stop(1, `gh is not signed in as ${OWNER}`);
    if (out('git', ['status', '--porcelain'])) stop(1, 'the working tree is not clean');
    if (out('git', ['branch', '--show-current']) !== 'main') stop(1, 'not on main');
    run('git', ['fetch', '-q', 'origin', 'main']);
    if (out('git', ['rev-parse', 'origin/main']) !== sha) stop(1, 'HEAD is not origin/main, push first');
    ok(1, `${OWNER}, clean, main equals origin/main`);
  }

  // 2
  const changelog = read('CHANGELOG.md');
  const bundlePath = join(root, 'dist/grafit-card.js');
  const bundle = existsSync(bundlePath) ? readFileSync(bundlePath, 'utf8') : '';
  const problems = versionProblems({ version, pkg: JSON.parse(read('package.json')).version, changelog, bundle, today: new Date().toISOString().slice(0, 10) });
  const left = out('git', ['grep', '-l', PLACEHOLDER]);
  if (left) problems.push(`the date placeholder is left in: ${left.split('\n').join(', ')}`);
  // a tag made at export sits on the orphan commit itself, so a local tag on HEAD is the expected state
  const tag = `v${version}`, tagAt = out('git', ['rev-parse', '-q', '--verify', `refs/tags/${tag}^{commit}`]);
  if (tagAt && tagAt !== sha) problems.push(`tag ${tag} exists locally on another commit`);
  if (pushed && run('gh', ['api', `repos/${OWNER}/${REPO}/git/ref/tags/${tag}`]).status === 0) problems.push(`tag ${tag} exists on GitHub`);
  const notes = notesOf(changelog, version);
  if (!notes) problems.push(`the CHANGELOG section of ${version} is missing or empty`);
  else problems.push(...notesProblems(notes, { tag: `v${version}`, title: releaseTitle(version) }).map(p => `release notes: ${p}`));
  if (problems.length) stop(2, problems.join('; '));
  ok(2, `version ${version} agrees in package.json, CHANGELOG and bundle, tag is free`);

  // 3
  const tmp = mkdtempSync(join(tmpdir(), 'grafit-release-'));
  const built = join(tmp, 'grafit-card.js');
  const build = run('python3', ['tools/build-card.py', '--out', built]);
  if (build.status !== 0) stop(3, `the build failed: ${(build.stderr || build.stdout).trim().split('\n').slice(-3).join(' | ')}`);
  if (sha256(readFileSync(built)) !== sha256(readFileSync(bundlePath))) stop(3, 'a fresh build differs from dist/grafit-card.js');
  ok(3, 'a fresh build equals dist/grafit-card.js');

  // 4
  for (const cmd of [['npm', 'test'], [...wrapper, 'node', 'tests/layout.mjs'], [...wrapper, 'node', 'tests/browser.mjs']]) {
    const r = run(cmd[0], cmd.slice(1), { stdio: ['ignore', 'pipe', 'pipe'] });
    if (r.status !== 0) stop(4, `${cmd.join(' ')} exited ${r.status}: ${(r.stderr || r.stdout).trim().split('\n').slice(-6).join(' | ')}`);
  }
  ok(4, 'npm test, layout and browser pass');

  // 5
  const scan = run('node', ['tools/private-scan.mjs']);
  if (scan.status !== 0) stop(5, `private-scan exited ${scan.status}: ${(scan.stdout + scan.stderr).trim().split('\n').slice(0, 10).join(' | ')}`);
  ok(5, 'private scan is clean');

  // 6
  const bad = hacsProblems(JSON.parse(read('hacs.json')));
  if (bad.length) stop(6, bad.join('; '));
  if (!pushed) ok(6, 'not pushed, hacs.json keys are valid and the Validate run is not checked in a dry run');
  else {
    const deadline = Date.now() + 10 * 60 * 1000;
    let found = null;
    while (!found && Date.now() < deadline) {
      const list = JSON.parse(out('gh', ['run', 'list', '--workflow', 'validate.yml', '--commit', sha, '--json', 'status,conclusion,databaseId']) || '[]');
      found = list.find(r => r.status === 'completed');
      if (!found) spawnSync('sleep', ['15']);
    }
    if (!found) stop(6, 'no completed Validate run for HEAD within 10 minutes');
    if (found.conclusion === 'cancelled') stop(6, 'the Validate run was cancelled, run: gh workflow run validate.yml --ref main');
    if (found.conclusion !== 'success') stop(6, `the Validate run concluded ${found.conclusion}`);
    ok(6, 'hacs.json keys are valid and the Validate run on HEAD is green');
  }

  const notesFile = join(tmp, 'notes.md');
  writeFileSync(notesFile, notes + '\n');
  const title = releaseTitle(version);
  const calls = releaseCalls(tag, sha, title, notesFile);
  if (!publish) {
    console.log(`\nrelease notes of ${tag}:\n${notes}\n\nwith --publish these gh calls run:`);
    for (const c of calls) console.log(`  gh ${c.join(' ')}`);
    console.log('dry run complete, nothing was changed');
    return;
  }

  // 7 to 10
  const create = run('gh', calls[0]);
  if (create.status !== 0) stop(7, `gh release create: ${create.stderr.trim()}`);
  ok(7, `draft ${tag} created with dist/grafit-card.js`);
  const dl = mkdtempSync(join(tmpdir(), 'grafit-asset-'));
  const got = run('gh', ['release', 'download', tag, '--pattern', 'grafit-card.js', '--dir', dl]);
  if (got.status !== 0) stop(8, `gh release download: ${got.stderr.trim()}`);
  if (sha256(readFileSync(join(dl, 'grafit-card.js'))) !== sha256(readFileSync(bundlePath))) stop(8, 'the uploaded asset differs from dist/grafit-card.js, the draft is left in place');
  ok(8, 'the draft asset has the SHA-256 of the local file');
  const edit = run('gh', calls[1]);
  if (edit.status !== 0) stop(9, `gh release edit: ${edit.stderr.trim()}`);
  ok(9, `${tag} is published, the tag is final`);
  const url = out('gh', ['release', 'view', tag, '--json', 'url', '--jq', '.url']);
  let event = null;
  for (let i = 0; i < 40 && !event; i++) {
    event = releaseRunOf(JSON.parse(out('gh', ['run', 'list', '--workflow', 'validate.yml', '--event', 'release', '--json', 'status,conclusion,url,headSha']) || '[]'), sha);
    if (!event) spawnSync('sleep', ['15']);
  }
  console.log(`release: ${url}`);
  if (!event) stop(10, 'no completed Validate run for the release event within 10 minutes');
  console.log(`validate run: ${event.url} (${event.conclusion})`);
  if (event.conclusion !== 'success') stop(10, `the Validate run of the release event concluded ${event.conclusion}`);
  ok(10, 'done');
}

// Step 10: the completed Validate run of this release, found by its commit. The newest completed release run can be
// the previous release's while this one is still queued (v0.1.4 printed the run of v0.1.3 as its own).
export const releaseRunOf = (runs, sha) => runs.find(r => r.headSha === sha && r.status === 'completed') || null;

// Home Assistant's update dialog prints "# <tag>  - <title>" per release when the two differ, so the title is the tag.
export const releaseTitle = version => `v${version}`;

// The gh calls of steps 7 and 9. GitHub refuses a discussion category on a draft, so the announcement discussion
// starts when the draft is published.
export function releaseCalls(tag, sha, title, notesFile) {
  return [
    ['release', 'create', tag, 'dist/grafit-card.js', '--draft', '--target', sha, '--title', title, '--notes-file', notesFile],
    ['release', 'edit', tag, '--draft=false', '--latest', '--discussion-category', 'Announcements'],
  ];
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) main(process.argv.slice(2));
