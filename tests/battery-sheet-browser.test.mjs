// The battery sheet in a real browser: the attention line opens it, every row sits inside the sheet's content edge, the list follows the
// states, a long name keeps its words whole, and the glance row opens the same sheet.
// Run: node --test tests/battery-sheet-browser.test.mjs   (needs headless Chromium, builds the card)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadChromium, ROOT } from '../tools/demo-lib.mjs';
import { openPage, mount, settle, PHASES } from './lib/layout-matrix.mjs';

let browser, bundle;
before(async () => {
  bundle = join(mkdtempSync(join(tmpdir(), 'gc-battery-')), 'grafit-card.js');
  execFileSync('python3', [`${ROOT}tools/build-card.py`, '--out', bundle, '--code-gzip-kb', '999'], { stdio: 'ignore' });
  browser = await (await loadChromium()).launch({ headless: true });
});
after(async () => { if (browser) await browser.close(); });

const nb = s => String(s).replace(/[  ]/g, ' ');
const PHONE = { host: 'ha', screen: 'ha', theme: 'light', w: 390, h: 844, columns: 1, sections: 1, sidebar: 'none' };
const WALL = { host: 'wall', screen: 'wall', theme: 'grafit', w: 1280, h: 800 };
const DESKTOP = { host: 'ha', screen: 'ha', theme: 'light', w: 1440, h: 900, columns: 1, sections: 1, sidebar: 'none' };
const ROWS = [['Rauchmelder', 'Wohnzimmer', 'schwach', ''], ['Tastendrücker', 'Arbeitszimmer', '3 %', 'CR2'], ['Bewegungsmelder', 'Arbeitszimmer', '6 %', ''],
  ['Sensorbox', 'Keller', '8 %', 'CR2032'], ['Fensterkontakt', 'Keller', '12 %', '']];
const labelOf = r => [r[0], r[1], r[2], r[3] && `Batterie: ${r[3]}`].filter(Boolean).join(', ');

async function openCard(base, phase, palette, { before } = {}) {
  const target = { key: `bat-${base.w}-${phase}`, id: 'bat', ...base };
  const page = await openPage(browser, target, bundle, { time: PHASES[phase] });
  if (before) await page.evaluate(before);
  await mount(page, { household: 'sensors', target, palette, phase, key: target.key });
  await settle(page);
  return page;
}

// runs in the page: geometry of the open sheet
const measure = () => {
  const root = window.__card.root, sheet = root.querySelector('.sheet'), r = sheet.getBoundingClientRect(), cs = getComputedStyle(sheet);
  const left = r.left + parseFloat(cs.paddingLeft), right = r.right - parseFloat(cs.paddingRight);
  const px = css => { const c = document.createElement('canvas').getContext('2d'); c.fillStyle = '#000'; c.fillStyle = css; c.fillRect(0, 0, 1, 1); return [...c.getImageData(0, 0, 1, 1).data].slice(0, 3); };
  const lum = ([a, b, c]) => { const f = v => (v /= 255) <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; return .2126 * f(a) + .7152 * f(b) + .0722 * f(c); };
  const contrast = (fg, bg) => { const [x, y] = [lum(px(fg)), lum(px(bg))].sort((p, q) => q - p); return (x + .05) / (y + .05); };
  const bg = cs.backgroundColor, body = sheet.querySelector('.sh-body'), bb = body.getBoundingClientRect();
  const rows = [...sheet.querySelectorAll('.bt-row')].map(row => {
    const b = row.getBoundingClientRect(), box = sel => { const e = row.querySelector(sel); return e && e.getBoundingClientRect(); };
    const n = row.querySelector('.bt-n'), a = row.querySelector('.bt-a'), v = row.querySelector('.bt-v'), ty = row.querySelector('.bt-ty');
    return { name: n.textContent, area: a ? a.textContent : '', value: v.textContent, type: ty ? ty.textContent : '', label: row.getAttribute('aria-label'), left: b.left, right: b.right, h: b.height,
      n: box('.bt-n'), a: box('.bt-a'), ty: box('.bt-ty'), tyScroll: ty ? ty.scrollWidth - ty.clientWidth : 0, v: box('.bt-v'), go: box('.bt-go'), tx: box('.bt-tx'), nScroll: n.scrollWidth - n.clientWidth,
      cN: contrast(getComputedStyle(n).color, bg), cA: a ? contrast(getComputedStyle(a).color, bg) : 21, cV: contrast(getComputedStyle(v).color, bg), cT: ty ? contrast(getComputedStyle(ty).color, bg) : 21 };
  });
  return { left, right, bodyLeft: bb.left, bodyRight: bb.right, bodyOver: body.scrollWidth - body.clientWidth, rows,
    title: sheet.querySelector('h2') && sheet.querySelector('h2').textContent, cap: (sheet.querySelector('.sh-cap') || {}).textContent || '', empty: !!sheet.querySelector('.bt-empty') };
};

