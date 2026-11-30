// The screen matrix of spec §12.2: the single source of every size a render or guard run visits.
// Other files (tests/layout.mjs, tests/a11y.mjs, tests/harness.test.mjs) import SCREENS and never repeat a size.
//
// Screen = { id, host, screen, note, viewports: Viewport[] }
//   host    'ha' (HA shell), 'wall' (card owns the page), 'editor' (card editor preview)
//   screen  the data-screen the card is expected to pick: 'ha' | 'wall' | 'tv' | 'eink'
// Viewport = { w, h, dpr?, zoom?, insets?, visual?, columns?, sidebar?, mode?, themes?, grey?, keyboardOnly?, sheet? }
//   dpr         device pixel ratio (default 1)
//   zoom        page zoom factor; the card sees a CSS viewport of w / zoom by h / zoom
//   insets      safe-area insets in px { top, right, bottom, left }
//   visual      visual viewport size { w, h } when it differs from the layout viewport (iPad URL bar)
//   columns     section columns of the HA shell (sections mode) or masonry columns (mode 'masonry')
//   sidebar     'full' (256 px), 'collapsed' (56 px) or 'none'
//   mode        HA shell view type: 'sections' (default) or 'masonry'
//   themes      HA shell themes to render; default ['light', 'dark']; 'garish' is the third-party theme
//   sheet       a bottom sheet is open while measuring
//   grey, keyboardOnly  e-ink greyscale rendering, TV input without pointer
// The HA shell honours mode, columns, sidebar, theme, insets, zoom and sheet. dpr, visual, grey and keyboardOnly belong to
// the wall host: the page that owns them (browser context, emulation) applies them, the shell ignores them.
// A screen with `sequence: true` is visited in order within one page, with no reload (rotation).

const HA = ['light', 'dark']
const WALL = ['grafit']

