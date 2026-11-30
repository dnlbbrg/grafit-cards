// The regions of a card in rank order, as tests/a11y.mjs expects Tab to walk them.
// spec 4.1: the home card's regions in rank order (masthead, attention, lead, keys, on, ...); the nav line comes first
export const HOME_RANK = ['head', 'masthead', 'attn', 'lead', 'keys', 'on', 'also', 'foot']
// the legacy v1 shell (flat and v1 demos) has its own regions in its own visual order. The night view (nacht) replaces the
// agenda and the scenes by the tomorrow block (tmr) and the house state (hs) and ends in the day ruler (day), so those
// sit in the same slots; a view never has both of a pair.
export const LEGACY_RANK = ['head', 'clock', 'agenda', 'tmr', 'scenes', 'hs', 'controls', 'day', 'energy']
