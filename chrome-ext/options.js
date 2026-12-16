/* Options page: site tabs from settings.json, feature switches and actions. */

(function () {
  'use strict';

  var SETTINGS = self.__ROE_SETTINGS;
  var hint = document.getElementById('hint');
  if (!SETTINGS) {
    hint.textContent = 'settings.js не собран';
    return;
  }

  var DEFAULTS = SETTINGS.defaults;
  var CATALOG = SETTINGS.catalog || [];
  var TABS = SETTINGS.tabs || [];

  var tabsEl = document.getElementById('tabs');
  var panelsEl = document.getElementById('panels');
  var master = document.getElementById('master');
  var themeToggle = document.getElementById('theme');
  var state = {};
  var inputs = { master: master };
  var changeHints = {};
  var tabButtons = {};
  var tabPanels = {};

  for (var k in DEFAULTS) state[k] = DEFAULTS[k];

  var version = '';
  try {
    version = chrome.runtime.getManifest().version;
  } catch (e) {
    version = '';
  }
  document.getElementById('ver').textContent = version ? 'v' + version : '';

  /* ───────────────────────── tabs ───────────────────────── */

  function selectTab(tabId) {
    TABS.forEach(function (tab) {
      var active = tab.id === tabId;
      var button = tabButtons[tab.id];
      var panel = tabPanels[tab.id];
      if (button) {
        button.classList.toggle('is-active', active);
        button.setAttribute('aria-selected', active ? 'true' : 'false');
        button.tabIndex = active ? 0 : -1;
      }
      if (panel) panel.hidden = !active;
    });
  }

  function makeRow(row, tab) {
    var label = document.createElement('label');
    label.className = 'row';

    var text = document.createElement('span');
    text.className = 'text';
    var title = document.createElement('b');
    title.textContent = row.title || row.key;
    text.appendChild(title);
    if (row.hint) {
      var small = document.createElement('small');
      small.textContent = row.hint;
      text.appendChild(small);
    }

    var input = document.createElement('input');
    input.type = 'checkbox';
    input.className = 'switch';
    input.id = row.key;

    label.appendChild(text);
    label.appendChild(input);

    inputs[row.key] = input;
    changeHints[row.key] = tab.changeHint || '';
    return label;
  }

  function makeAction(action) {
    var button = document.createElement('button');
    button.type = 'button';
    button.className = 'report';
    button.textContent = action.label || action.id;
    button.setAttribute('data-action', action.id);
    if (action.id === 'report') button.id = 'report';
    button.addEventListener('click', function () {
      var handler = ACTIONS[action.id];
      if (handler) handler(button);
    });
    return button;
  }

  function buildTabs() {
    TABS.forEach(function (tab, index) {
      var button = document.createElement('button');
      button.type = 'button';
      button.className = 'tab';
      button.id = 'tab-' + tab.id;
      button.setAttribute('role', 'tab');
      button.setAttribute('aria-controls', 'panel-' + tab.id);
      button.textContent = tab.title || tab.id;
      button.addEventListener('click', function () { selectTab(tab.id); });
      button.addEventListener('keydown', function (event) {
        var step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
        if (!step || !TABS.length) return;
        event.preventDefault();
        var next = TABS[(index + step + TABS.length) % TABS.length];
        selectTab(next.id);
        if (tabButtons[next.id]) tabButtons[next.id].focus();
      });
      tabsEl.appendChild(button);
      tabButtons[tab.id] = button;

      var panel = document.createElement('section');
      panel.className = 'tab-panel';
      panel.id = 'panel-' + tab.id;
      panel.setAttribute('role', 'tabpanel');
      panel.setAttribute('aria-labelledby', 'tab-' + tab.id);
      panel.hidden = index !== 0;

      (tab.sections || []).forEach(function (section) {
        if (section.title) {
          var heading = document.createElement('p');
          heading.className = 'section';
          heading.textContent = section.title;
          panel.appendChild(heading);
        }
        (section.rows || []).forEach(function (row) {
          panel.appendChild(makeRow(row, tab));
        });
      });
      (tab.actions || []).forEach(function (action) {
        panel.appendChild(makeAction(action));
      });

      panelsEl.appendChild(panel);
      tabPanels[tab.id] = panel;
    });

    if (TABS.length) selectTab(TABS[0].id);
  }

  /* ───────────────────────── state ───────────────────────── */

  function render() {
    Object.keys(inputs).forEach(function (key) {
      if (inputs[key]) inputs[key].checked = !!state[key];
    });

    if (themeToggle && window.SSAP_THEME) {
      themeToggle.checked = window.SSAP_THEME.isDark();
    }

    var off = !state.master;
    panelsEl.classList.toggle('is-off', off);
    Array.prototype.forEach.call(panelsEl.querySelectorAll('input'), function (input) {
      input.disabled = off;
    });

    hint.textContent = off
      ? 'Все функции выключены'
      : 'Изменения применяются сразу';
  }

  function bindInput(key) {
    var input = inputs[key];
    if (!input) return;
    input.addEventListener('change', function () {
      state[key] = input.checked;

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
        } else if (changeHints[key]) {
          hint.textContent = changeHints[key];
        }
      });
    });
  }

  function loadState(callback) {
    chrome.storage.sync.get(DEFAULTS, function (settings) {
      for (var key in DEFAULTS) state[key] = settings[key];
      if (callback) callback();
    });
  }

  buildTabs();
  Object.keys(inputs).forEach(bindInput);

  if (themeToggle && window.SSAP_THEME) {
    themeToggle.addEventListener('change', function () {
      window.SSAP_THEME.set(themeToggle.checked ? 'dark' : 'light');
    });
  }

  loadState(render);

  if (chrome.storage.onChanged && chrome.storage.onChanged.addListener) {
    chrome.storage.onChanged.addListener(function (changes, area) {
      if (area !== 'sync') return;
      loadState(render);
    });
  }

  /* ───────────────────────── ad report (realoem.com) ───────────────────────── */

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

  function runAdReport(button) {
    button.disabled = true;
    hint.textContent = 'Собираю отчёт…';

    function finish(text) {
      button.disabled = false;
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
  }

  var ACTIONS = {
    report: runAdReport
  };
})();
