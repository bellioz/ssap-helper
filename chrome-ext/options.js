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
  var siteMasterHints = {};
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

  function makeSiteMaster(tab) {
    var key = tab.masterKey;
    var title = tab.title || tab.id;

    var label = document.createElement('label');
    label.className = 'row master site-master';

    var text = document.createElement('span');
    text.className = 'text';
    var heading = document.createElement('b');
    heading.textContent = 'Включено на ' + title;
    text.appendChild(heading);
    var hint = document.createElement('small');
    hint.textContent = 'Все функции на этом сайте';
    text.appendChild(hint);

    var input = document.createElement('input');
    input.type = 'checkbox';
    input.className = 'switch';
    input.id = key;

    label.appendChild(text);
    label.appendChild(input);

    inputs[key] = input;
    siteMasterHints[key] = {
      on: tab.masterChangeHint || tab.changeHint || 'Изменения применяются сразу',
      off: 'Функции на ' + title + ' выключены'
    };
    return label;
  }

  function makeAction(action) {
    var button = document.createElement('button');
    button.type = 'button';
    button.className = 'report';
    button.textContent = action.label || action.id;
    button.setAttribute('data-action', action.id);
    if (action.labelOn) button.setAttribute('data-label-on', action.labelOn);
    if (action.id === 'report') button.id = 'report';
    if (action.id === 'croxy') button.id = 'croxy';
    button.addEventListener('click', function () {
      var handler = ACTIONS[action.id];
      if (handler) handler(button);
    });
    if (!action.hint) return button;

    var wrap = document.createElement('div');
    wrap.className = 'action';
    wrap.appendChild(button);
    var note = document.createElement('p');
    note.className = 'action-hint';
    note.textContent = action.hint;
    wrap.appendChild(note);
    return wrap;
  }

  function makeSpoiler(config) {
    var details = document.createElement('details');
    details.className = 'spoiler';

    var summary = document.createElement('summary');
    summary.textContent = config.title || 'Подробнее';
    details.appendChild(summary);

    var body = document.createElement('div');
    body.className = 'spoiler-body';

    if (config.note) {
      var note = document.createElement('p');
      note.className = 'spoiler-note';
      note.textContent = config.note;
      body.appendChild(note);
    }

    (config.groups || []).forEach(function (group) {
      if (group.title) {
        var heading = document.createElement('p');
        heading.className = 'spoiler-group';
        heading.textContent = group.title;
        body.appendChild(heading);
      }
      var list = document.createElement('ul');
      list.className = 'spoiler-links';
      (group.links || []).forEach(function (link) {
        if (!link || !link.url) return;
        var item = document.createElement('li');
        var anchor = document.createElement('a');
        anchor.href = link.url;
        anchor.textContent = link.label || link.url;
        anchor.target = '_blank';
        anchor.rel = 'noopener noreferrer';
        anchor.title = link.url;
        item.appendChild(anchor);
        list.appendChild(item);
      });
      body.appendChild(list);
    });

    details.appendChild(body);
    return details;
  }

  function initialTabId() {
    var requested = '';
    try {
      requested = new URLSearchParams(window.location.search).get('tab') || '';
    } catch (e) {
      requested = '';
    }
    for (var i = 0; i < TABS.length; i++) {
      if (TABS[i].id === requested) return requested;
    }
    return TABS.length ? TABS[0].id : '';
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

      if (tab.masterKey) panel.appendChild(makeSiteMaster(tab));

      var features = document.createElement('div');
      features.className = 'site-features';
      (tab.sections || []).forEach(function (section) {
        if (section.title) {
          var heading = document.createElement('p');
          heading.className = 'section';
          heading.textContent = section.title;
          features.appendChild(heading);
        }
        (section.rows || []).forEach(function (row) {
          features.appendChild(makeRow(row, tab));
        });
      });
      (tab.actions || []).forEach(function (action) {
        features.appendChild(makeAction(action));
      });
      if (tab.spoiler) {
        features.appendChild(makeSpoiler(tab.spoiler));
      }
      panel.appendChild(features);

      panelsEl.appendChild(panel);
      tabPanels[tab.id] = panel;
    });

    if (TABS.length) selectTab(initialTabId());
  }

  /* ───────────────────────── state ───────────────────────── */

  function render() {
    Object.keys(inputs).forEach(function (key) {
      if (inputs[key]) inputs[key].checked = !!state[key];
    });

    if (themeToggle && window.SSAP_THEME) {
      themeToggle.checked = window.SSAP_THEME.isDark();
    }

    var globalOff = !state.master;
    panelsEl.classList.toggle('is-off', globalOff);
    TABS.forEach(function (tab) {
      var panel = tabPanels[tab.id];
      if (!panel) return;
      var siteOff = globalOff || (!!tab.masterKey && !state[tab.masterKey]);
      var features = panel.querySelector('.site-features');
      if (features) {
        features.classList.toggle('is-off', siteOff);
        Array.prototype.forEach.call(features.querySelectorAll('input'), function (input) {
          input.disabled = siteOff;
        });
      }
      if (tab.masterKey && inputs[tab.masterKey]) {
        inputs[tab.masterKey].disabled = globalOff;
      }
    });

    hint.textContent = globalOff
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
        } else if (siteMasterHints[key]) {
          hint.textContent = state[key]
            ? siteMasterHints[key].on
            : siteMasterHints[key].off;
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

  /* ───────────────────────── croxy.org proxy (dec.vin) ───────────────────────── */

  var PROXY_ORIGINS = ['*://*/*'];
  var croxyEnabled = false;

  function croxyButton() {
    return panelsEl.querySelector('[data-action="croxy"]');
  }

  function hasPermissionsApi() {
    return !!(chrome.permissions &&
      typeof chrome.permissions.contains === 'function' &&
      typeof chrome.permissions.request === 'function' &&
      typeof chrome.permissions.remove === 'function');
  }

  function renderCroxy(enabled) {
    croxyEnabled = !!enabled;
    var button = croxyButton();
    if (!button) return;
    button.classList.toggle('is-on', croxyEnabled);
    button.setAttribute('aria-pressed', croxyEnabled ? 'true' : 'false');
    var labelOn = button.getAttribute('data-label-on');
    if (labelOn) {
      if (!button.getAttribute('data-label-off')) {
        button.setAttribute('data-label-off', button.textContent);
      }
      button.textContent = croxyEnabled ? labelOn : button.getAttribute('data-label-off');
    }
  }

  function refreshCroxy() {
    if (!hasPermissionsApi()) return;
    chrome.permissions.contains({ origins: PROXY_ORIGINS }, function (granted) {
      if (chrome.runtime.lastError) granted = false;
      renderCroxy(granted);
    });
  }

  function toggleCroxy() {
    var button = croxyButton();
    if (!button) return;
    if (!hasPermissionsApi()) {
      hint.textContent = 'Разрешения недоступны в этом браузере';
      return;
    }
    if (croxyEnabled) {
      chrome.permissions.remove({ origins: PROXY_ORIGINS }, function (removed) {
        var failed = !!chrome.runtime.lastError || !removed;
        renderCroxy(failed);
        hint.textContent = failed
          ? 'Не удалось отключить работу через web-proxy'
          : 'Работа через web-proxy отключена';
      });
      return;
    }
    chrome.permissions.request({ origins: PROXY_ORIGINS }, function (granted) {
      var ok = !!granted && !chrome.runtime.lastError;
      renderCroxy(ok);
      hint.textContent = ok
        ? 'Работа через web-proxy включена'
        : 'Разрешение не выдано';
    });
  }

  function initCroxy() {
    var button = croxyButton();
    if (!button) return;
    if (!hasPermissionsApi()) {
      button.disabled = true;
      return;
    }
    refreshCroxy();
    if (chrome.permissions.onAdded && chrome.permissions.onAdded.addListener) {
      chrome.permissions.onAdded.addListener(function () { refreshCroxy(); });
    }
    if (chrome.permissions.onRemoved && chrome.permissions.onRemoved.addListener) {
      chrome.permissions.onRemoved.addListener(function () { refreshCroxy(); });
    }
  }

  initCroxy();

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
    report: runAdReport,
    croxy: toggleCroxy
  };
})();
