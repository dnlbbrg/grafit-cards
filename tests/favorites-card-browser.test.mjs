// Strategy favorites reach the mounted Home card: the card is built from what GrafitViewStrategy.generate returns,
// the way HA mounts it, and its rendered key labels are read. Run: node --test tests/favorites-card-browser.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadChromium, ROOT } from '../tools/demo-lib.mjs';
import { openPage } from './lib/layout-matrix.mjs';

let browser, bundle;
before(async () => {
  bundle = join(mkdtempSync(join(tmpdir(), 'gc-favs-')), 'grafit-card.js');
  execFileSync('python3', [`${ROOT}tools/build-card.py`, '--out', bundle, '--code-gzip-kb', '999'], { stdio: 'ignore' });
  browser = await (await loadChromium()).launch({ headless: true });
});
after(async () => { if (browser) await browser.close(); });

const FAVS = [{ id: 'script.living_cosy', name: 'Gemütlich' }, { id: 'scene.coffee', name: 'Kaffee' }, { id: 'script.living_movie', name: 'Filmabend' }];

test('the Home card and the wall card mounted through the view strategy show the configured favorites first, with their names', async () => {
  const target = { key: 'favs', id: 'favs', host: 'wall', screen: 'wall', theme: 'light', w: 1280, h: 800 };
  const page = await openPage(browser, target, bundle);
  try {
    const out = await page.evaluate(async ({ favs }) => {
      const sleep = ms => new Promise(r => setTimeout(r, ms));
      const states = {}, entities = {};
      const add = (id, name, area) => {
        states[id] = { entity_id: id, state: 'unknown', attributes: { friendly_name: name }, last_changed: '2026-11-24T08:00:00Z', last_updated: '2026-11-24T08:00:00Z', context: {} };
        entities[id] = { entity_id: id, device_id: null, area_id: area, labels: [], hidden: false, entity_category: null, name: null, icon: null, platform: 'test' };
      };
      add('script.living_cosy', 'Wohnzimmer: Gemütlich', 'living'); add('scene.coffee', 'Kaffee Szene', null); add('script.living_movie', 'Wohnzimmer: Filmabend', 'living');
      add('script.blinds_toggle', 'Rollos unten umschalten', 'living'); add('script.away', 'Diele: Ich bin weg', 'living'); add('script.morning_routine', 'Morning routine', 'living');
      add('light.sofa', 'Sofa', 'living'); add('light.desk', 'Desk', 'study'); add('light.shelf', 'Shelf', 'living'); add('light.lamp', 'Lamp', 'study');
      const hass = { states, entities, devices: {}, areas: { living: { area_id: 'living', name: 'Wohnzimmer', floor_id: null, icon: null, labels: [] }, study: { area_id: 'study', name: 'Büro', floor_id: null, icon: null, labels: [] } }, floors: {},
        config: { time_zone: 'Europe/Berlin', language: 'de' }, locale: { language: 'de' }, language: 'de', user: { is_admin: true }, themes: { darkMode: false },
        callService: async () => {}, callApi: async () => ({}), callWS: async () => [], connection: { subscribeMessage: async () => () => {} } };
      const strategy = customElements.get('ll-strategy-view-grafit');
      const labelsOf = async cfg => {
        const e = document.createElement('grafit-card');
        e.setConfig(cfg); e.hass = hass; document.body.append(e);
        await sleep(600);
        const r = [...e.root.querySelectorAll('.homekeys .key')].map(k => k.querySelector('.kn') ? k.querySelector('.kn').textContent.trim() : k.textContent.trim());
        e.remove(); if (e.host && e.host !== e) e.host.remove();
        return r;
      };
      const cardsOf = v => (v.sections ? v.sections.flatMap(s => s.cards) : v.cards).flatMap(c => (c.type === 'custom:grafit-columns' ? c.cards : [c]));
      const res = {};
      for (const id of ['home', 'wall']) {
        const view = await strategy.generate({ view: id, options: { favorites: favs, wall: { view: true } } }, hass);
        const card = cardsOf(view).find(c => c.type === 'custom:grafit-card');
        res[id] = card ? await labelsOf(card) : null;
      }
      const rooms = await strategy.generate({ view: 'rooms', options: { favorites: favs } }, hass);
      const rc = cardsOf(rooms).filter(c => c.type === 'custom:grafit-room');
      res.roomHasFavs = rc.length > 0 && rc.every(c => JSON.stringify(c.plan_favorites) === JSON.stringify(favs));
      return res;
    }, { favs: FAVS });
    assert.deepEqual(out.home.slice(0, 3), ['Gemütlich', 'Kaffee', 'Filmabend'], JSON.stringify(out));
    assert.deepEqual(out.wall && out.wall.slice(0, 3), ['Gemütlich', 'Kaffee', 'Filmabend'], JSON.stringify(out));
    assert.equal(out.roomHasFavs, true);
  } finally { await page.context().close(); }
});