function assertInside(m, label) {
  const e = 0.5;
  for (const r of m.rows) {
    assert.ok(r.left >= m.left - e && r.right <= m.right + e, `${label}: row ${r.name} ${r.left}..${r.right} inside ${m.left}..${m.right}`);
    for (const k of ['n', 'a', 'ty', 'v', 'go']) if (r[k]) assert.ok(r[k].left >= r.left - e && r[k].right <= r.right + e, `${label}: ${k} of ${r.name} inside its row`);
    assert.ok(r.tx.right <= r.v.left + e, `${label}: name column ends before the value`);
    assert.ok(r.v.right <= r.go.left + e, `${label}: value ends before the chevron`);
    assert.ok(r.h >= 48, `${label}: row height ${r.h}`);
    assert.ok(r.nScroll <= 1, `${label}: name is not cut`);
    if (r.ty && r.a) assert.ok(r.ty.left >= r.a.right - e || r.ty.top >= r.a.bottom - e, `${label}: type of ${r.name} follows the room`);
    assert.ok(r.tyScroll <= 1, `${label}: type is not cut`);
    for (const c of [r.cN, r.cA, r.cV, r.cT]) assert.ok(c >= 4.5, `${label}: contrast ${c.toFixed(2)} of ${r.name}`);
  }
  assert.ok(m.bodyOver <= 1, `${label}: body scrolls sideways by ${m.bodyOver}`);
}

const attnOpen = async page => {
  await page.evaluate(() => { const a = window.__card.root.querySelector('.attn[data-a="batteries"]'); a.focus(); a.click(); });
  await page.waitForTimeout(600);
};

