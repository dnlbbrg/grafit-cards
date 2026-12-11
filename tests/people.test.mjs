// People: one list for the people sheet, the house glance row and the masthead clause.
// Run: node --test tests/people.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadSrc, stubContext } from './lib/load.mjs';

const S = loadSrc(['00-util', '02-config', '03-i18n', '06-glyphs', '07-demo-config', '08-demo', '08-demo-world', '08-house-family', '08-house-sensors', '11-registry', '12-classify',
  '13-household', '17-reorder', '40-key', '15-attention', '15b-battery', '15c-people', '16-sentence'],
['HouseWorld', 'buildPlan', 'peopleList', 'peopleListHtml', 'peopleSheet', 'peopleInitials', 'peoplePlace', 'mastPeopleSplit', 'mastheadFacts', 'sentence', 'PEOPLE_PIC', 't', 'plural'],
stubContext());
const NOW = new Date('2026-11-24T10:00:00Z');
const js = v => JSON.parse(JSON.stringify(v));
const nb = s => s.replace(/[  ]/g, ' ');

// a small world: [id, state, attributes, registry name]
function mk(states) {
  const hass = { states: {}, entities: {}, devices: {}, areas: {}, config: {} };
  for (const [id, state, attributes = {}, name = null] of states) {
    hass.states[id] = { entity_id: id, state, attributes, last_changed: '2026-11-24T08:00:00Z' };
    hass.entities[id] = { entity_id: id, device_id: null, area_id: null, labels: [], hidden: false, entity_category: null, name, icon: null, platform: 'test' };
  }
  return hass;
}
const plan = (...ids) => ({ home: { persons: ids }, entities: {} });
const per = (id, state, name, extra = {}) => [`person.${id}`, state, { friendly_name: name, ...extra }];
const ctxOf = (hass, p, lng = 'de') => ({ hass, plan: p, lng, t: (k, v) => S.t(k, v, lng), plural: (k, n, v) => S.plural(k, n, v, lng) });

test('order: home first by name, then away by name, equal names by id, the language sorts umlauts', () => {
  const hass = mk([per('b', 'not_home', 'Bea'), per('a', 'home', 'Zoe'), per('c', 'Arbeit', 'Anna'), per('d', 'home', 'Zoe')]);
  assert.deepEqual(js(S.peopleList(plan('person.b', 'person.a', 'person.c', 'person.d'), hass, 'de')).map(p => p.id), ['person.a', 'person.d', 'person.c', 'person.b']);
  const umlaut = mk([per('x', 'home', 'Béla'), per('y', 'home', 'Ärzte'), per('z', 'home', 'Berta')]);
  assert.deepEqual(js(S.peopleList(plan('person.x', 'person.y', 'person.z'), umlaut, 'de')).map(p => p.name), ['Ärzte', 'Béla', 'Berta']);
  assert.deepEqual(js(S.peopleList(plan('person.a', 'person.a'), hass, 'de')).length, 1, 'a person is listed once');
});

test('unknown, unavailable and stateless persons are left out', () => {
  const hass = mk([per('a', 'home', 'A'), per('b', 'unknown', 'B'), per('c', 'unavailable', 'C')]);
  assert.deepEqual(js(S.peopleList(plan('person.a', 'person.b', 'person.c', 'person.ghost'), hass, 'de')).map(p => p.id), ['person.a']);
  assert.deepEqual(js(S.peopleList(null, hass, 'de')), []);
  assert.deepEqual(js(S.peopleList(plan('person.a'), null, 'de')), []);
});

test('places: Home, Away, the zone name, the raw zone state', () => {
  const hass = mk([['zone.work', '0', { friendly_name: 'Büro' }], ['zone.home', '0', { friendly_name: 'Daheim' }]]);
  const p = (state, lng) => S.peoplePlace(hass, state, lng);
  assert.equal(p('home', 'de'), 'Zu Hause');
  assert.equal(p('home', 'en'), 'Home');
  assert.equal(p('not_home', 'de'), 'Unterwegs');
  assert.equal(p('not_home', 'en'), 'Away');
  assert.equal(p('work', 'de'), 'Büro');
  assert.equal(p('Fitnessstudio', 'de'), 'Fitnessstudio');
  assert.equal(p('school', 'en'), 'school');
});