export const SCREENS = [
  { id: 'ha-phone', host: 'ha', screen: 'ha', note: '56 px header, sections 1 column, light and dark',
    viewports: [{ w: 390, h: 844, columns: 1, sidebar: 'none', themes: HA }] },
  { id: 'ha-phone-small', host: 'ha', screen: 'ha', note: 'HA shell',
    viewports: [{ w: 320, h: 568, columns: 1, sidebar: 'none', themes: HA }] },
  { id: 'ha-phone-land', host: 'ha', screen: 'ha', note: 'HA shell',
    viewports: [{ w: 844, h: 390, columns: 2, sidebar: 'none', themes: HA }] },
  { id: 'ha-phone-notch', host: 'ha', screen: 'ha', note: 'viewport-fit=cover simulated, bottom sheet open',
    viewports: [
      { w: 393, h: 852, columns: 1, sidebar: 'none', themes: HA, sheet: true, insets: { top: 59, right: 0, bottom: 34, left: 0 } },
      { w: 852, h: 393, columns: 2, sidebar: 'none', themes: HA, sheet: true, insets: { top: 0, right: 59, bottom: 0, left: 59 } },
    ] },
  { id: 'ha-zoom', host: 'ha', screen: 'ha', note: '200 % page zoom, text scaling case',
    viewports: [
      { w: 390, h: 844, zoom: 2, columns: 1, sidebar: 'none', themes: HA },
      { w: 1440, h: 900, zoom: 2, columns: 2, sidebar: 'full', themes: HA },
    ] },
  { id: 'ha-tablet-p', host: 'ha', screen: 'ha', note: 'sidebar collapsed, 2 columns',
    viewports: [{ w: 820, h: 1180, columns: 2, sidebar: 'collapsed', themes: HA }] },
  { id: 'ha-tablet-l', host: 'ha', screen: 'ha', note: 'sidebar, 3 columns',
    viewports: [{ w: 1180, h: 820, columns: 3, sidebar: 'full', themes: HA }] },
  { id: 'ha-desktop', host: 'ha', screen: 'ha', note: 'sidebar 256, 4 columns; cards at 3, 6, 9, 12 columns and rows 1 to 6',
    viewports: [{ w: 1440, h: 900, columns: 4, sidebar: 'full', themes: [...HA, 'garish'] }],
    cardColumns: [3, 6, 9, 12], cardRows: [1, 2, 3, 4, 5, 6] },
  { id: 'ha-masonry', host: 'ha', screen: 'ha', note: 'masonry 3 columns',
    viewports: [{ w: 1440, h: 900, columns: 3, sidebar: 'full', mode: 'masonry', themes: HA }] },
  { id: 'editor', host: 'editor', screen: 'ha', note: 'card editor preview',
    viewports: [{ w: 560, h: 800, themes: HA }] },
  { id: 'wall-1610', host: 'wall', screen: 'wall', note: 'v1 character reference (guard 9)',
    viewports: [{ w: 1280, h: 800, themes: WALL }] },
  { id: 'wall-169', host: 'wall', screen: 'wall', note: 'wall',
    viewports: [{ w: 1424, h: 800, themes: WALL }, { w: 1920, h: 1080, themes: WALL }] },
  { id: 'wall-43', host: 'wall', screen: 'wall', note: 'wall',
    viewports: [{ w: 1024, h: 768, themes: WALL }, { w: 1280, h: 960, themes: WALL }] },
  { id: 'wall-p', host: 'wall', screen: 'wall', note: 'wall portrait (tall)',
    viewports: [{ w: 800, h: 1280, themes: WALL }, { w: 768, h: 1024, themes: WALL }, { w: 960, h: 1280, themes: WALL }] },
  { id: 'wall-rotate', host: 'wall', screen: 'wall', sequence: true, note: 'rotation relayout, no reload',
    viewports: [{ w: 1280, h: 800, themes: WALL }, { w: 800, h: 1280, themes: WALL }, { w: 1280, h: 800, themes: WALL }] },
  { id: 'wall-ipad-safe', host: 'wall', screen: 'wall', note: 'safe area and moving viewport (URL bar shown and hidden)',
    viewports: [
      { w: 1180, h: 820, themes: WALL, insets: { top: 20, right: 0, bottom: 20, left: 0 }, visual: { w: 1180, h: 750 } },
      { w: 1180, h: 820, themes: WALL, insets: { top: 20, right: 0, bottom: 20, left: 0 }, visual: { w: 1180, h: 820 } },
    ] },
  { id: 'tv', host: 'wall', screen: 'tv', note: 'keyboard only',
    viewports: [{ w: 1920, h: 1080, dpr: 2, themes: WALL, keyboardOnly: true }, { w: 3840, h: 2160, themes: WALL, keyboardOnly: true }] },
  { id: 'eink', host: 'wall', screen: 'eink', note: 'grey',
    viewports: [{ w: 758, h: 1024, themes: ['eink'], grey: true }, { w: 800, h: 480, themes: ['eink'], grey: true }] },
]

// Flat list of every render target: one entry per screen, viewport and theme.
export function targets() {
  const out = []
  for (const s of SCREENS) s.viewports.forEach((v, i) => {
    for (const theme of v.themes || HA) {
      out.push({ key: `${s.id}#${i}:${theme}`, id: s.id, host: s.host, screen: s.screen, theme, ...v })
    }
  })
  return out
}

// Shell URL query for an HA target (the page is tests/harness/ha-shell.html).
export function shellQuery(t) {
  const q = new URLSearchParams({ mode: t.mode || 'sections', cols: String(t.columns || 1), sidebar: t.sidebar || 'none', theme: t.theme })
  if (t.zoom) q.set('zoom', String(t.zoom))
  if (t.sheet) q.set('sheet', '1')
  if (t.insets) q.set('inset', [t.insets.top, t.insets.right, t.insets.bottom, t.insets.left].join(','))
  return q.toString()
}
