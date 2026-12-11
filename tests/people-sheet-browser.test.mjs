// The people sheet in a real browser: the masthead clause and the glance row open it, every row sits inside the sheet's content edge, the list
// follows the states, long names and places keep their words whole, e-ink has no tap.
// Run: node --test tests/people-sheet-browser.test.mjs   (needs headless Chromium, builds the card)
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
  bundle = join(mkdtempSync(join(tmpdir(), 'gc-people-')), 'grafit-card.js');
  execFileSync('python3', [`${ROOT}tools/build-card.py`, '--out', bundle, '--code-gzip-kb', '999'], { stdio: 'ignore' });
  browser = await (await loadChromium()).launch({ headless: true });
});
after(async () => { if (browser) await browser.close(); });

const nb = s => String(s).replace(/[  ]/g, ' ');
const PHONE = { host: 'ha', screen: 'ha', theme: 'light', w: 390, h: 844, columns: 1, sections: 1, sidebar: 'none' };
const WALL = { host: 'wall', screen: 'wall', theme: 'grafit', w: 1280, h: 800 };
const DESKTOP = { host: 'ha', screen: 'ha', theme: 'light', w: 1440, h: 900, columns: 1, sections: 1, sidebar: 'none' };
const EINK = { host: 'ha', screen: 'eink', theme: 'light', w: 390, h: 844, columns: 1, sections: 1, sidebar: 'none' };
const ROWS = [['Lena', 'Zu Hause'], ['Mika', 'Zu Hause'], ['Tom', 'Arbeit']];
const CLAUSE = 'Tom ist unterwegs.';
// a 1x1 grey PNG
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');

// the family house with Ben (unknown, must be left out) and a picture for Lena
const prepare = () => {
  HOUSES.family.entities.push({ id: 'person.ben', state: 'unavailable', attributes: { friendly_name: 'Ben' } });
  HOUSES.family.entities.find(e => e.id === 'person.lena').attributes.entity_picture = 'https://grafit.test/lena.png';
};

async function openCard(base, phase, palette, { before } = {}) {
  const target = { key: `pp-${base.w}-${phase}`, id: 'pp', ...base };
  const page = await openPage(browser, target, bundle, { time: PHASES[phase] });
  await page.route('https://grafit.test/**', r => r.fulfill({ contentType: 'image/png', body: PNG }));
  await page.evaluate(prepare);
  if (before) await page.evaluate(before);
  await mount(page, { household: 'family', target, palette, phase, key: target.key });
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
  const rows = [...sheet.querySelectorAll('.pp-row')].map(row => {
    const b = row.getBoundingClientRect(), box = sel => { const e = row.querySelector(sel); return e && e.getBoundingClientRect(); };
    const av = row.querySelector('.pp-av'), n = row.querySelector('.pp-n'), s = row.querySelector('.pp-s'), img = row.querySelector('img'), inn = row.querySelector('.pp-in');
    return { name: n.textContent, place: s.textContent, initials: inn.textContent, label: row.getAttribute('aria-label'), pic: !!img, picLoaded: !!img && img.naturalWidth > 0, left: b.left, right: b.right, h: b.height,
      av: box('.pp-av'), radius: getComputedStyle(av).borderRadius, n: box('.pp-n'), s: box('.pp-s'), go: box('.pp-go'), tx: box('.pp-tx'),
      nScroll: n.scrollWidth - n.clientWidth, sScroll: s.scrollWidth - s.clientWidth,
      cN: contrast(getComputedStyle(n).color, bg), cS: contrast(getComputedStyle(s).color, bg), cI: contrast(getComputedStyle(inn).color, getComputedStyle(av).backgroundColor) };
  });
  return { left, right, bodyOver: body.scrollWidth - body.clientWidth, rows, bodyLeft: bb.left,
    title: sheet.querySelector('h2') && sheet.querySelector('h2').textContent, cap: (sheet.querySelector('.sh-cap') || {}).textContent || '', empty: !!sheet.querySelector('.pp-empty') };
};

function assertInside(m, label) {
  const e = 0.5;
  for (const r of m.rows) {
    assert.ok(r.left >= m.left - e && r.right <= m.right + e, `${label}: row ${r.name} ${r.left}..${r.right} inside ${m.left}..${m.right}`);
    for (const k of ['av', 'tx', 'go']) assert.ok(r[k].left >= r.left - e && r[k].right <= r.right + e, `${label}: ${k} of ${r.name} inside its row`);
    assert.ok(Math.abs(r.av.width - 40) <= 0.5 && Math.abs(r.av.height - 40) <= 0.5, `${label}: avatar of ${r.name} is 40x40, got ${r.av.width}x${r.av.height}`);
    assert.ok(r.radius === '50%' || parseFloat(r.radius) >= 20, `${label}: avatar of ${r.name} is round (${r.radius})`);
    assert.ok(r.tx.right <= r.go.left + e, `${label}: text column ends before the chevron`);
    assert.ok(r.av.right <= r.tx.left + e, `${label}: avatar ends before the text`);
    assert.ok(r.h >= 56 - e, `${label}: row height ${r.h}`);
    assert.ok(r.nScroll <= 1, `${label}: name is not cut`);
    assert.ok(r.sScroll <= 1, `${label}: place is not cut`);
    for (const c of [r.cN, r.cS, r.cI]) assert.ok(c >= 4.5, `${label}: contrast ${c.toFixed(2)} of ${r.name}`);
  }
  assert.ok(m.bodyOver <= 1, `${label}: body scrolls sideways by ${m.bodyOver}`);
}