const CASES = [['phone', PHONE, 'phases', ['morning', 'day', 'evening', 'night']], ['wall', WALL, 'auto', ['morning', 'day', 'evening']], ['desktop', DESKTOP, 'grafit', ['day']]];
for (const [name, base, palette, phases] of CASES) for (const phase of phases) {
  test(`${name} ${phase}: the attention line opens the sheet, rows sit inside its content edge`, async () => {
    // at night an open window outranks the battery line (the tap then goes to its view), so this house closes it first
    const page = await openCard(base, phase, palette, { before: () => { HOUSES.sensors.entities.find(e => e.id === 'binary_sensor.living_window').state = 'off'; } });
    try {
      const line = await page.evaluate(() => { const a = window.__card.root.querySelector('.attn[data-a="batteries"]'); return a && { tag: a.tagName, href: a.hasAttribute('href'), role: a.getAttribute('role'), text: a.textContent }; });
      assert.ok(line, 'the battery line is there');
      assert.deepEqual([line.tag, line.href, line.role], ['A', false, 'button']);
      assert.equal(nb(line.text), '5 Batterien schwach.');
      await attnOpen(page);
      const m = await page.evaluate(measure);
      assert.equal(nb(m.title), '5 Batterien schwach');
      assert.ok(m.cap.includes('15') && m.cap.includes('schwächste'), m.cap);
      assert.deepEqual(m.rows.map(r => [r.name, r.area, nb(r.value), r.type]), ROWS);
      assert.deepEqual(m.rows.map(r => nb(r.label)), ROWS.map(labelOf));
      assertInside(m, `${name} ${phase}`);
      // a row opens more-info of its sensor, the sheet stays
      await page.evaluate(() => { window.__mi = null; window.__card.addEventListener('hass-more-info', e => { window.__mi = e.detail.entityId; }); });
      await page.evaluate(() => window.__card.root.querySelectorAll('.sheet .bt-row')[1].click());
      assert.equal(await page.evaluate(() => window.__mi), 'sensor.pusher_battery');
      // Escape closes and focus returns to the line
      await page.evaluate(() => window.__card.root.querySelector('.sheet').focus());
      await page.keyboard.press('Escape');
      await page.waitForTimeout(300);
      const after = await page.evaluate(() => { const r = window.__card.root; return { sheet: !!r.querySelector('.sheet'), focus: r.activeElement && r.activeElement.className }; });
      assert.equal(after.sheet, false);
      assert.match(after.focus, /attn/);
      // keyboard: Enter and Space open it from the line
      for (const key of ['Enter', ' ']) {
        await page.evaluate(() => window.__card.root.querySelector('.attn[data-a="batteries"]').focus());
        await page.keyboard.press(key);
        await page.waitForTimeout(400);
        assert.equal(await page.evaluate(() => !!window.__card.root.querySelector('.sheet .bt-row')), true, `key "${key}"`);
        await page.evaluate(() => window.__card.root.querySelector('.sheet').focus());
        await page.keyboard.press('Escape');
        await page.waitForTimeout(300);
      }
      assert.deepEqual(page.__errors, []);
    } finally { await page.context().close(); }
  });
}

test('wall night: the resting night view shows no attention line', async () => {
  const page = await openCard(WALL, 'night', 'auto');
  try { assert.equal(await page.evaluate(() => !!window.__card.root.querySelector('.attn')), false); } finally { await page.context().close(); }
});

test('phone day: the open sheet follows the states and stays open when the last battery is replaced', async () => {
  const page = await openCard(PHONE, 'day', 'phases');
  try {
    await attnOpen(page);
    const put = id => page.evaluate(async id => {
      const c = window.__card, d = c._demo, s = d.states[id];
      d.put(id, id.startsWith('binary_sensor') ? 'off' : '80', s.attributes);
      c._setHass(d.snapshot());
      await new Promise(r => setTimeout(r, 300));
    }, id);
    await put('sensor.office_motion_battery');
    let m = await page.evaluate(measure);
    assert.equal(m.rows.length, 4);
    assert.equal(nb(m.title), '4 Batterien schwach');
    await put('sensor.pusher_battery');
    m = await page.evaluate(measure);
    assert.equal(m.rows.length, 4, 'the Battery Notes twin keeps the device low');
    assert.equal(nb(m.rows[1].value), '3 %');
    await put('sensor.pusher_battery_plus');
    await put('binary_sensor.pusher_battery_plus_low');
    m = await page.evaluate(measure);
    assert.equal(m.rows.length, 3);
    for (const id of ['sensor.cellar_battery', 'sensor.cellar_battery_plus', 'sensor.cellar_window_battery', 'binary_sensor.living_smoke_battery']) await put(id);
    m = await page.evaluate(measure);
    assert.equal(m.rows.length, 0);
    assert.equal(m.empty, true);
    assert.equal(m.title, 'Batterien');
    assert.equal(m.cap, '');
    assert.equal(await page.evaluate(() => !!window.__card.root.querySelector('.sheet')), true, 'the sheet stays open');
  } finally { await page.context().close(); }
});

