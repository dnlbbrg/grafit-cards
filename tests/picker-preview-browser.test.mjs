// The Home card's tile in HA's card picker, in a real browser (headless Chromium, the built bundle): readable in a dark and a light HA
// theme (ink against the card surface 4.5:1 or more) and compact (the masthead and at
// most two events), also after the picker moves the tile. Run: node --test tests/picker-preview-browser.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadChromium, ROOT } from '../tools/demo-lib.mjs';

let browser, code;
before(async () => {
  const bundle = join(mkdtempSync(join(tmpdir(), 'gc-pick-')), 'grafit-card.js');
  execFileSync('python3', [`${ROOT}tools/build-card.py`, '--out', bundle, '--code-gzip-kb', '999'], { stdio: 'ignore' });
  code = readFileSync(bundle, 'utf8');
  browser = await (await loadChromium()).launch({ headless: true });
});
after(async () => { if (browser) await browser.close(); });

const VARS = {
  dark: '#111;--card-background-color:#1c1c1c;--primary-text-color:#e1e1e1;--secondary-text-color:#9b9b9b;--divider-color:#333',
  light: '#fafafa;--card-background-color:#fff;--primary-text-color:#212121;--secondary-text-color:#727272;--divider-color:#e0e0e0',
};

// the card as the picker mounts it: inside hui-card-picker, preview on, the stub config HA's picker asks for and a hass of the given
// theme. The hass is a real-shaped house (registry, areas, entities of the flat world), so getStubConfig answers the auto config
// and no demo runs (the picker of a real HA); bare: an empty hass, so the stub is the demo config (it has events). tag: grafit-card or grafit-room.
async function pick(theme, { flag, inPicker = true, tag = 'grafit-card', bare = false, remount = false }) {
  const page = await browser.newPage({ viewport: { width: 390, height: 900 }, timezoneId: 'Europe/Berlin', locale: 'de-DE' });
  // the demo's events are tonight's: a fixed evening keeps the preview's agenda whatever the hour the suite runs (it failed after 23:00)
  await page.clock.setFixedTime(new Date('2026-11-26T18:00:00+01:00'));
  await page.setContent(`<!doctype html><meta charset="utf-8"><body style="margin:0;background:${VARS[theme]}"></body>`);
  await page.addScriptTag({ content: code });
  const r = await page.evaluate(async ({ flag, inPicker, tag, bare, remount }) => {
    const world = new HouseWorld('flat', { now: new Date() });
    const hass = { ...(bare ? { states: {} } : world.snapshot()), themes: flag == null ? {} : { darkMode: flag }, callService() {}, callApi: async () => [], callWS: async () => [],
      connection: { subscribeMessage: async () => () => {} }, language: 'de', locale: { language: 'de' } };
    const wrap = document.createElement(inPicker ? 'hui-card-picker' : 'div'), c = document.createElement(tag);
    c.style.cssText = 'display:block;width:358px';
    wrap.append(c); document.body.append(wrap);
    const stub = customElements.get(tag).getStubConfig(hass);
    c.setConfig(stub); c.preview = true;
    c.hass = hass;
    // HA's picker moves a preview it already drew (filtering, re-sorting): disconnect and connect again
    if (remount) { await new Promise(r => setTimeout(r, 400)); c.remove(); wrap.append(c); }
    await new Promise(r => setTimeout(r, 1800));   // past the surface fade and the first stagger
    const q = s => [...c.root.querySelectorAll(s)];
    const screen = c.root.querySelector('.screen'), probe = document.createElement('i');
    // a colour as rgb(), whatever notation it comes in; '' when the browser does not take it
    const rgb = v => { probe.style.color = ''; probe.style.color = v; if (!probe.style.color) return ''; document.body.append(probe); const o = getComputedStyle(probe).color; probe.remove(); return o; };
    const ink = getComputedStyle(screen).getPropertyValue('--ink').trim();
    // the surface the text sits on: the .screen's own fill, else the card element's
    const own = getComputedStyle(screen).backgroundColor, surface = /rgba\(.*, 0\)|transparent/.test(own) ? getComputedStyle(c).backgroundColor : own;
    const clock = c.root.querySelector('.digits');
    return { stub, demo: !!c._demoKey, palette: screen.dataset.palette, ink: rgb(ink), surface: rgb(surface), clock: clock ? rgb(getComputedStyle(clock).color) : '',
      events: q('.agenda .first, .agenda .row').length, height: Math.round(c.getBoundingClientRect().height), text: c.root.textContent.length };
  }, { flag, inPicker, tag, bare, remount });
  await page.close();
  return r;
}
const ratio = (a, b) => {
  const [x, y] = [a, b].map(s => s.match(/\d+/g).slice(0, 3).map(n => Number(n) / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)));
  const l = v => 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
  const [hi, lo] = [l(x), l(y)].sort((m, n) => n - m); return (hi + 0.05) / (lo + 0.05);
};

// The live cause: the Home card is a host element; a remount empties its shadow root and builds a new .screen, while the palette
// cache said the palette was already applied, so the new .screen had no data-palette and fell back to the day ink on a dark surface.
// grafit-room is the control (no host). A real-shaped hass (no demo) in every row.
for (const [theme, flag] of [['dark', true], ['light', false]]) {
  for (const tag of ['grafit-card', 'grafit-room']) {
    for (const remount of [false, true]) {
      test(`picker preview ${tag}, ${theme} HA theme${remount ? ', moved by the picker' : ''}: ink and clock read on the card surface`, async () => {
        const r = await pick(theme, { flag, tag, remount });
        assert.equal(r.demo, false, 'a real-shaped hass runs no demo');
        assert.equal(r.palette, flag ? 'grafit-dark' : 'grafit-day');
        assert.ok(r.ink && r.surface, `ink "${r.ink}" and surface "${r.surface}" must be colours`);
        assert.ok(ratio(r.ink, r.surface) >= 4.5, `${r.palette}: ink ${r.ink} on ${r.surface}`);
        if (tag === 'grafit-card') assert.ok(r.clock && ratio(r.clock, r.surface) >= 4.5, `clock ${r.clock} on ${r.surface}`);
      });
    }
  }
}

test('picker preview is compact: masthead and at most two events', async () => {
  const r = await pick('light', { flag: false, bare: true });
  assert.ok(r.events >= 1 && r.events <= 2, `${r.events} events`);
  assert.ok(r.height < 480, `${r.height} px tall`);
});

test('the same card outside the picker keeps its full height', async () => {
  const [a, b] = [await pick('light', { flag: false, bare: true }), await pick('light', { flag: false, bare: true, inPicker: false })];
  assert.ok(b.height > a.height + 200, `picker ${a.height} px, dashboard ${b.height} px`);
});
