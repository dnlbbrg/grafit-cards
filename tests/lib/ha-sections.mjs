// A host page that lays a strategy view out the way Home Assistant's sections view does (headless Chromium, the built bundle).
// Source of the rules (home-assistant/frontend, dev branch, fetched 2026-11-26), check them here when HA changes:
//   src/panels/lovelace/views/hui-sections-view.ts
//     :90-114   column count of the view = floor((width - wrapper padding + column gap) / (min column width + column gap)), at least 1
//     :175-186  clamped to the view's max_columns (default 4)
//     :211-218  columnCount = max(min(max columns, sum of the column_span of the sections), 1)
//     :286-289  column_span of a section is clamped to the columns the screen has; row_span passes through
//     :549-562  --row-gap 24, --column-gap 32, --column-max-width 500, --column-min-width 320, narrow gap 8 at max-width 600
//     :569-575  .wrapper: padding 0 var(--column-gap), content-box, max-width count x 500 + (count - 1) gaps
//     :583-588  .section: grid-column span var(--column-span), grid-row span var(--row-span)
//     :654-683  .content: grid, align-items start, repeat(count, 1fr), row-gap and column-gap, `dense` is `row dense`
//   src/panels/lovelace/sections/hui-grid-section.ts
//     :110-125  a card whose getGridOptions().rows is a number gets a fixed height, otherwise it is as tall as its content
//     :227-245  host is a flex column with an 8 px gap; .container is a grid of 12 columns per section column, auto rows, 8 px gaps
//   src/components/ha-sortable.ts: display block, so the container's `margin: 0 auto` does not shrink it
//     :250-258  .card spans `columns` of 12, `full` takes the whole row
// The sidebar is 256 px (full), 56 px (collapsed) or none (kiosk). Not reproduced: the view header, badges, edit mode.
import { readFileSync } from 'node:fs';

export const SIDEBAR = { full: 256, collapsed: 56, none: 0 };

const CSS = `
body{margin:0;background:#f4f4f4;font-family:sans-serif}
#side{position:fixed;left:0;top:0;bottom:0;background:#ddd}
#main{display:block}
#vw{--row-gap:var(--ha-view-sections-row-gap,24px);--column-gap:var(--ha-view-sections-column-gap,32px);--column-max-width:var(--ha-view-sections-column-max-width,500px);
  --column-min-width:var(--ha-view-sections-column-min-width,320px);--narrow-column-gap:var(--ha-view-sections-narrow-column-gap,8px);display:block}
@media (max-width:600px){#vw{--column-gap:var(--narrow-column-gap)}}
.wrapper{display:flex;flex-direction:column;padding:0 var(--column-gap);box-sizing:content-box;margin:0 auto;
  max-width:calc(var(--column-count) * var(--column-max-width) + (var(--column-count) - 1) * var(--column-gap))}
.container{display:grid;grid-template-columns:[content-start] repeat(var(--content-column-count),1fr);gap:var(--row-gap) var(--column-gap);padding:var(--row-gap) 0;align-items:flex-start}
.content{grid-column:content-start / -1;grid-row:1 / -1;display:grid;align-items:start;justify-content:center;grid-template-columns:repeat(var(--content-column-count),1fr);
  grid-auto-flow:row;gap:var(--row-gap) var(--column-gap)}
.content.dense{grid-auto-flow:row dense}
.section{grid-column:span var(--column-span);grid-row:span var(--row-span)}
.grid{--row-gap:8px;--column-gap:8px;--row-height:56px;display:flex;flex-direction:column;gap:var(--row-gap)}
.grid>.sortable{display:block}
.cards{--grid-column-count:calc(12 * var(--column-span,1));display:grid;grid-template-columns:repeat(var(--grid-column-count),minmax(0,1fr));grid-auto-rows:auto;
  row-gap:var(--row-gap);column-gap:var(--column-gap);padding:0;margin:0 auto}
.card{position:relative;grid-row:span var(--row-size,1);grid-column:span min(var(--column-size,1),var(--grid-column-count))}
.card.fit-rows{height:calc(var(--row-size,1) * (var(--row-height) + var(--row-gap)) - var(--row-gap))}
.card.full-width{grid-column:1 / -1}
.card:has(>*){display:block}
`;

