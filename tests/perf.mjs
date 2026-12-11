// Performance budgets of spec 11b, measured in isolation: one process, warm-ups, medians. Exit 1 over budget.
//   node tests/perf.mjs [--bundle path] [--only substring] [--no-browser]
// Node and jsdom parts read card/src (the same files the build concatenates); the browser parts (parse and define at
// 6x CPU throttle, wall rotation at 4x) load the built bundle: dist/grafit-card.js, or --bundle for a fresh build
// (python3 tools/build-card.py --out /tmp/x.js). tests/household.test.mjs allows 3x for its buildPlan check inside the
// parallel unit suite unless GRAFIT_PERF_STRICT=1; this script is the strict gate.
// Demo worlds only: no token, no Home Assistant.
// The clock: the card reads new Date(), and the night wall is another layout than the day wall, so the rotation page stands at
// 12:00 Europe/Berlin (the day phase) whatever the hour of the run. The jsdom parts build the plan from a fixed NOW and
// render the card on the real clock (shortcut: one phase of the home card in the jsdom render, when its cost differs by phase give it a clock too).
process.env.TZ = 'Europe/Berlin';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { loadSrc, stubContext } from './lib/load.mjs';

const root = new URL('..', import.meta.url).pathname;
const arg = (n) => { const i = process.argv.indexOf(n); return i < 0 ? null : process.argv[i + 1]; };
const bundle = resolve(arg('--bundle') || `${root}dist/grafit-card.js`);
const only = arg('--only') || '';
const noBrowser = process.argv.includes('--no-browser');