test('names: the configured name, then friendly name, registry name, object id words', () => {
  const hass = mk([['person.p1', 'home', { friendly_name: 'Friendly' }, 'Registry'], ['person.p2', 'home', {}, 'Registry'], ['person.anna_lena', 'home', {}], ['person.p4', 'home', { friendly_name: '  ' }, ' ']]);
  const pl = { home: { persons: ['person.p1', 'person.p2', 'person.anna_lena', 'person.p4'] }, entities: { 'person.p1': { cfg: { name: 'Configured' } } } };
  const by = Object.fromEntries(js(S.peopleList(pl, hass, 'de')).map(p => [p.id, p.name]));
  assert.deepEqual(by, { 'person.p1': 'Configured', 'person.p2': 'Registry', 'person.anna_lena': 'anna lena', 'person.p4': 'p4' });
});

test('avatar: only a local path or an http(s) URL is used, everything else falls back to initials', () => {
  const pics = { a: '/api/image/serve/abc/512x512', b: 'https://x.test/a.png', c: '//evil.test/a.png', d: 'javascript:alert(1)', e: 'data:image/png;base64,AAA', f: 42, g: '', h: 'HTTP://X.TEST/a.png' };
  const hass = mk(Object.entries(pics).map(([k, v]) => per(k, 'home', k, { entity_picture: v })));
  const by = Object.fromEntries(js(S.peopleList(plan(...Object.keys(pics).map(k => `person.${k}`)), hass, 'de')).map(p => [p.name, p.pic]));
  assert.deepEqual(by, { a: pics.a, b: pics.b, c: '', d: '', e: '', f: '', g: '', h: pics.h });
});

test('initials: first and last word, letters and digits only, never half a surrogate pair', () => {
  const i = S.peopleInitials;
  assert.equal(i('Tom'), 'T');
  assert.equal(i('Anna Lena Schmidt'), 'AS');
  assert.equal(i('Tom (Handy)'), 'TH');
  assert.equal(i('émile'), 'É');
  assert.equal(i('🙂'), '?');
  assert.equal(i(''), '?');
  assert.equal(i('  '), '?');
  assert.equal(i('𝒜nna'), '𝒜');
  assert.equal(i('- Tom'), 'T');
});

test('the family household lists Lena, Mika at home and Tom at work with the zone name (demo names are German in every card language)', () => {
  const hass = new S.HouseWorld('family', { now: NOW }).hass, p = S.buildPlan(hass, { labels: null, energy: null, display: null, degraded: [] }, {}, NOW);
  assert.deepEqual(js(S.peopleList(p, hass, 'de')).map(x => [x.name, x.place]), [['Lena', 'Zu Hause'], ['Mika', 'Zu Hause'], ['Tom', 'Arbeit']]);
  assert.deepEqual(js(S.peopleList(p, hass, 'en')).map(x => [x.name, x.place]), [['Lena', 'Home'], ['Mika', 'Home'], ['Tom', 'Arbeit']]);
});

test('agreement: the masthead, the list and the sheet count the same persons', () => {
  const hass = mk([per('a', 'home', 'A'), per('b', 'work', 'B'), per('c', 'unavailable', 'C')]), p = plan('person.a', 'person.b', 'person.c');
  const f = S.mastheadFacts(p, hass, NOW, 'day');
  assert.deepEqual(js(f).map(x => [x.key, x.vars?.name]), [['person_away', 'B']]);
  const list = S.peopleList(p, hass, 'de');
  assert.equal(list.length, 2);
  assert.equal(list.filter(x => x.home).length, 1);
  assert.equal(S.peopleSheet(ctxOf(hass, p)).cap, '1 von 2 zu Hause');
});

