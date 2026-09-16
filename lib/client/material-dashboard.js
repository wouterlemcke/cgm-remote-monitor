'use strict';

// React owns the shell. The existing client owns the live glucose/status DOM
// inside LegacyContent, so D3, plugin updates and alarm handlers keep their nodes.
var React = require('react');
var createRoot = require('react-dom/client').createRoot;
var flushSync = require('react-dom').flushSync;
var ThemeProvider = require('@mui/material/styles').ThemeProvider;
var createTheme = require('@mui/material/styles').createTheme;
var AppBar = require('@mui/material/AppBar').default;
var Toolbar = require('@mui/material/Toolbar').default;
var Typography = require('@mui/material/Typography').default;
var IconButton = require('@mui/material/IconButton').default;
var Button = require('@mui/material/Button').default;
var Paper = require('@mui/material/Paper').default;
var Box = require('@mui/material/Box').default;
var h = React.createElement;

var theme = createTheme({
  palette: {
    mode: 'dark',
    primary: { main: '#a8c7fa' },
    background: { default: '#101418', paper: '#1b2027' },
    text: { primary: '#e3e8ef', secondary: '#aab5c4' }
  },
  typography: { fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif' },
  shape: { borderRadius: 20 },
  components: {
    MuiButton: { styleOverrides: { root: { textTransform: 'none', fontWeight: 600 } } },
    MuiPaper: { styleOverrides: { root: { backgroundImage: 'none' } } }
  }
});

function LegacyContent (props) {
  var ref = React.useRef(null);
  React.useLayoutEffect(function () {
    ref.current.appendChild(props.node);
  }, [props.node]);
  return h(Box, { ref: ref, className: props.className });
}

function Action (props) {
  var anchor = props.anchor;
  var icon = anchor.querySelector('i');
  return h(IconButton, {
    component: 'a',
    id: anchor.id,
    href: anchor.getAttribute('href'),
    className: anchor.className,
    'aria-label': anchor.getAttribute('aria-label'),
    'original-title': anchor.getAttribute('original-title'),
    style: { display: anchor.style.display || undefined },
    color: 'inherit'
  }, icon && h('i', {
    className: icon.className,
    'aria-hidden': true,
    style: { color: icon.style.color || undefined }
  }));
}

function Dashboard (props) {
  return h(ThemeProvider, { theme: theme },
    h(AppBar, { id: 'toolbar', position: 'static', elevation: 0 },
      h(Toolbar, { className: 'material-toolbar', disableGutters: true },
        h('img', { src: 'images/logo2.png', alt: '', width: 32, height: 32 }),
        h(Typography, { component: 'h1', className: 'customTitle', variant: 'h6' }, props.title),
        h(Button, { href: 'report', className: 'material-reports translate', color: 'inherit' }, 'Reports'),
        h(Box, { id: 'buttonbar', role: 'navigation', 'aria-label': 'Menu' },
          props.actions.map(function (anchor) { return h(Action, { key: anchor.id, anchor: anchor }); })
        )
      )
    ),
    h(Paper, { elevation: 0, className: 'material-summary' },
      h(LegacyContent, { node: props.primary })
    )
  );
}

function init () {
  var container = document.getElementById('container');
  if (!container || container.querySelector('.material-dashboard-root')) return;
  var toolbar = container.querySelector('#toolbar');
  var primary = container.querySelector('.primary');
  if (!toolbar || !primary) return;

  var props = {
    title: toolbar.querySelector('.customTitle').textContent,
    actions: Array.from(toolbar.querySelectorAll('#buttonbar a')),
    primary: primary
  };
  var mount = document.createElement('div');
  mount.className = 'material-dashboard-root';
  container.insertBefore(mount, toolbar);
  toolbar.remove();
  document.body.classList.add('material-dashboard');

  // Client initialization immediately follows bundle evaluation. Mount all
  // selector targets synchronously before jQuery binds its existing handlers.
  flushSync(function () { createRoot(mount).render(h(Dashboard, props)); });

  var range = primary.querySelector('.focus-range');
  if (!range) return;
  Array.from(range.querySelectorAll('li')).slice(1).forEach(function (item) {
    var label = item.textContent;
    flushSync(function () {
      createRoot(item).render(h(ThemeProvider, { theme: theme },
        h(Button, { size: 'small', 'aria-label': item.hasAttribute('data-hours') ? label + ' hours' : 'More chart options' }, label)
      ));
    });
  });
}

module.exports = { init: init };
