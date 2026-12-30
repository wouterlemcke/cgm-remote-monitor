'use strict';

function ageText (hours) {
  if (hours < 24) { return { text: '%1 h', params: [hours] }; }
  return { text: '%1 d %2 h', params: [Math.floor(hours / 24), hours % 24] };
}

/**
 * How far a sensor, infusion set or insulin fill is through its life.
 *
 * @param {number} age in hours
 * @param {{warn: number, urgent: number}} prefs the plugin's own limits, in hours
 */
function ageRow (age, prefs) {
  var row = {
    value: ageText(age)
    , fraction: Math.min(1, Math.max(0, age / prefs.urgent))
    , level: 'ok'
  };

  if (age >= prefs.urgent) {
    row.level = 'urgent';
    row.hint = { text: 'Replace now' };
  } else if (age >= prefs.warn) {
    row.level = 'warn';
    row.hint = { text: 'Time to replace' };
  } else {
    var left = ageText(Math.ceil(prefs.warn - age));
    row.hint = { text: 'Replace in %1', nested: left };
  }

  return row;
}

/** @param {number} percent remaining battery */
function batteryRow (percent, prefs) {
  return {
    value: { text: '%1%', params: [percent] }
    , fraction: Math.min(1, Math.max(0, percent / 100))
    , level: percent <= prefs.urgent ? 'urgent' : percent <= prefs.warn ? 'warn' : 'ok'
  };
}

module.exports = { ageText: ageText, ageRow: ageRow, batteryRow: batteryRow };
