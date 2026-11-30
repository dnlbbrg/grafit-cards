// One surface for every Grafit card, full width lists, one row grid in the energy card, one inset for text and hairlines,
// equal top and bottom padding, a balanced media card with one rhythm of section heads.
// Run: node --test tests/card-surface.test.mjs   (needs headless Chromium, builds the card)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadChromium, ROOT } from '../tools/demo-lib.mjs';
import { openPage, mount, settle } from './lib/layout-matrix.mjs';

let browser, bundle;
before(async () => {
  bundle = join(mkdtempSync(join(tmpdir(), 'gc-surface-')), 'grafit-card.js');
  execFileSync('python3', [`${ROOT}tools/build-card.py`, '--out', bundle, '--code-gzip-kb', '999'], { stdio: 'ignore' });
  browser = await (await loadChromium()).launch({ headless: true });
});
after(async () => { if (browser) await browser.close(); });

const SIZES = [[390, 'light'], [390, 'dark'], [700, 'light'], [1440, 'light'], [1440, 'dark']];
const MIX = [
  { tag: 'grafit-card', section: 0 },
  { tag: 'grafit-glance', section: 0, conf: { topic: 'now' } },
  { tag: 'grafit-room', section: 0, conf: { area: 'living' } },
  { tag: 'grafit-glance', section: 0, conf: { topic: 'security' } },
  { tag: 'grafit-glance', section: 0, conf: { topic: 'energy' } },
  { tag: 'grafit-media', section: 0, conf: {} },
];

// every card of the mix mounted in one column; fn runs in the page with the card elements
async function measure(w, theme, fn, household = 'longnames') {
  const target = { key: `surface-${w}-${theme}`, id: 'surface', host: 'ha', screen: 'ha', theme, w, h: 900, columns: 1, sections: 1, sidebar: 'none' };
  const page = await openPage(browser, target, bundle);
  try {
    await mount(page, { household, target, palette: 'grafit', phase: 'day', mix: MIX, key: target.key });
    await settle(page);
    return await page.evaluate(fn);
  } finally { await page.context().close(); }
}

for (const [w, theme] of SIZES) {
  test(`surface at ${w} px ${theme}: every Grafit card has the same fill, edge and radius`, async () => {
    const s = await measure(w, theme, () => window.__cards.map(e => {
      const c = getComputedStyle(e);
      return { tag: e.localName, bg: c.backgroundColor, radius: c.borderRadius, shadow: c.boxShadow, border: c.borderTopWidth, surface: e.getAttribute('data-surface') };
    }));
    assert.equal(s.length, MIX.length);
    for (const c of s) assert.ok(c.shadow !== 'none' || c.border !== '0px', `${c.tag} has an edge`);
    assert.equal(new Set(s.map(c => JSON.stringify([c.bg, c.radius, c.shadow, c.border]))).size, 1, JSON.stringify(s));
  });

  test(`glance at ${w} px ${theme}: a short list spans the card, hairlines start at the text, bottom padding equals top padding`, async () => {
    const g = await measure(w, theme, () => [...window.__cards].filter(e => e.localName === 'grafit-glance').map(e => {
      const r = e.getBoundingClientRect(), root = e.shadowRoot, sec = root.querySelector('.glance'), h = root.querySelector('.gh');
      const lis = [...root.querySelectorAll('.gr:not(.gdays) li')].filter(l => !l.classList.contains('gmore'));
      const x = lis.length ? lis[0].getBoundingClientRect() : null, n = lis.length ? { left: Math.min(...lis.filter(l => !l.classList.contains('gsub')).map(l => l.querySelector('.gn').getBoundingClientRect().left)) } : null;
      const lastText = [...root.querySelectorAll('.glance .gn, .glance .gv, .glance .gl, .glance .ge, .glance .gk .key')].map(t => t.getBoundingClientRect().bottom).reduce((a, b) => Math.max(a, b), 0);
      return { topic: sec.className, left: x && Math.min(...lis.map(l => l.getBoundingClientRect().left)) - r.left, text: n && n.left - r.left, right: x && r.right - Math.max(...lis.map(l => l.getBoundingClientRect().right)), title: h.getBoundingClientRect().left - r.left,
        shortW: root.querySelector('.glance > .gr.gshort') ? root.querySelector('.glance > .gr.gshort').getBoundingClientRect().width / h.getBoundingClientRect().width : null,
        pt: h.getBoundingClientRect().top - r.top, pb: r.bottom - lastText, keys: !!root.querySelector('.gk') };
    }));
    for (const x of g) {
      if (x.left !== null) {
        assert.ok(Math.abs(x.left - x.text) <= 1, `${x.topic}: hairline at ${x.left}, text at ${x.text}`);
        assert.ok(Math.abs(x.left - x.title) <= 1, `${x.topic}: text at the title edge ${x.left} ${x.title}`);
        assert.ok(Math.abs(x.left - x.right) <= 1, `${x.topic}: hairline ends at the padding ${x.left} vs ${x.right}`);
      }
      if (x.shortW !== null) assert.ok(x.shortW > .99, `${x.topic}: a short list spans the card (${x.shortW})`);
      if (!x.keys) assert.ok(Math.abs(x.pb - x.pt) <= 4.5, `${x.topic}: bottom ${x.pb} against top ${x.pt}`);
    }
  });
}

