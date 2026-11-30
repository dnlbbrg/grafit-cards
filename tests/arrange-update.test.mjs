// Arrange.update is wired where hass arrives (18-base `set hass`): a hass update with a non-admin user ends arrange mode, and nothing happens while it is off.
// Run: node --test tests/arrange-update.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadSrc, stubContext } from './lib/load.mjs';

const calls = [];
const ctx = stubContext({
  location: { pathname: '/lovelace/home' },
  demoSwitch: () => null,
  document: { documentElement: { style: { removeProperty() {} } }, createElement: () => ({ remove() {} }) },
  GBase: class {},
});
const S = loadSrc(['02-config', '11-registry', '18-base', '87b-arrange'], ['Arrange', 'GrafitElement'], ctx);
const { Arrange, GrafitElement } = S;

// a card without the DOM: the hass setter only needs the demo key and _setHass
const card = () => { const el = Object.create(GrafitElement.prototype); el._demoKey = null; el._setHass = h => calls.push(h); return el; };
const arrangeOn = () => Object.assign(Arrange, { on: true, phase: 'arranging', _off: [() => {}], bar: null });

test('arrange on: a hass update with a non-admin user stops arrange mode, an admin keeps it', () => {
  const el = card();
  arrangeOn();
  el.hass = { user: { is_admin: true }, states: {} };
  assert.equal(Arrange.on, true, 'an admin stays in arrange mode');
  el.hass = { user: { is_admin: false }, states: {} };
  assert.equal(Arrange.on, false);
  assert.equal(Arrange.phase, 'idle');
});

test('arrange off: a hass update does nothing to Arrange', () => {
  const el = card();
  Object.assign(Arrange, { on: false, phase: 'idle' });
  let seen = 0;
  const update = Arrange.update;
  Arrange.update = () => { seen++; };
  try { el.hass = { user: { is_admin: false }, states: {} }; } finally { Arrange.update = update; }
  assert.equal(seen, 0);
  assert.equal(Arrange.phase, 'idle');
});

test('a bare element without Arrange in scope takes a hass update', () => {
  const bare = loadSrc(['02-config', '11-registry', '18-base'], ['GrafitElement'], stubContext({ demoSwitch: () => null, GBase: class {} }));
  const el = Object.create(bare.GrafitElement.prototype);
  el._demoKey = null; el._setHass = () => {};
  el.hass = { states: {} };
});