test('phone 390: a long type keeps its words whole and inside the row', async () => {
  const page = await openCard(PHONE, 'day', 'phases', { before: () => {
    HOUSES.sensors.entities.find(e => e.id === 'sensor.cellar_battery_plus').attributes.battery_type_and_quantity = '4× AAA Lithium Ultimate';
  } });
  try {
    await attnOpen(page);
    const m = await page.evaluate(measure);
    assertInside(m, 'long type');
    const r = m.rows.find(x => x.name === 'Sensorbox');
    assert.equal(r.type, '4× AAA Lithium Ultimate');
    assert.ok(r.tyScroll <= 1);
    const broken = await page.evaluate(() => {
      const t = [...window.__card.root.querySelectorAll('.sheet .bt-ty')].find(x => x.textContent.startsWith('4×')), text = t.firstChild, out = [];
      for (const w of text.data.matchAll(/\S+/g)) {
        const rg = document.createRange(); rg.setStart(text, w.index); rg.setEnd(text, w.index + w[0].length);
        if (new Set([...rg.getClientRects()].map(q => Math.round(q.top))).size > 1) out.push(w[0]);
      }
      return out;
    });
    assert.deepEqual(broken, []);
  } finally { await page.context().close(); }
});

test('phone day: a long name keeps its words whole and the charge stays on the first line', async () => {
  const page = await openCard(PHONE, 'day', 'phases', { before: () => {
    HOUSES.sensors.devices.find(d => d.id === 'dev_sensors_office_motion').name = 'Bewegungsmelder Kinderzimmer Dachgeschoss Nordseite neben der Gaube';
  } });
  try {
    await attnOpen(page);
    const m = await page.evaluate(measure);
    assertInside(m, 'long name');
    const r = await page.evaluate(() => {
      const row = [...window.__card.root.querySelectorAll('.sheet .bt-row')].find(x => x.dataset.p === 'sensor.office_motion_battery');
      const n = row.querySelector('.bt-n'), text = n.firstChild, broken = [];
      for (const w of text.data.matchAll(/\S+/g)) {
        const rg = document.createRange(); rg.setStart(text, w.index); rg.setEnd(text, w.index + w[0].length);
        if (new Set([...rg.getClientRects()].map(q => Math.round(q.top))).size > 1) broken.push(w[0]);
      }
      return { broken, name: n.textContent, lines: Math.round(n.getBoundingClientRect().height / parseFloat(getComputedStyle(n).lineHeight)), vTop: row.querySelector('.bt-v').getBoundingClientRect().top, nBottom: n.getBoundingClientRect().bottom };
    });
    assert.ok(r.lines >= 2, `the name wraps (${r.lines} lines)`);
    assert.deepEqual(r.broken, [], r.name);
    assert.ok(r.vTop < r.nBottom, 'the charge is level with the name');
  } finally { await page.context().close(); }
});

for (const base of [PHONE, DESKTOP]) {
  test(`glance house row at ${base.w}: opens the same sheet`, async () => {
    const page = await openCard(base, 'day', 'phases');
    try {
      await page.evaluate(async () => {
        const q = new URLSearchParams(location.search); q.set('grafit-demo', 'sensors');
        history.replaceState(null, '', `${location.pathname}?${q}`);
        const boom = n => () => { throw new Error(`demo must never call hass.${n}`); };
        const e = document.createElement('grafit-glance');
        e.setConfig({ type: 'custom:grafit-glance', topic: 'house' });
        window.GrafitShell.place(e, 0);
        e.hass = { states: {}, themes: { darkMode: false }, callService: boom('callService'), callApi: boom('callApi'), callWS: boom('callWS'), connection: { subscribeMessage: boom('connection.subscribeMessage') } };
        window.__card = e;
        await new Promise(r => setTimeout(r, 1500));
        if (e._demo) e._demo.stop();
      });
      await settle(page);
      const row = await page.evaluate(() => { const b = window.__card.root.querySelector('.gi[data-a="batteries"]'); return b && b.textContent; });
      assert.ok(row, 'the glance has the battery row');
      assert.match(nb(row), /Batterien.*5 schwach/);
      await page.evaluate(() => window.__card.root.querySelector('.gi[data-a="batteries"]').click());
      await page.waitForTimeout(600);
      const m = await page.evaluate(measure);
      assert.deepEqual(m.rows.map(r => [r.name, r.area, nb(r.value), r.type]), ROWS);
      assertInside(m, `glance ${base.w}`);
    } finally { await page.context().close(); }
  });
}
