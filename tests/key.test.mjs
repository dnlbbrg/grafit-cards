// Key model and key cap (contracts 10.1, spec 5): names, states, accessible model, confirm, forms, actions, CSS rules.
// Run: node --test tests/key.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadSrc, stubContext } from './lib/load.mjs';

const HOUSES = ['empty', 'estate', 'family', 'flat', 'messy', 'noareas', 'sensors', 'studio', 'us', 'v1'];
const moreInfoCalls = [];
class FakeBase {}
FakeBase.prototype.actions = {};
const ctx = stubContext({ GrafitElement: FakeBase, moreInfo: (el, id) => moreInfoCalls.push(id), railHtml: m => `<div role="slider" data-rail="${m.id}"></div>`, wordRowHtml: m => `<div data-words="${m.label}"></div>` });
const K = loadSrc(['00-util', '02-config', '03-i18n', '06-glyphs', '07-demo-config', '08-demo', '08-demo-world', ...HOUSES.map(h => `08-house-${h}`), '11-registry', '12-classify', '13-household', '17-reorder', '40-key', '43-kind-light'],
  ['KEY_KINDS', 'commonAffix', 'keyStateHtml', 'keyFigure', 'entityName', 'entityState', 'actionOf', 'keyModel', 'keyHtml', 'runAction', 'HouseWorld', 'buildPlan', 'planCfgOf', 'STRINGS', 'missingKeys', 't'], ctx);
const { KEY_KINDS, commonAffix, keyStateHtml, keyFigure, entityName, entityState, actionOf, keyModel, keyHtml, runAction, HouseWorld, buildPlan, planCfgOf, STRINGS } = K;
const js = v => JSON.parse(JSON.stringify(v));

const st = (id, state, attributes = {}) => ({ entity_id: id, state, attributes });
const hassOf = (states, extra = {}) => ({ states: Object.fromEntries(states.map(s => [s.entity_id, s])), entities: {}, ...extra });
const mkCtx = (lng, hass, extra = {}) => ({ hass, plan: null, lng, t: (k, v) => K.t(k, v, lng), plural: () => '', fmt: null, now: new Date(),
  size: { w: 'm' }, waiting: () => false, confirming: () => null, failed: () => false, anyoneHome: true, ...extra });

test('keyStrip: the area name goes wherever it stands as a whole word, never down to nothing', () => {
  const h = hassOf([st('cover.a', 'open', { friendly_name: 'Rollladen Wohnzimmer rechts' }), st('light.b', 'on', { friendly_name: 'Wohnzimmer' }),
    st('light.c', 'on', { friendly_name: 'Lampe (Wohnzimmer)' }), st('light.d', 'on', { friendly_name: 'Wohnzimmerlampe' }), st('light.e', 'on', { friendly_name: 'Wohnzimmer Decke' })]);
  assert.equal(entityName(h, 'cover.a', null, 'Wohnzimmer'), 'Rollladen rechts');
  assert.equal(entityName(h, 'light.b', null, 'Wohnzimmer'), 'Wohnzimmer');
  assert.equal(entityName(h, 'light.c', null, 'Wohnzimmer'), 'Lampe');
  assert.equal(entityName(h, 'light.d', null, 'Wohnzimmer'), 'Wohnzimmerlampe');
  assert.equal(entityName(h, 'light.e', null, 'wohnzimmer'), 'Decke');
});

test('keyDedupe: a typo of the house in the repeated word is no new word, a short or different word stays', () => {
  const h = hassOf([st('switch.a', 'on', { friendly_name: 'Spülmaschine Steckdose Spülamschine' }), st('light.b', 'on', { friendly_name: 'Lampe links rechts' }),
    st('light.c', 'on', { friendly_name: 'Deckenlampe Sofalampe' })]);
  assert.equal(entityName(h, 'switch.a', null, null), 'Spülmaschine Steckdose');
  assert.equal(entityName(h, 'light.b', null, null), 'Lampe links rechts');
  assert.equal(entityName(h, 'light.c', null, null), 'Deckenlampe Sofalampe');
});