const results = [];
function record(name, value, limit, unit = 'ms', detail = '') {
  if (only && !name.includes(only)) return;
  const ok = value <= limit;
  results.push({ name, value, limit, ok });
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name.padEnd(52)} ${value.toFixed(3).padStart(9)} ${unit} (limit ${limit})${detail ? ' ' + detail : ''}`);
}
const wanted = name => !only || name.includes(only);
const median = a => { const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]; };
function timed(fn, { warm = 3, runs = 9 } = {}) {
  for (let i = 0; i < warm; i++) fn();
  const ms = [];
  for (let i = 0; i < runs; i++) { const t = performance.now(); fn(); ms.push(performance.now() - t); }
  return median(ms);
}
async function timedAsync(fn, { warm = 3, runs = 9 } = {}) {
  for (let i = 0; i < warm; i++) await fn();
  const ms = [];
  for (let i = 0; i < runs; i++) { const t = performance.now(); await fn(); ms.push(performance.now() - t); }
  return median(ms);
}

// ---------- plan and generate (node, vm) ----------
const HOUSES = ['empty', 'studio', 'flat', 'family', 'estate', 'noareas', 'messy', 'us', 'v1', 'sensors'];
const { GrafitDashboardStrategy: Dash, GrafitViewStrategy: View, demoWorld, Shared, buildPlan, normalizeStrategy, planCfgOf } = loadSrc(
  ['00-util', '02-config', '07-demo-config', '08-demo', '08-demo-world', ...HOUSES.map(h => `08-house-${h}`), '11-registry', '12-classify', '13-household', '17-reorder',
    '14-shared', '18-base', '80-strategy', '15b-battery', '15c-people', '81-view-strategy'],
  ['GrafitDashboardStrategy', 'GrafitViewStrategy', 'demoWorld', 'Shared', 'buildPlan', 'normalizeStrategy', 'planCfgOf'], stubContext());
const NOW = new Date('2026-11-24T10:00:00Z');
const hassOf = house => ({ ...demoWorld(house, { now: NOW }).hass, locale: { language: 'en' } });
const NOEXTRAS = { calendars: [], todos: [], weather: [] };

for (const house of HOUSES) {
  const name = house === 'estate' ? 'buildPlan estate (plan, 3000 entities)' : `buildPlan ${house}`;
  if (!wanted(name)) continue;
  const hass = hassOf(house);
  record(name, timed(() => buildPlan(hass, NOEXTRAS, {}, NOW)), 30);
}

// generate() with the plan cache warm, as in a page: the dashboard builds the plan once and every view reuses it
for (const house of HOUSES) {
  if (!wanted(`generate ${house}`)) continue;
  const hass = hassOf(house);
  const dash = await Dash.generate({ type: 'custom:grafit' }, hass);
  record(`dashboard generate() ${house}`, await timedAsync(() => Dash.generate({ type: 'custom:grafit' }, hass)), 20);
  let worst = 0;
  for (const v of dash.views) worst = Math.max(worst, await timedAsync(() => View.generate(v.strategy, hass), { warm: 2, runs: 5 }));
  record(`view generate() ${house} (slowest view)`, worst, 30);
}

// ---------- set hass (jsdom) ----------
if (wanted('set hass')) {
  const require = createRequire(import.meta.url);
  const { JSDOM } = require(require.resolve('jsdom', { paths: [root] }));
  const dir = new URL('../card/src/', import.meta.url);
  const src = readdirSync(dir).filter(f => f.endsWith('.js')).sort().map(f => readFileSync(new URL(f, dir), 'utf8')).join('\n');
  const w = new JSDOM('<!doctype html><body></body>', { url: 'http://x.test/', runScripts: 'outside-only', pretendToBeVisual: true }).window;
  w.Element.prototype.animate = function () { return {}; };
  Object.defineProperty(w.HTMLElement.prototype, 'clientWidth', { get() { return 900; }, configurable: true });
  Object.defineProperty(w.HTMLElement.prototype, 'clientHeight', { get() { return 700; }, configurable: true });
  w.eval(`const FONT_DATA = '', FONT_EXT_DATA = '', CSS_TEXT = '';\n${src}`);
  const frame = () => new Promise(r => w.requestAnimationFrame(() => setTimeout(r, 0)));
  const c = w.document.createElement('grafit-card');
  c.setConfig({ demo: 'family' });
  w.document.body.appendChild(c);
  c.hass = { states: {}, config: {}, callService: async () => {}, callApi: async () => [], callWS: async () => ({}), connection: { subscribeMessage: async () => () => {} } };
  await frame();
  const h0 = c._real;
  const mo = new w.MutationObserver(() => {});
  mo.observe(c.shadowRoot, { subtree: true, childList: true, attributes: true, characterData: true });
  const base = { ...h0.states, 'sensor.unrelated_zz': { state: '1', attributes: {} } };
  const N = 400;
  const run = () => {
    let spent = 0;
    for (let i = 0; i < N; i++) {
      const h = { ...h0, states: { ...base, 'sensor.unrelated_zz': { state: String(i), attributes: {} } } };
      const t0 = performance.now();
      c.hass = h;
      spent += performance.now() - t0;
    }
    return spent / N;
  };
  run(); run();
  const un = median([run(), run(), run(), run(), run()]);
  await frame();
  record('set hass, unrelated change (per call)', un, 0.3);
  record('set hass, unrelated change: DOM writes', mo.takeRecords().length, 0, 'records');
  mo.disconnect();

  const key = c.plan.home.keys.map(k => k.entity).find(id => /^(light|switch|scene|script)\./.test(id)) || c.plan.home.keys[0].entity;
  const times = [];
  let cur = c.hass;
  for (let i = 0; i < 14; i++) {
    const st = cur.states[key];
    cur = { ...cur, states: { ...cur.states, [key]: { ...st, state: st.state === 'on' ? 'off' : 'on', last_changed: new Date().toISOString() } } };
    const t0 = performance.now();
    c._setHass(cur);
    times.push(performance.now() - t0);
    await frame();
  }
  record('set hass, one watched light (setter)', median(times.slice(4)), 4);
  w.close();
}

// ---------- browser: parse at 6x, wall rotation at 4x ----------
async function browserParts() {
  const PW = process.env.PLAYWRIGHT_CORE || `${root}node_modules/playwright-core/index.mjs`;
  const { chromium } = await import(PW);
  const code = readFileSync(bundle, 'utf8');
  const srv = createServer((req, res) => {
    const p = new URL(req.url, 'http://x').pathname;
    if (p === '/grafit-card.js') res.writeHead(200, { 'content-type': 'application/javascript' }).end(code);
    else if (p === '/wall.html') res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(WALL);
    else res.writeHead(404).end();
  });
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${srv.address().port}`;
  const browser = await chromium.launch();
  try {
    if (wanted('parse')) {
      const ms = [];
      for (let i = 0; i < 8; i++) {   // the first run is the warm-up of the browser itself
        const ctx = await browser.newContext(), page = await ctx.newPage();
        await page.goto('about:blank');
        const cdp = await ctx.newCDPSession(page);
        await cdp.send('Emulation.setCPUThrottlingRate', { rate: 6 });
        const t = await page.evaluate(src => {
          const s = document.createElement('script');
          s.textContent = src;
          const t0 = performance.now();
          document.head.appendChild(s);
          return performance.now() - t0;
        }, code);
        if (i > 0) ms.push(t);
        await ctx.close();
      }
      record('parse and define, 6x CPU throttle', median(ms), 200, 'ms', `of ${ms.map(m => m.toFixed(0)).join(', ')}`);
    }
    for (const [name, time] of [['day 12:00', '12:00'], ['night 02:00', '02:00']]) {
      if (!wanted('rotation') && !wanted(name)) continue;
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, timezoneId: 'Europe/Berlin' }), page = await ctx.newPage();
      // pin the page clock: the card reads the real time of day, so day and night views must both stay within budget
      await page.clock.setFixedTime(new Date(`2026-11-24T${time}:00+01:00`));
      const errors = [];
      page.on('pageerror', e => errors.push(String(e)));
      await page.goto(`${base}/wall.html`, { waitUntil: 'networkidle' });
      await page.waitForTimeout(1500);
      const cdp = await ctx.newCDPSession(page);
      await cdp.send('Performance.enable');
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
      const metrics = async () => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(m => [m.name, m.value]));
      const frames = () => page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 50)))));
      const sizes = [[800, 1280], [1280, 800]];
      const ms = [], roPasses = [], layouts = [], idleLayouts = [];
      for (let i = 0; i < 9; i++) {   // the first rotation pair is the warm-up
        const [width, height] = sizes[i % 2];
        await page.evaluate(() => { window.__ro = 0; });
        const idle0 = await metrics();
        await frames();
        idleLayouts.push((await metrics()).LayoutCount - idle0.LayoutCount);
        await page.evaluate(() => { window.__ro = 0; });
        const m0 = await metrics();
        await page.setViewportSize({ width, height });
        await frames();
        const m1 = await metrics();
        if (i < 2) continue;
        ms.push((m1.LayoutDuration - m0.LayoutDuration + m1.RecalcStyleDuration - m0.RecalcStyleDuration) * 1000);
        layouts.push(m1.LayoutCount - m0.LayoutCount);
        roPasses.push(await page.evaluate(() => window.__ro));
      }
      record(`wall rotation ${name}: layout + style, 4x throttle`, median(ms), 16, 'ms', `of ${ms.map(m => m.toFixed(1)).join(', ')}`);
      record(`wall rotation ${name}: ResizeObserver passes`, Math.max(...roPasses), 1, 'passes');
      // the same frames without a rotation show the layouts the demo ticks cause on their own
      // 3 is the measured floor: a viewport resize costs 1, a position:fixed host 1 more, one DOM write in the resize pass 1 (W6 round 2)
      record(`wall rotation ${name}: layouts`, Math.max(...layouts), 3, 'layouts', `(idle frames: up to ${Math.max(...idleLayouts)})`);
      if (errors.length) { console.log('page errors:', errors.join(' | ')); record(`wall rotation ${name}: page errors`, errors.length, 0, 'errors'); }
      await ctx.close();
    }
  } finally {
    await browser.close();
    srv.close();
  }
}
const WALL = `<!doctype html><meta charset="utf-8"><style>html,body{margin:0}</style>
<script type="module">
  import '/grafit-card.js'
  const boom = n => () => { throw new Error('demo must never call hass.' + n) }
  const card = document.createElement('grafit-card')
  card.setConfig({ type: 'custom:grafit-card', demo: 'family', display: 'wall' })
  document.body.appendChild(card)
  card.hass = { states: {}, callService: boom('callService'), callApi: boom('callApi'), callWS: boom('callWS'), connection: { subscribeMessage: boom('subscribeMessage') } }
  window.__ro = 0
  new ResizeObserver(() => { window.__ro++ }).observe(document.documentElement)
</script>`;

if (!noBrowser && (wanted('parse') || wanted('rotation'))) {
  if (!existsSync(bundle)) { console.error(`bundle missing: ${bundle}`); process.exit(2); }
  await browserParts();
}

const bad = results.filter(r => !r.ok);
console.log(`\n${results.length - bad.length}/${results.length} within budget`);
process.exit(bad.length ? 1 : 0);
