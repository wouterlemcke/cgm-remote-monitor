'use strict';

const assert = require('assert');
const status = require('../../lib/client-core/dashboard/status');
const supplies = require('../../lib/client-core/dashboard/supplies');
const series = require('../../lib/client-core/dashboard/series');
const pattern = require('../../lib/client-core/dashboard/daypattern');

const MIN = 60000;
const now = Date.parse('2026-01-01T12:00:00Z');
const thresholds = { bgLow: 55, bgTargetBottom: 80, bgTargetTop: 180, bgHigh: 260 };

describe('dashboard status panel', function () {
  function key (mgdl, extra) {
    return status.glucoseStatus(Object.assign({ entry: { mgdl: mgdl, mills: now - 2 * MIN }, now: now, thresholds: thresholds }, extra)).key;
  }

  it('names every zone and treats the limits themselves as in range', function () {
    assert.deepStrictEqual([54, 55, 79, 80, 180, 181, 260, 261].map(v => key(v)),
      ['urgentlow', 'low', 'low', 'inrange', 'inrange', 'high', 'high', 'urgenthigh']);
  });

  it('calls an old reading stale whatever its value', function () {
    assert.strictEqual(key(100, { now: now + 14 * MIN }), 'stale');
    assert.strictEqual(key(100, { now: now + 13 * MIN }), 'inrange');
    assert.strictEqual(key(300, { now: now + 60 * MIN, alarm: 'urgent' }), 'stale');
  });

  it('uses the configured number of minutes for stale', function () {
    assert.strictEqual(key(100, { now: now + 20 * MIN, staleMins: 30 }), 'inrange');
    assert.strictEqual(key(100, { now: now + 14 * MIN, staleMins: NaN }), 'stale');
  });

  it('never looks calm while an alarm sounds', function () {
    assert.strictEqual(key(100, { alarm: 'warning' }), 'alert');
    assert.strictEqual(key(100, { alarm: 'urgent' }), 'urgentalert');
    assert.strictEqual(key(100, { alarm: 'urgent', retro: true }), 'urgentalert');
    assert.strictEqual(key(50, { alarm: 'urgent' }), 'urgentlow');
  });

  it('does not present a past reading as the current state', function () {
    assert.strictEqual(key(100, { retro: true }), 'retro');
  });

  it('reports sensor error codes and missing readings', function () {
    assert.strictEqual(key(9), 'error');
    assert.strictEqual(key(100, { entry: undefined }), 'nodata');
  });

  it('describes unknown directions as unknown', function () {
    assert.strictEqual(status.trend('FortyFiveDown').turn, 45);
    ['NOT COMPUTABLE', undefined, 'constructor'].forEach(d => assert.strictEqual(status.trend(d).turn, null));
  });
});

describe('dashboard supplies', function () {
  const prefs = { warn: 48, urgent: 72 };

  it('counts down to the moment the plugin starts warning', function () {
    const row = supplies.ageRow(41, prefs);
    assert.strictEqual(row.level, 'ok');
    assert.deepStrictEqual(row.value, { text: '%1 d %2 h', params: [1, 17] });
    assert.deepStrictEqual(row.hint.nested, { text: '%1 h', params: [7] });
  });

  it('switches level exactly at the plugin limits', function () {
    assert.deepStrictEqual([47, 48, 71, 72, 200].map(h => supplies.ageRow(h, prefs).level), ['ok', 'warn', 'warn', 'urgent', 'urgent']);
    assert.strictEqual(supplies.ageRow(200, prefs).fraction, 1);
  });

  it('warns for a low battery', function () {
    assert.deepStrictEqual([31, 30, 20].map(p => supplies.batteryRow(p, { warn: 30, urgent: 20 }).level), ['ok', 'warn', 'urgent']);
  });
});

describe('dashboard chart series', function () {
  const sgv = (min, mgdl) => ({ type: 'sgv', mills: now + min * MIN, mgdl: mgdl || 100 });

  it('breaks the line where readings are missing', function () {
    const runs = series.segments([sgv(0), sgv(5), sgv(26), sgv(31)]);
    assert.deepStrictEqual(runs.map(r => r.length), [2, 2]);
  });

  it('leaves out sensor errors, raw values and finger pricks', function () {
    const runs = series.segments([sgv(0), sgv(5, 9), { type: 'mbg', mills: now + 6 * MIN, mgdl: 120 }, { type: 'rawbg', mills: now + 7 * MIN, mgdl: 110 }, sgv(10)]);
    assert.deepStrictEqual(runs, [[sgv(0), sgv(10)]]);
  });

  it('finds the nearest reading', function () {
    const list = [sgv(0), sgv(5), sgv(10)];
    assert.strictEqual(series.nearest(list, now + 6 * MIN), list[1]);
    assert.strictEqual(series.nearest(list, now + 99 * MIN), list[2]);
    assert.strictEqual(series.nearest([], now), null);
  });

  it('pairs forecast points into a cone', function () {
    const cone = series.cone([{ mills: now + 2000, mgdl: 90 }, { mills: now + 4000, mgdl: 120 }, { mills: now + 5 * MIN, mgdl: 95 }]);
    assert.deepStrictEqual(cone.map(c => [c.low, c.high]), [[90, 120], [95, 95]]);
  });

  it('drops the least important label when two overlap', function () {
    assert.deepStrictEqual(series.fitLabels([
      { x: 100, width: 40, weight: 1 }, { x: 120, width: 40, weight: 9 }, { x: 160, width: 40, weight: 1 }
    ]), [false, true, true]);
  });
});

describe('dashboard day pattern', function () {
  it('summarizes the same time of day across days', function () {
    const bins = pattern.dayPattern([100, 110, 120, 130, 140].map(v => ({ mgdl: v, minute: 61 })).concat({ mgdl: 80, minute: 5 }));
    assert.deepStrictEqual(bins.map(b => b.minute), [15, 75]);
    assert.strictEqual(bins[1].p50, 120);
    assert.strictEqual(bins[1].p25, 110);
    assert.strictEqual(bins[1].p90, 136);
    assert.strictEqual(pattern.highest(bins).minute, 75);
  });

  it('shares add up to one hundred percent', function () {
    const shares = pattern.distribution([50, 70, 100, 100, 200, 300, 100, 100], thresholds);
    assert.deepStrictEqual(shares.map(s => s.percent), [12.5, 12.5, 50, 12.5, 12.5]);
  });

  it('handles a period without readings', function () {
    assert.deepStrictEqual(pattern.dayPattern([]), []);
    assert.strictEqual(pattern.highest([]), null);
    assert.strictEqual(pattern.mean([]), null);
    assert.ok(pattern.distribution([], thresholds).every(s => s.percent === 0));
  });
});
