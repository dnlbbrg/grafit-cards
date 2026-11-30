// Word lists of the energy detection (13-household.js). Matching data, not viewer text.
Object.assign(LEX.en, {
  // words that only say what a battery sensor measures: dropped from a gauge label
  energyNoise: /(?:charge and discharge power|state of charge|charge level|battery power|battery|power|soc):?/gi,
  // id tokens that do not tell two batteries apart: dropped when a state of charge sensor is paired by name stem
  // a power sensor whose name also says one of these is never a solar plant (word path, no energy prefs)
  energyNotSolar: /battery|storage|akku|batterie|house|home|consumption|usage|haus|verbrauch/i,
  energyStemNoise: ['power', 'soc', 'energy', 'rate', 'charge', 'discharge', 'level', 'state', 'from', 'to', 'in', 'out'],
});

Object.assign(STRINGS.en, { 'energy.origin': 'Origin' });
