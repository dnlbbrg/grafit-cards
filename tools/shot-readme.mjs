#!/usr/bin/env node
// The README screenshots that tools/shot.mjs cannot take: the setup wizard, arrange mode and the "Ohne Raum" card. Everything runs on the
// generated demo household (family, German) in headless Chromium with the built bundle; no token, no Home Assistant. Each file is recorded in
// out/render-manifest.json (path, sha256, command, demo).
//
//   node tools/shot-readme.mjs <wizard|arrange|no-room> <out.png> [step, wizard only, 1 to 4, default 2]
//   HA_URL=<base> HA_TOKEN_FILE=<file> node tools/shot-readme.mjs <wizard|arrange> <out.png> [step] --ha <dashboard url path>
//
// --ha takes wizard and arrange on a real Home Assistant instead, with its own buttons, switches and pickers: a Grafit dashboard of a Home
// Assistant that holds only the demo household (German, light theme, the same viewport as without --ha, the clock pinned to 12:30 today).
// The wizard opens through ?grafit-setup and is never finished; arrange starts through the dashboard editor's "Anordnen" and is never saved.
// The token file is read once and never printed.
// wizard    the first-run dialog on a step (default 2, keys at the top of Home) beside its live preview, as tests/setup-wizard-browser.test.mjs opens it
// arrange   the Rooms view with the arrange bar at the bottom, as tests/arrange-bar-browser.test.mjs starts it
// no-room   the Rooms view of the family house plus two devices that have no area, cropped to the "Ohne Raum" card
import { readFileSync } from 'node:fs'
import { loadChromium, ROOT, recordRender } from './demo-lib.mjs'
import { openHa, generate, mountView } from '../tests/lib/ha-sections.mjs'
import { HA_STANDIN } from '../tests/lib/ha-standin.mjs'

const argv = process.argv.slice(2), haAt = argv.indexOf('--ha')
const DASH = haAt >= 0 ? argv.splice(haAt, 2)[1] : null
const [what, out, stepArg] = argv
const STEP = Number(stepArg || 2)
if (!['wizard', 'arrange', 'no-room'].includes(what) || !out || (haAt >= 0 && (!DASH || what === 'no-room' || !process.env.HA_URL || !process.env.HA_TOKEN_FILE))) {
  console.error('usage: shot-readme.mjs <wizard|arrange|no-room> <out.png> [step]\n       HA_URL=<base> HA_TOKEN_FILE=<file> shot-readme.mjs <wizard|arrange> <out.png> [step] --ha <dashboard url path>'); process.exit(2)
}
const bundle = `${ROOT}dist/grafit-card.js`
const AT = '2026-11-23T12:30:00+01:00'

// two things of the family house that sit in no room: a garden lamp and a terrace outlet (demo data, added in the page before the strategy reads the house)
const LOOSE = () => {
  const add = (id, state, attributes) => HOUSES.family.entities.push({ id, state, attributes })
  add('light.garden_lamp', 'on', { friendly_name: 'Gartenlampe', supported_color_modes: ['brightness'], brightness: 180, supported_features: 0 })
  add('switch.terrace_outlet', 'off', { friendly_name: 'Terrassensteckdose', device_class: 'outlet' })
}

// 12:30 today in Europe/Berlin, as an instant: the calendars and the forecast of a real Home Assistant are laid out from today
function todayAt(hhmm) {
  const now = new Date(), day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin' }).format(now)
  const off = new Intl.DateTimeFormat('en-US', { timeZone: 'Europe/Berlin', timeZoneName: 'longOffset' }).formatToParts(now).find(p => p.type === 'timeZoneName').value.replace('GMT', '') || '+00:00'
  return new Date(`${day}T${hhmm}:00${off}`)
}

