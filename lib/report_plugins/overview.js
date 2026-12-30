'use strict';

var consts = require('../constants');
var pattern = require('../client-core/dashboard/daypattern');
var series = require('../client-core/dashboard/series');

var overview = {
  name: 'overview'
  , label: 'Overview'
  , pluginType: 'report'
};

function init () {
  return overview;
}

module.exports = init;

var PERIODS = [7, 14, 30, 90];
var MIN_PATTERN_DAYS = 3;
var MAX_DAY_ROWS = 31;
// The report page draws these only when their tab is open while loading
var DRAWN_WHEN_OPEN = ['daytoday', 'weektoweek', 'treatments', 'loopalyzer'];
var DAY_MINS = 24 * 60;
var TOP_MGDL = 330;
var BOTTOM_MGDL = 40;

var ZONES = {
  urgentlow: { label: 'Urgent Low', color: '#8E1D17' }
  , low: { label: 'Low', color: '#D9574C' }
  , inrange: { label: 'In Range', color: '#00806A' }
  , high: { label: 'High', color: '#E09A20' }
  , urgenthigh: { label: 'Urgent High', color: '#A65F00' }
};

overview.html = function html (client) {
  var translate = client.translate;
  var buttons = PERIODS.map(function eachPeriod (days) {
    return '<button type="button" class="ov-period" data-days="' + days + '" aria-pressed="false">' + translate('%1 days', { params: [days] }) + '</button>';
  }).join('');

  $(document).off('click.overview').on('click.overview', '.ov-period', function pickPeriod () {
    var days = Number($(this).attr('data-days'));
    $('#rp_enabledate').prop('checked', true);
    $('#rp_to').val(window.moment().format('YYYY-MM-DD'));
    $('#rp_from').val(window.moment().add(-days + 1, 'days').format('YYYY-MM-DD'));
    $('.ov-period').attr('aria-pressed', 'false');
    $(this).attr('aria-pressed', 'true');
    $('#rp_show').trigger('click');
  });

  // The period applies to every report, so its buttons sit above the tabs' content
  $('#rp_periods').html('<div class="ov-periods" role="group" aria-label="' + translate('Period') + '">' + buttons + '</div>');

  return '<div id="overview-content"><p class="ov-empty">' + translate('Choose a period to see your overview.') + '</p></div>';
};

function y (mgdl) {
  var top = Math.log(TOP_MGDL);
  var share = (top - Math.log(Math.min(TOP_MGDL, Math.max(BOTTOM_MGDL, mgdl)))) / (top - Math.log(BOTTOM_MGDL));
  return (share * 100).toFixed(2);
}

function x (minute) {
  return (minute / DAY_MINS * 100).toFixed(2);
}

function linePath (points, valueOf) {
  return points.map(function toPoint (point, i) { return (i ? 'L' : 'M') + x(point.minute) + ' ' + y(valueOf(point)); }).join('');
}

function areaPath (points, topOf, bottomOf) {
  if (points.length === 0) { return ''; }
  var back = points.slice().reverse().map(function toPoint (point) { return 'L' + x(point.minute) + ' ' + y(bottomOf(point)); }).join('');
  return linePath(points, topOf) + back + 'Z';
}

function svg (label, thresholds, id, body) {
  var high = Number(y(thresholds.bgTargetTop)) / 100;
  var low = Number(y(thresholds.bgTargetBottom)) / 100;
  var stops = [[high, '#C77700'], [high, '#00806A'], [low, '#00806A'], [low, '#B3261E']].map(function toStop (stop) {
    return '<stop offset="' + stop[0].toFixed(4) + '" stop-color="' + stop[1] + '"/>';
  }).join('');
  var element = $('<div class="ov-plot">').html('<svg role="img" viewBox="0 0 100 100" preserveAspectRatio="none">' +
    '<defs><linearGradient id="' + id + '" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="100">' + stops + '</linearGradient></defs>' +
    '<rect x="0" width="100" y="' + y(thresholds.bgTargetTop) + '" height="' + (y(thresholds.bgTargetBottom) - y(thresholds.bgTargetTop)).toFixed(2) + '" fill="#E4F1ED"/>' +
    body + '</svg>');
  element.find('svg').attr('aria-label', label);
  return element;
}

