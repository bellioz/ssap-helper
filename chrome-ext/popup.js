/* Popup: master switch and the "Настройки" button; features live on options. */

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
  var settingsButton = document.getElementById('settings');

  var version = '';
  try {
    version = chrome.runtime.getManifest().version;
  } catch (e) {
    version = '';
  }
  document.getElementById('ver').textContent = version ? 'v' + version : '';

  function render(enabled) {
    master.checked = !!enabled;
    hint.textContent = enabled ? '' : 'Все функции выключены';
  }

  chrome.storage.sync.get(DEFAULTS, function (settings) {
    render(settings.master);
  });

  master.addEventListener('change', function () {
    chrome.storage.sync.set({ master: master.checked }, function () {
      render(master.checked);
    });
  });

  settingsButton.addEventListener('click', function () {
    if (chrome.runtime && chrome.runtime.openOptionsPage) {
      chrome.runtime.openOptionsPage();
    } else if (chrome.tabs && chrome.tabs.create) {
      chrome.tabs.create({ url: chrome.runtime.getURL('options.html') });
    }
  });
})();
