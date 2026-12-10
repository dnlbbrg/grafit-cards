// grafit-cameras: cameras: true puts the camera images into the Security view and the room views, off changes nothing,
// the card markup, the image URL rules, the demo scenes, the strings. Run: node --test tests/cameras.test.mjs
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { loadSrc, stubContext } from './lib/load.mjs';

const dir = new URL('../card/src/', import.meta.url);
const kindFiles = readdirSync(dir).filter(f => /^4[0-9]-kind/.test(f)).map(f => f.slice(0, -3));
const api = loadSrc(['00-util', '02-config', '06-glyphs', '07-demo-config', '08-demo', '08-demo-world', '08-house-scripts', '08-house-family',
  '10-data', '11-registry', '12-classify', '13-household', '17-reorder', '14-shared', '16-sentence', '18-base', '40-key', '41-rail', ...kindFiles, '73-cameras', '80-strategy', '81-view-strategy'],
['HouseWorld', 'demoWorld', 'buildPlan', 'Shared', 'normalizeCameras', 'normalizeStrategy', 'planCfgOf', 'camPic', 'camList', 'camGroups', 'camHtml', 'GrafitCameras',
  'GrafitDashboardStrategy', 'GrafitViewStrategy', 'VW_COLUMNS', 'missingKeys', 'STRINGS', 't', 'plural'],
stubContext({ Intl, Date, window: { devicePixelRatio: 1, addEventListener() {}, removeEventListener() {} } }));
const { t, plural, Shared } = api;

const NOW = new Date('2026-11-24T10:00:00Z');
const NOEXTRAS = { labels: null, energy: null, display: null, degraded: [] };
const js = v => JSON.parse(JSON.stringify(v));
const hassOf = (lang = 'en') => ({ ...api.demoWorld('scripts', { now: NOW }).hass, locale: { language: lang } });
const isCam = id => /^(camera|image)\./.test(id);
beforeEach(() => Shared._reset());

// every stub of the dashboard, built into its view
async function build(options = {}, hass = hassOf()) {
  Shared._reset();
  const dash = await api.GrafitDashboardStrategy.generate({ type: 'custom:grafit', ...options }, hass);
  const views = {};
  for (const v of dash.views) views[v.path] = js(await api.GrafitViewStrategy.generate(v.strategy, hass));
  return { hass, dash, views, plan: Shared.plan(hass, api.planCfgOf(api.normalizeStrategy(options)), dash.views[0].strategy.extras) };
}
const cardsOf = view => (view.sections ? view.sections.flatMap(s => s.cards) : view.cards).flatMap(c => (c.type === 'custom:grafit-columns' ? c.cards : [c]));
// the card option `cameras` is the one thing that differs between an on and an off build of the same sections
const bare = v => JSON.parse(JSON.stringify(v, (k, x) => (k === 'cameras' ? undefined : x)));
const camCards = view => cardsOf(view).filter(c => c.type === 'custom:grafit-cameras');
const without = (hass, drop) => {
  const pick = o => Object.fromEntries(Object.entries(o).filter(([id]) => !drop(id)));
  return { ...hass, states: pick(hass.states), entities: pick(hass.entities) };
};
const roomOf = (plan, area) => (area && plan.rooms[area] ? area : plan.roomOrder.find(r => plan.rooms[r].merged.includes(area)) || null);
const camsOfRoom = (plan, id) => Object.values(plan.entities).filter(pe => pe.kind === 'camera' && roomOf(plan, pe.area_id) === id);