overview.report = function report (datastorage, sorteddaystoshow, options) {
  var client = window.Nightscout.client;
  var translate = client.translate;
  var profile = client.sbx.data.profile;
  var isMmol = options.units === 'mmol';
  var factor = isMmol ? consts.MMOL_TO_MGDL : 1;
  var content = $('#overview-content').empty();

  // bound to the tabs themselves: the page's own handler stops the click from bubbling
  $('#tabnav > li').off('click.overview').filter(function isWaiting () {
    return DRAWN_WHEN_OPEN.includes(this.id) && !$(this).hasClass('selected');
  }).on('click.overview', function openTab () { $('#rp_show').trigger('click'); });

  var thresholds = {
    bgTargetBottom: options.targetLow * factor
    , bgTargetTop: options.targetHigh * factor
  };
  // a personal target can lie outside the alarm limits; the zones must stay in order
  thresholds.bgLow = Math.min(client.settings.thresholds.bgLow, thresholds.bgTargetBottom);
  thresholds.bgHigh = Math.max(client.settings.thresholds.bgHigh, thresholds.bgTargetTop);

  function number (mgdl) {
    var digits = isMmol ? 1 : 0;
    return (mgdl / factor).toLocaleString(String(client.settings.language || 'en').replace('_', '-'), { minimumFractionDigits: digits, maximumFractionDigits: digits });
  }

  function clock (minute) {
    return client.formatTime(window.moment().startOf('day').add(minute, 'minutes').toDate());
  }

  function percent (value) {
    if (value > 0 && value < 1) { return translate('less than 1%'); }
    // 100% is kept for days without a single reading outside the range
    return (value > 99 && value < 100 ? 99 : Math.round(value)) + '%';
  }

  function toReading (record) {
    var local = profile.applyTimezone(window.moment(record.displayTime));
    return { type: 'sgv', mgdl: record.bgValue, mills: record.displayTime.getTime(), minute: local.hours() * 60 + local.minutes() };
  }

  function isValid (record) { return record.bgValue >= 39; }

  var readings = datastorage.allstatsrecords.filter(isValid).map(toReading);
  var values = readings.map(function toMgdl (reading) { return reading.mgdl; });
  if (readings.length === 0) {
    content.append($('<p class="ov-empty">').text(translate('No readings in this period')));
    return;
  }

  // --- Day pattern ---
  var bins = pattern.dayPattern(readings);
  var top = pattern.highest(bins);
  var enoughDays = datastorage.alldays >= MIN_PATTERN_DAYS;
  var peak = clock(Math.floor(top.minute / 30) * 30);
  content.append(
    $('<h2 class="ov-headline">').text(enoughDays
      ? translate('Your glucose is usually highest around %1', { params: [peak] })
      : translate('Too few days for a pattern. Choose a longer period.'))
    , $('<p class="ov-soft">').text(translate('All days laid over each other, from midnight to midnight.'))
  );

  var body = '<path fill="url(#ovPattern)" fill-opacity=".18" d="' + areaPath(bins, function p90 (b) { return b.p90; }, function p10 (b) { return b.p10; }) + '"/>' +
    '<path fill="url(#ovPattern)" fill-opacity=".34" d="' + areaPath(bins, function p75 (b) { return b.p75; }, function p25 (b) { return b.p25; }) + '"/>' +
    '<path class="ov-median" d="' + linePath(bins, function p50 (b) { return b.p50; }) + '"/>';
  var plot = svg(translate('Your glucose is usually highest around %1', { params: [peak] }), thresholds, 'ovPattern', body);
  var labels = $('<div class="ov-y" aria-hidden="true">');
  [thresholds.bgTargetTop, thresholds.bgTargetBottom, thresholds.bgHigh, thresholds.bgLow].forEach(function eachLimit (limit) {
    labels.append($('<span>').css('top', y(limit) + '%').text(number(limit)));
  });
  var tip = $('<div class="ov-tip" hidden>');
  var scrub = $('<input type="range" class="ov-scrub" min="0" step="1">').attr({ max: bins.length - 1, 'aria-label': translate('Time') });

  function showBin (index) {
    /* eslint-disable-next-line security/detect-object-injection */ // clamped numeric index
    var bin = bins[index];
    var left = Number(x(bin.minute));
    tip.prop('hidden', false).css({ left: left + '%', transform: 'translateX(' + (left < 15 ? '0' : left > 80 ? '-100%' : '-50%') + ')' }).empty().append(
      $('<strong>').text(number(bin.p50) + ' '), $('<span>').text(translate('middle'))
      , $('<div>').text(clock(Math.floor(bin.minute / 30) * 30) + ', ' + translate('mostly %1 to %2', { params: [number(bin.p25), number(bin.p75)] })));
  }
  scrub.on('input focus', function onInput () { showBin(Number(scrub.val())); })
    .on('mousemove', function onMove (event) {
      var share = event.offsetX / (scrub.width() || 1);
      showBin(bins.reduce(function closest (best, bin, i) {
        /* eslint-disable-next-line security/detect-object-injection */ // numeric index
        return Math.abs(bin.minute / DAY_MINS - share) < Math.abs(bins[best].minute / DAY_MINS - share) ? i : best;
      }, 0));
    })
    .on('mouseleave blur', function onLeave () { tip.prop('hidden', true); });
  plot.append(tip, scrub);
  content.append(
    $('<div class="ov-pattern">').append(plot, labels)
    , $('<div class="ov-hours" aria-hidden="true">').append([0, 6, 12, 18, 24].map(function toHour (hour) { return $('<span>').text(hour === 24 ? clock(0) : clock(hour * 60)); }))
    , $('<div class="ov-legend">').append(
      $('<span class="ov-key-median">').text(translate('Middle of all days'))
      , $('<span class="ov-key-half">').text(translate('Half of the days'))
      , $('<span class="ov-key-most">').text(translate('8 out of 10 days')))
  );

  // --- Time in range ---
  var shares = pattern.distribution(values, thresholds);
  var ranges = {
    urgentlow: translate('below %1', { params: [number(thresholds.bgLow)] })
    , low: number(thresholds.bgLow) + ' – ' + number(thresholds.bgTargetBottom)
    , inrange: number(thresholds.bgTargetBottom) + ' – ' + number(thresholds.bgTargetTop)
    , high: number(thresholds.bgTargetTop) + ' – ' + number(thresholds.bgHigh)
    , urgenthigh: translate('above %1', { params: [number(thresholds.bgHigh)] })
  };
  var bar = $('<div class="ov-bar" aria-hidden="true">');
  var list = $('<dl class="ov-zones">');
  shares.forEach(function eachShare (share) {
    var zone = ZONES[share.zone];
    if (share.percent > 0) { bar.append($('<div>').css({ flex: share.percent.toFixed(2) + ' 0 3px', background: zone.color })); }
    list.append($('<div>').append(
      $('<i>').css('background', zone.color)
      , $('<dt>').text(translate(zone.label) + ' ').append($('<span class="ov-soft">').text(ranges[share.zone]))
      , $('<dd>').text(percent(share.percent))));
  });
  var inRange = shares.find(function isInRange (share) { return share.zone === 'inrange'; });
  var distribution = $('<section class="ov-distribution">').append(
    $('<h3>').text(translate('Distribution'))
    , $('<div class="ov-share">').append($('<strong>').text(percent(inRange.percent)), $('<span>').text(translate('of the time in range')))
    , bar, list);

  // --- Day by day ---
  var rows = $('<ul class="ov-days">');
  sorteddaystoshow.slice(0, MAX_DAY_ROWS).forEach(function eachDay (day, i) {
    /* eslint-disable-next-line security/detect-object-injection */ // day comes from the report's own list
    var records = datastorage[day].statsrecords.filter(isValid).map(toReading).sort(function byTime (a, b) { return a.mills - b.mills; });
    var dayValues = records.map(function toMgdl (reading) { return reading.mgdl; });
    var name = $('<span class="ov-day">').text(window.moment(day).toDate()
      .toLocaleDateString(String(client.settings.language || 'en').replace('_', '-'), { weekday: 'short', day: 'numeric', month: 'numeric' }));
    if (records.length === 0) {
      rows.append($('<li>').append(name, $('<span class="ov-soft">').text(translate('No readings'))));
      return;
    }
    var average = number(pattern.mean(dayValues));
    var share = percent(pattern.distribution(dayValues, thresholds)[2].percent);
    var runs = series.segments(records);
    function clamp (reading) { return Math.min(thresholds.bgTargetTop, Math.max(thresholds.bgTargetBottom, reading.mgdl)); }
    function mgdl (reading) { return reading.mgdl; }
    var id = 'ovDay' + i;
    var paths = '<path fill="url(#' + id + ')" fill-opacity=".28" d="' + runs.map(function toArea (run) { return areaPath(run, mgdl, clamp); }).join('') + '"/>' +
      '<path class="ov-line" stroke="url(#' + id + ')" d="' + runs.map(function toLine (run) { return linePath(run, mgdl); }).join('') + '"/>';
    rows.append($('<li>').append(
      name
      , svg(translate('Average %1, %2 in range', { params: [average, share] }), thresholds, id, paths)
      , $('<span class="ov-numbers">').append($('<strong>').text(average), $('<span>').text(share))));
  });
  var daily = $('<section class="ov-daily">').append(
    $('<header>').append($('<h3>').text(translate('Day by day')), $('<span class="ov-soft">').text(translate('Average / in range')))
    , rows);

  content.append($('<div class="ov-columns">').append(distribution, daily));
};
