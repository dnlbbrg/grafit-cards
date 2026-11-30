// The local times of day the guards run at, one per day phase of the card (phase_times defaults: morning 05:00, day 10:00,
// evening 17:00, night 23:00). The card reads new Date(), so a tool that does not fix the page clock shows whatever
// phase the wall clock happens to be in. Europe/Berlin, 2026-11-24 (CET, no clock change near it).
export const TZ = 'Europe/Berlin'
export const TIMES = {
  morning: '2026-11-24T07:00:00+01:00',
  day: '2026-11-24T12:00:00+01:00',
  evening: '2026-11-24T19:00:00+01:00',
  night: '2026-11-25T01:00:00+01:00',
}
export const DEFAULT_TIME = 'day'

// fixes the page clock at the time of a phase; timers keep running, only Date and performance.now stand still
export async function freezeClock(page, phase = DEFAULT_TIME) {
  if (!TIMES[phase]) throw new Error(`unknown clock phase ${phase}`)
  await page.clock.setFixedTime(new Date(TIMES[phase]))
}
