// Battery strings (en), namespace battery, and the demo names of the sensors household batteries.
Object.assign(STRINGS.en, {
  'battery.cap': 'Below {pct} charge, weakest first',
  'battery.title_none': 'Batteries',
  'battery.low': 'low',
  'battery.none': 'No battery is low.',
  'battery.list': 'Low batteries',
  'demo.sensors.motion': 'Motion sensor {area}',
  'demo.sensors.motion_battery': 'Motion sensor {area} battery',
  'demo.sensors.smoke_battery': 'Smoke detector {area} battery low',
  'demo.sensors.door_battery': 'Door contact {area} battery',
  'battery.type': 'Battery: {type}',
  'demo.sensors.pusher': 'Button pusher',
  'demo.sensors.dev_battery': '{device} battery',
  'demo.sensors.station': 'Power station {n}',
  'demo.sensors.soc_total': 'Battery total SoC',
  'demo.sensors.rain': 'Pool weather rain',
});
// the battery words a device name loses ("Front door battery" is "Front door")
Object.assign(LEX.en, {
  batteryWords: /(?<![\p{L}\p{N}])battery(?:\s+(?:level|state|status|charge|percentage|percent))?(?![\p{L}\p{N}])/giu,
});
