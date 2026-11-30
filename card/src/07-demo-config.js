// ---------- the demo household as a normal card config (invented names, demo entity ids) ----------
const DEMO_CONFIG = {
  weather: 'weather.demo_kueste',
  temperature_outside: ['sensor.demo_aussen'],
  temperature_inside: 'sensor.demo_innen',
  door: 'binary_sensor.demo_haustuer',
  calendars: [
    { entity: 'calendar.demo_familie', name: 'Familie', mark: 'filled' },
    { entity: 'calendar.demo_ben', name: 'Ben', mark: 'accent' },
    { entity: 'calendar.demo_haus', name: 'Haus', mark: 'outline', waste: true },
  ],
  holiday_calendar: 'calendar.demo_feiertage',
  scenes: [
    { entity: 'script.demo_guten_morgen', name: 'Guten Morgen', sub: 'Kaffee · Radio · Rollo', icon: 'morgen', phases: ['morning'] },
    { entity: 'scene.demo_abend', name: 'Abend', sub: 'Stehlampe · Lichterkette', icon: 'abend', phases: ['day', 'evening'] },
    { entity: 'script.demo_ich_bin_weg', name: 'Ich bin weg', sub: 'Mit Bestätigung', icon: 'weg', confirm: 'Licht und Musik aus?' },
  ],
  lights: [
    { entity: 'light.demo_esstisch', name: 'Esstisch' },
    { entity: 'light.demo_wohnzimmer', name: 'Wohnzimmer' },
    { entity: 'light.demo_stehlampe', name: 'Stehlampe' },
  ],
  cover: { entity: 'cover.demo_terrasse', name: 'Terrasse' },
  media_player: 'media_player.demo_kueche',
  favorites: [
    { name: 'Küstenwelle', meta: 'Nordsee', source: 'Küstenwelle' },
    { name: 'Radio Leuchtturm', meta: 'Pop und Nachrichten', source: 'Radio Leuchtturm' },
    { name: 'Hafenfunk', meta: 'Jazz', source: 'Hafenfunk' },
    { name: 'Gute Musik', kind: 'playlist', source: 'Gute Musik' },
    { name: 'Lieblinge', kind: 'playlist', source: 'Lieblinge' },
    { name: 'Familienmix', kind: 'playlist', source: 'Familienmix' },
  ],
  volume_start: 0.16,
  night_entity: 'input_boolean.demo_nacht',
  alarm: 'sensor.demo_wecker',
  wake_time: '06:45',
  night: {
    scene: 'script.demo_gute_nacht',
    checks: ['cover.demo_terrasse', 'light.demo_erdgeschoss', 'cover.demo_garage', 'switch.demo_lichterkette'],
  },
  warnings: { current: 'sensor.demo_warnung_aktuell', advance: 'sensor.demo_warnung_vorab' },
  energy: {
    home: 'sensor.demo_verbrauch', grid: 'sensor.demo_netz',
    solar: [{ entity: 'sensor.demo_solar_dach', name: 'Dach' }, { entity: 'sensor.demo_solar_balkon', name: 'Balkon' }, { entity: 'sensor.demo_solar_zaun', name: 'Zaun' }],
    battery: 'sensor.demo_akku_leistung', battery_soc: 'sensor.demo_akku_soc',
    batteries: ['sensor.demo_akku_1', 'sensor.demo_akku_2', 'sensor.demo_akku_3'],
  },
};