test('normalizeCameras: on by default, only false turns it off, bad values are listed', () => {
  const d = api.normalizeCameras({});
  assert.equal(d.cameras, true); assert.equal(d.area, null); assert.equal(d.floor, null); assert.deepEqual(js(d.hide), []);
  assert.equal(api.normalizeCameras(undefined).cameras, true);
  assert.equal(api.normalizeCameras({ cameras: false }).cameras, false);
  const bad = api.normalizeCameras({ cameras: 'x', foo: 1 });
  assert.equal(bad.cameras, false);
  assert.ok(bad.unknown.includes('cameras') && bad.unknown.includes('foo'));
  const c = api.normalizeCameras({ hide: ['camera.a'], area: 'garden', _grafit_origin: 'security' });
  assert.deepEqual(js(c.hide), ['camera.a']); assert.equal(c.area, 'garden'); assert.equal(c.origin, 'security');
});

test('camPic: only this Home Assistant or a data image, refresh and width parameters', () => {
  const st = p => ({ attributes: { entity_picture: p } });
  const data = 'data:image/svg+xml;charset=utf-8,%3Csvg%3E';
  assert.equal(api.camPic(st(data), 3, 480), data);
  assert.equal(api.camPic(st('/api/camera_proxy/camera.x?token=abc'), 0, 0), '/api/camera_proxy/camera.x?token=abc');
  assert.equal(api.camPic(st('/api/camera_proxy/camera.x?token=abc'), 3, 480), '/api/camera_proxy/camera.x?token=abc&width=480&grafit_t=3');
  assert.equal(api.camPic(st('/api/image_proxy/image.y?token=z'), 2, 480), '/api/image_proxy/image.y?token=z&grafit_t=2');
  assert.equal(api.camPic(st('/local/x.jpg'), 1, 0), '/local/x.jpg?grafit_t=1');
  for (const bad of ['//evil.example/x', 'http://x/y.jpg', 'javascript:alert(1)', 'data:text/html,x', null, 42]) assert.equal(api.camPic(st(bad), 1, 0), null, String(bad));
  assert.equal(api.camPic(undefined, 1, 0), null);
});

test('the security view ends with one camera card, the room columns and the glance stay as without cameras', async () => {
  const on = await build({ cameras: true }), off = await build({ cameras: false });
  const sec = on.views.security, secOff = off.views.security;
  const last = sec.sections[sec.sections.length - 1];
  assert.equal(last.type, 'grid'); assert.equal(last.column_span, api.VW_COLUMNS);
  assert.equal(last.cards.length, 1);
  const c = last.cards[0];
  assert.equal(c.type, 'custom:grafit-cameras'); assert.equal(c.cameras, true); assert.equal(c._grafit_origin, 'security');
  assert.equal(c.grid_options.columns, 'full'); assert.ok(!('area' in c));
  assert.equal(camCards(sec).length, 1);
  assert.equal(sec.sections[0].cards[0].type, 'custom:grafit-glance');
  assert.deepEqual(bare(sec.sections.slice(0, -1)), bare(secOff.sections));
});

test('room sub-views: a second two column section with the room cameras, the first section unchanged', async () => {
  const on = await build({ cameras: true }), off = await build({ cameras: false });
  let n = 0;
  for (const [path, view] of Object.entries(on.views)) {
    if (!path.startsWith('room-')) continue;
    const id = path.slice(5), want = camsOfRoom(on.plan, id).length > 0;
    // a room of cameras only exists in the plan once cameras are on: no room view without them to compare with
    if (off.views[path]) assert.deepEqual(bare(view.sections[0]), bare(off.views[path].sections[0]), `${path} first section`);
    if (!want) { assert.equal(view.sections.length, 1, path); continue; }
    n++;
    assert.equal(view.sections.length, 2, path);
    assert.equal(view.sections[1].column_span, 2);
    assert.equal(view.sections[1].cards.length, 1);
    assert.equal(view.sections[1].cards[0].type, 'custom:grafit-cameras');
    assert.equal(view.sections[1].cards[0].area, id);
  }
  assert.ok(n >= 4, `rooms with cameras: ${n}`);
});

const VIEW_PATHS = ['home', 'rooms', 'security', 'wand', 'room-living', 'room-kitchen', 'room-office', 'room-bedroom'];

