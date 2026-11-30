// Word lists of the energy detection (13-household.js). Matching data, not viewer text.
Object.assign(LEX.de, {
  // words that only say what a battery sensor measures: dropped from a gauge label
  energyNoise: /(?:lade- und entladeleistung|ladezustand|ladestand|batterieleistung|batterie|battery|akku|speicher|leistung|power|soc|state of charge):?/gi,
  // id tokens that do not tell two batteries apart: dropped when a state of charge sensor is paired by name stem
  // a power sensor whose name also says one of these is never a solar plant (word path, no energy prefs)
  energyNotSolar: /batterie|akku|speicher|battery|haus|verbrauch|house|consumption/i,
  energyStemNoise: ['leistung', 'ladezustand'],
});

Object.assign(STRINGS.de, { 'energy.origin': 'Herkunft' });
