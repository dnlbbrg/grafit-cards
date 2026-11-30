// ---------- Security kinds (contracts section 10.1, spec section 5): lock, alarm, contact, presence, alarm-sensor, siren,
// doorbell, camera. Registrations plus the two sheet actions of the lock and alarm word rows. Cameras are never auto
// shown (classify auto 'view') and the plan drops them with `cameras: false` (13-household), so nothing to gate here.
// Needs at call time: entityName, hm, esc, attr, moreInfo.

// a lock or alarm that asks for a code is answered by HA's more-info dialog, never by a blind service call
const secCode = (cls, st) => !!(cls.caps && cls.caps.code) || !!attr(st, 'code_format');

// "seit 5 Min." for an ISO time (the shared phrase of 44-kind-cover), '' when it does not parse
const secAgo = kindSince;

const SEC_LOCK = { locked: 'kind.lock.closed', unlocked: 'kind.lock.open_state', open: 'kind.lock.open_state', opening: 'kind.lock.open_state', jammed: 'kind.lock.jammed',
  locking: 'kind.lock.locking', unlocking: 'kind.lock.unlocking' };
const SEC_ALARM = { disarmed: 'kind.alarm.disarmed', arming: 'kind.alarm.arming', pending: 'kind.alarm.pending',
  disarming: 'kind.alarm.disarming', triggered: 'kind.alarm.triggered' };
const SEC_CAMERA = { idle: 'kind.camera.idle', streaming: 'kind.camera.streaming', recording: 'kind.camera.recording' };

// the state word of each kind without the time part; null keeps the generic word
const SEC_WORD = {
  lock: (kctx, st) => SEC_LOCK[st.state] && kctx.t(SEC_LOCK[st.state]),
  alarm: (kctx, st) => {
    if (SEC_ALARM[st.state]) return kctx.t(SEC_ALARM[st.state]);
    const mode = /^armed_(.+)$/.exec(st.state);
    return mode ? kctx.t('kind.alarm.armed', { mode: kctx.t(`kind.alarm.mode_${mode[1]}`) }) : null;
  },
  contact: (kctx, st) => (st.state === 'on' ? kctx.t('kind.contact.open') : st.state === 'off' ? kctx.t('kind.contact.closed') : null),
  'alarm-sensor': (kctx, st) => (st.state === 'on' ? kctx.t(attr(st, 'device_class') === 'problem' ? 'kind.alarm_sensor.fault' : 'kind.alarm_sensor.alarm') : st.state === 'off' ? kctx.t('kind.alarm_sensor.ok') : null),
  presence: (kctx, st) => (st.state === 'on' ? kctx.t('kind.presence.on') : st.state === 'off' ? kctx.t('kind.presence.off') : null),
  doorbell: (kctx, st) => secAgo(kctx, st.state) || kctx.t('kind.doorbell.none'),
  camera: (kctx, st) => (SEC_CAMERA[st.state] ? kctx.t(SEC_CAMERA[st.state]) : secAgo(kctx, st.state) || null),
};
// the kinds whose key shows how long the state has held
const SEC_SINCE = new Set(['contact', 'lock']);

// the model part of a security kind: state word, LED and the code rules (a configured tap is left alone)
function secModel(kind) {
  return (kctx, base, cls, st) => {
    if (!st || st.state === 'unavailable') return {};
    const word = SEC_WORD[kind] && SEC_WORD[kind](kctx, st), out = {};
    if (word) {
      const ago = SEC_SINCE.has(kind) ? secAgo(kctx, st.last_changed) : '';
      out.state = ago ? `${word} · ${ago}` : word;
    }
    // a probe fault is not a security alarm: the key shows it in the error tone (keys.css .err)
    if (kind === 'alarm-sensor' && st.state === 'on' && attr(st, 'device_class') === 'problem') out.error = true;
    if (kind === 'doorbell') out.unknown = false;   // an event entity that never fired is "never", not "unknown"
    if (kind === 'lock') {
      out.on = st.state === 'unlocked' || st.state === 'open';
      if (secCode(cls, st) && base.tap.type === 'service' && base.tap.domain === 'lock') { out.tap = { type: 'more-info' }; out.confirm = null; }
    }
    if (kind === 'alarm') {
      out.on = st.state !== 'disarmed';
      if (base.tap.type === 'sheet') out.confirm = null;   // the tap opens the sheet, the arm modes are chosen there
      if (secCode(cls, st) && base.tap.type === 'sheet') out.tap = { type: 'more-info' };
    }
    if (kind === 'siren' && base.confirm) out.confirm = st.state === 'on' ? 'kind.siren.off' : 'kind.siren.on';
    return out;
  };
}