// a page of the real Home Assistant, logged in with the token, German, light theme, the sidebar always hidden, so no user name or avatar of the instance shows
async function haPage(browser, { w, h, sidebar, wizard }) {
  const base = process.env.HA_URL.replace(/\/+$/, ''), token = readFileSync(process.env.HA_TOKEN_FILE, 'utf8').trim()
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, locale: 'de-DE', timezoneId: 'Europe/Berlin', deviceScaleFactor: 1.5, colorScheme: 'light' })
  await ctx.addInitScript(([t, u, dash, side, wiz]) => {
    localStorage.setItem('hassTokens', JSON.stringify({ access_token: t, token_type: 'Bearer', expires_in: 1e9, hassUrl: u, clientId: `${u}/`, expires: Date.now() + 1e12, refresh_token: '' }))
    localStorage.setItem('selectedLanguage', JSON.stringify('de'))
    localStorage.setItem('selectedTheme', JSON.stringify({ theme: 'default', dark: false }))
    localStorage.setItem('dockedSidebar', JSON.stringify(side))
    // the wizard opens on its own on a dashboard that was never set up: only the wizard shot wants it
    if (!wiz) sessionStorage.setItem('grafit-setup-later:' + dash, '1')
  }, [token, base, DASH, sidebar, !!wizard])
  await ctx.clock.setFixedTime(todayAt('12:30'))
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', e => errors.push(String(e).split('\n')[0]))
  page.__errors = errors
  return { page, base }
}

async function shootHa(browser) {
  if (what === 'wizard') {
    const { page, base } = await haPage(browser, { w: 1100, h: 760, sidebar: 'always_hidden', wizard: true })
    await page.goto(`${base}/${DASH}/home?grafit-setup`)
    const d = 'grafit-setup-dialog', at = n => page.locator(`${d} .sd[data-step="${n}"] .sd-c > *`).first().waitFor({ timeout: 30000 })
    await page.locator(`${d} .sd-c > *`).first().waitFor({ timeout: 45000 })
    // the start page ("Los geht's") and every step up to STEP, clicked like a person does
    for (let n = 1; n <= STEP; n++) { await page.locator(`${d} .sd-f [data-a="next"]`).click(); await at(n) }
    await page.mouse.move(2, 2)
    await page.waitForTimeout(2500)
    await page.screenshot({ path: out })
    return page.__errors
  }
  const { page, base } = await haPage(browser, { w: 1100, h: 820, sidebar: 'always_hidden' })
  await page.goto(`${base}/${DASH}/rooms`)
  await page.locator('grafit-room').first().waitFor({ timeout: 45000 })
  await page.waitForTimeout(2500)
  // the edit button gets a click event without pointer and focus: a hovered or focused button keeps its tooltip open over the shot
  await page.getByRole('button', { name: 'Dashboard bearbeiten' }).dispatchEvent('click')
  await page.locator('grafit-strategy-editor [data-a="arrange"]').click()
  await page.locator('grafit-arrange-bar').waitFor({ timeout: 15000 })
  await page.mouse.move(2, 2)
  await page.waitForTimeout(1500)
  await page.screenshot({ path: out })
  return page.__errors
}

