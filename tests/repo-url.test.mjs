// Every GitHub link the card shows (documentation link of the dashboard picker and of the card picker) points to the
// public repository dnlbbrg/grafit-cards, in the sources and in the committed bundle. Static, no network.
// Run: node --test tests/repo-url.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const root = new URL('..', import.meta.url).pathname;
const REPO = 'https://github.com/dnlbbrg/grafit-cards';
const sources = readdirSync(`${root}card/src`).filter(n => n.endsWith('.js')).map(n => [`card/src/${n}`, readFileSync(`${root}card/src/${n}`, 'utf8')]);
const bundle = readFileSync(`${root}dist/grafit-card.js`, 'utf8');
const files = [...sources, ['dist/grafit-card.js', bundle]];

test('no source file and not the bundle names the singular repository dnlbbrg/grafit-card', () => {
  for (const [path, text] of files) {
    const hits = text.match(/github\.com\/dnlbbrg\/grafit-card(?![s\w-])/gi);
    assert.equal(hits, null, `${path} links the repository without the s`);
  }
});

test('every GitHub link of the bundle is the public repository or a path inside it', () => {
  const links = bundle.match(/https?:\/\/github\.com\/[^\s'"`)<>]*/g) || [];
  assert.ok(links.length >= 2, 'the bundle has the documentation links of the dashboard and the card picker');
  for (const l of links) assert.ok(l === REPO || l.startsWith(`${REPO}/`), `${l} is not ${REPO}`);
});

test('the picker entries take their documentation link from the public repository', () => {
  assert.ok(bundle.includes(`documentationURL: '${REPO}'`), 'dashboard strategy documentationURL');
  assert.ok(bundle.includes(`const REGISTER_URL = '${REPO}';`), 'REGISTER_URL of the card picker');
});
