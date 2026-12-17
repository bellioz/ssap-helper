/*
 * Side-effect actions of the options page:
 *   - report  — request the ad report from the active realoem.com tab;
 *   - croxy   — request/revoke optional all-sites permission for dec.vin proxy.
 *
 * options.js builds the UI and passes the panels root plus a hint setter;
 * this module owns Chrome API calls, permission listeners and clipboard fallback.
 */

(function (global) {
  'use strict';

  var PROXY_ORIGINS = ['*://*/*'];

  function create(opts) {
    opts = opts || {};
    var root = opts.root || null;
    var setHint = opts.setHint || function () {};
    var croxyEnabled = false;

    function croxyButton() {
      return root && root.querySelector
        ? root.querySelector('[data-action="croxy"]')
        : null;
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
        setHint('Разрешения недоступны в этом браузере');
        return;
      }
      if (croxyEnabled) {
        chrome.permissions.remove({ origins: PROXY_ORIGINS }, function (removed) {
          var failed = !!chrome.runtime.lastError || !removed;
          renderCroxy(failed);
          setHint(failed
            ? 'Не удалось отключить работу через web-proxy'
            : 'Работа через web-proxy отключена');
        });
        return;
      }
      chrome.permissions.request({ origins: PROXY_ORIGINS }, function (granted) {
        var ok = !!granted && !chrome.runtime.lastError;
        renderCroxy(ok);
        setHint(ok
          ? 'Работа через web-proxy включена'
          : 'Разрешение не выдано');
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
      setHint('Собираю отчёт…');

      function finish(text) {
        button.disabled = false;
        setHint(text);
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

    return {
      handlers: {
        report: runAdReport,
        croxy: toggleCroxy
      },
      initCroxy: initCroxy,
      isCroxyEnabled: function () { return croxyEnabled; }
    };
  }

  global.__ROE_OPTIONS_ACTIONS = { create: create };
})(self);
