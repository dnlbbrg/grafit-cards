// Every relative link, anchor and picture of the README, the guide chapters, the German page and the files that link into
// them resolves; both front pages stay equal. Static, no network. Run: node --test tests/docs-links.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { CHAPTERS, GERMAN, read, root } from './lib/docs.mjs';

const REPO = 'https://github\\.com/dnlbbrg/grafit-cards';
const OWN = [new RegExp(`^${REPO}/(?:blob|raw)/main/`), /^https:\/\/raw\.githubusercontent\.com\/dnlbbrg\/grafit-cards\/main\//];
const PAGES = ['README.md', GERMAN, ...CHAPTERS, 'CONTRIBUTING.md', 'CHANGELOG.md', 'docs/images/README.md',
  '.github/SUPPORT.md', '.github/pull_request_template.md', '.github/ISSUE_TEMPLATE/config.yml', '.github/ISSUE_TEMPLATE/bug_report.yml'];
const noCode = text => text.replace(/```[\s\S]*?```/g, '');

// GitHub's heading anchor: lower case, punctuation dropped, spaces to hyphens
const slug = h => h.trim().toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, '').replace(/\s/g, '-');
const anchors = file => {
  const text = noCode(read(file));
  return new Set([...[...text.matchAll(/^#{1,6} (.+)$/gm)].map(m => slug(m[1])), ...[...text.matchAll(/<a id="([^"]+)">/g)].map(m => m[1])]);
};

// the file and anchor a link of `doc` leads to, null for a link that leaves the repository
function local(target, doc) {
  let t = target;
  for (const re of OWN) t = t.replace(re, '/');
  t = t.replace(new RegExp(`^${REPO}(?=#)`), '/README.md');
  if (/^[a-z]+:/.test(t)) return null;
  const [path, anchor] = t.split('#');
  return { file: path ? (path.startsWith('/') ? path.slice(1) : join(dirname(doc), path)) : doc, anchor };
}

test('every relative link, anchor and picture of the documentation resolves', () => {
  const broken = [];
  let checked = 0;
  for (const doc of PAGES) {
    const text = noCode(read(doc));
    const re = doc.endsWith('.yml') ? /(https:\/\/github\.com\/[^\s)]+)/g : /\]\(([^)\s]+)\)|(?:href|src)="([^"]+)"/g;
    for (const m of text.matchAll(re)) {
      const to = local(m[1] ?? m[2], doc);
      if (!to) continue;
      checked++;
      if (!existsSync(root + to.file)) broken.push(`${doc} -> ${m[1] ?? m[2]}`);
      else if (to.anchor && to.anchor !== 'readme' && to.file.endsWith('.md') && !anchors(to.file).has(to.anchor)) broken.push(`${doc} -> ${m[1] ?? m[2]}`);
    }
  }
  assert.ok(checked > 100, `only ${checked} links found`);
  assert.deepEqual(broken, []);
});

test('every chapter leads back to the README, to its neighbours and to the German page', () => {
  const order = [...new Set([...read('README.md').matchAll(/\/blob\/main\/(docs\/guide\/[a-z-]+\.md)/g)].map(m => m[1]))];
  const chapters = order.filter(c => CHAPTERS.includes(c));
  const table = read('README.md').slice(read('README.md').indexOf('\n## Guide\n')).split('\n## ')[1];
  const rows = [...table.matchAll(/\/blob\/main\/(docs\/guide\/[a-z-]+\.md)/g)].map(m => m[1]);
  assert.deepEqual([...rows].sort(), CHAPTERS, 'the guide table has one row per chapter');
  assert.equal(chapters.length, CHAPTERS.length);
  const name = c => c.split('/').pop();
  rows.forEach((c, i) => {
    const nav = read(c).trimEnd().split('\n').pop();
    assert.ok(nav.includes('](../../README.md#guide)'), `${c}: back to the README`);
    assert.ok(nav.includes('](../guide.de.md#'), `${c}: German page`);
    if (i) assert.ok(nav.includes(`](${name(rows[i - 1])})`), `${c}: previous`);
    if (i + 1 < rows.length) assert.ok(nav.includes(`](${name(rows[i + 1])})`), `${c}: next`);
  });
});

test('the README stays a front page: at most 12 KB, with the German page linked at the top', () => {
  assert.ok(Buffer.byteLength(read('README.md')) <= 12 * 1024, `${Buffer.byteLength(read('README.md'))} bytes`);
  assert.ok(read('README.md').split('\n').slice(0, 10).join('\n').includes('docs/guide.de.md'));
  assert.ok(read(GERMAN).split('\n').slice(0, 10).join('\n').includes('href="../README.md"'));
});

test('readme-pair finds README and German page equal', () => {
  execFileSync(process.execPath, [`${root}tools/readme-pair.mjs`, '--root', root], { stdio: 'pipe' });
});