const browser = await (await loadChromium()).launch({ headless: true })
try {
  if (DASH) {
    const errors = await shootHa(browser)
    if (errors.length) console.log('page errors:\n' + [...new Set(errors)].join('\n'))
  } else if (what === 'wizard') {
    const ctx = await browser.newContext({ viewport: { width: 1100, height: 760 }, locale: 'de-DE', timezoneId: 'Europe/Berlin', deviceScaleFactor: 1.5 })
    const page = await ctx.newPage()
    await page.clock.setFixedTime(new Date(AT))
    await page.goto('http://localhost/', { waitUntil: 'commit' }).catch(() => {})
    await page.route('**/*', r => r.fulfill({ contentType: 'text/html', body: '<!doctype html><meta charset="utf-8"><body style="margin:0;background:#f4f4f4">' }))
    await page.goto('http://wiz.test/grafit-dash/home')
    await page.addScriptTag({ content: HA_STANDIN })
    await page.addScriptTag({ content: readFileSync(bundle, 'utf8') })
    await page.evaluate(() => {
      // the colours of Home Assistant's default light theme: the primary button, the dividers and the text of its controls take them
      document.documentElement.style.cssText = '--primary-color:#03a9f4;--text-primary-color:#fff;--primary-text-color:#212121;--secondary-text-color:#727272;--divider-color:#e0e0e0;--secondary-background-color:#e5e5e5;--card-background-color:#fff'
      const hass = new HouseWorld('family', { now: new Date('2026-11-23T11:30:00Z'), user: 'admin' }).hass
      hass.user = { is_admin: true, name: 'T' }
      hass.callWS = async msg => (msg.type === 'lovelace/config' ? { strategy: { type: 'custom:grafit', palette: 'ha' }, title: 'Zuhause' } : {})
      history.pushState({ dialog: 'grafit-setup-dialog' }, '')
      const d = document.createElement('grafit-setup-dialog')
      document.body.appendChild(d); d.hass = hass; d.showDialog({ urlPath: 'grafit-dash' })
      window.__d = d
    })
    await page.waitForFunction(() => window.__d.shadowRoot && window.__d.shadowRoot.querySelector('.sd-c') && window.__d.shadowRoot.querySelector('.sd-c').children.length, null, { timeout: 15000 })
    // the wizard opens on its start page; "Los geht's" leads to step 1
    await page.evaluate(() => [...window.__d.shadowRoot.querySelectorAll('button')].find(b => /Los geht/.test(b.textContent)).click())
    await page.waitForFunction(() => /Schritt 1/.test(window.__d.shadowRoot.querySelector('.sd-step').textContent))
    for (let n = 2; n <= STEP; n++) {
      await page.evaluate(() => [...window.__d.shadowRoot.querySelectorAll('button')].find(b => /Weiter/.test(b.textContent)).click())
      await page.waitForFunction(k => new RegExp(`Schritt ${k}`).test(window.__d.shadowRoot.querySelector('.sd-step').textContent), n)
    }
    await page.waitForTimeout(2500)
    await page.screenshot({ path: out })
  } else {
    const page = await openHa(browser, { w: what === 'arrange' ? 1100 : 1280, h: what === 'arrange' ? 820 : 1100, sidebar: 'none', bundle })
    await page.clock.setFixedTime(new Date(AT))
    if (what === 'no-room') await page.evaluate(`(${LOOSE})()`)
    const view = await generate(page, { house: 'family', view: 'rooms' })
    if (what === 'arrange') {
      await page.evaluate(() => {
        history.replaceState(null, '', '/lovelace/rooms' + location.search)   // the query keeps the demo switch
        const h = window.__hass
        h.panels = { lovelace: { component_name: 'lovelace' } }
        h.callWS = async msg => (msg.type === 'lovelace/config' ? { strategy: { type: 'custom:grafit', palette: 'light', setup: 1 }, title: 'Zuhause' } : {})
        if (!customElements.get('grafit-arrange-bar')) customElements.define('grafit-arrange-bar', GrafitArrangeBar)
        Arrange.cards = () => [{ _cfg: {} }]
      })
      await mountView(page, view, 2500)
      await page.evaluate(() => Arrange.start({ hass: window.__hass }))
      await page.waitForTimeout(1200)
      await page.screenshot({ path: out })
    } else {
      await mountView(page, view, 2500)
      const box = await page.evaluate(() => {
        // the cards sit in a columns container's shadow root: walk down through every shadow root to the room card
        const rooms = [], walk = n => { if (n.tagName === 'GRAFIT-ROOM') rooms.push(n); for (const c of [...n.children, ...(n.shadowRoot ? n.shadowRoot.children : [])]) walk(c) }
        window.__ha.cards.forEach(walk)
        const card = rooms.find(c => c.shadowRoot && /Ohne Raum/.test(c.shadowRoot.textContent))
        if (!card) throw new Error('no "Ohne Raum" card on the Rooms view')
        card.scrollIntoView({ block: 'center' })
        const r = card.getBoundingClientRect()
        return { x: r.left, y: r.top, width: r.width, height: r.height }
      })
      await page.waitForTimeout(500)
      const pad = 24
      await page.screenshot({ path: out, clip: { x: Math.max(0, box.x - pad), y: Math.max(0, box.y - pad), width: box.width + 2 * pad, height: box.height + 2 * pad } })
    }
    if (page.__errors.length) console.log('page errors:\n' + [...new Set(page.__errors)].join('\n'))
  }
  // demo: true also with --ha, which runs on a Home Assistant that holds only the demo household
  recordRender(out, `${DASH ? 'HA_URL=<base> HA_TOKEN_FILE=<file> ' : ''}node tools/shot-readme.mjs ${what} ${out}${stepArg ? ` ${stepArg}` : ''}${DASH ? ` --ha ${DASH}` : ''}`)
  console.log(out)
} finally { await browser.close() }
