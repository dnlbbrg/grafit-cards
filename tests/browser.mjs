// DOM checks that need a real browser: each drives the built bundle through tools/shot.mjs and asserts on what it
// measures. Not part of `node --test tests/*.test.mjs` (it starts Chrome once per check and aspect, about 90 s).
// Run: python3 tools/build-card.py && node tests/browser.mjs
// The clock: every check names its phase with --phase, and the page clock is fixed at 12:00 Europe/Berlin (--at) so what
// the card draws besides the phase (the date, the clock digits) does not move with the hour of the run.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import strict from 'node:assert/strict';

const dir = mkdtempSync(join(tmpdir(), 'grafit-browser-'));
let aspect = '16:10'; // the aspect the running check opens (see the loop at the end)
const run = (args, js) => {
  const out = execFileSync('node', ['tools/shot.mjs', join(dir, 'x.png'), '--bundle', '--aspect', aspect, '--at', '2026-11-24T12:00:00+01:00', ...args, '--eval', js], { encoding: 'utf8' });
  const line = out.split('\n').find(l => l.startsWith('eval: '));
  if (!line) throw new Error(`no eval result:\n${out}`);
  return JSON.parse(line.slice(6));
};
const wait = 'const w = ms => new Promise(r => setTimeout(r, ms));';
const checks = {
  'no text line reaches past its column, in any phase': () => {
    for (const phase of ['morning', 'day', 'evening', 'night']) {
      const r = run(['--demo', '--view', 'now', '--phase', phase, '--fixture', 'tests/fixtures/long-text.js'], `${wait}
        await w(400);
        // each line of text must end inside the box that holds it, and every column inside its section
        const out = [];
        const rect = el => el.getBoundingClientRect();
        for (const el of card.root.querySelectorAll('.tx,.first h2,.first p,.row b,.row small,.tomorrow h3,.tomorrow p')) {
          const p = el.parentElement, a = rect(el), b = rect(p);
          if (a.width && a.right > b.right + 0.5) out.push(el.className || el.tagName, Math.round(a.right - b.right));
        }
        for (const col of card.root.querySelectorAll('.agenda,.tmr')) {
          const c = rect(col);
          // rows that do not fit wrap into a second column the list clips by design (ALLOW in tests/layout.mjs)
          // a line that an ellipsis box clips (overflow hidden, ending inside the column) is cut by design, not an overflow
          const clipped = el => { for (let a = el.parentElement; a && a !== col; a = a.parentElement) if (getComputedStyle(a).overflowX === 'hidden' && rect(a).right <= c.right + 0.5) return true; return false; };
          for (const el of col.querySelectorAll('*')) if (!el.closest('.rows') && rect(el).width && rect(el).right > c.right + 0.5 && !clipped(el)) out.push('col:' + (el.className || el.tagName));
        }
        return { out, lines: card.root.querySelectorAll('.tx').length };`);
      strict.ok(r.lines > 0, `${phase}: no meta line rendered, the fixture did not reach the agenda`);
      strict.deepEqual(r.out, [], `${phase}: text overflows its box`);
    }
  },
  'Musik keeps flush lists and a square cover': () => {
    const mu = run(['--demo', '--view', 'media', '--phase', 'day'], `${wait}
      const q = s => [...card.root.querySelectorAll(s)];
      // the demo players report no cover, so the card shows no cover box; a box that is there must be square
      const art = card.root.querySelector('.stage .art'), img = art && art.querySelector('img'), a = art ? art.getBoundingClientRect() : { width: 0, height: 0 };
      return { pad: q('.it').map(e => getComputedStyle(e).paddingLeft), w: Math.round(a.width), h: Math.round(a.height), fit: img && getComputedStyle(img).objectFit };`);
    strict.ok(mu.pad.length && mu.pad.every(p => p === '0px'), `Musik rows not flush: ${mu.pad}`);
    strict.equal(mu.w, mu.h, 'cover box is not square');
    if (mu.fit) strict.equal(mu.fit, 'contain');
  },
  'a 500 ms hold on a key opens its sheet': () => {
    const r = run(['--demo', '--view', 'now', '--phase', 'day'], `${wait}
      const k = card.root.querySelector('[data-hold]'), b = k.getBoundingClientRect();
      k.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true, clientX: b.left + 5, clientY: b.top + 5, button: 0 }));
      await w(700);
      const h2 = card.root.querySelector('.sheet h2');
      return { title: h2 && h2.textContent };`);
    strict.equal(r.title, 'Außer Haus');   // the demo household has one key with a hold, the scene "away"
  },
  'a 500 ms hold on a light key opens its sheet with the brightness control': () => {
    const r = run(['--demo', '--house', 'flat', '--view', 'now', '--phase', 'day'], `${wait}
      const k = card.root.querySelector('[data-hold^="light."]'), b = k.getBoundingClientRect();
      k.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true, clientX: b.left + 5, clientY: b.top + 5, button: 0 }));
      await w(700);
      const sh = card.root.querySelector('.sheet');
      return { title: sh && sh.querySelector('h2').textContent, text: sh ? sh.textContent : '' };`);
    strict.equal(r.title, 'Deckenlicht');
    strict.match(r.text, /Helligkeit/);
  },
  'dialogs scroll long text and hyphenate German': () => {
    const r = run(['--demo', '--view', 'now', '--phase', 'day'], `${wait}
      const q = s => card.root.querySelector(s), box = s => q(s).getBoundingClientRect();
      card.confirm({ cap: 'Termin', title: 'Hauptversammlungseinladungsbestätigungsverfahren', text: ${JSON.stringify('Ein sehr langer Text. '.repeat(120))}, list: Array.from({ length: 12 }, (_, i) => 'Zeile ' + i), keys: [['ov-close', 'Schließen', '']] });
      await w(900);
      const bd = q('.dlg .bd'), txt = q('.dlg p.txt'), k = box('.dlg .k'), dlg = box('.dlg');
      return { lang: q('.frame').lang, bd: { auto: getComputedStyle(bd).overflowY, contain: getComputedStyle(bd).overscrollBehaviorY, scrolls: bd.scrollHeight > bd.clientHeight + 4 },
        clamp: getComputedStyle(txt).webkitLineClamp, keysIn: k.bottom <= innerHeight && dlg.top >= 0 && dlg.bottom <= innerHeight, hy: getComputedStyle(q('.dlg h2')).hyphens, soft: q('.dlg h2').textContent.includes('\u00AD'), marked: q('.dlg h2').hasAttribute('data-hy') };`);
    strict.equal(r.lang, 'de');
    strict.equal(r.bd.auto, 'auto');
    strict.equal(r.bd.contain, 'contain');
    strict.ok(r.bd.scrolls, 'a long dialog text does not scroll');
    strict.equal(r.clamp, 'none', 'dialog text is clamped, the rest can never be read');
    strict.ok(r.keysIn, 'dialog keys leave the viewport');
    // fitWords hyphenates by hand: a title word wider than the dialog gets soft hyphens and data-hy, the browser's own hyphens stay manual
    strict.ok(r.marked && r.soft, 'a long German title word is not hyphenated');
    strict.equal(r.hy, 'manual');
  },
};

let failed = 0;
try {
  for (const a of ['16:10', '16:9', '4:3']) {
    aspect = a;
    for (const [name, fn] of Object.entries(checks)) {
      try { fn(); console.log(`ok   ${name} [${a}]`); } catch (e) { failed++; console.log(`FAIL ${name} [${a}]\n     ${e.message}`); }
    }
  }
} finally { rmSync(dir, { recursive: true, force: true }); }
process.exit(failed ? 1 : 0);
