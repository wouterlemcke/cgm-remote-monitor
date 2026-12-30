'use strict';

var zoneOf = require('./status').zoneOf;

var ZONES = ['urgentlow', 'low', 'inrange', 'high', 'urgenthigh'];

function quantile (sorted, p) {
  var position = (sorted.length - 1) * p;
  var base = Math.floor(position);
  /* eslint-disable security/detect-object-injection */ // numeric index
  var next = Math.min(base + 1, sorted.length - 1);
  return sorted[base] + (sorted[next] - sorted[base]) * (position - base);
  /* eslint-enable security/detect-object-injection */
}

/**
 * Lays all days over each other in half-hour steps.
 *
 * @param {Array<{mgdl: number, minute: number}>} readings minute is counted from local midnight
 * @returns {Array<{minute: number, count: number, p10: number, p25: number, p50: number, p75: number, p90: number}>}
 *   only the steps that hold readings
 */
function dayPattern (readings, stepMins) {
  var step = stepMins || 30;
  var bins = new Map();

  readings.forEach(function eachReading (reading) {
    var minute = Math.floor(reading.minute / step) * step;
    if (!bins.has(minute)) { bins.set(minute, []); }
    bins.get(minute).push(reading.mgdl);
  });

  return Array.from(bins.keys()).sort(function ascending (a, b) { return a - b; }).map(function summarize (minute) {
    var sorted = bins.get(minute).sort(function ascending (a, b) { return a - b; });
    return {
      minute: minute + step / 2
      , count: sorted.length
      , p10: quantile(sorted, .1)
      , p25: quantile(sorted, .25)
      , p50: quantile(sorted, .5)
      , p75: quantile(sorted, .75)
      , p90: quantile(sorted, .9)
    };
  });
}

function highest (pattern) {
  return pattern.reduce(function pick (top, bin) { return !top || bin.p50 > top.p50 ? bin : top; }, null);
}

/** Share of readings per zone, as percentages that are not rounded. */
function distribution (values, thresholds) {
  var counts = new Map(ZONES.map(function zero (zone) { return [zone, 0]; }));
  values.forEach(function count (mgdl) {
    var zone = zoneOf(mgdl, thresholds);
    counts.set(zone, counts.get(zone) + 1);
  });
  return ZONES.map(function share (zone) {
    return { zone: zone, percent: values.length ? counts.get(zone) / values.length * 100 : 0 };
  });
}

function mean (values) {
  return values.length ? values.reduce(function sum (a, b) { return a + b; }, 0) / values.length : null;
}

module.exports = { dayPattern: dayPattern, highest: highest, distribution: distribution, mean: mean };
