// ---------- low batteries: one list for the attention line, the battery sheet, the house glance and the System view ----------
// Pure list builder plus the sheet. Needs at call time: batteryLevel, BATTERY_LOW_PCT, batteryGauges, batterySkip, batteryDev, attr,
// unitJoin, numText, esc, LEX, t, plural (CORE); keyClean (40-key, optional), glyph (06-glyphs), Sheet, SHEET_NOW (42-sheet), ICON.

// every entity that can be a battery: plan entities with a battery reading or kind, plus the plan's own low list (no exclusion here)
function batteryIds(plan, hass) {
  const ents = plan?.entities || {}, states = hass?.states || {};
  return [...new Set([...Object.keys(ents).filter(id => ents[id].kind === 'battery' || batteryLevel(id, states[id]) !== null), ...(plan?.system?.lowBattery || [])])].sort();
}

// the room name of a battery: the plan's area, else the registry's (own, else its device's)
function batteryArea(plan, hass, id) {
  const re = hass.entities?.[id] || {}, a = plan?.entities?.[id]?.area_id || re.area_id || hass.devices?.[re.device_id]?.area_id;
  const rooms = plan?.rooms || {}, room = rooms[a] || Object.values(rooms).find(r => r?.merged?.includes(a));
  return a ? room?.name || hass.areas?.[a]?.name || '' : '';
}

// the battery words of both languages and the status words a device name loses ("Haustür Batterie" is "Haustür"); tags, serials and plus signs go too
function batteryStrip(s) {
  let out = String(s).replace(/\[[^\]]*\]/g, ' ')
    .replace(/\b(?:0x\w{4,}|(?=[A-Z\d]*\d{4})[A-Z\d]{8,})\b/g, ' ')
    .replace(/\+(?=\s|$)/g, ' ');
  for (const l of ['de', 'en']) out = out.replace(LEX[l].batteryWords, ' ');
  return out.replace(/\(\s*\)/g, ' ').replace(/(?:(?:^|[\s\-:_·,]+)(?:fast\s+leer|leer|niedrig|schwach|low|empty))+[\s\-:_·,]*$/i, '').replace(/\s+/g, ' ').replace(/^[\s\-:_·,]+|[\s\-:_·,]+$/g, '');
}

// the name a person reads: a configured name as it is, else the device, friendly, registry or object name without battery words and the area word
function batteryName(plan, hass, ids, areaName, dev) {
  const id = ids[0], cfg = ids.map(x => plan?.entities?.[x]?.cfg?.name).find(Boolean);
  const cands = [dev?.name_by_user || dev?.name, attr(hass?.states?.[id], 'friendly_name'), hass?.entities?.[id]?.name, id.replace(/^[^.]*\.|_(?:plus|low)\b/g, '').replace(/_/g, ' ')].filter(Boolean);
  const name = cands.map(batteryStrip).find(Boolean);
  if (cfg || !name) return cfg || cands[0].replace(/\[[^\]]*\]|\+/g, '').trim() || id;
  const n = (areaName && typeof keyClean === 'function' && keyClean(name, areaName)) || name;
  return n[0].toUpperCase() + n.slice(1);
}

// the battery type from Battery Notes ("CR2032", "2× AAA"), '' when unknown
function batteryType(hass, ids) {
  const v = ids.map(id => {
    const a = k => attr(hass?.states?.[id], 'battery_' + k), q = numOf(a('quantity'));
    return String(a('type_and_quantity') || (a('type') ? (q > 1 ? `${q}× ` : '') + a('type') : '')).trim().replace(/^(\d+)\s*[x×]\s*/, '$1× ');
  }).find(Boolean);
  return v?.length < 25 ? v : '';
}

// the low batteries as one row per device, weakest first (live from the states, never from the plan's snapshot)
function lowBatteries(plan, hass, lng) {
  if (!plan || !hass) return [];
  const states = hass.states || {}, gauges = batteryGauges(plan.home?.energy), groups = {}, out = [];
  for (const id of batteryIds(plan, hass)) {
    const st = states[id], level = batteryLevel(id, st), src = attr(st, 'source_entity_id');
    if (level !== null) (groups[batteryDev(hass, id) || (src ? batteryDev(hass, src) || src : id)] ||= []).push({ id, level, binary: id.startsWith('binary_sensor.'), notes: hass?.entities?.[id]?.platform === 'battery_notes' });
  }
  for (const [key, m] of Object.entries(groups)) {
    // numeric first, then the weakest, a Battery Notes twin after the device's own sensor, then id order; a numeric reading decides over a binary
    m.sort((a, b) => a.binary - b.binary || a.level - b.level || a.notes - b.notes || a.id.localeCompare(b.id));
    const binary = m[0].binary, level = binary ? 0 : m[0].level;
    if ((binary ? m[0].level > 0 : level >= BATTERY_LOW_PCT) || m.some(x => batterySkip(hass, x.id, gauges))) continue;
    const ids = m.map(x => x.id), area = ids.map(x => batteryArea(plan, hass, x)).find(Boolean) || '';
    out.push({ id: ids[0], ids, name: batteryName(plan, hass, ids, area, hass.devices?.[key]), area, level, binary, type: batteryType(hass, ids) });
  }
  return out.sort((a, b) => a.level - b.level || a.name.localeCompare(b.name, lng || undefined) || a.id.localeCompare(b.id));
}

const batteryValue = (b, lng) => (b.binary ? t('battery.low', undefined, lng) : unitJoin(numText(String(Math.floor(b.level))), '%'));
const batteryLabel = b => [b.name, b.area, b.type].filter(Boolean).join(' · ');

function batteryListHtml(ctx, list) {
  if (!list.length) return `<p class="bt-empty">${esc(ctx.t('battery.none'))}</p>`;
  const sp = (c, x) => (x ? `<span class="bt-${c}">${esc(x)}</span>` : '');
  const row = b => {
    const value = batteryValue(b, ctx.lng);
    return `<li><button type="button" class="bt-row" data-a="sheet-more" data-p="${esc(b.id)}" aria-label="${esc([b.name, b.area, value, b.type && ctx.t('battery.type', { type: b.type })].filter(Boolean).join(', '))}">`
      + `<span class="bt-tx">${sp('n', b.name)}${b.area || b.type ? `<span class="bt-s">${sp('a', b.area)}${sp('ty', b.type)}</span>` : ''}</span>${sp('v', value)}<span class="bt-go" aria-hidden="true">${ICON.chevR}</span></button></li>`;
  };
  return `<ul class="bt-list">${list.map(row).join('')}</ul>`;
}

function batterySheet(ctx) {
  const list = lowBatteries(ctx.plan, ctx.hass, ctx.lng);
  return { id: 'batteries', title: list.length ? ctx.plural('attn.batteries_low', list.length) : ctx.t('battery.title_none'),
    cap: list.length ? ctx.t('battery.cap', { pct: unitJoin(BATTERY_LOW_PCT, '%') }) : '', glyph: glyph('battery'), warn: list.length > 0, html: batteryListHtml(ctx, list) };
}

function batteryOpen(owner) {
  const c = owner.ctx;
  if (!c || !c.plan || c.screen === 'eink') return;
  owner.open(batterySheet(c));
}

// an open battery sheet follows every render of its owner
function batteryFollow(owner) {
  if (typeof Sheet === 'undefined' || !Sheet.isOpen() || SHEET_NOW.owner !== owner || !SHEET_NOW.model || SHEET_NOW.model.id !== 'batteries') return;
  Sheet.update(owner, batterySheet(owner.ctx));
}
