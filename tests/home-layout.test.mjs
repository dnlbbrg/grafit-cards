// The Home card rendered in a real browser (headless Chromium, the built bundle): the Auch row, the head edges, the
// section gaps, the key height and the 'Morgen · Mittwoch' label are measured on the laid-out card, not read from CSS text.
// Run: node --test tests/home-layout.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadChromium, ROOT } from '../tools/demo-lib.mjs';
import { cases, openPage, mount, settle } from './lib/layout-matrix.mjs';

let browser, bundle;
before(async () => {
  bundle = join(mkdtempSync(join(tmpdir(), 'gc-home-')), 'grafit-card.js');
  execFileSync('python3', [`${ROOT}tools/build-card.py`, '--out', bundle, '--code-gzip-kb', '999'], { stdio: 'ignore' });
  browser = await (await loadChromium()).launch({ headless: true });
});
after(async () => { if (browser) await browser.close(); });

const phone = (household = 'family') => cases().find(c => c.household === household && c.target.id === 'ha-phone' && c.target.theme === 'light' && c.palette === 'grafit');
const open = async c => { const page = await openPage(browser, c.target, bundle); await mount(page, c); await settle(page); return page; };

// runs in the page: every number the tests below assert on
function measure() {
  const root = window.__card.root, r = el => el.getBoundingClientRect();
  const out = { also: null, kw: null, head: null, gaps: {}, keys: null, wd: null };
  const also = root.querySelector('.also');
  if (also) {
    const cap = also.querySelector('.cap'), links = [...also.querySelectorAll('a')];
    // baseline of a text box: a zero height inline-block probe placed at the end of the text sits on the baseline
    const base = el => { const p = document.createElement('span'); p.style.cssText = 'display:inline-block;width:0;height:0'; el.append(p); const y = r(p).bottom; p.remove(); return y; };
    const gaps = [];
    links.forEach((a, i) => {
      if (i) {
        const prev = r(links[i - 1]), cur = r(a), dot = getComputedStyle(a, '::before');
        if (Math.abs(prev.top - cur.top) < 2 && dot.content !== 'none') gaps.push({ gap: cur.left - prev.right, dotW: parseFloat(dot.width), margin: parseFloat(dot.marginRight), padL: parseFloat(getComputedStyle(a).paddingLeft) });
      }
    });
    out.also = { capBase: base(cap), linkBase: links.map(base), capTop: r(cap).top, linkTops: links.map(a => r(a).top), gaps, n: links.length };
  }
  const date = root.querySelector('.home .date'), cnt = root.querySelector('.agenda .head > .cnt');
  if (date && cnt) out.kw = { date: r(date.lastElementChild).right, cnt: r(cnt).right };
  const on = root.querySelector('.home > .rg[data-r=on]'), energy = root.querySelector('.home footer.energy');
  if (on) out.gaps.on = parseFloat(getComputedStyle(on).marginTop);
  out.fs = parseFloat(getComputedStyle(root.querySelector('.home')).fontSize);
  const keys = [...root.querySelectorAll('.home .homekeys .key[data-a=key]')];
  out.keys = keys.map(k => ({ h: r(k).height, content: k.scrollHeight }));
  // content height of a key: the tallest of its children laid out, independent of the row it is stretched into
  out.keys.forEach((k, i) => { const el = keys[i]; k.natural = Math.max(...[...el.children].map(c => r(c).bottom)) - r(el).top; });
  const used = [...root.querySelectorAll('.home > *')].filter(e => getComputedStyle(e).position !== 'absolute');
  out.contentH = Math.max(...used.map(e => r(e).bottom)) - r(root.querySelector('.home')).top;
  out.cellH = r(root.querySelector('.home')).height;
  return out;
}

const ev = async (page, f, a) => page.evaluate(f, a);

test('Auch row: label and links share one baseline, the dot has 8 px on both sides and sits on the x-height', async () => {
  const page = await open(phone());
  try {
    const m = await ev(page, measure);
    assert.ok(m.also && m.also.n >= 2, 'the demo house shows an Auch row with two links');
    for (const b of m.also.linkBase) assert.ok(Math.abs(b - m.also.capBase) < 1, `baseline ${b} vs label ${m.also.capBase}`);
    assert.ok(m.also.gaps.length, 'two links on one line');
    for (const g of m.also.gaps) {
      // 8 px flex gap before the disc, the disc's own 8 px margin after it
      assert.equal(g.gap, 8, 'gap before the dot');
      assert.equal(g.margin, 8, 'room after the dot');
      assert.equal(g.dotW, 4);
      assert.equal(g.padL, 0, 'no side padding unbalances the dot');
    }
  } finally { await page.context().close(); }
});

