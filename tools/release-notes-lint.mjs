#!/usr/bin/env node
// Lints the body of a GitHub release that Home Assistant shows in its update dialog (Marketplace and HACS
// update entities): title equal to the tag, one optional alert and intro, ### Keep a Changelog sections, one-line
// bullets of at most 160 visible characters, at most 10 of them, no HTML, images, bare references or dashes.
//
//   node release-notes-lint.mjs <notes.md|-> [--tag v1.2.3 --title v1.2.3]
//
// Exit 0 when the notes pass, 1 with one problem per line on stderr, 2 on a usage error.
// Consumers keep a byte-identical copy of this file; the source checks them for drift.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const LIMITS = Object.freeze({
  bulletChars: 160, // visible characters of one bullet (link targets and markup not counted)
  bullets: 10, // bullets in one release; several releases stack in the dialog
  introChars: 200, // the one optional sentence before the sections
  introLines: 1,
  alertChars: 240, // the one optional GitHub alert at the top (rendered as ha-alert)
});
export const SECTIONS = ['Added', 'Changed', 'Deprecated', 'Removed', 'Fixed', 'Security'];
const ALERTS = ['NOTE', 'TIP', 'IMPORTANT', 'WARNING', 'CAUTION'];

// what a reader sees of one line: link text instead of the link, no code ticks, no bold markers
export function visible(text) {
  return text
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/\*\*|__/g, '')
    .trim();
}

const withoutCode = text => text.replace(/`[^`]*`/g, '');

function lineProblems(line, n) {
  const p = [];
  const at = `line ${n}`;
  const plain = withoutCode(line);
  if (/<\/?[a-zA-Z][^>]*>/.test(plain)) p.push(`${at}: HTML tag (the dialog sanitizes HTML; write markdown)`);
  if (/!\[[^\]]*\]\(/.test(plain)) p.push(`${at}: image (no images in release notes; put them in the README or a guide)`);
  if (/(^|\s):[a-z0-9_+-]+:(?=\s|$|[.,;!?])/.test(plain)) p.push(`${at}: emoji shortcode (HA renders it as literal text)`);
  // a bare #7 is plain text in HA and turns into a heading at a line start; [#7](url) is fine
  if (/(^|[^\[\w/&])#\d+\b/.test(plain.replace(/\[[^\]]*\]\([^)]*\)/g, 'L'))) p.push(`${at}: bare issue reference (write [#7](https://github.com/<owner>/<repo>/issues/7))`);
  if (/(^|[\s(])@[A-Za-z0-9][A-Za-z0-9-]*\b/.test(plain.replace(/\[[^\]]*\]\([^)]*\)/g, 'L'))) p.push(`${at}: bare @mention (plain text in HA; link the profile)`);
  for (const m of plain.matchAll(/\]\(([^)]*)\)/g)) {
    if (!/^https:\/\//.test(m[1])) p.push(`${at}: link target "${m[1]}" is not an absolute https URL (relative links break in HA)`);
  }
  if (/—|\s–\s/.test(plain)) p.push(`${at}: dash as punctuation (use a comma, colon, full stop or parentheses)`);
  return p;
}