for (const w of [700, 1024, 1440]) {
  test(`energy at ${w} px: the two lists share one row grid`, async () => {
    const e = await measure(w, 'light', () => {
      const root = window.__cards.find(c => c.shadowRoot.querySelector('.g-energy')).shadowRoot;
      const cols = root.querySelector('.gcols');
      const rows = [...cols.querySelectorAll(':scope > .gr > li, :scope > .gblock .gr > li')].map(l => { const b = l.getBoundingClientRect(); return { top: Math.round(b.top), h: Math.round(b.height), left: b.left }; });
      return { rows, n: cols.querySelectorAll(':scope > .gr, :scope > .gblock').length, cols: getComputedStyle(cols).gridTemplateColumns.split(' ').length };
    });
    const lefts = [...new Set(e.rows.map(r => Math.round(r.left)))];
    if (e.n === 2 && lefts.length === 2) {
      const a = e.rows.filter(r => Math.round(r.left) === lefts[0]), b = e.rows.filter(r => Math.round(r.left) === lefts[1]);
      for (let i = 0; i < Math.min(a.length, b.length); i++) assert.ok(Math.abs(a[i].top - b[i].top) <= 1, `row ${i}: ${a[i].top} vs ${b[i].top}`);
    }
  });
}

// the real house lists sixteen players: the list shows as many as the left column is tall, '+N' only for the rest
for (const w of [700, 1024, 1440]) {
  test(`media at ${w} px: sixteen players, the list ends within two block gaps of the left column`, async () => {
    const m = await measure(w, 'dark', async () => {
      const e = window.__cards.find(c => c.localName === 'grafit-media'), ids = e.players().map(p => p.id);
      for (let i = ids.length; i < 16; i++) { e._demo.put(`media_player.extra_${i}`, 'idle', { friendly_name: `Extra ${i}`, volume_level: 0.3, supported_features: 152461 }); ids.push(`media_player.extra_${i}`); }
      const main = e.st(e.mediaId());   // a cover makes the left column tall, as on the real house
      e._demo.put(main.entity_id, main.state, { ...main.attributes, entity_picture: 'data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 8 8%22%3E%3Crect width=%228%22 height=%228%22 fill=%22%23888%22/%3E%3C/svg%3E' });
      e._demo.snapshot(); e.hass = e._demo.api;
      e.setConfig({ type: 'custom:grafit-media', palette: 'grafit', players: ids });
      e.invalidate();
      await new Promise(r => setTimeout(r, 900));
      const root = e.shadowRoot, bottom = x => x.getBoundingClientRect().bottom, p = root.querySelector('.pcol'), b = root.querySelector('.both'), pl = root.querySelector('.pl');
      return { two: p.getBoundingClientRect().left > b.getBoundingClientRect().left + 100, both: bottom(b), list: bottom(pl.lastElementChild), rows: pl.querySelectorAll('button.it').length, fit: e._fitRows, prev: e._fitPrev, cls: p.className, more: !!pl.querySelector('.pmore') };
    });
    // the head of the right column shares the top line of the left one; one row of the list is 56 px, so a list may end a little short, never a block short
    if (m.two) { assert.ok(Math.abs(m.both - m.list) <= 24, `left ends at ${m.both}, the list at ${m.list} (${m.rows} rows)`+JSON.stringify(m)); assert.ok(m.rows > 6, JSON.stringify(m)); }
  });
}

