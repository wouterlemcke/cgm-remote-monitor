'use strict';

var TILES = [
  { label: 'Meal', types: ['Meal Bolus', 'Snack Bolus'], icon: 'M7 3v8M4.5 3v5a2.5 2.5 0 0 0 5 0V3M7 11v10M17 3c-2 1-3 4-3 7h3zM17 10v11' }
  , { label: 'Correction', types: ['Correction Bolus'], icon: 'M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z' }
  , { label: 'Finger prick', types: ['BG Check'], icon: 'M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11zM9.5 14h5M12 11.5v5' }
  , { label: 'Exercise', types: ['Exercise'], icon: 'M3 12h4l3-7 4 14 3-7h4' }
  , { label: 'Note', types: ['Note'], icon: 'M5 4h14v12l-4 4H5zM9 9h6M9 13h4' }
  , { label: 'Supplies', types: ['Site Change', 'Sensor Start', 'Sensor Change', 'Insulin Change', 'Pump Battery Change'], icon: 'M20 7a8 8 0 0 0-14-1L4 8M4 4v4h4M4 17a8 8 0 0 0 14 1l2-2M20 20v-4h-4' }
];

var STEPS = { carbsGiven: 5, insulinGiven: .5, duration: 5, glucoseValue: null };

/**
 * The friendly front of the care portal. It only drives the original fields:
 * a tile selects the event type and careportal.js still decides which fields
 * belong to it, validates them and saves.
 */
function init (client, careportal, $) {
  var form = {};
  var translate = client.translate;

  function available (tile) {
    var known = (careportal.events || []).map(function toValue (event) { return event.val; });
    return tile.types.filter(function isKnown (type) { return known.indexOf(type) > -1; });
  }

  function choose (type) {
    $('#eventType').val(type).trigger('change');
  }

  function showAllTypes (show) {
    $('#treatmentDrawer').toggleClass('all-types', show);
    $('#nsAllTypes').attr('aria-expanded', String(show)).text(translate(show ? 'Hide all types' : 'Show all types'));
  }

  function buildTiles () {
    var tiles = $('#nsEventTiles').empty();
    TILES.forEach(function eachTile (tile) {
      var types = available(tile);
      if (types.length === 0) { return; }
      tiles.append(
        $('<button type="button" data-ui class="ns-tile">')
          .data('types', types)
          .append('<svg class="ns-icon" aria-hidden="true" width="24" height="24" viewBox="0 0 24 24"><path d="' + tile.icon + '"/></svg>'
            , $('<span>').text(translate(tile.label)))
          .click(function pick () { choose(types[0]); })
      );
    });
    var subtypes = $('<div id="nsSubtypes" role="group">').attr('aria-label', translate('Event Type'));
    $('#nsSubtypes').remove();
    tiles.after(subtypes);
  }

  function refresh () {
    var selected = $('#eventType').val();
    var active = null;

    $('#nsEventTiles button').each(function eachTile () {
      var on = $(this).data('types').indexOf(selected) > -1;
      if (on) { active = $(this).data('types'); }
      $(this).attr('aria-pressed', String(on));
    });

    var subtypes = $('#nsSubtypes').empty();
    if (active && active.length > 1) {
      active.forEach(function eachType (type) {
        subtypes.append(
          $('<button type="button" data-ui class="ns-chip">')
            .attr('aria-pressed', String(type === selected))
            .text(translate(careportal.resolveEventName(type)))
            .click(function pick () { choose(type); })
        );
      });
    }

    // Nothing chosen yet: only the tiles matter
    $('#treatmentDrawer').toggleClass('no-type', !active && !$('#treatmentDrawer').hasClass('all-types'));
    summarize();
  }

  function summarize () {
    var parts = [];
    function part (field, unit) {
      var input = $(field);
      if (input.val() && input.closest('label, fieldset').css('display') !== 'none') { parts.push(input.val() + ' ' + unit); }
    }
    var type = $('#eventType').val();
    if (type && type !== '<none>') { parts.push(translate(careportal.resolveEventName(type))); }
    part('#glucoseValue', client.settings.units === 'mmol' ? 'mmol/L' : 'mg/dL');
    part('#carbsGiven', 'g');
    part('#insulinGiven', translate('U'));
    part('#duration', translate('mins'));
    if (parts.length) {
      parts.push($('#othertime').is(':checked') ? $('#eventDateValue').val() + ' ' + $('#eventTimeValue').val() : translate('Now').toLowerCase());
    }
    $('#nsSummary').text(parts.length ? translate('Check: %1', { params: [parts.join(', ')] }) : '');
  }

  function step (input, amount) {
    var digits = amount % 1 ? 1 : 0;
    var current = parseFloat(String(input.val()).replace(',', '.')) || 0;
    var next = Math.max(0, current + amount);
    var decimals = Math.max(digits, (String(current).split('.')[1] || '').length);
    input.val(String(Number(next.toFixed(decimals)))).trigger('input');
  }

  function addSteppers () {
    Object.keys(STEPS).forEach(function eachField (id) {
      var input = $('#' + id);
      if (!input.length || input.parent().hasClass('ns-stepper')) { return; }
      /* eslint-disable-next-line security/detect-object-injection */ // own keys only
      var amount = STEPS[id] || (client.settings.units === 'mmol' ? .1 : 1);
      var label = input.closest('label').find('span').first().text() || translate('BG');

      function button (sign, name) {
        return $('<button type="button" data-ui>').text(sign < 0 ? '−' : '+').attr('aria-label', label + ': ' + translate(name))
          .click(function change (event) {
            event.preventDefault(); // inside a label a click would also focus the field
            step(input, sign * amount);
          });
      }

      input.wrap('<span class="ns-stepper">').before(button(-1, 'less')).after(button(1, 'more'));
    });
  }

  form.reset = function reset () {
    buildTiles();
    showAllTypes(false);
    refresh();
  };

  $('#nsAllTypes').click(function toggle () {
    showAllTypes(!$('#treatmentDrawer').hasClass('all-types'));
    refresh();
  });
  $('#treatment-form').on('input change', refresh);
  addSteppers();

  return form;
}

module.exports = init;