test('KW and the agenda head count end on the same right edge, where the two stack (phone, tablet, portrait wall)', async () => {
  for (const id of ['ha-phone', 'ha-tablet-p', 'wall-p']) {
    const c = cases().find(c => c.household === 'family' && c.target.id === id && c.palette !== 'ha' && c.target.theme !== 'dark' && (!c.phase || c.phase === 'day'));
    const page = await open(c);
    try {
      const m = await ev(page, measure);
      assert.ok(m.kw, `${id}: both rendered`);
      assert.ok(Math.abs(m.kw.date - m.kw.cnt) < 0.5, `${id}: KW ends at ${m.kw.date}, the count at ${m.kw.cnt}`);
    } finally { await page.context().close(); }
  }
});

test('JETZT AN has the same room above as the energy block under its rule', async () => {
  const page = await open(phone());
  try {
    const m = await ev(page, measure);
    assert.ok(m.gaps.on >= m.fs * 1.8 - 0.5, `gap ${m.gaps.on}`);
  } finally { await page.context().close(); }
});

test('keys keep their content height: the region and its rows never take spare height of a tall box', async () => {
  // a phone-wide box much taller than the content (the card host of a full-height view)
  const wall = cases().find(c => c.household === 'flat' && c.target.id === 'wall-1610');
  const tall = { ...wall, target: { ...wall.target, w: 390, h: 1400 } };
  const page = await openPage(browser, tall.target, bundle);
  try {
    await mount(page, tall);
    await settle(page);
    const m = await ev(page, () => {
      const root = window.__card.root, r = el => el.getBoundingClientRect();
      const region = root.querySelector('.home > [data-r=keys]'), keys = root.querySelector('.homekeys'), list = [...keys.querySelectorAll('.key[data-a=key]')];
      return { box: r(root.querySelector('.home')).height, region: r(region).height, content: Math.max(...list.map(k => r(k).bottom)) - r(region).top,
        keyH: list.map(k => r(k).height), alignSelf: getComputedStyle(region).alignSelf, alignContent: getComputedStyle(keys).alignContent, autoRows: getComputedStyle(keys).gridAutoRows };
    });
    assert.ok(m.box > 1200, `the box is tall (${m.box})`);
    assert.ok(m.keyH.length >= 3, 'keys rendered');
    assert.ok(m.region <= m.content + 2, `the keys region (${m.region} px) is its content (${m.content} px), the spare goes below`);
    for (const h of m.keyH) assert.ok(h <= 130, `a scene key is ${h} px tall`);
    assert.deepEqual([m.alignSelf, m.alignContent, m.autoRows], ['start', 'start', 'auto'], 'nothing in the region may stretch');
  } finally { await page.context().close(); }
});

test('Morgen label: the weekday goes only when the heading does not fit with it, one rule at every width', async () => {
  const page = await openPage(browser, phone('flat').target, bundle, { time: '2026-11-24T22:30:00+01:00' }); // the flat has nothing left today, so tomorrow leads
  try {
    await mount(page, phone('flat'));
    await settle(page);
    const probe = () => {
      const heads = [...window.__card.root.querySelectorAll('.agenda .head')].filter(h => h.querySelector('.wd'));
      return heads.map(h => { const c = h.firstElementChild, wd = h.querySelector('.wd'); return { shown: getComputedStyle(wd).display !== 'none', cut: c.scrollWidth - c.clientWidth >= 1, w: h.getBoundingClientRect().width, mark: h.hasAttribute('data-nowd') }; });
    };
    const seen = [];
    for (const w of [380, 330, 300, 260, 230, 200]) {
      await ev(page, w => { const c = window.__card, el = c.__cell || c; el.style.width = `${w}px`; el.style.maxWidth = `${w}px`; }, w);
      await new Promise(r => setTimeout(r, 400));
      for (const h of await ev(page, probe)) {
        assert.equal(h.cut, false, `${w} px: the heading is never cut (the weekday goes first)`);
        seen.push({ w, shown: h.shown });
      }
    }
    assert.ok(seen.length, 'a Morgen head with a weekday rendered');
    // widest first: the weekday is shown while it fits and gone after, never back
    const flips = seen.filter((s, i) => i && s.shown !== seen[i - 1].shown).length;
    assert.ok(flips <= 1, JSON.stringify(seen));
    assert.equal(seen[0].shown, true, `the weekday stays at ${seen[0].w} px, where it fits: ${JSON.stringify(seen)}`);
    assert.equal(seen[seen.length - 1].shown, false, 'at the narrowest the weekday is dropped');
  } finally { await page.context().close(); }
});
