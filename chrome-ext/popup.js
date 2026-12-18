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
  var generationsButton = document.getElementById('generations');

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

  function siteTabFromUrl(url) {
    var host = '';
    try {
      host = new URL(url).hostname.toLowerCase();
    } catch (e) {
      host = '';
    }
    if (host === 'realoem.com' || /\.realoem\.com$/.test(host)) return 'realoem';
    if (host === 'dec.vin' || /\.dec\.vin$/.test(host)) return 'decvin';
    if (host === 'bimmer.work' || /\.bimmer\.work$/.test(host)) return 'bimmerwork';
    return '';
  }

  function optionsUrl(tabId) {
    var base = chrome.runtime && chrome.runtime.getURL
      ? chrome.runtime.getURL('options.html')
      : 'options.html';
    return tabId ? base + '?tab=' + encodeURIComponent(tabId) : base;
  }

  function openOptions(tabId) {
    if (tabId && chrome.tabs && chrome.tabs.create) {
      chrome.tabs.create({ url: optionsUrl(tabId) });
      return;
    }
    if (chrome.runtime && chrome.runtime.openOptionsPage) {
      chrome.runtime.openOptionsPage();
    } else if (chrome.tabs && chrome.tabs.create) {
      chrome.tabs.create({ url: optionsUrl('') });
    }
  }

  settingsButton.addEventListener('click', function () {
    if (chrome.tabs && chrome.tabs.query) {
      chrome.tabs.query({ active: true, currentWindow: true }, function (tabs) {
        if (chrome.runtime && chrome.runtime.lastError) {
          openOptions('');
          return;
        }
        var active = tabs && tabs[0];
        openOptions(siteTabFromUrl(active && active.url));
      });
      return;
    }
    openOptions('');
  });

  document.addEventListener('keydown', function (event) {
    if (event.defaultPrevented || event.isComposing || event.altKey) return;
    if (event.key !== 'Escape') return;
    event.preventDefault();
    window.close();
  });

  if (generationsButton) {
    generationsButton.addEventListener('click', function () {
      if (chrome.tabs && chrome.tabs.create) {
        chrome.tabs.create({ url: chrome.runtime.getURL('generations.html') });
      }
    });
  }
})();
