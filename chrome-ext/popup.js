/* Popup: only the master switch; detailed settings live on the options page. */

(function () {
  'use strict';

  var SETTINGS = self.__ROE_SETTINGS;
  var hint = document.getElementById('hint');
  if (!SETTINGS) {
    hint.textContent = 'settings.js не собран';
    return;
  }

  var DEFAULTS = SETTINGS.defaults;
  var master = document.getElementById('master');

  var version = '';
  try {
    version = chrome.runtime.getManifest().version;
  } catch (e) {
    version = '';
  }
  document.getElementById('ver').textContent = version ? 'v' + version : '';

  function render(enabled) {
    master.checked = !!enabled;
    hint.textContent = enabled
      ? 'Остальные настройки — ПКМ по иконке → Параметры'
      : 'Все функции выключены';
  }

  chrome.storage.sync.get(DEFAULTS, function (settings) {
    render(settings.master);
  });

  master.addEventListener('change', function () {
    chrome.storage.sync.set({ master: master.checked }, function () {
      render(master.checked);
    });
  });
})();
