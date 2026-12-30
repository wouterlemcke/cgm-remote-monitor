'use strict';

var STORAGE_KEY = 'nsAppearance';
var CHOICES = ['day', 'night', 'auto'];

/**
 * Day and night colours of the page. This is a choice per device, so it lives
 * in the browser only and is separate from the Nightscout theme setting, which
 * other pages still read. views/index.html applies the same rule before the
 * first paint.
 */
function init ($) {
  var appearance = {};
  var darkQuery = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;

  appearance.choice = function choice () {
    var stored = null;
    try { stored = window.localStorage.getItem(STORAGE_KEY); } catch (err) { /* storage is blocked */ }
    return CHOICES.indexOf(stored) > -1 ? stored : 'auto';
  };

  appearance.isNight = function isNight () {
    var choice = appearance.choice();
    return choice === 'night' || (choice === 'auto' && Boolean(darkQuery && darkQuery.matches));
  };

  appearance.apply = function apply () {
    var night = appearance.isNight();
    document.documentElement.setAttribute('data-appearance', night ? 'night' : 'day');
    $('#nsNight').attr('aria-pressed', String(night));
    $('#ns-appearance-' + appearance.choice()).prop('checked', true);
  };

  appearance.set = function set (choice) {
    try { window.localStorage.setItem(STORAGE_KEY, choice); } catch (err) { /* storage is blocked */ }
    appearance.apply();
  };

  $('#nsNight').click(function toggle (event) {
    appearance.set(appearance.isNight() ? 'day' : 'night');
    event.preventDefault();
  });
  $('input[name=ns-appearance]').change(function pick () { appearance.set($(this).val()); });

  if (darkQuery && darkQuery.addEventListener) { darkQuery.addEventListener('change', appearance.apply); }

  appearance.apply();
  return appearance;
}

module.exports = init;