// the page runs this: the layout of HA. `view` is plain config data (what a strategy returns, or what a view looks like after take control)
function hostScript() {
  const px = s => parseFloat(s) || 0;
  const ha = window.__ha = { columns: 1, content: 0, view: null, cards: [], helpers: 0, gridConfig: false };   // gridConfig: a card's grid_options override getGridOptions, as in HA (opt in, older tests place by the class alone)
  const el = (tag, cls, parent) => { const e = document.createElement(tag); if (cls) e.className = cls; if (parent) parent.append(e); return e; };
  const side = document.getElementById('side'), main = document.getElementById('main'), vw = document.getElementById('vw');
  const sidebar = Number(document.body.dataset.sidebar);
  side.style.width = `${sidebar}px`;
  main.style.marginLeft = `${sidebar}px`;
  // hui-sections-view :90-114 and :175-218, run again whenever the view's width changes
  const place = () => {
    const wrapper = vw.querySelector('.wrapper');
    if (!wrapper) return;
    const total = vw.getBoundingClientRect().width, container = wrapper.querySelector('.container');
    wrapper.style.removeProperty('--column-count');
    const pad = px(getComputedStyle(wrapper).paddingLeft) + px(getComputedStyle(wrapper).paddingRight), gap = px(getComputedStyle(container).columnGap);
    const fit = Math.max(1, Math.floor((total - pad + gap) / (px(getComputedStyle(vw).getPropertyValue('--column-min-width')) + gap)));
    const cfg = ha.view, max = Math.min(Math.max(fit, 1), cfg.max_columns || 4);
    const spans = cfg.sections.reduce((n, s) => n + (s.column_span || 1), 0), count = Math.max(Math.min(max, spans), 1);
    wrapper.style.setProperty('--column-count', count);
    wrapper.style.setProperty('--content-column-count', count);
    for (const sec of wrapper.querySelectorAll('.section')) sec.style.setProperty('--column-span', Math.min(Number(sec.dataset.span) || 1, count));
    ha.columns = count; ha.fit = fit;
    ha.content = wrapper.querySelector('.content').getBoundingClientRect().width;
  };
  new ResizeObserver(place).observe(vw);
  ha.mount = async (view, hass) => {
    ha.view = view; ha.cards = [];
    vw.innerHTML = '';
    const wrapper = el('div', 'wrapper', vw), container = el('div', 'container', wrapper), content = el('div', 'content' + (view.dense_section_placement ? ' dense' : ''), container);
    for (const s of view.sections || []) {
      const sec = el('div', 'section', content), grid = el('div', 'grid', sec), cards = el('div', 'cards', el('div', 'sortable', grid));   // ha-sortable is a block around the container
      sec.dataset.span = s.column_span || 1;
      sec.style.setProperty('--row-span', s.row_span || 1);
      for (const conf of s.cards) {
        const type = String(conf.type), card = el('div', 'card', cards);
        let e;
        if (type.startsWith('custom:')) { e = document.createElement(type.slice(7)); e.setConfig(conf); e.hass = hass; } else { e = el('div'); e.textContent = conf.heading || conf.title || type; e.style.cssText = 'min-height:28px;font-weight:600'; }
        const o = { ...((e.getGridOptions && e.getGridOptions()) || {}), ...(ha.gridConfig ? conf.grid_options : {}) };
        if (o.columns === 'full') card.classList.add('full-width'); else card.style.setProperty('--column-size', typeof o.columns === 'number' ? o.columns : 12);
        if (typeof o.rows === 'number') { card.classList.add('fit-rows'); card.style.setProperty('--row-size', o.rows); }
        card.append(e); ha.cards.push(e);
      }
    }
    place();
  };
}

// opens the host page: viewport w x h, a sidebar, the bundle loaded. `bundle` is the path of the built file, `touch` a phone or tablet (hasTouch, isMobile).
export async function openHa(browser, { w, h, sidebar = 'none', bundle, touch = false }) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, timezoneId: 'Europe/Berlin', locale: 'de-DE', reducedMotion: 'no-preference', ...(touch ? { hasTouch: true, isMobile: true } : {}) });
  const page = await ctx.newPage();
  page.__errors = [];
  page.on('pageerror', e => page.__errors.push(String(e.stack || e).split('\n').slice(0, 3).join(' | ')));
  await page.clock.setFixedTime(new Date('2026-11-24T12:00:00+01:00'));
  // counts the disconnects of the grafit cards in window.__disc: a card that is moved in the DOM disconnects and restarts. A custom element
  // takes its callbacks when it is defined, so the class is wrapped before the bundle defines it.
  await page.addInitScript(() => {
    window.__disc = 0;
    const define = customElements.define.bind(customElements);
    customElements.define = (tag, C, o) => {
      if (/^grafit-(card|room|glance|media|key)$/.test(tag)) { const orig = C.prototype.disconnectedCallback; C.prototype.disconnectedCallback = function () { window.__disc++; return orig.call(this); }; }
      return define(tag, C, o);
    };
  });
  // a real URL, so the page switch of the demo can use history.replaceState
  await page.route('http://ha.test/**', r => r.fulfill({ contentType: 'text/html', body: `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><body data-sidebar="${SIDEBAR[sidebar]}"><div id="side"></div><div id="main"><div id="vw"></div></div></body>` }));
  await page.goto('http://ha.test/');
  await page.addStyleTag({ content: CSS });
  await page.addScriptTag({ content: readFileSync(bundle, 'utf8') });
  await page.evaluate(hostScript);
  return page;
}

