// The card editor in HA's edit dialog fills the dialog. HA sizes the dialog content to the editor's own width (editor and
// preview are two `flex: 1 1 0` columns of a shrink-wrapped row, measured in HA: key editor 409 px, room editor 490 px, content
// 846 px against 1008 px), so a form with short helper lines left a strip of the 1024 px dialog empty. The shared form editor
// has a minimum width where the dialog shows both columns, on the phone nothing may overflow.
// Stand-in dialog: the measured HA structure (1024 px wide dialog, content row of two flex 1 1 0 columns). Key and room editor,
// light and dark, phone and desktop. Run: node --test tests/key-editor-width-browser.test.mjs   (needs headless Chromium, builds the card)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadChromium, ROOT } from '../tools/demo-lib.mjs';

let browser, code;
before(async () => {
  const bundle = join(mkdtempSync(join(tmpdir(), 'gc-keyedw-')), 'grafit-card.js');
  execFileSync('python3', [`${ROOT}tools/build-card.py`, '--out', bundle, '--code-gzip-kb', '999'], { stdio: 'ignore' });
  code = readFileSync(bundle, 'utf8');
  browser = await (await loadChromium()).launch({ headless: true });
});
after(async () => { if (browser) await browser.close(); });

for (const [vw, dialogW] of [[390, 390], [1440, 1024]]) for (const dark of [false, true]) for (const tag of ['grafit-key', 'grafit-room']) {
  test(`edit dialog: the ${tag} editor fills the dialog (${vw}px wide, ${dark ? 'dark' : 'light'})`, async () => {
    const ctx = await browser.newContext({ viewport: { width: vw, height: 800 }, colorScheme: dark ? 'dark' : 'light', timezoneId: 'Europe/Berlin', locale: 'de-DE' });
    const page = await ctx.newPage();
    await page.setContent(`<!doctype html><meta charset="utf-8"><body style="margin:0">
      <div id="dlg" style="box-sizing:border-box;width:${dialogW}px;min-width:${dialogW}px;max-width:100vw;padding:8px">
      <div id="content" style="display:flex;flex-direction:${vw < 1000 ? 'column' : 'row'};width:fit-content;max-width:100%">
      <div id="ed" style="flex:1 1 0;min-width:0;padding:0 10px"></div><div id="pv" style="flex:1 1 0;min-width:0;padding:0 14px"><div style="width:470px;max-width:100%;height:60px"></div></div></div></div></body>`);
    await page.addScriptTag({ content: code });
    const r = await page.evaluate(tag => {
      const el = customElements.get(tag).getConfigElement();
      document.getElementById('ed').append(el);
      const R = e => Math.round(e.getBoundingClientRect().width);
      const ed = document.getElementById('ed').getBoundingClientRect(), pad = parseFloat(getComputedStyle(document.getElementById('ed')).paddingRight);
      return { overflow: Math.round(el.getBoundingClientRect().right - (ed.right - pad)), editor: R(el), content: R(document.getElementById('content')), dialog: R(document.getElementById('dlg')), scroll: document.documentElement.scrollWidth };
    }, tag);
    await ctx.close();
    // the switches and fields end at the column edge the tabs end at, never under the preview pane
    assert.ok(r.overflow <= 0, `editor stays inside its column: ${JSON.stringify(r)}`);
    if (vw >= 1000) {
      // content = the dialog less its padding, as in the room card editor (1008 of 1024 px)
      assert.ok(r.content >= dialogW - 16, `content fills the dialog: ${JSON.stringify(r)}`);
    } else {
      assert.ok(r.scroll <= vw, `no horizontal overflow on the phone: ${JSON.stringify(r)}`);
      assert.ok(r.editor <= vw, `editor fits the phone: ${JSON.stringify(r)}`);
    }
  });
}
