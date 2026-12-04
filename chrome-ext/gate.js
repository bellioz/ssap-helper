/*
 * Settings gate for SSAP Helper.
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
    console.error('[SSAP Helper] settings.js is missing');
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

  /* ───────────────────────── ad report for the popup ───────────────────────── */

  var AD_SIZES = [
    [300, 250], [300, 600], [336, 280], [728, 90],
    [970, 90], [970, 250], [320, 100], [320, 50], [160, 600]
  ];

  function matchesAdSize(width, height) {
    for (var i = 0; i < AD_SIZES.length; i++) {
      if (Math.abs(width - AD_SIZES[i][0]) <= 8 &&
          Math.abs(height - AD_SIZES[i][1]) <= 8) return true;
    }
    return false;
  }

  function describe(el) {
    var rect = el.getBoundingClientRect();
    var cs = getComputedStyle(el);
    var id = el.id ? '#' + el.id : '';
    var cls = String(el.className || '').trim().split(/\s+/).filter(Boolean).slice(0, 6);
    var src = el.tagName === 'IFRAME' ? (el.getAttribute('src') || '') : '';
    return [
      el.tagName.toLowerCase() + id + (cls.length ? '.' + cls.join('.') : ''),
      Math.round(rect.width) + 'x' + Math.round(rect.height) +
        '@' + Math.round(rect.left) + ',' + Math.round(rect.top + window.scrollY),
      'min-height=' + cs.minHeight,
      'bg=' + cs.backgroundColor,
      src ? 'src=' + src.slice(0, 160) : ''
    ].filter(Boolean).join(' | ');
  }

  function settingsLine() {
    var root = document.documentElement;
    var keys = ['css', 'catalog'].concat(CATALOG);
    return keys.map(function (key) {
      return key + '=' + (root.getAttribute('data-roe-' + key) || '?');
    }).join(' ');
  }

  function buildReport() {
    var listed = [];
    var nodes = document.querySelectorAll('div,section,aside,iframe,ins');

    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      if (el === document.body || el === document.documentElement) continue;

      var cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden') continue;

      var rect = el.getBoundingClientRect();
      if (rect.width < 100 || rect.height < 50) continue;

      var src = el.tagName === 'IFRAME' ? (el.getAttribute('src') || '') : '';
      var adSrc = /doubleclick|googlesyndication|adthrive|rapt-i-/i.test(src);
      if (!matchesAdSize(rect.width, rect.height) && !adSrc) continue;

      var nested = false;
      for (var j = 0; j < listed.length; j++) {
        if (listed[j].contains(el)) { nested = true; break; }
      }
      if (!nested) listed.push(el);
    }

    var lines = [
      'SSAP Helper — ad report',
      'url: ' + location.href,
      'viewport: ' + window.innerWidth + 'x' + window.innerHeight,
      'settings: ' + settingsLine(),
      'candidates: ' + listed.length
    ];

    for (var k = 0; k < listed.length && k < 40; k++) {
      lines.push((k + 1) + ') ' + describe(listed[k]));
    }

    return lines.join('\n');
  }

  if (chrome.runtime && chrome.runtime.onMessage) {
    chrome.runtime.onMessage.addListener(function (message, sender, sendResponse) {
      if (!message || message.type !== 'roe:report') return;
      try {
        sendResponse({ text: buildReport() });
      } catch (e) {
        sendResponse({ error: String(e) });
      }
    });
  }
})();