// runs in the page: a hass for a demo house (the strategy and the cards read the page switch), or for a synthetic one of `rooms` rooms
function makeHass({ house, rooms }) {
  const blank = { states: {}, themes: { darkMode: false }, locale: { language: 'de' }, language: 'de', user: { is_admin: true, name: 'T' }, callService() {}, callApi: async () => [], callWS: async () => ({}), connection: { subscribeMessage: async () => () => {} } };
  if (house) {
    const q = new URLSearchParams(location.search); q.set('grafit-demo', house);
    history.replaceState(null, '', `${location.pathname}?${q}`);
    return blank;
  }
  // synthetic: `rooms` areas on one floor, room i with 1 + (i * 3) % 8 lights
  const states = {}, entities = {}, devices = {}, areas = {};
  for (let i = 0; i < rooms; i++) {
    areas[`r${i}`] = { area_id: `r${i}`, name: `Raum ${i + 1}`, floor_id: 'ground', icon: null, labels: [] };
    for (let k = 0; k < 1 + (i * 3) % 8; k++) {
      const id = `light.r${i}_${k}`;
      states[id] = { entity_id: id, state: k % 2 ? 'on' : 'off', attributes: { friendly_name: `Raum ${i + 1} Licht ${k + 1}`, supported_color_modes: ['onoff'] }, last_changed: '2026-11-24T10:00:00Z', last_updated: '2026-11-24T10:00:00Z' };
      entities[id] = { entity_id: id, device_id: `d${i}_${k}`, area_id: null, labels: [], hidden: false, entity_category: null, name: null, icon: null, platform: 'demo' };
      devices[`d${i}_${k}`] = { id: `d${i}_${k}`, area_id: `r${i}`, name: `Raum ${i + 1} Licht ${k + 1}`, name_by_user: null, labels: [] };
    }
  }
  return { ...blank, states, entities, devices, areas, floors: { ground: { floor_id: 'ground', name: 'Erdgeschoss', level: 0 } } };
}

// sets window.__hass: { house } is a demo household (the page switch is set), { rooms } a synthetic house, neither a blank hass
export const useHass = (page, { house = null, rooms = 0 }) => page.evaluate(({ house, rooms, make }) => { window.__hass = new Function(`return (${make})`)()({ house, rooms }); }, { house, rooms, make: makeHass.toString() });

// the config the strategy returns for a view of a household, as plain data
export async function generate(page, { house = null, rooms = 0, view = 'home' }) {
  await useHass(page, { house, rooms });
  return page.evaluate(async ({ house, view }) => JSON.parse(JSON.stringify(await GrafitViewStrategy.generate({ view, options: house ? { demo: house } : {} }, window.__hass))), { house, view });
}

// the sidebar changes at runtime (the user toggles it, a tablet rotates)
export const setSidebar = (page, kind) => page.evaluate(w => { document.body.dataset.sidebar = w; document.getElementById('side').style.width = `${w}px`; document.getElementById('main').style.marginLeft = `${w}px`; }, SIDEBAR[kind]);

// mounts a view config (plain data) and waits until the cards have rendered and the container has laid them out
export async function mountView(page, view, settleMs = 1800) {
  await page.evaluate(({ view }) => window.__ha.mount(view, window.__hass), { view });
  await page.waitForTimeout(settleMs);
}

export const resize = async (page, w, h, settleMs = 1000) => { await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(settleMs); };

// runs in the page: what the user sees of the first container card. Rects are relative to the container.
export async function measureColumns() {
  // a card that grew in this very frame is placed in the next one (resize observers run before paint): measure after two frames
  await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
  const ha = window.__ha, box = document.querySelector('#vw .content'), cont = ha.cards.find(e => e.tagName === 'GRAFIT-COLUMNS');
  const base = cont.getBoundingClientRect(), its = [...cont.shadowRoot.querySelectorAll('.it')];
  const confs = ha.view.sections.flatMap(s => s.cards).find(c => c.type === 'custom:grafit-columns').cards;
  const items = its.map((b, i) => { const r = b.getBoundingClientRect(); return { i, type: confs[i].type, key: confs[i].type + (confs[i].area || confs[i].topic || ''), left: r.left - base.left, top: r.top - base.top, width: r.width, height: r.height }; });
  return { columns: cont.columns, haColumns: ha.columns, haFit: ha.fit, hostW: base.width, hostH: base.height, items, sections: ha.view.sections.length, viewH: box.getBoundingClientRect().height, contentW: ha.content };
}

// runs in the page: every container card of the view (the rooms view has one per floor), items measured relative to its host
export async function measureAllColumns() {
  await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
  return window.__ha.cards.filter(e => e.tagName === 'GRAFIT-COLUMNS').map(cont => {
    const base = cont.getBoundingClientRect();
    return { columns: cont.columns, hostW: base.width, hostH: base.height, items: [...cont.shadowRoot.querySelectorAll('.it')].map((b, i) => {
      const r = b.getBoundingClientRect();
      return { i, left: r.left - base.left, top: r.top - base.top, width: r.width, height: r.height };
    }) };
  });
}