for (const [w, theme] of [[390, 'dark'], [1440, 'dark']]) {
  test(`media at ${w} px ${theme}: the unfilled progress track is visible against the card`, async () => {
    const m = await measure(w, theme, () => {
      const root = window.__cards.find(c => c.localName === 'grafit-media').shadowRoot, bar = root.querySelector('.prog .bar');
      if (!bar) return null;
      const bg = getComputedStyle(bar).backgroundColor, card = getComputedStyle(window.__cards.find(c => c.localName === 'grafit-media')).backgroundColor;
      return { bg, card };
    }, 'family');
    assert.ok(m, 'the demo plays a track with a position');
    const rgba = s => { const n = s.match(/[\d.]+/g).map(Number); return s.startsWith('color(') ? [...n.slice(1, 4).map(v => v * 255), n[4] ?? 1] : n; }, lum = c => { const [r, g, b] = c.slice(0, 3).map(v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * b; };
    const card = rgba(m.card), t = rgba(m.bg), a = t.length > 3 ? t[3] : 1, mix = t.slice(0, 3).map((v, i) => v * a + card[i] * (1 - a));
    const x = lum(mix), y = lum(card), r = (Math.max(x, y) + .05) / (Math.min(x, y) + .05);
    assert.ok(r >= 1.8, `track ${m.bg} on ${m.card}: ${r.toFixed(2)}`);
  });
}

test('media at 390 px: every block under another one has a hairline, one gap from a head to its content', async () => {
  const m = await measure(390, 'dark', () => {
    const root = window.__cards.find(c => c.localName === 'grafit-media').shadowRoot;
    return ['.pcol', '.vcol', '.both'].map(sel => {
      const e = root.querySelector(sel), hd = e.querySelector('.hd'), next = hd.nextElementSibling, cs = getComputedStyle(e);
      return { sel, line: cs.borderTopWidth, pad: cs.paddingTop, gap: Math.round(next.getBoundingClientRect().top - hd.getBoundingClientRect().bottom) };
    });
  });
  assert.equal(new Set(m.map(x => x.line)).size, 1, JSON.stringify(m));
  assert.equal(m[0].line, '1px');
  assert.equal(new Set(m.map(x => x.pad)).size, 1, JSON.stringify(m));
  assert.equal(new Set(m.map(x => x.gap)).size, 1, JSON.stringify(m));
});

for (const [w, theme] of [[390, 'light'], [1440, 'dark']]) {
  test(`security keys at ${w} px ${theme}: one hairline border, no bottom band`, async () => {
    const k = await measure(w, theme, () => {
      const g = window.__cards.find(c => c.localName === 'grafit-glance' && c.shadowRoot.querySelector('.g-security, .gk .key'));
      return [...g.shadowRoot.querySelectorAll('.key[data-a=key]')].map(e => { const c = getComputedStyle(e); return [c.borderTopWidth, c.borderBottomWidth, c.borderBottomColor === c.borderTopColor]; });
    });
    assert.ok(k.length > 0, 'the security page shows keys');
    for (const x of k) assert.deepEqual(x, ['1px', '1px', true]);
  });
}

for (const w of [320, 390, 1200, 1280, 1440]) {
  test(`media at ${w} px: Aus is as wide as one step key, play is the filled primary key, one volume heading`, async () => {
    const m = await measure(w, 'light', () => {
      const root = window.__cards.find(c => c.localName === 'grafit-media').shadowRoot;
      const wd = e => e.getBoundingClientRect().width, steps = [...root.querySelectorAll('.both .stp .key')], off = root.querySelector('.both > .key[data-a=music-off]');
      const play = root.querySelector('.key[data-k=tr-play]'), next = root.querySelector('.key[data-k=tr-next]');
      const bg = e => getComputedStyle(e).backgroundColor;
      const cap = [...root.querySelectorAll('.vcol .hd .cap, .vcol .stp .cap')].map(e => e.textContent.trim());
      return { steps: steps.map(wd), off: wd(off), playBg: bg(play), nextBg: bg(next), cap, ...(() => {
        // the card's own content box (not its parent's). A head caption is in place when it starts at its column's left edge or ends at its column's right edge;
        // a column is the card's whole content box on a phone and one half of it on a wide card
        const box = root.querySelector('.v-media'), r = root.host.getBoundingClientRect(), cs = getComputedStyle(box);
        const left = r.left + parseFloat(cs.paddingLeft);
        const col = e => e.closest('.pcol, .vcol, .np, section, .mu').getBoundingClientRect();
        const caps = [...root.querySelectorAll('.hd .cap, .rh .cap')].filter(e => e.textContent.trim() && e.getClientRects().length);
        const stray = caps.map(e => ({ t: e.textContent.trim(), b: e.getBoundingClientRect(), c: col(e) })).filter(x => Math.abs(x.b.left - x.c.left) > 1.5 && Math.abs(x.b.right - x.c.right) > 1.5).map(x => `${x.t} ${Math.round(x.b.left)}-${Math.round(x.b.right)} in ${Math.round(x.c.left)}-${Math.round(x.c.right)}`);
        const first = root.querySelector('.stp .hd .cap');
        return { left, stray, capLeft: first.getBoundingClientRect().left, stpText: first.textContent.trim() };
      })() };
    });
    for (const x of m.steps) assert.ok(Math.abs(x - m.off) <= 1, `step ${x} vs Aus ${m.off}`);
    assert.notEqual(m.playBg, m.nextBg);
    assert.ok(Math.abs(m.capLeft - m.left) <= 1, `the step caption starts at the card's left content edge: ${m.capLeft} vs ${m.left}`);
    assert.deepEqual(m.stray, [], 'no caption text floats away from both edges of its column');
    assert.equal(m.stpText, 'Lautstärke ±3 % je Tipp');
    assert.equal(m.cap.filter(c => /^(Lautstärke|Volume)$/.test(c)).length, 1, m.cap.join('|'));
  });
}

for (const w of [390, 1280, 1440]) {
  test(`media at ${w} px: the step group holds Leiser and Lauter, power is its own key outside it`, async () => {
    const m = await measure(w, 'light', () => {
      const root = window.__cards.find(c => c.localName === 'grafit-media').shadowRoot, stp = root.querySelector('.both .stp');
      const acts = e => [...e.querySelectorAll('.key')].map(k => k.dataset.a + (k.dataset.p || ''));
      const off = root.querySelector('.both > .key[data-a=music-off]');
      return { grp: acts(stp), head: stp.querySelector('.hd').textContent, off: !!off, offIn: !!stp.querySelector('[data-a=music-off]'), visible: off && off.getBoundingClientRect().width > 0,
        // power sits beside the headed group, outside it, with the height of a step key; the heading spans only the step keys
        headR: stp.querySelector('.hd').getBoundingClientRect().right, offL: off.getBoundingClientRect().left, hOff: off.getBoundingClientRect().height, hStep: stp.querySelector('.key').getBoundingClientRect().height };
    });
    assert.deepEqual(m.grp, ['vol-1', 'vol1']);
    assert.match(m.head, /^(Lautstärke ±|Volume ±)/);
    assert.ok(m.off && !m.offIn && m.visible);
    assert.ok(m.headR <= m.offL + 1, `the volume heading reaches over the power key (${m.headR} > ${m.offL})`);
    assert.ok(Math.abs(m.hOff - m.hStep) <= 1, `power ${m.hOff} px vs step key ${m.hStep} px`);
  });
}
