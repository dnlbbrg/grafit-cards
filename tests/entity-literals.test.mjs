// The card source carries no entity id of a household: only the demo files may name entities, everything else reads
// them from the configuration. Run: node --test tests/entity-literals.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const dir = new URL('../card/src/', import.meta.url);
const DOMAINS = 'sensor|binary_sensor|light|switch|cover|media_player|calendar|weather|script|scene|input_boolean|input_select|input_number|input_text|input_datetime|input_button|person|timer|automation|lock|camera|number|fan|plant|remote';
const ENTITY = new RegExp(`['"\`](?:${DOMAINS})\\.[a-z0-9_]+['"\`]`, 'g');
// a literal whose object_id is a service name is no entity; sun.sun is the one built-in entity every Home Assistant has
const SERVICES = new Set(['turn_on', 'turn_off', 'toggle', 'open_cover', 'close_cover', 'stop_cover', 'set_cover_position', 'volume_set', 'volume_mute', 'volume_up', 'volume_down', 'media_play', 'media_pause', 'media_play_pause', 'media_stop', 'media_next_track', 'media_previous_track', 'select_source', 'play_media', 'shuffle_set', 'repeat_set', 'lock', 'unlock', 'trigger', 'reload', 'press', 'select_option', 'set_value']);
const isEntity = lit => { const id = lit.slice(1, -1); return id !== 'sun.sun' && !SERVICES.has(id.split('.')[1]); };
const ALLOWED = ['07-demo-config.js', '08-demo.js']; // the fictional demo household
const isDemoFile = f => ALLOWED.includes(f) || f.startsWith('08-house-'); // the demo households hold invented ids
const files = readdirSync(dir).filter(f => f.endsWith('.js') && !isDemoFile(f));

test('card source outside the demo files holds no quoted entity id', () => {
  const found = [];
  for (const f of files) {
    readFileSync(new URL(f, dir), 'utf8').split('\n').forEach((line, i) => {
      for (const m of line.matchAll(ENTITY)) if (isEntity(m[0])) found.push(`${f}:${i + 1}: ${m[0]}`);
    });
  }
  assert.deepEqual(found, []);
});

test('the scan bites: a quoted id is found, a service name and a domain check are not', () => {
  assert.ok(isEntity(`x('light.kitchen')`.match(ENTITY)[0]));
  assert.equal(isEntity(`x('light.turn_on')`.match(ENTITY)[0]), false);
  assert.equal(`id.startsWith('light.')`.match(ENTITY), null);
});
