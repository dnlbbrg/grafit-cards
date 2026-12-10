// Battery strings (de), namespace battery, and the demo names of the sensors household batteries.
Object.assign(STRINGS.de, {
  'battery.cap': 'Unter {pct} geladen, die schwächste zuerst',
  'battery.title_none': 'Batterien',
  'battery.low': 'schwach',
  'battery.none': 'Keine Batterie ist schwach.',
  'battery.list': 'Schwache Batterien',
  'demo.sensors.motion': 'Bewegungsmelder {area}',
  'demo.sensors.motion_battery': 'Bewegungsmelder {area} Batterie',
  'demo.sensors.smoke_battery': 'Rauchmelder {area} Batterie niedrig',
  'demo.sensors.door_battery': 'Türkontakt {area} Batterie',
  'battery.type': 'Batterie: {type}',
  'demo.sensors.pusher': 'Tastendrücker',
  'demo.sensors.dev_battery': '{device} Batterie',
  'demo.sensors.station': 'Powerstation {n}',
  'demo.sensors.soc_total': 'Hausakku SoC',
  'demo.sensors.rain': 'Pool Wetter Regen',
});
// the battery words a device name loses ("Haustür Batterie" is "Haustür"); the house storage ("Batteriespeicher") stays whole
Object.assign(LEX.de, {
  batteryWords: /(?<![\p{L}\p{N}])(?:(?:batterie|akku)(?:stand|ladung|zustand|status)?|ladezustand|ladestand)(?![\p{L}\p{N}])/giu,
});