// problems of one release body; title and tag are the GitHub release's name and tag_name
export function notesProblems(body, { title, tag } = {}) {
  const problems = [];
  if (tag !== undefined && title !== undefined && title !== tag) {
    problems.push(`release title "${title}" differs from the tag "${tag}": HA shows "# ${tag}  - ${title}", name the release "${tag}"`);
  }
  const text = (body ?? '').replace(/\r\n/g, '\n');
  if (!text.trim()) return [...problems, 'the notes are empty'];
  const lines = text.split('\n');
  const seen = new Set();
  let bullets = 0, intro = 0, alerts = 0, started = false, inAlert = false, alertText = '';
  const closeAlert = n => {
    if (inAlert && visible(alertText).length > LIMITS.alertChars) {
      problems.push(`line ${n}: the alert has ${visible(alertText).length} visible characters, at most ${LIMITS.alertChars}`);
    }
    inAlert = false; alertText = '';
  };
  lines.forEach((raw, i) => {
    const n = i + 1;
    const line = raw.replace(/\s+$/, '');
    if (!line) { closeAlert(n); return; }
    if (/^```|^~~~/.test(line)) { problems.push(`line ${n}: code block (keep code to inline \`code\`)`); return; }
    if (/^ {0,3}>/.test(line)) {
      const kind = line.match(/^ {0,3}>\s*\[!([A-Z]+)\]\s*$/);
      if (kind) {
        alerts++;
        if (!ALERTS.includes(kind[1])) problems.push(`line ${n}: unknown alert [!${kind[1]}] (use ${ALERTS.join(', ')})`);
        if (started) problems.push(`line ${n}: an alert belongs at the very top, before sections and bullets`);
        if (alerts > 1) problems.push(`line ${n}: more than one alert (one callout at the top, the rest are bullets)`);
        inAlert = true; return;
      }
      if (!inAlert) { problems.push(`line ${n}: quote block (only a GitHub alert such as > [!IMPORTANT] at the top)`); return; }
      alertText += ' ' + line.replace(/^ {0,3}>\s?/, '');
      problems.push(...lineProblems(line, n));
      return;
    }
    closeAlert(n);
    const heading = line.match(/^(#{1,6})\s+(.*)$/);
    if (heading) {
      started = true;
      if (heading[1] !== '###') problems.push(`line ${n}: heading level ${heading[1].length} ("${heading[2]}"): HA already puts each release under an H1, use "### ${SECTIONS.join('|')}"`);
      else if (!SECTIONS.includes(heading[2].trim())) problems.push(`line ${n}: section "${heading[2]}" is not one of ${SECTIONS.join(', ')}`);
      else if (seen.has(heading[2].trim())) problems.push(`line ${n}: section "${heading[2]}" twice`);
      seen.add(heading[2].trim());
      return;
    }
    if (/^\s+\S/.test(line)) { problems.push(`line ${n}: indented line (no nested lists or wrapped bullets: one bullet, one line)`); return; }
    const bullet = line.match(/^[-*+]\s+(.*)$/) ?? line.match(/^\d+[.)]\s+(.*)$/);
    if (bullet) {
      started = true;
      bullets++;
      const len = visible(bullet[1]).length;
      if (len > LIMITS.bulletChars) problems.push(`line ${n}: bullet has ${len} visible characters, at most ${LIMITS.bulletChars} (one change, one sentence; detail goes to the docs or the issue)`);
      problems.push(...lineProblems(line, n));
      return;
    }
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(line)) { problems.push(`line ${n}: horizontal rule (HA already separates releases with one)`); return; }
    intro++;
    if (started) problems.push(`line ${n}: text between sections ("${visible(line).slice(0, 40)}"): write it as a bullet`);
    else if (visible(line).length > LIMITS.introChars) problems.push(`line ${n}: the intro has ${visible(line).length} visible characters, at most ${LIMITS.introChars}`);
    if (!started && intro > LIMITS.introLines) problems.push(`line ${n}: more than ${LIMITS.introLines} intro line (one sentence, then sections)`);
    problems.push(...lineProblems(line, n));
  });
  closeAlert(lines.length);
  if (bullets === 0) problems.push('no bullet: every change is one bullet');
  if (bullets > LIMITS.bullets) problems.push(`${bullets} bullets, at most ${LIMITS.bullets} (several releases stack in the dialog; merge or drop the minor ones)`);
  return problems;
}

function main(argv) {
  const args = [...argv];
  const opt = name => { const i = args.indexOf(name); if (i < 0) return undefined; const v = args[i + 1]; args.splice(i, 2); return v; };
  const tag = opt('--tag'), title = opt('--title');
  if (args.length !== 1 || (tag === undefined) !== (title === undefined)) {
    console.error('usage: release-notes-lint.mjs <notes.md|-> [--tag <tag> --title <release title>]');
    return 2;
  }
  const body = readFileSync(args[0] === '-' ? 0 : args[0], 'utf8');
  const problems = notesProblems(body, { tag, title });
  for (const p of problems) console.error(p);
  return problems.length ? 1 : 0;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) process.exit(main(process.argv.slice(2)));