test('keyDedupe: a trailing word that repeats one of the device name goes, a single word stays', () => {
  const h = hassOf([st('light.a', 'on', { friendly_name: 'Leselampe (rechts) Leselampe' }), st('switch.b', 'on', { friendly_name: 'Spülmaschine Steckdose Spülmaschine' }),
    st('light.c', 'on', { friendly_name: 'Licht Licht' }), st('light.d', 'on', { friendly_name: 'Lampe Ein Aus' })]);
  assert.equal(entityName(h, 'light.a', null, null), 'Leselampe (rechts)');
  assert.equal(entityName(h, 'switch.b', null, null), 'Spülmaschine Steckdose');
  assert.equal(entityName(h, 'light.c', null, null), 'Licht');
  assert.equal(entityName(h, 'light.d', null, null), 'Lampe Ein Aus');
  h.formatEntityName = (s, cfg) => cfg || 'Leselampe (rechts) Leselampe';   // like HA: the configured name wins
  assert.equal(entityName(h, 'light.a', null, null), 'Leselampe (rechts)');
  assert.equal(entityName(h, 'light.a', 'Leselampe Leselampe', null), 'Leselampe Leselampe', 'a configured name is never cleaned');
  assert.equal(entityName(h, 'light.a', 'Wohnzimmer Lampe', 'Wohnzimmer'), 'Wohnzimmer Lampe');
});

test('entityName: formatter, config name, friendly name without the area, object id', () => {
  const h = hassOf([st('light.kitchen_ceiling', 'on', { friendly_name: 'Kitchen Ceiling' }), st('light.kitchenette', 'on', { friendly_name: 'Kitchenette' }), st('light.x_y', 'on')]);
  assert.equal(entityName(h, 'light.kitchen_ceiling', null, 'Kitchen'), 'Ceiling');
  assert.equal(entityName(h, 'light.kitchen_ceiling', null, null), 'Kitchen Ceiling');
  assert.equal(entityName(h, 'light.kitchenette', null, 'Kitchen'), 'Kitchenette');
  assert.equal(entityName(h, 'light.kitchen_ceiling', 'Lamp', 'Kitchen'), 'Lamp');
  assert.equal(entityName(h, 'light.x_y', null, null), 'x_y');
  h.formatEntityName = (s, cfg) => `HA:${s.entity_id}:${cfg}`;
  assert.equal(entityName(h, 'light.x_y', 'Lamp', null), 'HA:light.x_y:Lamp');
  h.formatEntityName = () => { throw new Error('boom'); };
  assert.equal(entityName(h, 'light.kitchen_ceiling', null, 'Kitchen'), 'Ceiling');
  h.formatEntityName = () => '';
  assert.equal(entityName(h, 'light.kitchen_ceiling', 'Lamp', 'Kitchen'), 'Lamp');
});

test('entityState: offline and unknown words win, formatter, own words and figures', () => {
  const h = hassOf([st('light.a', 'unavailable'), st('light.b', 'unknown'), st('light.c', 'on'), st('sensor.p', '21.5', { unit_of_measurement: '°C' }), st('sensor.w', '5', { unit_of_measurement: 'W' }), st('sensor.s', 'sunny')]);
  const c = mkCtx('de', h);
  assert.equal(entityState(h, 'light.a', c), 'Offline');
  assert.equal(entityState(h, 'light.b', c), 'Unbekannt');
  assert.equal(entityState(h, 'light.zz', c), 'Offline');
  assert.equal(entityState(h, 'light.c', c), 'An');
  assert.equal(entityState(h, 'sensor.p', c), '21,5\u202F°C');
  assert.equal(entityState(h, 'sensor.w', c), '5\u00A0W');
  assert.equal(entityState(h, 'sensor.s', c), 'sunny');
  assert.equal(entityState(h, 'light.c', mkCtx('en', h)), 'On');
  h.formatEntityState = s => `HA ${s.state}`;
  assert.equal(entityState(h, 'light.c', c), 'HA on');
  assert.equal(entityState(h, 'light.a', c), 'Offline');
});

