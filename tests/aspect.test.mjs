// The v1 `aspect` key (spec 12.4): accepted, ignored. Every value gives the same config, the same mount and the same
// fluid box as no value. Run: node --test tests/aspect.test.mjs
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { boot, windows } from './lib/host-env.mjs';

after(() => windows.forEach(w => w.close()));
const ASPECT_VALUES = ['16:10', '16:9', '4:3', 'auto', 'bogus', 42, null];
const json = x => JSON.stringify(x);

test('normalizeConfig accepts every aspect value without an error and the result equals the config without it', () => {
  const { ev } = boot();
  // the migration note says the key was dropped; nothing else differs and nothing is reported unknown
  const norm = ev('raw => { const c = normalizeConfig(raw); const n = c.notes; c.notes = null; return [c, n]; }');
  const base = json(norm({})[0]);
  for (const aspect of ASPECT_VALUES) {
    const [cfg, notes] = norm({ aspect });
    assert.equal(json(cfg), base, `aspect ${aspect}`);
    assert.ok(notes.includes('aspect'), `aspect ${aspect} is noted as dropped`);
    assert.deepEqual([...cfg.unknown], [], `aspect ${aspect} is not unknown`);
  }
});

test('a card host in a column gets the same markup and style for every aspect value', () => {
  const shape = el => json({ host: el.getAttribute('style'), frame: [el.frame.className, el.frame.getAttribute('style')],
    screen: [el.screenEl.className, el.screenEl.getAttribute('style')] });
  const base = shape(boot().make({ display: 'card' }));
  for (const aspect of ASPECT_VALUES) assert.equal(shape(boot().make({ display: 'card', aspect })), base, `aspect ${aspect}`);
});

test('the wall fills the same fluid box at every window ratio, whatever the aspect says', () => {
  for (const [w, h] of [[1280, 800], [1920, 1080], [1024, 768], [800, 1280], [768, 1024]]) {
    const frame = aspect => {
      const el = boot({ viewport: { w, h, x: 0, y: 0 } }).make({ display: 'wall', ...(aspect === undefined ? {} : { aspect }) });
      const s = el.frame.style;
      return { box: [s.left, s.top, s.width, s.height], cls: el.screenEl.className };
    };
    const base = frame(undefined);
    assert.deepEqual(base.box, ['0px', '0px', `${w - 8}px`, `${h - 8}px`], `${w}x${h} fills the viewport at 1:1`);
    for (const aspect of ASPECT_VALUES) assert.deepEqual(frame(aspect), base, `${w}x${h} aspect ${aspect}`);
  }
});

test('no host scales: no transform or zoom on the frame, the screen or the overlay for any aspect and mode', () => {
  for (const display of ['card', 'panel', 'wall']) for (const aspect of ASPECT_VALUES) {
    const el = boot().make({ display, aspect });
    el.fit();
    const css = [el.host, el.frame, el.screenEl].map(n => n.getAttribute('style') || '').join(';');
    assert.doesNotMatch(css, /transform|zoom|scale/, `${display} ${aspect}`);
  }
});

test('the screen carries no canvas class: the aspect picks nothing', () => {
  const el = boot().make({ display: 'wall', aspect: '4:3' });
  assert.doesNotMatch(el.screenEl.className, /\ba-(1610|169|43)\b/);
  for (const aspect of ASPECT_VALUES) assert.equal(boot().make({ display: 'card', aspect }).canvasSize().cls, el.canvasSize().cls, `aspect ${aspect}`);
});

test('a config change that only touches the aspect does not mount again', () => {
  const t = boot();
  const el = t.make({ display: 'wall', aspect: '16:9' });
  let mounts = 0;
  el.remount = () => { mounts++; };
  for (const aspect of ASPECT_VALUES) { el._cfg = t.ev('normalizeConfig')({ display: 'wall', aspect }); el.onResize(); }
  assert.equal(mounts, 0);
});
