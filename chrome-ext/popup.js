/* Popup settings for RealOEM Enhancer. */

(function () {
  'use strict';

  var SETTINGS = self.__ROE_SETTINGS;
  var hint = document.getElementById('hint');
  if (!SETTINGS) {
    hint.textContent = 'settings.js не собран';
    return;
  }

  var DEFAULTS = SETTINGS.defaults;
  var KEYS = Object.keys(DEFAULTS);
  var CATALOG = SETTINGS.catalog;

  var rows = document.getElementById('rows');
  var state = {};

  for (var k in DEFAULTS) state[k] = DEFAULTS[k];

  var version = '';
  try {
    version = chrome.runtime.getManifest().version;
  } catch (e) {
    version = '';
  }
  document.getElementById('ver').textContent = version ? 'v' + version : '';

  function render() {
    KEYS.forEach(function (key) {
      document.getElementById(key).checked = !!state[key];
    });

    var off = !state.master;
    rows.classList.toggle('is-off', off);
    Array.prototype.forEach.call(rows.querySelectorAll('input'), function (input) {
      input.disabled = off;
    });

    hint.textContent = off
      ? 'Все функции выключены'
      : 'Изменения применяются сразу';
  }

  chrome.storage.sync.get(DEFAULTS, function (settings) {
    for (var key in DEFAULTS) state[key] = settings[key];
    render();
  });

  KEYS.forEach(function (key) {
    document.getElementById(key).addEventListener('change', function (event) {
      state[key] = event.target.checked;

      var patch = {};
      patch[key] = state[key];

      chrome.storage.sync.set(patch, function () {
        render();

        if (key === 'master') {
          hint.textContent = state.master
            ? 'Страница каталога перезагрузится'
            : 'Все функции выключены';
        } else if (CATALOG.indexOf(key) !== -1) {
          hint.textContent = 'Страница каталога перезагрузится';
        }
      });
    });
  });
})();