test('actionOf maps the HA action shapes', () => {
  assert.equal(actionOf(null, 'light.a'), null);
  assert.equal(actionOf({ action: 'bogus' }, 'light.a'), null);
  assert.deepEqual(js(actionOf({ action: 'none' }, 'x.a')), { type: 'none' });
  assert.deepEqual(js(actionOf({ action: 'more-info' }, 'x.a')), { type: 'more-info' });
  assert.deepEqual(js(actionOf({ action: 'toggle' }, 'light.a')), { type: 'service', domain: 'homeassistant', service: 'toggle', data: { entity_id: 'light.a' } });
  assert.deepEqual(js(actionOf({ action: 'navigate', navigation_path: '/x' }, 'a.b')), { type: 'navigate', path: '/x' });
  assert.equal(actionOf({ action: 'navigate' }, 'a.b'), null);
  assert.deepEqual(js(actionOf({ action: 'perform-action', perform_action: 'scene.turn_on', data: { transition: 2 } }, 'scene.a')),
    { type: 'service', domain: 'scene', service: 'turn_on', data: { transition: 2, entity_id: 'scene.a' } });
  assert.deepEqual(js(actionOf({ action: 'call-service', service: 'light.turn_on', target: { entity_id: 'light.z' } }, 'light.a')),
    { type: 'service', domain: 'light', service: 'turn_on', data: { entity_id: 'light.z' } });
  assert.equal(actionOf({ action: 'perform-action', perform_action: 'broken' }, 'a.b'), null);
});

test('keyModel: a light is a toggle with LED, aria state and sheet on hold', () => {
  const h = hassOf([st('light.desk', 'on', { friendly_name: 'Desk', brightness: 150 })]);
  const m = js(keyModel(mkCtx('de', h), 'light.desk'));
  assert.equal(m.kind, 'light');
  assert.equal(m.name, 'Desk');
  assert.equal(m.state, 'An');
  assert.deepEqual([m.on, m.toggle, m.led, m.offline, m.form], [true, true, true, false, 'key']);
  assert.deepEqual(m.tap, { type: 'service', domain: 'light', service: 'toggle', data: { entity_id: 'light.desk' } });
  assert.deepEqual(m.hold, { type: 'sheet' });
  assert.equal(m.confirm, null);
  const off = js(keyModel(mkCtx('de', hassOf([st('light.desk', 'off')])), 'light.desk'));
  assert.deepEqual([off.on, off.led, off.state], [false, false, 'Aus']);
});

test('keyModel: unavailable keeps its place, no tap, hold opens the compact sheet, even when a kind says otherwise', () => {
  const h = hassOf([st('lock.front', 'unavailable', { friendly_name: 'Front' })]);
  KEY_KINDS.lock = { model: () => ({ on: true, led: true, confirm: 'kind.lock.unlock', tap: { type: 'sheet' }, state: 'Zu' }) };
  try {
    const m = js(keyModel(mkCtx('de', h), 'lock.front'));
    assert.deepEqual([m.offline, m.state, m.on, m.led, m.confirm], [true, 'Offline', false, false, null]);
    assert.deepEqual(m.tap, { type: 'none' });
    assert.deepEqual(m.hold, { type: 'sheet' });
    const u = js(keyModel(mkCtx('de', hassOf([st('light.q', 'unknown')])), 'light.q'));
    assert.deepEqual([u.unknown, u.state], [true, 'Unbekannt']);
  } finally { delete KEY_KINDS.lock; }
  assert.deepEqual(js(keyModel(mkCtx('en', hassOf([])), 'light.gone')).tap, { type: 'none' });
});