test('list html: every value is escaped once, the row is a button that opens more-info', () => {
  const evil = `<b>"x"&'`, esc1 = '&lt;b&gt;&quot;x&quot;&amp;&#39;';
  const hass = mk([['person.x', 'home', { friendly_name: evil, entity_picture: '/p?a="1"&b=<2>' }], ['person.y', evil, { friendly_name: 'Y', entity_picture: 'javascript:alert(1)' }]]);
  const html = S.peopleListHtml(ctxOf(hass, plan('person.x', 'person.y')), S.peopleList(plan('person.x', 'person.y'), hass, 'de'));
  assert.ok(!html.includes('<b>') && !html.includes('&amp;lt;') && !html.includes('&amp;amp;') && !html.includes('&amp;quot;'));
  assert.ok(html.includes(`<span class="pp-n">${esc1}</span>`));
  assert.ok(html.includes(`<span class="pp-s">${esc1}</span>`));
  assert.ok(html.includes(`aria-label="${esc1}, Zu Hause"`));
  assert.ok(html.includes(`aria-label="Y, ${esc1}"`));
  assert.equal((html.match(/<button type="button" class="pp-row" data-a="sheet-more" data-p="person\.[xy]"/g) || []).length, 2);
  assert.equal((html.match(/<img /g) || []).length, 1, 'only the safe picture renders an image');
  assert.ok(html.includes('<img src="/p?a=&quot;1&quot;&amp;b=&lt;2&gt;" alt="" '));
  assert.ok(html.indexOf('pp-in') < html.indexOf('<img'), 'the initials sit under the picture');
  assert.ok(!/ on\w+=/.test(html));
  assert.equal(S.peopleListHtml(ctxOf(hass, plan()), []), '<p class="pp-empty">Für keine Person ist ein Ort bekannt.</p>');
  assert.equal(S.peopleListHtml(ctxOf(hass, plan(), 'en'), []), '<p class="pp-empty">No person has a known location.</p>');
});

test('sheet model: id, title, cap, glyph; an empty list has no cap', () => {
  const hass = mk([per('a', 'home', 'A'), per('b', 'not_home', 'B'), per('c', 'work', 'C')]), p = plan('person.a', 'person.b', 'person.c');
  const m = js(S.peopleSheet(ctxOf(hass, p)));
  assert.deepEqual([m.id, m.title, m.cap, m.warn], ['people', 'Personen', '2 von 3 zu Hause'.replace('2', '1'), false]);
  assert.ok(m.glyph.length > 0);
  assert.equal(S.peopleSheet(ctxOf(hass, p, 'en')).title, 'People');
  const none = S.peopleSheet(ctxOf(mk([per('a', 'unknown', 'A')]), plan('person.a')));
  assert.deepEqual([none.cap, none.title, none.html.includes('pp-empty')], ['', 'Personen', true]);
});

test('masthead split: the text is the masthead sentence for every fact list, the people clause stands apart', () => {
  const away = n => ({ key: 'person_away', rank: 10, vars: { name: n } });
  const waste = kind => ({ key: 'waste_tomorrow', rank: 20, vars: { kind } });
  const lists = [[], [{ key: 'all_home', rank: 5 }], [away('Tom')], [{ key: 'persons_away', rank: 10, n: 3 }], [waste('paper')], [waste('paper'), away('Tom')],
    [{ key: 'persons_away', rank: 10, n: 2 }, waste('paper'), waste('bio'), waste('residual')], [waste('paper'), waste('bio'), waste('residual'), waste('glass')]];
  for (const lng of ['de', 'en']) for (const f of lists) assert.equal(S.mastPeopleSplit(lng, f).text, S.sentence(lng, 'masthead', f), `${lng} ${JSON.stringify(f)}`);
  const s = S.mastPeopleSplit('de', [waste('paper'), away('Tom')]);
  assert.equal(s.people, 'Tom ist unterwegs.');
  assert.equal(nb(s.rest), 'Papiertonne raus.');
  assert.equal(S.mastPeopleSplit('de', [waste('paper')]).people, '');
  assert.equal(S.mastPeopleSplit('de', undefined).text, '');
});
