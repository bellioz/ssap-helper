/*
 * Light/dark theme for popup and options page.
 *
 * Loaded in <head> so the theme is applied before first paint: the value is
 * cached in localStorage synchronously and synced through chrome.storage.sync
 * (key "theme", "light" | "dark") between the popup, the options page and
 * devices. Exposes window.SSAP_THEME for the options page switch.
 */

(function () {
  'use strict';

  var STORAGE_KEY = 'ssap_theme';
  var DEFAULT_THEME = 'light';
  var currentTheme = DEFAULT_THEME;

  function normalize(value) {
    return value === 'dark' ? 'dark' : 'light';
  }

  function readLocal() {
    try {
      var stored = localStorage.getItem(STORAGE_KEY);
      if (stored === 'light' || stored === 'dark') currentTheme = stored;
    } catch (e) { /* localStorage may be unavailable */ }
    return currentTheme;
  }

  function apply(value) {
    currentTheme = normalize(value);
    document.documentElement.setAttribute('data-theme', currentTheme);
    try {
      localStorage.setItem(STORAGE_KEY, currentTheme);
    } catch (e) { /* ignore */ }
    return currentTheme;
  }

  function canSync() {
    return typeof chrome !== 'undefined' &&
      chrome.storage &&
      chrome.storage.sync &&
      typeof chrome.storage.sync.get === 'function';
  }

  function set(value) {
    var theme = apply(value);
    if (canSync()) {
      var patch = {};
      patch.theme = theme;
      if (typeof chrome.storage.sync.set === 'function') {
        chrome.storage.sync.set(patch);
      }
    }
    return theme;
  }

  function toggle() {
    return set(currentTheme === 'dark' ? 'light' : 'dark');
  }

  /* Apply immediately (before CSS paints) from the local cache. */
  apply(readLocal());

  if (canSync()) {
    chrome.storage.sync.get({ theme: currentTheme }, function (settings) {
      apply(settings && settings.theme);
    });
    if (chrome.storage.onChanged && typeof chrome.storage.onChanged.addListener === 'function') {
      chrome.storage.onChanged.addListener(function (changes, area) {
        if (area !== 'sync' || !changes || !changes.theme) return;
        apply(changes.theme.newValue);
      });
    }
  }

  window.SSAP_THEME = {
    current: function () { return currentTheme; },
    set: set,
    toggle: toggle,
    isDark: function () { return currentTheme === 'dark'; }
  };
})();
