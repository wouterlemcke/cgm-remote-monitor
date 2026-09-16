'use strict';

var assert = require('assert');
var fs = require('fs');
var path = require('path');
var ejs = require('ejs');
var JSDOM = require('jsdom').JSDOM;

describe('Material dashboard integration', function () {
  this.timeout(30000);
  var dom;
  var original;
  var errors = [];
  var legacy;
  var originalIds;

  before(function () {
    var filename = path.resolve(__dirname, '../views/index.html');
    var html = ejs.render(fs.readFileSync(filename, 'utf8'), {
      type: 'index', title: '', bundle: '/bundle'
    }, { filename: filename });
    dom = new JSDOM(html, { url: 'http://localhost/', runScripts: 'outside-only', pretendToBeVisual: true });
    legacy = new JSDOM(html, { url: 'http://localhost/', runScripts: 'outside-only', pretendToBeVisual: true });
    // Load the same bundle on the reference page, withholding only the new shell.
    legacy.window.document.getElementById('container').id = 'legacy-container';
    dom.window.console.error = function (message) { errors.push(message); };
    var document = dom.window.document;
    originalIds = Array.from(document.querySelectorAll('[id]')).map(function (node) { return node.id; }).sort();
    original = {};
    ['.currentBG', '.statusPills', '.majorPills', '.minorPills', '#chartContainer', '#drawer', '#treatmentDrawer'].forEach(function (selector) {
      original[selector] = document.querySelector(selector);
    });
    var bundle = fs.readFileSync(path.resolve(__dirname,
      '../node_modules/.cache/_ns_cache/public/js/bundle.app.js'), 'utf8');
    dom.window.eval(bundle);
    legacy.window.eval(bundle);
    legacy.window.document.getElementById('legacy-container').id = 'container';
    // jsdom does not fetch linked stylesheets; load the baseline cascade too.
    [legacy, dom].forEach(function (page) {
      var style = page.window.document.createElement('style');
      style.textContent = fs.readFileSync(path.resolve(__dirname, '../static/css/main.css'), 'utf8');
      page.window.document.head.prepend(style);
    });
  });

  after(function () {
    if (dom) dom.window.close();
    if (legacy) legacy.window.close();
  });

  it('retains every original dashboard, settings and treatment ID', function () {
    var ids = Array.from(dom.window.document.querySelectorAll('[id]')).map(function (node) { return node.id; }).sort();
    assert.deepStrictEqual(ids, originalIds);
  });

  ['loop', 'aaps', 'trio', 'phone-uploader'].forEach(function (source) {
    it('renders the same plugin values, states and tooltip data for ' + source, function () {
      var fixture = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures/captured', source, 'pills-golden.json'), 'utf8'));
      var plugins = require('../lib/plugins')({
        moment: require('moment-timezone'),
        language: require('../lib/language')(),
        levels: require('../lib/levels'),
        settings: { isEnabled: function () { return true; } },
        extendedSettings: {}
      }).registerClientDefaults();

      function render (page) {
        var previousDollar = global.$;
        var $ = page.window.$;
        global.$ = $;
        try {
          $('.majorPills, .minorPills, .statusPills').empty();
          var tooltip = page.window.d3.select(page.window.document.body).append('div');
          var base = require('../lib/plugins/pluginbase')(
            $('.majorPills'), $('.minorPills'), $('.statusPills'), $('.bgStatus'), tooltip
          );
          var result = {};
          Object.keys(fixture.pills).forEach(function (name) {
            var plugin = plugins(name);
            assert(plugin, 'Missing plugin: ' + name);
            fixture.pills[name].forEach(function (options) {
              base.updatePillText(plugin, options);
              var pill = $('.pill.' + name);
              pill.trigger($.Event('mouseover', { pageX: 10, pageY: 20 }));
              result[name] = {
                markup: pill[0].outerHTML,
                tooltip: options.info && options.info.length ? tooltip.node().textContent : '',
                display: page.window.getComputedStyle(pill[0]).display
              };
            });
          });
          tooltip.remove();
          return result;
        } finally {
          if (previousDollar === undefined) delete global.$;
          else global.$ = previousDollar;
        }
      }
      assert.deepStrictEqual(render(dom), render(legacy));
    });
  });

  it('keeps warning and urgent status values in their original alarm colors', function () {
    ['warn', 'urgent'].forEach(function (state) {
      function color (page) {
        var pill = page.window.document.createElement('span');
        pill.className = 'pill timeago ' + state;
        pill.innerHTML = '<em>20 minutes ago</em>';
        page.window.document.querySelector('.statusPills').appendChild(pill);
        var result = page.window.getComputedStyle(pill.querySelector('em')).color;
        pill.remove();
        return result;
      }
      assert.strictEqual(color(dom), color(legacy));
    });
  });

  it('positions the chart below the full padded status card and overflowing plugins', function () {
    var $ = dom.window.$;
    var card = $('<div style="height:100px;padding:12px;border:1px solid"></div>').appendTo('body');
    var plugin = $('<div style="height:24px"></div>').appendTo('body');
    // Layout coordinates are supplied because jsdom has no rendering engine.
    card.offset = function () { return { top: 80 }; };
    plugin.offset = function () { return { top: 150 }; };
    var bottom = require('../lib/client/dashboard-layout');
    assert.strictEqual(bottom([card, plugin, $('.missing-pill')]), 206);
    plugin.offset = function () { return { top: 220 }; };
    assert.strictEqual(bottom([card, plugin]), 244);
    card.remove();
    plugin.remove();
  });

  it('mounts Material components before the legacy client initializes', function () {
    var document = dom.window.document;
    assert(document.querySelector('#toolbar.MuiAppBar-root'));
    assert(document.querySelector('.material-summary.MuiPaper-root'));
    assert(document.querySelector('#drawerToggle.MuiIconButton-root'));
    assert.deepStrictEqual(errors, []);
  });

  it('preserves live data, chart and treatment nodes and their identities', function () {
    Object.keys(original).forEach(function (selector) {
      assert.strictEqual(dom.window.document.querySelector(selector), original[selector], selector);
    });
    original['.currentBG'].textContent = '123';
    assert.strictEqual(dom.window.document.querySelector('.currentBG').textContent, '123');
  });

  it('retains unique action selectors and permission-dependent visibility', function () {
    var document = dom.window.document;
    ['drawerToggle', 'testAlarms', 'treatmentDrawerToggle', 'lockedToggle', 'editbutton', 'adminnotifies'].forEach(function (id) {
      assert.strictEqual(document.querySelectorAll('#' + id).length, 1);
    });
    assert.strictEqual(document.getElementById('treatmentDrawerToggle').style.display, 'none');
    assert.strictEqual(document.getElementById('lockedToggle').style.display, 'none');
    assert.strictEqual(document.getElementById('drawerToggle').getAttribute('aria-label'), 'Settings');
  });

  it('lets existing jQuery action handlers receive Material button clicks', function () {
    var clicked = false;
    dom.window.$('#drawerToggle').on('click', function (event) {
      event.preventDefault();
      clicked = true;
    });
    dom.window.document.querySelector('#drawerToggle i').click();
    assert(clicked);
  });

  it('provides keyboard-focusable range buttons without losing the selected range hooks', function () {
    var document = dom.window.document;
    [2, 3, 4, 6, 12, 24].forEach(function (hours) {
      var item = document.querySelector('.focus-range li[data-hours="' + hours + '"]');
      var button = item.querySelector('button');
      assert(button && button.tabIndex === 0);
      assert.strictEqual(button.textContent, String(hours));
    });
    assert(document.querySelector('.focus-range li:last-child button'));
  });
});
