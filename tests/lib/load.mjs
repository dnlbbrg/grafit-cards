// Loads card/src files into one vm context the way the build concatenates them.
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import vm from 'node:vm';

const dir = new URL('../../card/src/', import.meta.url);

// Stems of every strings file of a language (base plus per-namespace files), in file-name order.
// lang omitted: all languages. New language files add 04-strings-<lang>-<namespace>.js without a loader edit.
export const stringsFiles = lang => readdirSync(dir).filter(f => (lang ? new RegExp(`^04-strings-${lang}[-.]`) : /^04-strings-/).test(f) && f.endsWith('.js')).sort().map(f => f.slice(0, -3)); // file-name order, as tools/build-card.py

export const CORE = ['00-util', '03-fmt', '03-i18n', '03-migrate', ...stringsFiles()];

// names: file stems; core (default CORE) comes first in file order, missing core files are skipped.
// Pass a smaller core to load a subset, e.g. ['03-i18n'] without the real string tables.
export function loadSrc(names, exportNames, context = {}, core = CORE) {
  const all = [...core.filter(n => existsSync(new URL(`${n}.js`, dir))), ...names.filter(n => !core.includes(n))];
  const src = all.map(n => readFileSync(new URL(`${n}.js`, dir), 'utf8')).join('\n');
  return vm.runInNewContext(`${src}\n({ ${exportNames.join(', ')} })`, context);
}

export function stubContext(extra = {}) {
  return {
    console, URL, URLSearchParams, Promise,
    window: { addEventListener() {}, removeEventListener() {} }, location: { search: '' }, localStorage: { getItem: () => null },
    document: { createElement: () => ({ getContext: () => ({}) }), getElementById: () => null },
    HTMLElement: class {}, customElements: { get: () => undefined, define() {} },
    setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, clearInterval() {}, requestAnimationFrame: () => 0,
    ...extra,
  };
}