test('cameras off: no view mentions a camera or an image entity, the view list is the known one', async () => {
  for (const options of [{}, { cameras: false }]) {
    const { views } = await build(options);
    for (const [path, view] of Object.entries(views)) {
      const s = JSON.stringify(view);
      assert.ok(!s.includes('grafit-cameras') && !s.includes('"camera.') && !s.includes('"image.'), path);
    }
    assert.deepEqual(Object.keys(views), VIEW_PATHS);
  }
});

test('cameras on: never on Home, Rooms, Lights, Climate, Media, Wall, and never a key', async () => {
  const { views, plan } = await build({ cameras: true });
  for (const [path, view] of Object.entries(views)) {
    if (path === 'security' || path.startsWith('room-')) continue;
    const s = JSON.stringify(view);
    assert.ok(!s.includes('grafit-cameras') && !s.includes('"camera.') && !s.includes('"image.'), path);
  }
  for (const r of Object.values(plan.rooms)) assert.ok(!r.keys.some(isCam), `${r.area_id} keys`);
});

test('include: a camera named by id shows alone, an area include does not', async () => {
  const one = await build({ include: ['camera.doorbell'] });
  const cards = camCards(one.views.security);
  assert.equal(cards.length, 1);
  assert.equal(cards[0].cameras, false);
  assert.ok(JSON.stringify(cards[0].include).includes('camera.doorbell'));
  const ctx = ctxOf(one.hass, one.plan, api.GrafitCameras.normalize({ include: ['camera.doorbell'], cameras: false }));
  assert.equal((api.camHtml(ctx, api.camGroups(ctx, api.camList(ctx))).match(/data-a="cam-open"/g) || []).length, 1);
  const area = await build({ include: ['area:garden'] });
  for (const v of Object.values(area.views)) assert.equal(camCards(v).length, 0);
});

test('e-ink: no camera card anywhere', async () => {
  const { views } = await build({ cameras: true, screen: 'eink' });
  for (const [path, v] of Object.entries(views)) assert.ok(!JSON.stringify(v).includes('grafit-cameras'), path);
});

test('the security view exists for cameras alone only when they are asked for', async () => {
  const hass = without(hassOf(), id => id === 'lock.front_door');
  const none = await build({}, hass), on = await build({ cameras: true }, hass);
  assert.ok(!('security' in none.views));
  assert.ok('security' in on.views);
  assert.equal(on.views.security.sections[0].cards[0].type, 'custom:grafit-cameras', 'no glance over nothing but cameras');
  assert.ok('security' in (await build({ include: ['camera.cam_2'] }, hass)).views);
  assert.ok(!('security' in (await build({ include: ['area:garden'] }, hass)).views));
});

function ctxOf(hass, plan, cfg, extra = {}) {
  const lng = 'en', tt = (k, v) => t(k, v, lng), pp = (k, n, v) => plural(k, n, v, lng);
  const kctx = { hass, plan, lng, t: tt, plural: pp, fmt: null, now: NOW, size: { w: 'm' }, waiting: () => false, confirming: () => null, failed: () => false, anyoneHome: true };
  return { hass, cfg, plan, lng, t: tt, plural: pp, now: NOW, kctx, size: { contentW: 1200 }, screen: 'ha', ...extra };
}
const cardCtx = (raw, hass = hassOf(), extra) => {
  const cfg = api.GrafitCameras.normalize(raw), plan = api.buildPlan(hass, NOEXTRAS, api.planCfgOf(cfg), NOW);
  return ctxOf(hass, plan, cfg, extra);
};
const render = ctx => api.camHtml(ctx, api.camGroups(ctx, api.camList(ctx)));
const tiles = html => (html.match(/data-a="cam-open"/g) || []).length;

