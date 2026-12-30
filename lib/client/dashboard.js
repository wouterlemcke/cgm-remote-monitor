'use strict';

var status = require('../client-core/dashboard/status');
var supplies = require('../client-core/dashboard/supplies');

/** Fills the status panel, the key figures and the supplies on the main page. */
function init (client, $) {
  var dashboard = {};
  var translate = client.translate;
  var container = $('#container');

  function locale () {
    return String(client.settings.language || 'en').replace('_', '-');
  }

  dashboard.number = function number (value, digits) {
    try {
      return Number(value).toLocaleString(locale(), { minimumFractionDigits: digits || 0, maximumFractionDigits: digits || 0, useGrouping: false });
    } catch (err) {
      return Number(value).toFixed(digits || 0);
    }
  };

  dashboard.glucose = function glucose (mgdl) {
    return dashboard.number(client.utils.scaleMgdl(mgdl), client.settings.units === 'mmol' ? 1 : 0);
  };

  dashboard.unitsLabel = function unitsLabel () {
    return client.settings.units === 'mmol' ? 'mmol/L' : 'mg/dL';
  };

  function phrase (message) {
    if (!message) { return ''; }
    var params = message.nested ? [phrase(message.nested)] : message.params;
    return params ? translate(message.text, { params: params }) : translate(message.text);
  }

  function isShown (name) {
    return client.settings.showPlugins.split(' ').indexOf(name) > -1 && client.plugins(name);
  }

  function prefsOf (name, sbx) {
    var plugin = client.plugins(name);
    return plugin.getPrefs(sbx.withExtendedSettings(plugin));
  }

  // The pill of a plugin holds its details; showing them from the plain-language
  // row keeps that information one hover away.
  function showDetailsOf (element, pillName) {
    element.on('mouseover mouseout', function forward (event) {
      $('.pill.' + pillName).first().trigger($.Event(event.type, { pageX: event.pageX, pageY: event.pageY }));
      event.stopPropagation();
    });
  }

  function alarmLevel () {
    if (!container.hasClass('alarming')) { return null; }
    return container.hasClass('urgent') ? 'urgent' : 'warning';
  }

  function updateStatus (view, sbx) {
    var entry = view.retro ? view.entry : client.latestSGV;
    var state = status.glucoseStatus({
      entry: entry
      , now: client.now
      , thresholds: client.settings.thresholds
      , staleMins: Number(client.settings.alarmTimeagoWarnMins)
      , retro: view.retro
      , alarm: alarmLevel()
    });
    var fresh = state.key !== 'stale' && state.key !== 'nodata' && state.key !== 'error';

    if (container.attr('data-state') !== state.key) { container.attr('data-state', state.key); }
    var label = translate(state.label);
    if ($('#nsState').text() !== label) { $('#nsState').text(label); }
    $('#nsUnits').text(dashboard.unitsLabel());

    // An old reading stays readable but crossed out; sensor errors keep the text set by updateCurrentSGV
    if (entry && entry.mgdl > 400) {
      $('.currentBG').text(translate('HIGH')).toggleClass('bg-limit', true);
    } else if (entry && entry.mgdl === 39) {
      $('.currentBG').text(translate('LOW')).toggleClass('bg-limit', true);
    } else if (entry && entry.mgdl > 39) {
      $('.currentBG').text(dashboard.glucose(entry.mgdl)).removeClass('bg-limit icon-hourglass');
    }

    var direction = fresh && entry ? status.trend(entry.direction) : status.trend();
    $('#nsTrend').text(translate(direction.label));
    $('#nsArrow').css({ display: direction.turn === null ? 'none' : '', transform: 'rotate(' + direction.turn + 'deg)' });

    var delta = sbx.properties.delta;
    var deltaText = '';
    if (state.key === 'stale') {
      deltaText = translate('Last known value');
    } else if (fresh && delta && delta.display) {
      var amount = dashboard.number(Math.abs(delta.scaled), client.settings.units === 'mmol' ? 1 : 0);
      deltaText = translate('%1 in 5 minutes', { params: [(delta.scaled < 0 ? '−' : '+') + amount] });
    }
    $('#nsDelta').text(deltaText);

    var measured = '';
    if (entry) {
      measured = translate('Measured at %1', { params: [client.formatTime(new Date(entry.mills), true)] });
      if (!view.retro) {
        var ago = client.timeago.calcDisplay(entry, client.now);
        measured += ', ' + (ago.value ? ago.value + ' ' : '') + translate(ago.label);
      }
    }
    $('#nsMeasured').text(measured);
  }

  function updateFigures (sbx) {
    var list = $('#nsFigures').empty();

    function add (label, value, unit, pillName) {
      var row = $('<div>').append($('<dt>').text(translate(label)), $('<dd>').text(value + ' ' + unit));
      showDetailsOf(row, pillName);
      list.append(row);
    }

    var iob = sbx.properties.iob;
    if (isShown('iob') && iob && iob.display !== undefined) {
      add('Active insulin', dashboard.number(iob.display, 2), translate('U'), 'iob');
    }
    var cob = sbx.properties.cob;
    if (isShown('cob') && cob && cob.cob !== undefined) {
      add('Active carbs', dashboard.number(cob.cob, cob.cob % 1 ? 1 : 0), 'g', 'cob');
    }
    var basal = sbx.properties.basal;
    if (isShown('basal') && basal && basal.current) {
      add('Basal', dashboard.number(basal.current.totalbasal, 2), translate('U/hour'), 'basal');
    }
  }

  function supplyRows (sbx) {
    var rows = [];

    function addAge (name, label, info) {
      if (!isShown(name) || !info || !info.found) { return; }
      rows.push(Object.assign({ pill: name, label: label }, supplies.ageRow(info.age, prefsOf(name, sbx))));
    }

    var sage = sbx.properties.sage;
    /* eslint-disable-next-line security/detect-object-injection */ // min is one of the plugin's own keys
    addAge('sage', 'Sensor', sage && sage[sage.min]);
    addAge('cage', 'Infusion set', sbx.properties.cage);
    addAge('iage', 'Insulin in pump', sbx.properties.iage);

    var levelNames = {};
    levelNames[client.ctx.levels.WARN] = 'warn';
    levelNames[client.ctx.levels.URGENT] = 'urgent';

    var pump = sbx.properties.pump && sbx.properties.pump.data;
    if (isShown('pump') && pump && pump.reservoir) {
      var value = pump.reservoir.value;
      // No bar: pumps differ in how much they hold and none of them reports it.
      rows.push({
        pill: 'pump'
        , label: 'Pump reservoir'
        , value: { text: '%1', params: [value === undefined ? pump.reservoir.display : dashboard.number(value) + ' ' + translate('U')] }
        , level: levelNames[pump.reservoir.level] || 'ok'
        , hint: { text: 'Warns below %1', params: [prefsOf('pump', sbx).warnRes + ' ' + translate('U')] }
      });
    }

    var upbat = sbx.properties.upbat && sbx.properties.upbat.min;
    if (isShown('upbat') && upbat && upbat.battery) {
      rows.push(Object.assign({ pill: 'upbat', label: 'Phone', hint: { text: 'Battery of the uploader' } }
        , supplies.batteryRow(upbat.battery, prefsOf('upbat', sbx))));
    }

    return rows;
  }

  function updateSupplies (sbx) {
    var rows = supplyRows(sbx);
    var list = $('#nsSupplyList').empty();

    rows.forEach(function eachRow (row) {
      var item = $('<div class="ns-supply">').attr('data-level', row.level).append(
        $('<div class="ns-supply-label">').text(translate(row.label))
        , $('<div class="ns-supply-value">').text(phrase(row.value))
      );
      if (row.fraction !== undefined) {
        item.append($('<div class="ns-bar" aria-hidden="true">').append($('<div>').css('width', Math.round(row.fraction * 100) + '%')));
      }
      item.append($('<div class="ns-supply-hint">').text(phrase(row.hint)));
      showDetailsOf(item, row.pill);
      list.append(item);
    });

    $('#nsSupplies').prop('hidden', rows.length === 0);
  }

  function updateHeadings (view) {
    var hours = Math.round(client.focusRangeMS / 3600000);
    $('#nsRangeTitle').text(view.retro && client.chart
      ? translate('%1 hours until %2', { params: [hours, client.formatTime(client.chart.createBrushedRange()[1])] })
      : translate('Last %1 hours', { params: [hours] }));
    try {
      $('#nsDate').text(new Date(client.now).toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long' }));
    } catch (err) {
      $('#nsDate').text('');
    }
  }

  dashboard.update = function update (view) {
    var sbx = client.sbx;
    updateHeadings(view);
    updateStatus(view, sbx);
    updateFigures(sbx);
    updateSupplies(sbx);
  };

  // For a drawer whose content is rebuilt each time it opens
  dashboard.addDrawerHead = function addDrawerHead (drawer, title) {
    var head = $('#drawer .ns-drawer-head').first().clone();
    head.find('h2').text(translate(title));
    drawer.prepend(head);
  };

  function fillThresholds () {
    var t = client.settings.thresholds;
    var scale = $('#nsThresholds').empty();
    var zones = [
      ['urgentlow', 'Urgent Low', translate('below %1', { params: [dashboard.glucose(t.bgLow)] })]
      , ['low', 'Low', translate('from %1', { params: [dashboard.glucose(t.bgLow)] })]
      , ['inrange', 'In Range', dashboard.glucose(t.bgTargetBottom) + ' – ' + dashboard.glucose(t.bgTargetTop)]
      , ['high', 'High', translate('above %1', { params: [dashboard.glucose(t.bgTargetTop)] })]
      , ['urgenthigh', 'Urgent High', translate('above %1', { params: [dashboard.glucose(t.bgHigh)] })]
    ];
    zones.forEach(function eachZone (zone) {
      scale.append($('<div>').attr('data-zone', zone[0]).append($('<strong>').text(translate(zone[1])), $('<span>').text(zone[2])));
    });
  }

  function wire () {
    // the report link carries the access token once the settings form is loaded
    $('#nsReports').attr('href', $('#reportlink').attr('href'));
    $('[aria-label]').each(function eachLabel () {
      $(this).attr('aria-label', translate($(this).attr('aria-label')));
    });
    $(document).on('click', '.ns-close', function close () { client.browserUtils.closeLastOpenedDrawer(); });
    $(document).on('keydown', function onKey (event) {
      if (event.key === 'Escape') { client.browserUtils.closeLastOpenedDrawer(); }
    });

    // The chart measures its container. That size also changes when styles or
    // fonts arrive late, which is not a window resize.
    var chartElement = document.getElementById('chartContainer');
    if (chartElement && window.ResizeObserver) {
      new window.ResizeObserver(function resized () {
        if (client.chart) { client.chart.update(false); client.brushed(); }
      }).observe(chartElement);
    }
  }

  fillThresholds();
  wire();

  return dashboard;
}

module.exports = init;