function secWords(kctx, id, cls, st) {
  if (secCode(cls, st)) return [];
  const tt = kctx.t;
  if (cls.kind === 'lock') {
    // the state is said by the state line of the sheet; the buttons are verbs: only the action that changes the state is
    // offered (no check mark on a verb), while the lock moves or jams both stay plain and usable
    const open = st.state === 'unlocked' || st.state === 'open', shut = st.state === 'locked';
    const opts = [['lock', 'kind.lock.lock', 'lock'], ['unlock', 'kind.lock.unlock', 'lock-open']].filter(([v]) => !(shut && v === 'lock') && !(open && v === 'unlock'));
    if (cls.caps.openLock) opts.push(['open', 'kind.lock.open', 'lock-open']);
    // the label names the group for assistive tech only: the title and the tile already say "lock"
    return [{ id, label: tt('kind.lock.label'), hideLabel: true, action: 'sec-lock', actions: true, options: opts.map(([value, key, glyph]) => ({ value, text: tt(key), glyph, showText: true })) }];
  }
  if (cls.kind === 'alarm') {
    const cur = st.state === 'disarmed' ? 'disarm' : String(st.state).replace(/^armed_/, '');
    const opts = [['disarm', tt('kind.alarm.disarmed')], ...cls.caps.armModes.map(m => [m, tt(`kind.alarm.mode_${m}`)])];
    return [{ id, label: tt('kind.alarm.label'), action: 'sec-alarm', options: opts.map(([value, text]) => ({ value, text, on: value === cur })) }];
  }
  return [];
}

// one sheet for all: the state word with its age as the state line, the word row of lock and alarm, the camera still, the more-info line
function secSheet(kctx, id, cls, st) {
  const title = entityName(kctx.hass, id, null, null);
  if (kindIsDown(st)) return kindDownSheet(kctx, id, title, st);
  const word = (SEC_WORD[cls.kind] && SEC_WORD[cls.kind](kctx, st)) || entityState(kctx.hass, id, kctx);
  const ago = secAgo(kctx, cls.kind === 'doorbell' || cls.domain === 'image' ? st.state : st.last_changed);
  const model = { id, title, cap: word, since: ago === word ? '' : ago, words: secWords(kctx, id, cls, st), moreInfo: id };
  if (cls.kind === 'lock' && (st.state === 'unlocked' || st.state === 'open')) model.warn = true;   // an open lock is the unsafe state: the head tile says so
  if (cls.kind === 'doorbell') Object.assign(model, { cap: '', since: '', rows: [{ fig: word, text: kctx.t('kind.doorbell.label') }] });   // the time is the value, labelled
  const pic = attr(st, 'entity_picture');
  // shortcut: the still is shown once per open, upgrade to a 10 s refresh when the element has a visibility timer
  if (cls.kind === 'camera' && typeof pic === 'string' && pic.charAt(0) === '/' && pic.charAt(1) !== '/') model.html = `<img class="sh-still" src="${esc(pic)}" alt="">`;
  return model;
}

for (const kind of ['lock', 'alarm', 'contact', 'presence', 'alarm-sensor', 'siren', 'doorbell', 'camera']) {
  KEY_KINDS[kind] = { model: secModel(kind), sheet: secSheet };
}

// the sheet word rows: the value is checked against a table, never passed on as a service name
const SEC_LOCK_SVC = { lock: 'lock', unlock: 'unlock', open: 'open' };
const SEC_ALARM_SVC = { disarm: 'alarm_disarm', home: 'alarm_arm_home', away: 'alarm_arm_away', night: 'alarm_arm_night',
  vacation: 'alarm_arm_vacation', custom_bypass: 'alarm_arm_custom_bypass' };
Object.assign(GrafitElement.prototype.actions, {
  'sec-lock'(p, el) { if (SEC_LOCK_SVC[p] && el.dataset.e) this.call('lock', SEC_LOCK_SVC[p], { entity_id: el.dataset.e }); },
  'sec-alarm'(p, el) { if (SEC_ALARM_SVC[p] && el.dataset.e) this.call('alarm_control_panel', SEC_ALARM_SVC[p], { entity_id: el.dataset.e }); },
});