const linkOpen = async page => {
  await page.evaluate(() => { const a = window.__card.root.querySelector('.mast a[data-a="people"]'); a.focus(); a.click(); });
  await page.waitForTimeout(600);
};
// runs in the page: the words of an element that a line break cuts in two
const brokenWords = sel => {
  const out = [];
  for (const el of window.__card.root.querySelectorAll(sel)) {
    const text = el.firstChild;
    for (const w of text.data.matchAll(/\S+/g)) {
      const rg = document.createRange(); rg.setStart(text, w.index); rg.setEnd(text, w.index + w[0].length);
      if (new Set([...rg.getClientRects()].map(q => Math.round(q.top))).size > 1) out.push(w[0]);
    }
  }
  return out;
};

const CASES = [['phone', PHONE, 'phases', ['morning', 'day', 'evening', 'night']], ['wall', WALL, 'auto', ['morning', 'day', 'evening']], ['desktop', DESKTOP, 'grafit', ['day']]];
for (const [name, base, palette, phases] of CASES) for (const phase of phases) {
  test(`${name} ${phase}: the masthead clause opens the sheet, rows sit inside its content edge`, async () => {
    const page = await openCard(base, phase, palette);
    try {
      const line = await page.evaluate(() => {
        const mast = window.__card.root.querySelector('.mast'), a = window.__card.root.querySelector('.mast a[data-a="people"]');
        if (!mast) return { mast: false, link: !!window.__card.root.querySelector('a[data-a="people"]') };
        const cs = getComputedStyle(mast), lh = parseFloat(cs.lineHeight), lines = mast.getBoundingClientRect().height / lh;
        return { mast: true, link: !!a, tag: a && a.tagName, href: a && a.hasAttribute('href'), role: a && a.getAttribute('role'), popup: a && a.getAttribute('aria-haspopup'), text: a && a.textContent, para: mast.textContent, slack: Math.abs(lines - Math.round(lines)) * lh };
      });
      if (phase === 'night') {
        if (name === 'wall') { assert.equal(line.mast, false, 'the resting night view has no sentence'); assert.equal(line.link, false); return; }
        assert.equal(line.link, line.mast);
        if (!line.mast) return;
      }
      assert.ok(line.link, 'the masthead has the people link');
      assert.deepEqual([line.tag, line.href, line.role, line.popup], ['A', false, 'button', 'dialog']);
      assert.equal(nb(line.text), CLAUSE);
      assert.ok(nb(line.para).startsWith(CLAUSE), line.para);
      assert.ok(line.slack <= 1, `the paragraph is a whole number of lines (off by ${line.slack}px)`);
      await linkOpen(page);
      const m = await page.evaluate(measure);
      assert.equal(m.title, 'Personen');
      assert.equal(nb(m.cap), '2 von 3 zu Hause');
      assert.deepEqual(m.rows.map(r => [r.name, r.place]), ROWS);
      assert.deepEqual(m.rows.map(r => nb(r.label)), ROWS.map(r => r.join(', ')));
      assert.deepEqual(m.rows.map(r => [r.pic, r.picLoaded]), [[true, true], [false, false], [false, false]], 'only Lena has a picture, and it loaded');
      assert.deepEqual(m.rows.map(r => r.initials), ['L', 'M', 'T']);
      assertInside(m, `${name} ${phase}`);
      // a row opens more-info of its person, the sheet stays
      await page.evaluate(() => { window.__mi = null; window.__card.addEventListener('hass-more-info', e => { window.__mi = e.detail.entityId; }); });
      await page.evaluate(() => window.__card.root.querySelectorAll('.sheet .pp-row')[1].click());
      assert.equal(await page.evaluate(() => window.__mi), 'person.mika');
      // Escape closes and focus returns to the link
      await page.evaluate(() => window.__card.root.querySelector('.sheet').focus());
      await page.keyboard.press('Escape');
      await page.waitForTimeout(300);
      const after = await page.evaluate(() => { const r = window.__card.root; return { sheet: !!r.querySelector('.sheet'), focus: r.activeElement && r.activeElement.className }; });
      assert.equal(after.sheet, false);
      assert.match(after.focus, /mast-pp/);
      // keyboard: Enter and Space open it from the link
      for (const key of ['Enter', ' ']) {
        await page.evaluate(() => window.__card.root.querySelector('.mast a[data-a="people"]').focus());
        await page.keyboard.press(key);
        await page.waitForTimeout(400);
        assert.equal(await page.evaluate(() => !!window.__card.root.querySelector('.sheet .pp-row')), true, `key "${key}"`);
        await page.evaluate(() => window.__card.root.querySelector('.sheet').focus());
        await page.keyboard.press('Escape');
        await page.waitForTimeout(300);
      }
      assert.deepEqual(page.__errors, []);
    } finally { await page.context().close(); }
  });
}

