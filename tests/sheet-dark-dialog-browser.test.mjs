// Dark dialogs lift off the page, the close button has one even edge, an off light says Aus once (its rail 0 %), the cover's three
// actions share one style system, a scroll list ends on a whole row. Models come from the real kinds, rendering is a real browser.
// Run: node --test tests/sheet-dark-dialog-browser.test.mjs   (needs headless Chromium, builds the card)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadChromium, ROOT } from '../tools/demo-lib.mjs';
import { openPage, mount, settle } from './lib/layout-matrix.mjs';
import { loadSrc, stubContext } from './lib/load.mjs';

class FakeEl {}
FakeEl.prototype.actions = {};
const K = loadSrc(['00-util', '02-config', '05-motion', '06-glyphs', '07-demo-config', '08-demo', '08-demo-world', '12-classify', '40-key', '41-rail', '42-sheet',
  '43-kind-light', '44-kind-cover', '46-kind-security', '48-kind-misc', '49-kind-media'], ['KEY_KINDS', 'classify', 't'], stubContext({ GrafitElement: FakeEl, Shared: { todo: () => () => {} } }));
const st = (id, state, attributes = {}) => ({ entity_id: id, state, attributes, last_changed: '2026-11-24T00:00:00Z' });
const modelOf = (states, id) => {
  const c = { hass: { states: Object.fromEntries(states.map(s => [s.entity_id, s])), entities: {} }, plan: null, lng: 'de', t: (k, v) => K.t(k, v, 'de'),
    plural: () => '', fmt: null, now: new Date('2026-11-24T12:00:00Z'), size: { w: 'm' }, waiting: () => false, confirming: () => null, failed: () => false, anyoneHome: true };
  const s = c.hass.states[id], cls = K.classify(id, undefined, s);
  return JSON.parse(JSON.stringify(K.KEY_KINDS[cls.kind].sheet(c, id, cls, s)));
};
const lamp = state => modelOf([st('light.lamp', state, { friendly_name: 'Kirschbaum', supported_color_modes: ['brightness'], brightness: state === 'on' ? 128 : undefined })], 'light.lamp');
const shutter = (state, pos) => modelOf([st('cover.shutter', state, { friendly_name: 'Rollo', device_class: 'shutter', current_position: pos, supported_features: 15 })], 'cover.shutter');
const SOURCES = ['Line-in', 'Radio Nordlicht Das junge Programm', 'Radio Nordlicht Club Elektro', 'Eigener Sender',
  'Das lange Abendhörbuch. Traumreisen für ruhige Nächte und noch ein sehr langer Zusatz', 'Die 40 schönsten Geschichten für Kinder und alle die zuhören wollen', 'Sechste', 'Siebte', 'Achte'];
const player = () => modelOf([st('media_player.den', 'paused', { friendly_name: 'Lesezimmer', source: SOURCES[3], source_list: SOURCES, supported_features: 0x7FFFF, volume_level: .2 })], 'media_player.den');
const note = { id: 'ev', title: 'Termin', cap: 'Heute', html: '<button type="button" class="sh-btn" data-a="sheet-close">Schließen</button>' };

let browser, bundle;
before(async () => {
  bundle = join(mkdtempSync(join(tmpdir(), 'gc-sheetw26-')), 'grafit-card.js');
  execFileSync('python3', [`${ROOT}tools/build-card.py`, '--out', bundle, '--code-gzip-kb', '999'], { stdio: 'ignore' });
  browser = await (await loadChromium()).launch({ headless: true });
});
after(async () => { if (browser) await browser.close(); });

async function shoot(theme, model, probe, w = 390) {
  const target = { key: `sh26-${theme}`, id: 'sh', host: 'ha', screen: 'ha', theme, w, h: 844, columns: 1, sections: 1, sidebar: 'none' };
  const page = await openPage(browser, target, bundle);
  try {
    await mount(page, { household: 'family', target, palette: theme === 'dark' ? 'grafit-dark' : 'grafit', phase: 'day', key: target.key });
    await settle(page);
    await page.evaluate(m => window.__card.open(m), model);
    await page.waitForTimeout(600);
    return await page.evaluate(probe);
  } finally { await page.context().close(); }
}

const sum = c => (c.match(/\d+(\.\d+)?/g) || []).slice(0, 3).reduce((n, v) => n + +v * (c.startsWith('color(') ? 255 : 1), 0);

test('a dark dialog is a step lighter than the page behind it, in both layouts', async () => {
  for (const w of [390, 1000]) {
    const r = await shoot('dark', note, () => {
      const root = window.__card.shadowRoot, sh = root.querySelector('.sheet'), page = root.querySelector('.screen');
      return { sheet: getComputedStyle(sh).backgroundColor, page: getComputedStyle(page).getPropertyValue('--bg').trim(), probe: (() => { const d = document.createElement('i'); d.style.color = getComputedStyle(page).getPropertyValue('--bg'); document.body.appendChild(d); const c = getComputedStyle(d).color; d.remove(); return c; })() };
    }, w);
    assert.ok(sum(r.sheet) > sum(r.probe) + 6, `${w}px: sheet ${r.sheet} is lighter than page ${r.probe}`);
  }
});

