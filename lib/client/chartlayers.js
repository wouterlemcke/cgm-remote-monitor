'use strict';

var series = require('../client-core/dashboard/series');
var zoneOf = require('../client-core/dashboard/status').zoneOf;
var times = require('../times');
var toTextContent = require('../utils/html').toTextContent;

var EVENT_LANE = 52
  , BASAL_LANE = 52
  , AXIS = 30
  , CONTEXT_TITLE = 34
  , CHAR_WIDTH = 7.5;

/**
 * Draws the readable layers of the main chart: target band, coloured glucose
 * line, forecast cone, and the lanes for meals, boluses and basal below it.
 * The scales belong to chart.js; this file only draws with them.
 */
function init (client, chart, d3, $) {
  var layers = {};
  var translate = client.translate;
  var utils = client.utils;
  var thresholds = client.settings.thresholds;

  var defs = chart.charts.append('defs');
  var clip = defs.append('clipPath').attr('id', 'nsPlotClip').append('rect').attr('y', -8);

  function createGradient (id) {
    return defs.append('linearGradient').attr('id', id).attr('gradientUnits', 'userSpaceOnUse').attr('x1', 0).attr('y1', 0).attr('x2', 0);
  }
  var focusGradient = createGradient('nsZone');
  var contextGradient = createGradient('nsZoneContext');

  var back = chart.focus.insert('g', ':first-child').attr('class', 'ns-layer');
  var band = back.append('rect').attr('class', 'ns-band');
  var bandLabel = back.append('text').attr('class', 'ns-band-label').attr('x', 12).text(translate('Target range'));
  var plot = back.append('g').attr('clip-path', 'url(#nsPlotClip)');
  var guides = plot.append('g');
  var gap = plot.append('rect').attr('class', 'ns-gap');
  var gapLabel = plot.append('text').attr('class', 'ns-gap-label').attr('text-anchor', 'end').text(translate('No readings'));
  var cone = plot.append('path').attr('class', 'ns-cone');
  var coneLine = plot.append('path').attr('class', 'ns-cone-line');
  var excess = plot.append('path').attr('class', 'ns-excess').attr('fill', 'url(#nsZone)');
  var line = plot.append('path').attr('class', 'ns-line').attr('stroke', 'url(#nsZone)');
  var now = plot.append('line').attr('class', 'ns-now-line');
  var nowLabel = plot.append('text').attr('class', 'ns-now-label').attr('y', 20);
  var end = back.append('circle').attr('class', 'ns-end').attr('r', 6);
  var cursor = back.append('g').attr('class', 'ns-cursor').style('display', 'none');
  cursor.append('line');
  cursor.append('circle').attr('r', 6);

  var lanes = chart.charts.append('g').attr('class', 'ns-lanes');
  var eventLane = lanes.append('g');
  var laneRules = lanes.append('g').attr('class', 'ns-lane-rules');
  var laneLabels = lanes.append('g').attr('class', 'ns-lane-labels');
  var profileMarks = lanes.append('g').attr('class', 'ns-profile-marks');

  var contextBack = chart.context.insert('g', ':first-child').attr('class', 'ns-layer');
  var contextTitle = contextBack.append('text').attr('class', 'ns-context-title').attr('x', 12).attr('y', -10);
  var contextSurface = contextBack.append('rect').attr('class', 'ns-context-surface').attr('rx', 10);
  var contextBand = contextBack.append('rect').attr('class', 'ns-band');
  var contextExcess = contextBack.append('path').attr('class', 'ns-excess').attr('fill', 'url(#nsZoneContext)');
  var contextLine = contextBack.append('path').attr('class', 'ns-line ns-line-thin').attr('stroke', 'url(#nsZoneContext)');

  function basalMode () {
    var extended = client.settings.extendedSettings || {};
    var mode = extended.basal && extended.basal.render && client.settings.isEnabled('basal') && extended.basal.render;
    return mode && mode !== 'none' ? mode : null;
  }

  function lanesHeight () {
    return EVENT_LANE + (basalMode() ? BASAL_LANE : 0);
  }

  /** Where the hour labels start, measured from the top of the chart. */
  layers.axisTop = function axisTop () { return chart.focusHeight + lanesHeight(); };

  /** Extra space the lanes take between the main chart and the overview. */
  layers.extraHeight = function extraHeight () { return lanesHeight() + AXIS + CONTEXT_TITLE; };

  function paintGradient (gradient, scale, height) {
    var high = scale(utils.scaleMgdl(thresholds.bgTargetTop)) / height;
    var low = scale(utils.scaleMgdl(thresholds.bgTargetBottom)) / height;
    var stops = gradient.attr('y2', height).selectAll('stop').data([[high, 'high'], [high, 'inrange'], [low, 'inrange'], [low, 'low']]);
    stops.enter().append('stop').merge(stops)
      .attr('offset', function offset (d) { return Math.min(1, Math.max(0, d[0] || 0)); })
      .attr('class', function stopClass (d) { return 'ns-stop-' + d[1]; });
  }

  function value (scale) {
    var domain = scale.domain();
    return function toY (mgdl) {
      return scale(Math.min(domain[1], Math.max(domain[0], utils.scaleMgdl(mgdl))));
    };
  }

  function clampToTarget (mgdl) {
    return Math.min(thresholds.bgTargetTop, Math.max(thresholds.bgTargetBottom, mgdl));
  }

  function paths (entries, x, y) {
    var runs = series.segments(entries);
    var toLine = d3.line().x(x).y(function toY (d) { return y(d.mgdl); });
    var toArea = d3.area().x(x)
      .y0(function base (d) { return y(clampToTarget(d.mgdl)); })
      .y1(function top (d) { return y(d.mgdl); });
    // A lone reading has no line; the round line cap turns this into a dot
    return {
      line: runs.map(function each (run) { return run.length > 1 ? toLine(run) : 'M' + x(run[0]) + ',' + y(run[0].mgdl) + 'h0.01'; }).join('')
      , excess: runs.map(toArea).join('')
    };
  }

  function visibleEntries (domain, margin) {
    var from = domain[0].getTime() - margin;
    var to = domain[1].getTime() + margin;
    return client.entries.filter(function inView (d) { return d.mills >= from && d.mills <= to; });
  }

  function drawBand (rect, scale, width) {
    var top = scale(utils.scaleMgdl(thresholds.bgTargetTop));
    var bottom = scale(utils.scaleMgdl(thresholds.bgTargetBottom));
    rect.attr('x', 0).attr('width', width).attr('y', top).attr('height', Math.max(0, bottom - top));
    return bottom;
  }

  function insulinText (insulin) {
    var settings = (client.settings.extendedSettings || {}).bolus || {};
    var format = insulin < settings.renderOver ? settings.renderFormatSmall : settings.renderFormat;
    if (format === 'hidden') { return ''; }
    var rounded = Math.round(insulin * 100) / 100;
    var text = client.dashboard ? client.dashboard.number(rounded, (String(rounded).split('.')[1] || '').length) : String(rounded);
    if (format === 'concise' || format === 'minimal') { text = text.replace(/^0(?=[.,])/, ''); }
    return format === 'minimal' ? text : text + ' ' + translate('U');
  }

  function forwardTo (treatment) {
    return function forward (event) {
      var node = client.renderer.treatmentNodes.get(treatment);
      if (node) {
        node.dispatchEvent(new window.MouseEvent(event.type, { clientX: event.clientX, clientY: event.clientY }));
      }
    };
  }

  function drawEvents (width) {
    var domain = chart.xScale.domain();
    var items = client.ddata.treatments.filter(function isDose (d) {
      return (Number(d.carbs) > 0 || Number(d.insulin) > 0) && d.mills >= domain[0].getTime() && d.mills <= domain[1].getTime();
    }).map(function toItem (d) {
      var carbs = Number(d.carbs) > 0 ? Math.round(d.carbs) + ' g' : '';
      var insulin = Number(d.insulin) > 0 ? insulinText(Number(d.insulin)) : '';
      return {
        treatment: d
        , x: chart.xScale(new Date(d.mills))
        , carbs: carbs
        , insulin: insulin
        , hasInsulin: Number(d.insulin) > 0
        , width: Math.max(carbs.length, insulin.length ? insulin.length + 2 : 0) * CHAR_WIDTH + 8
        , weight: (Number(d.carbs) || 0) + (Number(d.insulin) || 0) * 10
      };
    });
    var shown = series.fitLabels(items);
    items.forEach(function mark (item, i) {
      /* eslint-disable-next-line security/detect-object-injection */ // numeric index
      item.labelled = shown[i] && item.x > item.width / 2 && item.x < width - 4;
    });

    var guide = guides.selectAll('line').data(items.filter(function isMeal (d) { return d.carbs; }));
    guide.exit().remove();
    guide.enter().append('line').merge(guide).attr('y1', 0).attr('y2', chart.focusHeight)
      .attr('x1', function x (d) { return d.x; }).attr('x2', function x (d) { return d.x; });

    eventLane.selectAll('*').remove();
    var group = eventLane.selectAll('g').data(items).enter().append('g')
      .attr('class', 'ns-event')
      .attr('transform', function at (d) { return 'translate(' + d.x + ',0)'; })
      .each(function wire (d) {
        d3.select(this).on('mouseover', forwardTo(d.treatment)).on('mouseout', forwardTo(d.treatment));
      });
    group.append('rect').attr('class', 'ns-hit').attr('x', -12).attr('width', 24).attr('height', EVENT_LANE);
    group.filter(function hasCarbs (d) { return d.carbs; }).append('rect').attr('class', 'ns-carb-mark').attr('x', -1.5).attr('width', 3).attr('height', 6);
    group.filter(function both (d) { return d.labelled; }).append('text').attr('class', 'ns-carbs').attr('y', 21).text(function text (d) { return d.carbs; });
    var insulinGroup = group.filter(function hasInsulin (d) { return d.hasInsulin; });
    insulinGroup.append('circle').attr('class', 'ns-insulin-mark').attr('r', 4).attr('cy', 36)
      .attr('cx', function x (d) { return d.labelled && d.insulin ? -d.insulin.length * CHAR_WIDTH / 2 : 0; });
    insulinGroup.filter(function labelled (d) { return d.labelled; }).append('text').attr('class', 'ns-insulin').attr('x', 6).attr('y', 41)
      .text(function text (d) { return d.insulin; });
  }

  function drawLanes (width) {
    lanes.attr('transform', 'translate(0,' + chart.focusHeight + ')');
    var mode = basalMode();

    var rules = laneRules.selectAll('line').data(mode ? [0, EVENT_LANE, EVENT_LANE + BASAL_LANE] : [0, EVENT_LANE]);
    rules.exit().remove();
    rules.enter().append('line').merge(rules).attr('x1', 0).attr('x2', width + 60)
      .attr('y1', function y (d) { return d; }).attr('y2', function y (d) { return d; });

    var labels = [[translate('Food'), 21], [translate('Bolus'), 41]];
    if (mode) { labels.push([translate('Basal'), EVENT_LANE + 22], [translate('U/hour'), EVENT_LANE + 41]); }
    var text = laneLabels.selectAll('text').data(labels);
    text.exit().remove();
    text.enter().append('text').merge(text).attr('x', width + 8).attr('y', function y (d) { return d[1]; }).text(function label (d) { return d[0]; });

    // The basal graph keeps its own scale (a quarter of the chart) and is fitted into the lane
    var scale = chart.focusHeight ? (BASAL_LANE - 6) / (chart.focusHeight / 4) : 1;
    var top = chart.focusHeight + EVENT_LANE + (mode === 'icicle' ? 0 : 6);
    chart.basals.attr('transform', 'translate(0,' + top + ') scale(1,' + scale + ')');

    var domain = chart.xScale.domain();
    var switches = mode && client.profilefunctions && client.profilefunctions.listBasalProfiles().length > 1
      ? client.ddata.profileTreatments.filter(function inView (d) { return d.profile && d.mills >= domain[0].getTime() && d.mills <= domain[1].getTime(); })
      : [];
    profileMarks.selectAll('*').remove();
    var mark = profileMarks.selectAll('g').data(switches).enter().append('g')
      .attr('transform', function at (d) { return 'translate(' + chart.xScale(new Date(d.mills)) + ',' + EVENT_LANE + ')'; });
    mark.append('line').attr('y2', BASAL_LANE);
    mark.append('text').attr('x', 5).attr('y', 15).text(function name (d) { return toTextContent(d.profile); });
  }

  function drawForecast (y, isStale) {
    var points = isStale ? [] : chart.getForecastData().filter(function isAr2 (d) { return d.info && d.info.type === 'ar2'; });
    var pairs = series.cone(points);
    function x (d) { return chart.xScale(new Date(d.mills)); }
    var area = d3.area().x(x).y0(function low (d) { return y(d.low); }).y1(function high (d) { return y(d.high); });
    var isLine = pairs.every(function same (d) { return d.low === d.high; });
    cone.attr('d', pairs.length > 1 ? area(pairs) : null);
    coneLine.attr('d', pairs.length > 1 && isLine ? d3.line().x(x).y(function mid (d) { return y(d.low); })(pairs) : null);
    return pairs.length > 0;
  }

  layers.draw = function draw () {
    var width = chart.prevChartWidth;
    var height = chart.focusHeight;
    if (!width || !height) { return; }

    var y = value(chart.yScale);
    var domain = chart.xScale.domain();
    function x (d) { return chart.xScale(new Date(d.mills)); }

    clip.attr('width', width).attr('height', height + 8);
    paintGradient(focusGradient, chart.yScale, height);
    var bottom = drawBand(band, chart.yScale, width);
    bandLabel.attr('y', bottom - 10);

    var drawn = paths(visibleEntries(domain, times.mins(20).msecs), x, y);
    line.attr('d', drawn.line || null);
    excess.attr('d', drawn.excess || null);

    var latest = client.latestSGV;
    var isStale = latest && client.now - latest.mills > times.mins(15).msecs;
    // a forecast from an old reading would suggest that we still know where it is going
    var hasForecast = drawForecast(y, isStale);
    var nowX = chart.xScale(new Date(client.now));
    var nowVisible = nowX >= 0 && nowX <= width;
    now.attr('x1', nowX).attr('x2', nowX).attr('y1', 0).attr('y2', height).style('display', nowVisible ? null : 'none');
    var room = width - nowX;
    var words = translate('Now');
    if (hasForecast && room > 150) { words += ', ' + translate('forecast'); }
    nowLabel.attr('x', nowX + 8).text(words).style('display', nowVisible && room > 34 ? null : 'none');

    var from = latest ? Math.max(0, x(latest)) : 0;
    gap.style('display', isStale && nowX > 0 ? null : 'none').attr('x', from).attr('width', Math.max(0, nowX - from)).attr('height', height);
    gapLabel.style('display', isStale && nowX > 0 && nowX - from > 90 ? null : 'none').attr('x', nowX - 8).attr('y', height - 12);

    var validEnd = latest && latest.mgdl >= 39 && x(latest) >= 0 && x(latest) <= width;
    end.style('display', validEnd ? null : 'none');
    if (validEnd) { end.attr('cx', x(latest)).attr('cy', y(latest.mgdl)).attr('data-zone', zoneOf(latest.mgdl, thresholds)); }

    drawLanes(width);
    drawEvents(width);
  };

  layers.drawContext = function drawContext () {
    var width = chart.prevChartWidth;
    var height = chart.contextHeight;
    if (!width || !height) { return; }

    paintGradient(contextGradient, chart.yScale2, height);
    contextSurface.attr('width', width).attr('height', height);
    drawBand(contextBand, chart.yScale2, width);
    var drawn = paths(client.entries, function x (d) { return chart.xScale2(new Date(d.mills)); }, value(chart.yScale2));
    contextLine.attr('d', drawn.line || null);
    contextExcess.attr('d', drawn.excess || null);
    contextTitle.text(translate('Drag to look back'));
  };

  // --- Reading the chart by mouse, finger or keyboard ---

  var readout = $('#nsReadout');
  var selected = null;

  function hideReadout () {
    selected = null;
    cursor.style('display', 'none');
    readout.prop('hidden', true);
  }

  function readable () {
    var domain = chart.xScale.domain();
    return visibleEntries(domain, 0).filter(function isReading (d) { return d.type === 'sgv' && d.mgdl >= 39; });
  }

  function show (entry) {
    if (!entry) { return hideReadout(); }
    selected = entry;
    var x = chart.xScale(new Date(entry.mills));
    var zone = zoneOf(entry.mgdl, thresholds);
    var labels = { urgentlow: 'Urgent Low', low: 'Low', inrange: 'In Range', high: 'High', urgenthigh: 'Urgent High' };

    cursor.style('display', null).attr('transform', 'translate(' + x + ',0)');
    cursor.select('line').attr('y2', chart.focusHeight);
    cursor.select('circle').attr('cy', value(chart.yScale)(entry.mgdl)).attr('data-zone', zone);

    readout.empty().append(
      $('<strong>').text(client.dashboard.glucose(entry.mgdl) + ' ')
      , $('<span>').text(client.dashboard.unitsLabel())
      /* eslint-disable-next-line security/detect-object-injection */ // zone is one of the keys above
      , $('<div>').text(client.formatTime(new Date(entry.mills)) + ', ' + translate(labels[zone]))
    );
    var profile = client.sbx && client.sbx.data && client.sbx.data.profile;
    if (client.settings.isEnabled('basal') && profile && profile.hasData && profile.hasData()) {
      var basal = profile.getTempBasal(entry.mills);
      if (basal) { readout.append($('<div>').text(translate('Basal') + ' ' + client.dashboard.number(basal.totalbasal, 2) + ' ' + translate('U/hour'))); }
    }
    readout.prop('hidden', false);
    var box = readout.outerWidth() || 0;
    readout.css('left', Math.min(Math.max(0, x - box / 2), Math.max(0, chart.prevChartWidth - box)) + 'px');
  }

  function onPointer (event) {
    var point = d3.pointer(event, chart.charts.node());
    if (point[1] < 0 || point[1] > chart.focusHeight || point[0] < 0 || point[0] > chart.prevChartWidth || client.editMode) { return hideReadout(); }
    show(series.nearest(readable(), chart.xScale.invert(point[0]).getTime()));
  }

  function onKey (event) {
    if (['ArrowLeft', 'ArrowRight', 'Escape'].indexOf(event.key) < 0) { return; }
    event.preventDefault();
    if (event.key === 'Escape') { return hideReadout(); }
    var entries = readable();
    var index = selected ? entries.indexOf(selected) : entries.length;
    var next = event.key === 'ArrowLeft' ? index - 1 : Math.min(entries.length - 1, index + 1);
    show(entries[Math.max(0, next)]);
  }

  d3.select('#chartContainer')
    .on('pointermove.readout pointerdown.readout', onPointer)
    .on('pointerleave.readout', hideReadout)
    .on('blur.readout', hideReadout)
    .on('keydown.readout', onKey);

  return layers;
}

module.exports = init;
