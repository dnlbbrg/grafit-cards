// ---------- people: one list for the people sheet (masthead clause, house glance) ----------
// Pure list builder plus the sheet. Needs at call time: attr, esc, t, sentOff (16-sentence), sentence (16-sentence), glyph (06-glyphs),
// Sheet, SHEET_NOW (42-sheet), ICON.

// the masthead fact keys that speak about people (16-sentence.js SENT_RANK.masthead)
const PEOPLE_FACTS = new Set(['all_home', 'person_away', 'persons_away']);
// a picture is used only as a local path or an http(s) URL; protocol-relative, javascript:, data: and the rest fall back to initials
const PEOPLE_PIC = /^(?:\/(?!\/)|https?:\/\/)/i;

// the first letter or digit of the first and the last word, '?' when there is none
function peopleInitials(name) {
  const first = w => Array.from(w).find(ch => /[\p{L}\p{N}]/u.test(ch)),
    words = String(name ?? '').split(/\s+/).filter(w => /[\p{L}\p{N}]/u.test(w));
  if (!words.length) return '?';
  return (first(words[0]) + (words.length > 1 ? first(words[words.length - 1]) : '')).toLocaleUpperCase();
}

// the word a viewer reads for a person state: Home, Away, or the zone's name (HA writes the zone name into the state itself)
function peoplePlace(hass, state, lng) {
  if (state === 'home') return t('kind.person.home', undefined, lng);
  if (state === 'not_home') return t('kind.person.away', undefined, lng);
  return attr(hass?.states?.['zone.' + state], 'friendly_name') || state;
}

// the persons the house knows a place for, home first, then by name (live from the states, never from the plan's snapshot)
function peopleList(plan, hass, lng) {
  if (!plan || !hass) return [];
  const out = [];
  for (const id of new Set(plan.home?.persons || [])) {
    const st = hass.states?.[id];
    if (sentOff(st)) continue;
    const name = [plan.entities?.[id]?.cfg?.name, attr(st, 'friendly_name'), hass.entities?.[id]?.name, id.replace(/^[^.]*\./, '').replace(/_/g, ' ')]
      .map(x => (x == null ? '' : String(x).trim())).find(Boolean) || id;
    const pic = attr(st, 'entity_picture');
    out.push({ id, name, home: st.state === 'home', place: peoplePlace(hass, st.state, lng), pic: typeof pic === 'string' && PEOPLE_PIC.test(pic) ? pic : '', initials: peopleInitials(name) });
  }
  return out.sort((a, b) => b.home - a.home || a.name.localeCompare(b.name, lng || undefined) || a.id.localeCompare(b.id));
}

// the initials always sit under the picture: a picture that fails to load draws nothing and leaves them visible
function peopleListHtml(ctx, list) {
  if (!list.length) return `<p class="pp-empty">${esc(ctx.t('people.none'))}</p>`;
  const row = p => `<li><button type="button" class="pp-row" data-a="sheet-more" data-p="${esc(p.id)}" aria-label="${esc(p.name + ', ' + p.place)}">`
    + `<span class="pp-av" aria-hidden="true"><span class="pp-in">${esc(p.initials)}</span>${p.pic ? `<img src="${esc(p.pic)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">` : ''}</span>`
    + `<span class="pp-tx"><span class="pp-n">${esc(p.name)}</span><span class="pp-s">${esc(p.place)}</span></span>`
    + `<span class="pp-go" aria-hidden="true">${ICON.chevR}</span></button></li>`;
  return `<ul class="pp-list">${list.map(row).join('')}</ul>`;
}

function peopleSheet(ctx) {
  const list = peopleList(ctx.plan, ctx.hass, ctx.lng), n = list.filter(p => p.home).length;
  return { id: 'people', title: ctx.t('people.title'), cap: list.length ? ctx.t('glance.house.people_home', { n, total: list.length }) : '', glyph: glyph('person'), warn: false, html: peopleListHtml(ctx, list) };
}

function peopleOpen(owner) {
  const c = owner.ctx;
  if (!c || !c.plan || c.screen === 'eink') return;
  owner.open(peopleSheet(c));
}

// an open people sheet follows every render of its owner
function peopleFollow(owner) {
  if (typeof Sheet === 'undefined' || !Sheet.isOpen() || SHEET_NOW.owner !== owner || !SHEET_NOW.model || SHEET_NOW.model.id !== 'people') return;
  Sheet.update(owner, peopleSheet(owner.ctx));
}

// the masthead sentence split so that only the people clause is the tap target; text is the same as sentence(lng, 'masthead', facts)
function mastPeopleSplit(lng, facts) {
  const top = [...(facts || [])].sort((a, b) => a.rank - b.rank).slice(0, 3);
  const people = sentence(lng, 'masthead', top.filter(f => PEOPLE_FACTS.has(f.key))), rest = sentence(lng, 'masthead', top.filter(f => !PEOPLE_FACTS.has(f.key)));
  return { people, rest, text: [people, rest].filter(Boolean).join(' ') };
}