for (const theme of ['light', 'dark']) {
  test(`the close button has one even border, no thick strip at the bottom (${theme})`, async () => {
    const r = await shoot(theme, note, () => {
      const cs = getComputedStyle(window.__card.shadowRoot.querySelector('.sheet .sh-btn'));
      return [cs.borderTopWidth, cs.borderRightWidth, cs.borderBottomWidth, cs.borderLeftWidth, cs.borderTopColor === cs.borderBottomColor];
    });
    assert.deepEqual(r, ['1px', '1px', '1px', '1px', true]);
  });
}

// The brightness value stands at the label's right, as HA's more-info shows it, 0 % while the light is off
test('an off light says Aus in the head and the power row, the brightness rail shows 0 % at the label\'s right', async () => {
  const m = lamp('off');
  assert.match(m.rails[0].text, /^0 ?%$/, 'the rail model carries the figure, never a state word');
  const r = await shoot('light', m, () => {
    const sh = window.__card.shadowRoot.querySelector('.sheet'), box = s => sh.querySelector(s).getBoundingClientRect();
    const l = box('.rail-w .rail-l'), f = box('.rail-w .rail-fig'), rail = box('.rail-w .rail');
    return { fig: sh.querySelector('.rail-fig').textContent, cap: sh.querySelector('.sh-cap').textContent, text: sh.innerText,
      sameRow: Math.abs((l.top + l.bottom) / 2 - (f.top + f.bottom) / 2) <= 2, rightEdge: Math.abs(f.right - rail.right) <= 1, above: f.bottom <= rail.top + 1 };
  });
  assert.match(r.fig, /^0\s?%$/);
  assert.deepEqual([r.sameRow, r.rightEdge, r.above], [true, true, true], 'figure on the label row, flush with the rail end, above the track');
  assert.equal(r.cap, 'Aus');
  assert.equal((r.text.match(/Aus/g) || []).length, 2, 'head and the selected power button, nothing else');
});

test('a lit light keeps its brightness figure on the rail', async () => {
  assert.match(lamp('on').rails[0].text, /^50 ?%$/);
});

const styleOf = () => [...window.__card.shadowRoot.querySelectorAll('.sheet .word-g .word')].map(w => {
  const cs = getComputedStyle(w);
  return { text: w.textContent.trim(), bg: cs.backgroundColor, ink: cs.color, border: cs.borderTopColor, opacity: cs.opacity, dis: w.disabled };
});

for (const theme of ['light', 'dark']) {
  test(`a half open cover shows Auf, Stopp and Zu in one plain style (${theme})`, async () => {
    const rows = await shoot(theme, shutter('open', 50), styleOf);
    const word = t => rows.find(r => r.text === t);
    for (const t of ['Stopp', 'Zu']) {
      assert.ok(!word(t).dis, `${t} is usable`);
      for (const k of ['bg', 'ink', 'border', 'opacity']) assert.equal(word(t)[k], word('Auf')[k], `${t} ${k} equals Auf`);
    }
  });

  test(`a closed cover: Zu is the selected one, Stopp is clearly unavailable and never looks selected (${theme})`, async () => {
    const rows = await shoot(theme, shutter('closed', 0), styleOf);
    const word = t => rows.find(r => r.text === t);
    assert.ok(word('Stopp').dis);
    assert.notEqual(word('Stopp').bg, word('Zu').bg, 'not the selected fill');
    assert.equal(word('Stopp').bg, word('Auf').bg, 'the plain fill');
    assert.ok(+word('Stopp').opacity < 1, 'dimmed as unavailable');
    assert.equal(word('Auf').opacity, '1');
  });
}

test('the source list ends on a whole row and shows its current one on a whole row', async () => {
  for (const w of [390, 1000]) {
    const r = await shoot('light', player(), () => {
      const list = window.__card.shadowRoot.querySelector('.sheet .opt-list'), lb = list.getBoundingClientRect();
      const cut = [...list.querySelectorAll('.opt')].filter(o => { const b = o.getBoundingClientRect(); return (b.top < lb.top - 1 && b.bottom > lb.top + 1) || (b.top < lb.bottom - 1 && b.bottom > lb.bottom + 1); });
      return { cut: cut.length, scrolls: list.scrollHeight > list.clientHeight };
    }, w);
    assert.ok(r.scrolls, 'the list scrolls');
    assert.equal(r.cut, 0, `${w}px: no row is cut in half`);
  }
});
