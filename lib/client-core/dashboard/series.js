'use strict';

var MAX_GAP_MSECS = 20 * 60000;
var FIRST_VALID_MGDL = 39;

/**
 * Splits CGM readings into runs that may be joined by a line. A pause in the
 * readings stays visible as a gap instead of an invented straight line.
 */
function segments (entries, maxGap) {
  var gap = maxGap || MAX_GAP_MSECS;
  var runs = [];
  var last = null;

  entries.forEach(function eachEntry (entry) {
    if (entry.type !== 'sgv' || !(entry.mgdl >= FIRST_VALID_MGDL)) { return; }
    if (!last || entry.mills - last.mills > gap) { runs.push([]); }
    runs[runs.length - 1].push(entry);
    last = entry;
  });

  return runs;
}

/** Nearest reading to a moment; entries must be sorted by time. */
function nearest (entries, mills) {
  var lo = 0, hi = entries.length - 1;
  if (hi < 0) { return null; }
  while (hi - lo > 1) {
    var mid = (lo + hi) >> 1;
    /* eslint-disable-next-line security/detect-object-injection */ // numeric index
    if (entries[mid].mills < mills) { lo = mid; } else { hi = mid; }
  }
  /* eslint-disable-next-line security/detect-object-injection */ // numeric index
  return Math.abs(entries[lo].mills - mills) <= Math.abs(entries[hi].mills - mills) ? entries[lo] : entries[hi];
}

/**
 * Pairs the low and high points of a forecast cone by the minute they predict.
 * Points of one pair are stored a few seconds apart.
 */
function cone (points) {
  var byMinute = new Map();
  points.forEach(function eachPoint (point) {
    var minute = Math.floor(point.mills / 60000);
    var pair = byMinute.get(minute);
    if (pair) {
      pair.low = Math.min(pair.low, point.mgdl);
      pair.high = Math.max(pair.high, point.mgdl);
    } else {
      byMinute.set(minute, { mills: point.mills, low: point.mgdl, high: point.mgdl });
    }
  });
  return Array.from(byMinute.values()).sort(function byTime (a, b) { return a.mills - b.mills; });
}

/**
 * Chooses which labels fit next to each other. The most important ones are
 * placed first; the rest keep their marker and lose only their text.
 *
 * @param {Array<{x: number, width: number, weight: number}>} labels
 * @returns {boolean[]} whether each label can be shown
 */
function fitLabels (labels) {
  var placed = [];
  var shown = labels.map(function none () { return false; });

  labels
    .map(function withIndex (label, index) { return { label: label, index: index }; })
    .sort(function byWeight (a, b) { return b.label.weight - a.label.weight; })
    .forEach(function place (item) {
      var from = item.label.x - item.label.width / 2;
      var to = item.label.x + item.label.width / 2;
      var free = placed.every(function clear (other) { return to <= other.from || from >= other.to; });
      if (free) {
        placed.push({ from: from, to: to });
        shown[item.index] = true;
      }
    });

  return shown;
}

module.exports = { segments: segments, nearest: nearest, cone: cone, fitLabels: fitLabels };
