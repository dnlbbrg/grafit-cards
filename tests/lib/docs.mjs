// The front pages and guide chapters that the documentation tests read.
import { readFileSync, readdirSync } from 'node:fs';

export const root = new URL('../..', import.meta.url).pathname;
export const read = p => readFileSync(`${root}${p}`, 'utf8');
export const CHAPTERS = readdirSync(`${root}docs/guide`).filter(n => n.endsWith('.md')).sort().map(n => `docs/guide/${n}`);
export const GERMAN = 'docs/guide.de.md';
// README.md plus the chapters: the English documentation as one text
export const english = () => ['README.md', ...CHAPTERS].map(read).join('\n');