test('card markup: house wide groups by room, one tile per camera, no key actions', () => {
  const hass = hassOf(), ctx = cardCtx({ cameras: true }, hass), html = render(ctx);
  const ids = [...html.matchAll(/data-p="([^"]+)"/g)].map(m => m[1]);
  assert.deepEqual([...ids].sort(), Object.keys(hass.states).filter(isCam).sort());
  assert.ok(!html.includes('data-hold') && !html.includes('sheet-more'));
  const wantTitles = ctx.plan.roomOrder.filter(r => camsOfRoom(ctx.plan, r).length).map(r => ctx.plan.rooms[r].name);
  assert.deepEqual(js([...html.matchAll(/<h3 class="cam-gh">([^<]*)<\/h3>/g)].map(m => m[1])), js(wantTitles));
  for (const [, id, src] of html.matchAll(/data-p="([^"]+)"[\s\S]*?<img src="([^"]+)"/g)) assert.equal(src, hass.states[id].attributes.entity_picture.replace(/&/g, '&amp;').replace(/"/g, '&quot;'), id);
  assert.equal((html.match(/<img /g) || []).length, 12);
});

test('card markup: area, hide, off, e-ink, offline, aria', () => {
  const hass = hassOf();
  const area = render(cardCtx({ cameras: true, area: 'garden' }, hass));
  assert.equal(tiles(area), 6); assert.ok(!area.includes('<h3'));
  const hidden = render(cardCtx({ cameras: true, hide: ['camera.cam_2'] }, hass));
  assert.equal(tiles(hidden), 11); assert.ok(!hidden.includes('camera.cam_2'));
  const off = render(cardCtx({ cameras: false }, hass));
  assert.equal(tiles(off), 0); assert.ok(off.includes(t('cameras.none', undefined, 'en')));
  assert.equal(tiles(render(cardCtx({ cameras: false, include: ['camera.doorbell'] }, hass))), 1);
  const ink = render(cardCtx({ cameras: true }, hass, { screen: 'eink' }));
  assert.ok(!ink.includes('<img') && !ink.includes('cam-pic'));
  const down = js(hass);
  down.states = { ...hass.states, 'camera.cam_2': { ...hass.states['camera.cam_2'], state: 'unavailable' } };
  const one = render(cardCtx({ cameras: true, area: 'garden' }, down));
  const tile = one.split('<li>').find(x => x.includes('data-p="camera.cam_2"'));
  assert.ok(!tile.includes('<img') && tile.includes('<svg') && tile.includes('Offline'));
  const aria = [...area.matchAll(/data-p="([^"]+)" aria-label="([^"]+)"/g)];
  for (const [, id, label] of aria) {
    const name = label.split(',')[0];
    assert.ok(area.includes(`<span class="cam-n">${name}</span>`), id);
    assert.ok(label.endsWith('. Open live view'));
  }
});

test('strings: both languages complete, no dashes, real umlauts', () => {
  assert.deepEqual(js(api.missingKeys('de')), []);
  assert.deepEqual(js(api.missingKeys('en')), []);
  for (const lng of ['de', 'en']) for (const [k, v] of Object.entries(api.STRINGS[lng]).filter(([k]) => k.startsWith('cameras.'))) {
    assert.ok(!/[—–]| - /.test(v), `${lng} ${k}`);
    if (lng === 'de') assert.ok(!/\b\w*(ae|oe|ue)\w*\b/i.test(v.replace(/\{[^}]*\}/g, '')), k);
  }
  assert.ok(api.STRINGS.de['cameras.open_aria'].includes('Livebild öffnen'));
});

test('demo scripts household: every camera and image has a drawn scene, no text, no network', () => {
  const hass = hassOf(), ids = Object.keys(hass.states).filter(isCam);
  assert.equal(ids.length, 12);
  for (const id of ids) {
    const pic = hass.states[id].attributes.entity_picture;
    assert.match(pic, /^data:image\/svg\+xml/, id);
    const svg = decodeURIComponent(pic.split(',')[1]);
    assert.ok(!/<text|http(?!:\/\/www\.w3\.org\/2000\/svg)|<image/.test(svg), id);
  }
});