test('phone day: the open sheet follows the states and stays open when nobody is known', async () => {
  const page = await openCard(PHONE, 'day', 'phases');
  try {
    await linkOpen(page);
    const put = (id, state) => page.evaluate(async ({ id, state }) => {
      const c = window.__card, d = c._demo, s = d.states[id];
      d.put(id, state, s.attributes);
      c._setHass(d.snapshot());
      await new Promise(r => setTimeout(r, 300));
    }, { id, state });
    await put('person.tom', 'home');
    let m = await page.evaluate(measure);
    assert.deepEqual(m.rows.map(r => [r.name, r.place]), [['Lena', 'Zu Hause'], ['Mika', 'Zu Hause'], ['Tom', 'Zu Hause']]);
    assert.equal(nb(m.cap), '3 von 3 zu Hause');
    await put('person.lena', 'unavailable');
    m = await page.evaluate(measure);
    assert.deepEqual(m.rows.map(r => r.name), ['Mika', 'Tom']);
    assert.equal(nb(m.cap), '2 von 2 zu Hause');
    await put('person.mika', 'unavailable');
    await put('person.tom', 'unknown');
    m = await page.evaluate(measure);
    assert.equal(m.rows.length, 0);
    assert.equal(m.empty, true);
    assert.equal(m.title, 'Personen');
    assert.equal(m.cap, '');
    assert.equal(await page.evaluate(() => !!window.__card.root.querySelector('.sheet')), true, 'the sheet stays open');
  } finally { await page.context().close(); }
});

test('phone 390: long names and places keep their words whole and inside the row', async () => {
  const page = await openCard(PHONE, 'day', 'phases', { before: () => {
    HOUSES.family.entities.find(e => e.id === 'person.lena').attributes.friendly_name = 'Magdalena Sophie Charlotte von Hohenzollern-Sigmaringen';
    HOUSES.family.entities.find(e => e.id === 'person.tom').state = 'Fitnessstudio am Hauptbahnhof Nordausgang';
  } });
  try {
    await linkOpen(page);
    const m = await page.evaluate(measure);
    assert.equal(m.rows.length, 3);
    assertInside(m, 'long text');
    assert.deepEqual(await page.evaluate(brokenWords, '.sheet .pp-n'), []);
    assert.deepEqual(await page.evaluate(brokenWords, '.sheet .pp-s'), []);
    assert.ok(m.rows.some(r => r.n.height > 2 * 16 * 1.3 - 1), 'the long name wraps');
  } finally { await page.context().close(); }
});

for (const base of [PHONE, DESKTOP]) {
  test(`glance house row at ${base.w}: opens the same sheet, Ben (unavailable) is not counted`, async () => {
    const page = await openCard(base, 'day', 'phases');
    try {
      await page.evaluate(async () => {
        const q = new URLSearchParams(location.search); q.set('grafit-demo', 'family');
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
      const row = await page.evaluate(() => { const b = window.__card.root.querySelector('.gi[data-a="people"]'); return b && b.textContent; });
      assert.ok(row, 'the glance has the people row');
      assert.match(nb(row), /Personen.*2 von 3 zu Hause/);
      await page.evaluate(() => window.__card.root.querySelector('.gi[data-a="people"]').click());
      await page.waitForTimeout(600);
      const m = await page.evaluate(measure);
      assert.deepEqual(m.rows.map(r => [r.name, r.place]), ROWS);
      assertInside(m, `glance ${base.w}`);
    } finally { await page.context().close(); }
  });
}

test('e-ink: no tap on the masthead, the sentence reads the same', async () => {
  const page = await openCard(EINK, 'day', 'auto');
  try {
    const r = await page.evaluate(() => ({ taps: window.__card.root.querySelectorAll('[data-a="people"]').length, mast: (window.__card.root.querySelector('.mast') || {}).textContent }));
    assert.equal(r.taps, 0);
    assert.ok(nb(r.mast || '').startsWith(CLAUSE), r.mast);
  } finally { await page.context().close(); }
});
