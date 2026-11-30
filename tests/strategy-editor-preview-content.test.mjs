// The strategy editor's preview shows what the dashboard shows: it is built through GrafitViewStrategy.generate with
// the editor's unsaved config, on every screen. Invented house: a calendar with an event today, an open door while the
// only person is away (the hint line), scenes, strategy favourites with names, three batteries.
// Run: node --test tests/strategy-editor-preview-content.test.mjs   (needs headless Chromium, builds the card)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadChromium, ROOT } from '../tools/demo-lib.mjs';
import { HA_STANDIN } from './lib/ha-standin.mjs';

let browser, bundle;
before(async () => {
  bundle = join(mkdtempSync(join(tmpdir(), 'gc-stpc-')), 'grafit-card.js');
  execFileSync('python3', [`${ROOT}tools/build-card.py`, '--out', bundle, '--code-gzip-kb', '999'], { stdio: 'ignore' });
  browser = await (await loadChromium()).launch({ headless: true });
});
after(async () => { if (browser) await browser.close(); });

const FAVS = [{ id: 'script.cosy_evening', name: 'Gemütlich' }, { id: 'scene.coffee_time', name: 'Kaffee' }, { id: 'scene.movie_night', name: 'Filmabend' }];

async function run(mode) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'de-DE', timezoneId: 'Europe/Berlin' });
  const page = await ctx.newPage();
  try {
    await page.clock.setFixedTime(new Date('2026-11-24T12:00:00+01:00'));
    await page.route('http://x.test/**', r => r.fulfill({ contentType: 'text/html', body: '<!doctype html><meta charset="utf-8"><body style="margin:0"><div id="dlg" style="box-sizing:border-box;width:1100px;margin:16px auto;max-height:calc(100dvh - 128px);overflow:auto;padding:0 24px"><div id="host"></div></div></body>' }));
    await page.goto('http://x.test/grafit-dash/home');
    await page.addScriptTag({ content: readFileSync(bundle, 'utf8') });
    await page.addScriptTag({ content: HA_STANDIN });
    return await page.evaluate(async ({ favs, mode }) => {
      const sleep = ms => new Promise(r => setTimeout(r, ms));
      const states = {}, entities = {};
      const add = (id, name, state = 'on', attributes = {}, area = null) => {
        states[id] = { entity_id: id, state, attributes: { friendly_name: name, ...attributes }, last_changed: '2026-11-24T08:00:00Z', last_updated: '2026-11-24T08:00:00Z', context: {} };
        entities[id] = { entity_id: id, device_id: null, area_id: area, labels: [], hidden: false, entity_category: null, name: null, icon: null, platform: 'test' };
      };
      add('script.cosy_evening', 'Salon: Cosy', 'off', {}, 'salon'); add('scene.coffee_time', 'Coffee scene', 'unknown'); add('scene.movie_night', 'Movie night', 'unknown');
      add('light.salon_lamp', 'Lamp', 'on', { brightness: 200 }, 'salon'); add('light.den_lamp', 'Den lamp', 'off', {}, 'den');
      add('person.sam', 'Sam', 'not_home'); add('binary_sensor.entry_door', 'Entry door', 'on', { device_class: 'door' }, 'salon');
      add('calendar.house', 'House', 'off');
      add('weather.home', 'Home', 'sunny', { temperature: 6, temperature_unit: '°C' });
      const watt = (id, v) => add(`sensor.${id}`, id, String(v), { device_class: 'power', unit_of_measurement: 'W', state_class: 'measurement' });
      const soc = (id, v) => add(`sensor.${id}`, id, String(v), { device_class: 'battery', unit_of_measurement: '%', state_class: 'measurement' });
      add('sensor.energy_total', 'energy', '4210', { device_class: 'energy', unit_of_measurement: 'kWh', state_class: 'total_increasing' });
      for (const [id, v] of [['grid_w', 35], ['solar_w', 800], ['home_w', 921], ['b1_w', 120], ['b2_w', -40], ['b3_w', 10]]) watt(id, v);
      for (const [id, v] of [['b1_soc', 30], ['b2_soc', 61], ['b3_soc', 74]]) soc(id, v);
      const battery = n => ({ type: 'battery', stat_energy_from: 'sensor.energy_total', stat_energy_to: 'sensor.energy_total', stat_rate: `sensor.b${n}_w`, stat_soc: `sensor.b${n}_soc` });
      const prefs = { energy_sources: [{ type: 'grid', flow_from: [{ stat_energy_from: 'sensor.energy_total' }], flow_to: [], power_config: { stat_rate: 'sensor.grid_w' } },
        { type: 'solar', stat_energy_from: 'sensor.energy_total', stat_rate: 'sensor.solar_w' }, battery(1), battery(2), battery(3)], device_consumption: [] };
      const day = '2026-11-24';
      const hass = { states, entities, devices: {}, floors: {}, areas: { salon: { area_id: 'salon', name: 'Salon', floor_id: null, icon: null, labels: [] }, den: { area_id: 'den', name: 'Arbeitszimmer', floor_id: null, icon: null, labels: [] } },
        config: { time_zone: 'Europe/Berlin', language: 'de', location_name: 'Zuhause' }, locale: { language: 'de' }, language: 'de', user: { is_admin: true }, themes: { darkMode: false },
        callService: async () => {}, connection: { subscribeMessage: async () => () => {} },
        callApi: async (m, path) => (path.startsWith('calendars/calendar.house') ? [{ summary: 'Zahnarzt', start: { dateTime: `${day}T15:00:00+01:00` }, end: { dateTime: `${day}T16:00:00+01:00` } }] : []),
        callWS: async msg => { if (msg.type === 'energy/get_prefs') return prefs; if (msg.type === 'config/label_registry/list') return []; return []; } };
      const ed = document.createElement('grafit-strategy-editor');
      ed.setConfig({ type: 'custom:grafit', favorites: favs, wall: { view: true } });
      ed.hass = hass;
      document.getElementById('host').append(ed);
      window.__changed = 0;
      ed.addEventListener('config-changed', () => { window.__changed++; });
      await sleep(1000);
      const r = ed.shadowRoot;
      r.querySelector(`[data-a="mode"][data-k="${mode}"]`).click();
      await sleep(2500);
      const box = r.querySelector('[data-pv]');
      const deep = (root, out = []) => { for (const el of root.querySelectorAll('*')) { out.push(el); if (el.shadowRoot) deep(el.shadowRoot, out); } return out; };
      const all = deep(box);
      const text = sel => all.filter(e => e.matches(sel)).map(e => e.textContent.trim());
      const foot = all.find(e => e.matches('footer.energy'));
      // the 960x600 wall frame is the editor preview test's contract (editor-preview-browser.test.mjs): the stage geometry is measured there, here only what the cards show
      return { agenda: text('.agenda .cap'), attn: text('.attn'), keys: all.filter(e => e.matches('.homekeys .key .kn')).map(e => e.textContent.trim()),
        footH: foot ? foot.offsetHeight : 0, changed: window.__changed, saveless: true };
    }, { favs: FAVS, mode });
  } finally { await ctx.close(); }
}

for (const mode of ['phone', 'wall']) {
  test(`${mode}: the preview shows the agenda, the hint line, the configured favourites and the energy footer unsqueezed`, async () => {
    const x = await run(mode);
    const msg = JSON.stringify(x);
    assert.ok(x.agenda.length > 0, `no agenda title: ${msg}`);
    assert.ok(x.attn.length > 0 && x.attn[0].length > 0, `no hint line: ${msg}`);
    assert.deepEqual(x.keys.slice(0, 3), ['Gemütlich', 'Kaffee', 'Filmabend'], msg);
    // the Home view's cards carry no energy footer (it is the wall card's part), so only the wall must show it
    if (mode === 'wall') assert.ok(x.footH > 40, `energy footer squeezed to ${x.footH} px: ${msg}`);
    else assert.ok(x.footH === 0 || x.footH > 40, `energy footer squeezed to ${x.footH} px: ${msg}`);
    assert.equal(x.changed, 0, 'switching the screen changed the config');
  });
}
