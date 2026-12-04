/*
 * Settings gate for RealOEM Enhancer.
 *
 * Runs in the isolated world, where chrome.storage is available. It injects or
 * removes the cosmetic CSS and publishes the current state as data-roe-*
 * attributes. ads.js and content.js run in the page's MAIN world (AdThrive
 * cloaks ad-slot attributes), where chrome.* APIs are not available, so the
 * attributes are the bridge.
 *
 * Defaults, catalog keys and the CSS key come from settings.json (generated
 * into settings.js) — the single source of truth shared with popup.js and the
 * content.js wrapper.
 */

(function () {
  'use strict';

  var SETTINGS = self.__ROE_SETTINGS;
  if (!SETTINGS) {
    console.error('[RealOEM Enhancer] settings.js is missing');
    return;
  }

  var DEFAULTS = SETTINGS.defaults;
  var CATALOG = SETTINGS.catalog;
  var CSS_KEY = SETTINGS.cssKey;
  var STYLES = self.__RO_STYLES || { filters: '', site: '' };
  var lastCatalog = null;

  function ensureStyle(id, css) {
    if (!css) return;
    var el = document.getElementById(id);
    if (el) return;
    el = document.createElement('style');
    el.id = id;
    el.textContent = css;
    (document.head || document.documentElement).appendChild(el);
  }

  function removeStyle(id) {
    var el = document.getElementById(id);
    if (el) el.remove();
  }

  function apply(settings) {
    var root = document.documentElement;
    if (!root) {
      document.addEventListener('DOMContentLoaded', function () { apply(settings); }, { once: true });
      return;
    }

    var master = !!settings.master;
    var cleanOn = master && !!settings[CSS_KEY];

    root.setAttribute('data-roe-css', cleanOn ? 'on' : 'off');

    var catalogOn = false;
    var fingerprint = [];
    for (var i = 0; i < CATALOG.length; i++) {
      var key = CATALOG[i];
      var enabled = master && !!settings[key];
      root.setAttribute('data-roe-' + key, enabled ? 'on' : 'off');
      if (enabled) catalogOn = true;
      fingerprint.push(enabled);
    }
    root.setAttribute('data-roe-catalog', catalogOn ? 'on' : 'off');

    if (cleanOn) {
      ensureStyle('roe-style-filters', STYLES.filters);
      ensureStyle('roe-style-site', STYLES.site);
    } else {
      removeStyle('roe-style-filters');
      removeStyle('roe-style-site');
    }

    // content.js cannot undo the tables, links and buttons it built, so a
    // changed catalog switch needs a page reload. Only the top frame reloads.
    var state = fingerprint.join('|');
    if (lastCatalog !== null && lastCatalog !== state && window.top === window) {
      location.reload();
      return;
    }
    lastCatalog = state;
  }

  function load() {
    chrome.storage.sync.get(DEFAULTS, apply);
  }

  load();

  chrome.storage.onChanged.addListener(function (changes, area) {
    if (area === 'sync') load();
  });
})();