test('keyModel: confirm arms on the t-key, wait and error show', () => {
  const h = hassOf([st('lock.front', 'locked', { friendly_name: 'Front' })]);
  const plain = js(keyModel(mkCtx('de', h), 'lock.front'));
  assert.equal(plain.confirm, 'kind.lock.unlock');
  assert.equal(plain.armed, false);
  STRINGS.de['kind.lock.unlock'] = 'Aufschließen';
  const armed = js(keyModel(mkCtx('de', h, { confirming: id => (id === 'lock.front' ? 'kind.lock.unlock' : null) }), 'lock.front'));
  assert.equal(armed.armed, true);
  assert.equal(armed.state, 'Nochmal tippen: Aufschließen');
  assert.match(keyHtml(armed), /<span class="kn">Front<\/span> <span class="ks"><span[^>]*>Nochmal tippen: Aufschließen</);
  assert.match(keyHtml(armed), /class="key k-lock[^"]* armed/);
  const other = js(keyModel(mkCtx('de', h, { confirming: () => 'kind.other' }), 'lock.front'));
  assert.equal(other.armed, false);
  const o = js(keyModel(mkCtx('de', h, { waiting: () => true, failed: () => true }), 'lock.front'));
  assert.deepEqual([o.wait, o.error, o.state], [true, true, 'Fehler']);
  delete STRINGS.de['kind.lock.unlock'];
});

test('keyModel: configured tap replaces the default and its confirm; icon from config or registry', () => {
  const h = hassOf([st('lock.front', 'locked')]);
  h.entities['lock.front'] = { icon: 'mdi:door' };
  const m = js(keyModel(mkCtx('en', h), 'lock.front', { tap: { action: 'more-info' } }));
  assert.deepEqual([m.tap, m.confirm, m.icon], [{ type: 'more-info' }, null, 'mdi:door']);
  assert.equal(js(keyModel(mkCtx('en', h), 'lock.front', { icon: 'mdi:key', name: 'Door' })).icon, 'mdi:key');
  assert.equal(js(keyModel(mkCtx('en', h), 'lock.front', { icon: 'mdi:key', name: 'Door' })).name, 'Door');
  assert.deepEqual(js(keyModel(mkCtx('en', h), 'lock.front', { hold: { action: 'none' } }).hold), { type: 'none' });
});

