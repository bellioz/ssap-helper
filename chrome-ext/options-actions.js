/*
 * Side-effect actions of the options page:
 *   - report  — request the ad report from the active realoem.com tab;
 *   - croxy   — request/revoke optional all-sites permission for dec.vin proxy;
 *   - bidcars — request/revoke optional bid.cars permission for photo saving.
 *
 * options.js builds the UI and passes the panels root plus a hint setter;
 * this module owns Chrome API calls, permission listeners and clipboard fallback.
 */

(function (global) {
  'use strict';

  var PERMISSION_ACTIONS = {
    croxy: {
      origins: ['*://*/*'],
      onHint: 'Работа через web-proxy включена',
      offHint: 'Работа через web-proxy отключена',
      failOffHint: 'Не удалось отключить работу через web-proxy'
    },
    bidcars: {
      // *://*.bid.cars/* covers bid.cars and the mercury.bid.cars thumbnails;
      // pluto.bid.car is needed for the full-size photos. The explicit mercury
      // origin is kept only to clean up grants made by older versions.
      origins: ['*://*.bid.cars/*', 'https://pluto.bid.car/*'],
      legacyOrigins: ['https://mercury.bid.cars/*'],
      onHint: 'Сохранение фото с bid.cars включено',
      offHint: 'Сохранение фото с bid.cars отключено',
      failOffHint: 'Не удалось отключить сохранение фото с bid.cars',
      allSitesHint: 'Сначала выключите работу через web-proxy — он открывает доступ ко всем сайтам'
    }
  };

  function create(opts) {
    opts = opts || {};
    var root = opts.root || null;
    var setHint = opts.setHint || function () {};

    function hasPermissionsApi() {
      return !!(chrome.permissions &&
        typeof chrome.permissions.contains === 'function' &&
        typeof chrome.permissions.request === 'function' &&
        typeof chrome.permissions.remove === 'function');
    }

    function createPermissionAction(kind, config) {
      var origins = config.origins.slice();
      var legacyOrigins = (config.legacyOrigins || []).slice();
      var enabled = false;

      function button() {
        return root && root.querySelector
          ? root.querySelector('[data-action="' + kind + '"]')
          : null;
      }

      function render(on) {
        enabled = !!on;
        var btn = button();
        if (!btn) return;
        btn.classList.toggle('is-on', enabled);
        btn.setAttribute('aria-pressed', enabled ? 'true' : 'false');
        var labelOn = btn.getAttribute('data-label-on');
        if (labelOn) {
          if (!btn.getAttribute('data-label-off')) {
            btn.setAttribute('data-label-off', btn.textContent);
          }
          btn.textContent = enabled ? labelOn : btn.getAttribute('data-label-off');
        }
      }

      function refresh() {
        if (!hasPermissionsApi()) return;
        chrome.permissions.contains({ origins: origins }, function (granted) {
          if (chrome.runtime.lastError) granted = false;
          render(granted);
        });
      }

      // Remove origins one by one: Chrome may reject a combined remove() call
      // with several origins, leaving the button stuck in the "on" state.
      function removeOrigins(done) {
        var remaining = legacyOrigins.concat(origins);
        function next() {
          if (!remaining.length) {
            chrome.permissions.contains({ origins: origins }, function (granted) {
              if (chrome.runtime.lastError) granted = false;
              if (!granted) {
                done(false, false);
                return;
              }
              // A broader all-sites grant (web-proxy) still covers bid.cars.
              chrome.permissions.contains({ origins: ['*://*/*'] }, function (allSites) {
                if (chrome.runtime.lastError) allSites = false;
                done(true, !!allSites && config.allSitesHint);
              });
            });
            return;
          }
          chrome.permissions.remove({ origins: [remaining.shift()] }, function () {
            if (chrome.runtime.lastError) void chrome.runtime.lastError;
            next();
          });
        }
        next();
      }

      function toggle() {
        var btn = button();
        if (!btn) return;
        if (!hasPermissionsApi()) {
          setHint('Разрешения недоступны в этом браузере');
          return;
        }
        if (enabled) {
          removeOrigins(function (stillGranted, allSitesHint) {
            render(stillGranted);
            if (!stillGranted) setHint(config.offHint);
            else if (allSitesHint) setHint(allSitesHint);
            else setHint(config.failOffHint);
          });
          return;
        }
        chrome.permissions.request({ origins: origins }, function (granted) {
          var ok = !!granted && !chrome.runtime.lastError;
          render(ok);
          setHint(ok ? config.onHint : 'Разрешение не выдано');
        });
      }

      function init() {
        var btn = button();
        if (!btn) return;
        if (!hasPermissionsApi()) {
          btn.disabled = true;
          return;
        }
        refresh();
        if (chrome.permissions.onAdded && chrome.permissions.onAdded.addListener) {
          chrome.permissions.onAdded.addListener(function () { refresh(); });
        }
        if (chrome.permissions.onRemoved && chrome.permissions.onRemoved.addListener) {
          chrome.permissions.onRemoved.addListener(function () { refresh(); });
        }
      }

      return {
        toggle: toggle,
        init: init,
        refresh: refresh
      };
    }

    var permissionActions = {};
    Object.keys(PERMISSION_ACTIONS).forEach(function (kind) {
      permissionActions[kind] = createPermissionAction(kind, PERMISSION_ACTIONS[kind]);
    });

    function toggleCroxy() { permissionActions.croxy.toggle(); }
    function toggleBidcars() { permissionActions.bidcars.toggle(); }

    function initPermissions() {
      Object.keys(permissionActions).forEach(function (kind) {
        permissionActions[kind].init();
      });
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
        croxy: toggleCroxy,
        bidcars: toggleBidcars
      },
      initPermissions: initPermissions
    };
  }

  global.__ROE_OPTIONS_ACTIONS = { create: create };
})(self);
