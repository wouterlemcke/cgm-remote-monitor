'use strict';

var DEFAULT_STALE_MINS = 15;
var FIRST_VALID_MGDL = 39; // readings below this are sensor error codes

var LABELS = {
  inrange: 'In Range'
  , high: 'High'
  , urgenthigh: 'Urgent High'
  , low: 'Low'
  , urgentlow: 'Urgent Low'
  , alert: 'Alarm'
  , urgentalert: 'Alarm'
  , stale: 'No recent reading'
  , retro: 'Looking back'
  , error: 'Sensor error'
  , nodata: 'No readings'
};

function zoneOf (mgdl, thresholds) {
  if (mgdl > thresholds.bgHigh) { return 'urgenthigh'; }
  if (mgdl > thresholds.bgTargetTop) { return 'high'; }
  if (mgdl < thresholds.bgLow) { return 'urgentlow'; }
  if (mgdl < thresholds.bgTargetBottom) { return 'low'; }
  return 'inrange';
}

/**
 * Decides what the large status panel says. Staleness is judged by the age of
 * the reading and not by the stale-data alarm settings, so switching those
 * alarms off never makes an old reading look current.
 *
 * @param {Object} input
 * @param {{mgdl: number, mills: number}} [input.entry] the reading on display
 * @param {number} input.now
 * @param {Object} input.thresholds
 * @param {number} [input.staleMins]
 * @param {boolean} [input.retro] the chart is dragged back in time
 * @param {string} [input.alarm] 'warning' or 'urgent' while an alarm sounds
 */
function glucoseStatus (input) {
  function result (key) {
    /* eslint-disable-next-line security/detect-object-injection */ // key is one of the literals below
    return { key: key, label: LABELS[key] };
  }

  var alarmKey = input.alarm && (input.alarm === 'urgent' ? 'urgentalert' : 'alert');

  if (input.retro) { return result(alarmKey || 'retro'); }
  if (!input.entry) { return result(alarmKey || 'nodata'); }

  var staleMins = input.staleMins > 0 ? input.staleMins : DEFAULT_STALE_MINS;
  if (input.now - input.entry.mills > staleMins * 60000) { return result('stale'); }
  if (input.entry.mgdl < FIRST_VALID_MGDL) { return result(alarmKey || 'error'); }

  var zone = zoneOf(input.entry.mgdl, input.thresholds);
  return result(zone === 'inrange' && alarmKey ? alarmKey : zone);
}

var TRENDS = {
  TripleUp: { label: 'Rising very fast', turn: -90 }
  , DoubleUp: { label: 'Rising very fast', turn: -90 }
  , SingleUp: { label: 'Rising fast', turn: -90 }
  , FortyFiveUp: { label: 'Rising', turn: -45 }
  , Flat: { label: 'Steady', turn: 0 }
  , FortyFiveDown: { label: 'Falling', turn: 45 }
  , SingleDown: { label: 'Falling fast', turn: 90 }
  , DoubleDown: { label: 'Falling very fast', turn: 90 }
  , TripleDown: { label: 'Falling very fast', turn: 90 }
};

function trend (direction) {
  if (Object.prototype.hasOwnProperty.call(TRENDS, direction)) {
    /* eslint-disable-next-line security/detect-object-injection */ // verified by the check above
    return TRENDS[direction];
  }
  return { label: 'Trend unknown', turn: null };
}

module.exports = {
  glucoseStatus: glucoseStatus
  , zoneOf: zoneOf
  , trend: trend
};