test('keyModel: reading keys have no LED; form follows width class and rows; inline needs a kind control', () => {
  const h = hassOf([st('sensor.t', '21.5', { device_class: 'temperature', unit_of_measurement: '°C' }), st('light.a', 'on')]);
  const r = js(keyModel(mkCtx('en', h), 'sensor.t'));
  assert.deepEqual([r.led, r.toggle, r.state], [null, false, '21.5\u202F°C']);
  assert.match(keyHtml(r), /^<button/);
  assert.doesNotMatch(keyHtml(r), /class="led/);
  assert.doesNotMatch(keyHtml(r), /aria-pressed/);
  assert.equal(keyModel(mkCtx('en', h, { size: { w: 'xs' } }), 'light.a').form, 'compact');
  assert.equal(keyModel(mkCtx('en', h), 'light.a', { rows: 1 }).form, 'compact');
  assert.equal(keyModel(mkCtx('en', h), 'light.a', { rows: 3 }).form, 'key');
  const rail = { id: 'light.a', attr: 'brightness', min: 0, max: 100, step: 1, value: 50, text: '50 %', label: 'Brightness', call: { domain: 'light', service: 'turn_on', field: 'brightness_pct' } };
  KEY_KINDS.light = { inline: () => rail };
  try {
    const m = keyModel(mkCtx('en', h), 'light.a', { rows: 3 });
    assert.equal(m.form, 'inline');
    const html = keyHtml(m);
    assert.match(html, /^<div class="keyin" data-rid="[^"]+" data-k="[^"]+"><button class="key k-light on f-inline"/);
    assert.equal((html.match(/data-rid=/g) || []).length, 1, 'only the wrapper of an inline key is the movable element');
    assert.match(html, /<div class="kin"><div role="slider" data-rail="light.a"><\/div><\/div><\/div>$/);
    assert.equal(keyModel(mkCtx('en', h, { size: { w: 'xs' } }), 'light.a', { rows: 3 }).form, 'compact');
    KEY_KINDS.light = { inline: () => ({ label: 'Mode', options: [], action: 'word' }) };
    assert.match(keyHtml(keyModel(mkCtx('en', h), 'light.a', { rows: 3 })), /data-words="Mode"/);
    KEY_KINDS.light = { inline: () => null };
    assert.equal(keyModel(mkCtx('en', h), 'light.a', { rows: 3 }).form, 'key');
  } finally { delete KEY_KINDS.light; }
});

test('keyHtml: one button, name and state in the label, pressed state, escaped text, icon and glyph', () => {
  const h = hassOf([st('light.a', 'on', { friendly_name: 'Tom & "Jerry"' })]);
  h.entities['light.a'] = { icon: 'mdi:lamp' };
  const html = keyHtml(keyModel(mkCtx('en', h), 'light.a'));
  assert.match(html, /^<button class="key k-light on f-key" data-a="key" data-p="light.a" data-hold="light.a" data-k="key-light.a" data-rid="light.a" aria-pressed="true" title="Tom &amp; &quot;Jerry&quot;">/);
  assert.match(html, /<ha-icon icon="mdi:lamp" aria-hidden="true"><\/ha-icon>/);
  assert.match(html, /<i class="led on" aria-hidden="true"><\/i><\/button>$/);
  h.entities['light.a'] = {};
  const g = keyHtml(keyModel(mkCtx('en', h), 'light.a'));
  assert.match(g, /<span class="kg"><svg aria-hidden="true" focusable="false" viewBox/);
  assert.doesNotMatch(g, /ha-icon/);
  const wait = keyHtml(keyModel(mkCtx('en', h, { waiting: () => true }), 'light.a'));
  assert.match(wait, /class="key k-light on wait f-key"[^>]*aria-busy="true"/);
  const off = keyHtml(keyModel(mkCtx('de', hassOf([st('light.a', 'unavailable')])), 'light.a'));
  assert.match(off, /class="key k-light off-line f-key"[^>]*title="a">/);
  // arrange mode: a card that arranges its keys adds the role word, the help reference and the faded look
  const arr = keyHtml({ ...keyModel(mkCtx('en', h), 'light.a'), arr: 'movable', faded: true });
  assert.match(arr, /data-rid="light.a" aria-describedby="arr-help" aria-roledescription="movable" style="opacity:.55" /);
});

test('runAction: service through the element, sheet of the kind, more-info fallback, navigate', async () => {
  const calls = [];
  const h = hassOf([st('light.a', 'on'), st('sensor.x', '1')]);
  const el = { ctx: { kctx: mkCtx('en', h) }, call: (d, s, data) => { calls.push(['call', d, s, data.entity_id]); return Promise.resolve(); },
    open: m => calls.push(['open', m.id]), actions: { nav: p => calls.push(['nav', p]) } };
  await runAction(el, { type: 'service', domain: 'light', service: 'toggle', data: { entity_id: 'light.a' } }, 'light.a');
  await runAction(el, { type: 'navigate', path: '/p' }, 'light.a');
  await runAction(el, { type: 'none' }, 'light.a');
  await runAction(el, null, 'light.a');
  assert.deepEqual(calls, [['call', 'light', 'toggle', 'light.a'], ['nav', '/p']]);
  KEY_KINDS.light = { sheet: (kc, id) => ({ id }) };
  try { await runAction(el, { type: 'sheet' }, 'light.a'); } finally { delete KEY_KINDS.light; }
  assert.deepEqual(calls.pop(), ['open', 'light.a']);
  moreInfoCalls.length = 0;
  await runAction(el, { type: 'sheet' }, 'sensor.x');
  await runAction(el, { type: 'more-info' }, 'light.a');
  assert.deepEqual(moreInfoCalls, ['sensor.x', 'light.a']);
});

test('every entity of every demo house gets a key with a name, a state and a 48 px capable button', () => {
  for (const id of HOUSES) {
    const w = new HouseWorld(id), hass = w.hass;
    const plan = buildPlan(hass, { labels: null, energy: null, display: null, degraded: [] }, planCfgOf({}), new Date('2026-11-24T10:00:00Z'));
    const c = mkCtx(hass.language === 'de' ? 'de' : 'en', hass, { plan });
    let n = 0;
    for (const eid of Object.keys(plan.entities)) {
      const m = keyModel(c, eid), html = keyHtml(m);
      assert.ok(m.name && m.state, `${id} ${eid}: name and state`);
      assert.doesNotMatch(html, /aria-label/, `${id} ${eid}: the visible text names the button (WCAG 2.5.3)`);
      assert.match(html, /<span class="kn">[^<]+<\/span> <span class="ks">/, `${id} ${eid}: name, space, state`);
      assert.equal(m.toggle, /aria-pressed/.test(html), `${id} ${eid}: aria-pressed only on toggles`);
      n++;
    }
    assert.ok(n > 0 || id === 'empty', `${id}: some keys`);
  }
});

test('strings: state and key namespaces are complete in both languages', () => {
  assert.deepEqual(js(K.missingKeys('de')).filter(k => /^(state|key)\./.test(k)), []);
  for (const k of ['on', 'off', 'open', 'closed', 'moving', 'offline', 'unknown', 'error', 'pressed', 'running']) {
    assert.ok(STRINGS.de[`state.${k}`] && STRINGS.en[`state.${k}`], k);
  }
  assert.equal(STRINGS.de['state.moving'], 'Fährt');
  assert.deepEqual(js(STRINGS.de['key.offline_n']), { one: '{n} Gerät offline', other: '{n} Geräte offline' });
});

test('keys.css: 48 px targets, no callout or selection, focus outline, forced colors', () => {
  const css = readFileSync(new URL('../card/keys.css', import.meta.url), 'utf8');
  assert.match(css, /min-block-size:max\(48px,/);
  assert.match(css, /-webkit-touch-callout:none/);
  assert.match(css, /user-select:none/);
  assert.match(css, /touch-action:manipulation/);
  assert.match(css, /:focus-visible\{outline:2px solid/);
  const fc = css.slice(css.indexOf('@media (forced-colors:active)'));
  for (const w of ['ButtonText', 'Highlight', 'CanvasText']) assert.ok(fc.includes(w), w);
  assert.match(fc, /border:2px solid ButtonText/);
  assert.doesNotMatch(css, /:root\{/);
  assert.doesNotMatch(css, /[—–]/);
});

test('keys.css: 48 px wide, whole name and state, stacked when narrow, LED ring and off-line text with contrast', () => {
  const css = readFileSync(new URL('../card/keys.css', import.meta.url), 'utf8');
  const rule = sel => { const i = css.indexOf(`${sel}{`); assert.ok(i >= 0, sel); return css.slice(i, css.indexOf('}', i)); };
  assert.match(rule('.key[data-a=key]'), /min-inline-size:min\(48px,100%\)/);
  assert.match(rule('.key[data-a=key]'), /container-type:inline-size/);
  for (const part of ['.kn', '.ks']) {
    const r = rule(`.key[data-a=key] ${part}`);
    assert.doesNotMatch(r, /text-overflow|white-space:nowrap/, `${part} is never cut`);
    assert.match(r, /overflow-wrap:normal/, `${part}: words never break inside`);
    assert.doesNotMatch(r, /overflow-wrap:anywhere/);
  }
  assert.match(rule('.key[data-a=key] .kn'), /hyphens:manual/, 'whole words first');
  assert.match(rule('.key[data-a=key] .kn[data-hy]'), /hyphens:auto/, 'a word that does not fit hyphenates');
  assert.match(rule('.key[data-a=key] .kn'), /line-clamp:3/, 'a name stops at three lines with an ellipsis, the title keeps the full name');
  // a sliver under 40 px of content draws no text (the title holds the name) instead of breaking words, and the Jetzt page rule is overridden
  assert.match(css, /@container \(max-width:40px\)\{[^@]*\.kn,\.key\[data-a=key\] \.ks\{display:none\}/);
  assert.match(css, /\.home \.homekeys \.key\[data-a=key\] \.kn\{overflow-wrap:normal\}/);
  // one threshold: a key under 200 px (178 px of content) stacks, the children query the key and place themselves by lines
  assert.match(css, /@container \(max-width:137\.98px\)\{[^@]*\.key\[data-a=key\] \.kn\{grid-area:4\/1\/5\/-1;margin:8px 0 0\}[^@]*\.ks\{grid-area:5\/1\/6\/-1/);
  assert.doesNotMatch(css, /max-width:(219|299)px|min-width:261px/, 'the old form switches are gone');
  assert.doesNotMatch(css, /rm-more/, 'the +N row belongs to room.css');
  assert.match(rule('.key[data-a=key] .kn[data-hy]'), /hyphenate-limit-chars:7 3 3/);
  assert.match(rule('.key[data-a=key] .kn'), /text-wrap:balance/);
  assert.match(rule('.key[data-a=key] .ks'), /"wdth" var\(--wd,92\)/, 'the state has the width axis of the name');
  assert.match(css, /\.key\[data-a=key\]\.on\{border-color:var\(--signal\);box-shadow:inset 0 0 0 1px var\(--signal\)\}/, 'one 2 px accent edge: border and ring in the accent');
  assert.match(rule('.key[data-a=key]'), /border-radius:8px/);
  assert.match(rule('.key[data-a=key] .led'), /inline-size:16px;block-size:16px[^}]*border:0;padding:4px;background:var\(--gr\) content-box/);   // the unlit LED is a graphite dot, no ring
  assert.match(rule('.key[data-a=key] .led.on'), /border:2px solid var\(--ink\)/);
  assert.match(rule('.key[data-a=key].off-line .kn,.key[data-a=key].off-line .ks,.key[data-a=key].off-line .kg'), /color:var\(--gr\)/);
});

test('commonAffix: the word prefix or suffix all names share, one word always stays', () => {
  assert.equal(commonAffix(['Lautsprecher Küche', 'Lautsprecher Bad']), 'Lautsprecher');
  assert.equal(commonAffix(['Küche Heizung', 'Bad Heizung', 'Flur heizung']), 'Heizung');
  assert.equal(commonAffix(['Lautsprecher Küche', 'Lautsprecher Bad Decke']), 'Lautsprecher');
  assert.equal(commonAffix(['Lampe', 'Lampe']), '', 'a name that would be empty keeps its word');
  assert.equal(commonAffix(['Lampe Bad', 'Lampe']), '');
  assert.equal(commonAffix(['Deckenlampe', 'Stehlampe']), '');
  assert.equal(commonAffix(['Lampe Bad']), '', 'a single name has nothing in common');
  assert.equal(commonAffix([]), '');
  assert.equal(commonAffix(['Smart Lampe Bad', 'Smart Lampe Flur']), 'Smart Lampe');
});

test('keyStateHtml: the dot stays with the word before it, the words after it are one unit, numbers keep their unit and a real minus', () => {
  assert.equal(keyStateHtml('An'), 'An');
  assert.equal(keyStateHtml('22° · Heizt'), '22°\u00A0<span class="sg">· <span class="sv">Heizt</span></span>');
  assert.equal(keyStateHtml('Offen · seit 1 Std.'), 'Offen\u00A0<span class="sg">· <span class="sv">seit 1\u00A0Std.</span></span>');
  assert.equal(keyStateHtml('vor 32 Min'), 'vor 32\u00A0Min');
  assert.equal(keyStateHtml('21,5 °C'), '21,5\u202F°C');
  assert.equal(keyStateHtml('-3 °C · Frost'), '\u22123\u202F°C\u00A0<span class="sg">· <span class="sv">Frost</span></span>');
  assert.equal(keyStateHtml('<b> · x'), '&lt;b&gt;\u00A0<span class="sg">· <span class="sv">x</span></span>');
  assert.equal(keyStateHtml('2 Fenster offen'), '2 Fenster offen', 'words after a number are not units');
  assert.equal(keyStateHtml('A · B · C'), 'A\u00A0<span class="sg">· <span class="sv">B</span></span>\u00A0<span class="sg">· <span class="sv">C</span></span>');
});

test('keyHtml: a trailing number or short token stays with the word before it, a longer last word does not', () => {
  const html = name => keyHtml({ id: 'light.a', kind: 'light', form: 'key', name, title: name, state: 'Aus', glyph: 'light', led: null });
  assert.match(html('Leuchtmittel 2'), /<span class="kn">Leuchtmittel\u00A02<\/span>/);
  assert.match(html('Lampe A'), /<span class="kn">Lampe\u00A0A<\/span>/);
  assert.match(html('Smart Lock Pro'), /<span class="kn">Smart Lock Pro<\/span>/);
  assert.match(html('Haustürleuchte'), /<span class="kn">Haustürleuchte<\/span>/);
  assert.match(html('Bar &'), /<span class="kn">Bar &amp;<\/span>/, 'an escaped entity is never glued');
});

test('keyFigure: unit joined to the number, real minus, no unit no space', () => {
  const c = { fmt: { num: v => String(v).replace('.', ',') } };
  assert.equal(keyFigure(st('sensor.a', '21.5', { unit_of_measurement: '°C' }), c), '21,5\u202F°C');
  assert.equal(keyFigure(st('sensor.a', '-2', { unit_of_measurement: '°C' }), c), '\u22122\u202F°C');
  assert.equal(keyFigure(st('sensor.a', '40', { unit_of_measurement: '%' }), c), '40\u202F%');
  assert.equal(keyFigure(st('sensor.a', '5', { unit_of_measurement: 'W' }), c), '5\u00A0W');
  assert.equal(keyFigure(st('sensor.a', '5'), c), '5');
});

test('numbers on a key follow the card language: an outlet load and a plain figure give 1,4 kW and 21,5 in German, 1.4 kW and 21.5 in English', () => {
  const ents = { 'switch.o': { device_id: 'd1' }, 'sensor.o_power': { device_id: 'd1' } };
  const h = hassOf([st('switch.o', 'on', { friendly_name: 'Plug', device_class: 'outlet' }), st('sensor.o_power', '1400', { device_class: 'power', unit_of_measurement: 'W' }),
    st('sensor.t', '21.5', { friendly_name: 'Probe', unit_of_measurement: 'ppm' })]);
  h.entities = ents;
  assert.equal(keyModel(mkCtx('de', h), 'switch.o').state, 'An · 1,4 kW');
  assert.equal(keyModel(mkCtx('en', h), 'switch.o').state, 'On · 1.4 kW');
  assert.equal(keyFigure(h.states['sensor.t'], mkCtx('de', h)), '21,5\u00a0ppm');
  assert.equal(keyFigure(h.states['sensor.t'], mkCtx('en', h)), '21.5\u00a0ppm');
});

test('wall anatomy: name and state sit between two equal 1fr rows, so a tall key centres them with glyph and LED', () => {
  const css = readFileSync(new URL('../card/keys.css', import.meta.url), 'utf8');
  assert.match(css, /\.key\[data-a=key\]\{display:grid;[^}]*grid-template-rows:auto auto 1fr auto auto 1fr;/);
  assert.match(css, /\.key\[data-a=key\] \.kn\{grid-area:4\/2\/5\/5;align-self:end;/);
  assert.match(css, /\.key\[data-a=key\] \.ks\{grid-area:5\/2\/6\/5;align-self:start;/);
  assert.match(css, /\.key\[data-a=key\] \.kn\{grid-area:4\/1\/5\/-1;margin:8px 0 0\}/, 'the stacked form puts name and state in the auto rows 4 and 5');
});

test('a filled stacked key under 120 px tightens glyph, name lines and state so a long name and its state stay in 120 px', () => {
  const css = readFileSync(new URL('../card/keys.css', import.meta.url), 'utf8');
  assert.match(css, /@container \(max-width:117\.98px\)\{[^@]*:host\(\[data-fill\]\) \.key\[data-a=key\] \.kg\{inline-size:20px;block-size:20px\}[^@]*\.kn\{font-size:14px;line-height:1\.05;margin-block-start:2px\}/);
  assert.match(css, /@container \(max-width:67\.98px\)\{[^@]*\.ks \.sv\{white-space:normal;display:block;font-size:12px\}/, 'a micro state segment wraps between words');
});
