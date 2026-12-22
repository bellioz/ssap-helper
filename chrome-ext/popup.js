/* Popup: master switch, quick per-site masters and "Настройки" button. */

(function () {
  'use strict';

  var SETTINGS = self.__ROE_SETTINGS;
  var hint = document.getElementById('hint');
  if (!SETTINGS) {
    hint.textContent = 'settings.js не собран';
    return;
  }

  var DEFAULTS = SETTINGS.defaults;
  var TABS = SETTINGS.tabs || [];
  var master = document.getElementById('master');
  var settingsButton = document.getElementById('settings');
  var generationsButton = document.getElementById('generations');
  var siteSwitches = document.getElementById('site-switches');
  var siteInputs = {};
  var lastSettings = {};

  var version = '';
  try {
    version = chrome.runtime.getManifest().version;
  } catch (e) {
    version = '';
  }
  document.getElementById('ver').textContent = version ? 'v' + version : '';

  function saveFailure() {
    render(lastSettings);
    hint.textContent = 'Не удалось сохранить настройки';
  }

  function render(settings, hintText) {
    lastSettings = settings;
    var globalOff = !settings.master;
    master.checked = !globalOff;
    if (siteSwitches) siteSwitches.classList.toggle('is-off', globalOff);
    TABS.forEach(function (tab) {
      var input = siteInputs[tab.masterKey];
      if (!input) return;
      input.checked = !!settings[tab.masterKey];
      input.disabled = globalOff;
    });
    hint.textContent = globalOff
      ? 'Все функции выключены'
      : (hintText || '');
  }

  if (siteSwitches) {
    TABS.forEach(function (tab) {
      if (!tab.masterKey) return;
      var label = document.createElement('label');
      label.className = 'site-switch';

      var name = document.createElement('span');
      name.className = 'site-switch-name';
      name.textContent = tab.title || tab.id;

      var input = document.createElement('input');
      input.type = 'checkbox';
      input.className = 'switch';
      input.id = tab.masterKey;
      input.setAttribute('aria-label', 'Включить ' + (tab.title || tab.id));

      label.appendChild(name);
      label.appendChild(input);
      siteSwitches.appendChild(label);
      siteInputs[tab.masterKey] = input;

      input.addEventListener('change', function () {
        var patch = {};
        patch[tab.masterKey] = input.checked;
        chrome.storage.sync.set(patch, function () {
          if (chrome.runtime && chrome.runtime.lastError) {
            saveFailure();
            return;
          }
          lastSettings[tab.masterKey] = input.checked;
          render(lastSettings, input.checked ? '' : 'Отключено на ' + (tab.title || tab.id));
        });
      });
    });
  }

  chrome.storage.sync.get(DEFAULTS, function (settings) {
    render(settings);
  });

  master.addEventListener('change', function () {
    var checked = master.checked;
    chrome.storage.sync.set({ master: checked }, function () {
      if (chrome.runtime && chrome.runtime.lastError) {
        saveFailure();
        return;
      }
      lastSettings.master = checked;
      render(lastSettings);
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
    if (host === 'bid.cars' || /\.bid\.cars$/.test(host)) return 'bidcars';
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
