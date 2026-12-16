/* Options page for SSAP Helper: master switch, all features and ad report. */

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
        } else if (key === 'decvin_search') {
          hint.textContent = 'Изменение применится на вкладке dec.vin';
        }
      });
    });
  });

  /* ───────────────────────── ad report ───────────────────────── */

  var reportBtn = document.getElementById('report');

  function fallbackCopy(text) {
    var area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.cssText = 'position:fixed;top:-1000px;left:-1000px';
    document.body.appendChild(area);
    area.select();
    var ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    area.remove();
    return ok;
  }

  function copyText(text, done) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(
        function () { done(true); },
        function () { done(fallbackCopy(text)); }
      );
    } else {
      done(fallbackCopy(text));
    }
  }

  reportBtn.addEventListener('click', function () {
    reportBtn.disabled = true;
    hint.textContent = 'Собираю отчёт…';

    function finish(text) {
      reportBtn.disabled = false;
      hint.textContent = text;
    }

    chrome.tabs.query({ active: true, currentWindow: true }, function (tabs) {
      var tab = tabs && tabs[0];
      if (!tab) { finish('Нет активной вкладки'); return; }

      chrome.tabs.sendMessage(tab.id, { type: 'roe:report' }, { frameId: 0 }, function (response) {
        if (chrome.runtime.lastError || !response || !response.text) {
          finish('Откройте страницу realoem.com');
          return;
        }
        copyText(response.text, function (ok) {
          finish(ok ? 'Отчёт скопирован в буфер обмена' : 'Не удалось скопировать отчёт');
        });
      });
    });
  });
})();
