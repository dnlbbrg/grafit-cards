// A jsdom page with the host mixin on a stand-in element, fake timers and a controllable visual viewport.
// Used by host.test.mjs and aspect.test.mjs.
import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const root = new URL('../../', import.meta.url).pathname;
const { JSDOM } = require(require.resolve('jsdom', { paths: [root] }));
const dir = new URL('../../card/src/', import.meta.url);
const read = f => readFileSync(new URL(`${f}.js`, dir), 'utf8');
const names = ['00-util', '02-config', '03-migrate', '03-i18n', ...readdirSync(dir).filter(f => /^04-strings-/.test(f)).sort().map(f => f.slice(0, -3)),
  '07-demo-config', '84-layout', '85-host'];

const PRELUDE = `
const CSS_TEXT = '', FONT_DATA = '', FONT_EXT_DATA = '';
globalThis.tt = (key, lng) => t(key, undefined, lng);
globalThis.H = { timers: [], intervals: [], clicks: 0 };
globalThis.setTimeout = (fn, ms) => { H.timers.push({ fn, ms, live: true }); return H.timers.length; };
globalThis.clearTimeout = id => { if (H.timers[id - 1]) H.timers[id - 1].live = false; };
globalThis.setInterval = (fn, ms) => { H.intervals.push({ fn, ms, live: true }); return H.intervals.length; };
globalThis.clearInterval = id => { if (H.intervals[id - 1]) H.intervals[id - 1].live = false; };
class HostEl extends HTMLElement {
  onClick() { H.clicks++; }
  holdDown() {}
  sliderDown() {}
  render() {}
}
Object.assign(HostEl.prototype, Host);
customElements.define('host-el', HostEl);
`;

export const windows = [];

// opts: viewport { w, h, x, y } for the visual viewport, url
export function boot({ url = 'http://x.test/', viewport = { w: 1280, h: 800, x: 0, y: 0 } } = {}) {
  const w = new JSDOM('<!doctype html><body></body>', { url, runScripts: 'outside-only', pretendToBeVisual: true }).window;
  windows.push(w);
  const vv = new w.EventTarget();
  Object.assign(vv, { width: viewport.w, height: viewport.h, offsetLeft: viewport.x, offsetTop: viewport.y });
  w.visualViewport = vv;
  w.eval(names.map(read).join('\n') + PRELUDE);
  const ev = w.eval;
  return {
    w, vv,
    // a mounted host element; cfg goes through normalizeConfig
    make(cfg = {}, props = {}) {
      const el = w.document.createElement('host-el');
      Object.assign(el, props);
      el._cfg = w.eval('normalizeConfig')(cfg);
      el._connected = true;
      w.document.body.appendChild(el);
      el.mountHost();
      return el;
    },
    // run the fake timers that are due within ms (timeouts by their delay, intervals as ticks)
    fire(ms) { ev(`H.timers.filter(t => t.live && t.ms <= ${ms}).forEach(t => { t.live = false; t.fn(); })`); },
    tick(now) { ev(`H.intervals.filter(t => t.live).forEach(t => t.fn())`); },
    liveIntervals: () => ev('H.intervals.filter(t => t.live).length'),
    liveTimers: () => ev('H.timers.filter(t => t.live).length'),
    ev,
  };
}
