/*
 * Service worker: keeps the optional croxy.org content script in sync with
 * the optional host permission granted from the options page.
 *
 * CroxyProxy serves proxied pages from rotating server IPs, so a proxied
 * dec.vin page is not under dec.vin or croxy.org. The content script is
 * registered for /result.html* on any host only while the user granted the
 * optional access; decvin.js itself verifies the Croxy <base href> points to
 * dec.vin before it touches the page.
 */

(function () {
  'use strict';

  var SCRIPT_ID = 'decvin-proxy';
  var ORIGINS = ['*://*/*'];
  var DESCRIPTION = {
    id: SCRIPT_ID,
    matches: ['*://*/*'],
    excludeMatches: ['*://*.dec.vin/*'],
    js: ['settings.js', 'decvin.js'],
    runAt: 'document_end',
    allFrames: false,
    persistAcrossSessions: true
  };

  function ensureRegistered(done) {
    chrome.scripting.getRegisteredContentScripts(function (scripts) {
      if (chrome.runtime.lastError) { if (done) done(); return; }
      var exists = (scripts || []).some(function (script) { return script.id === SCRIPT_ID; });
      var callback = function () {
        void chrome.runtime.lastError;
        if (done) done();
      };
      if (exists) chrome.scripting.updateContentScripts([DESCRIPTION], callback);
      else chrome.scripting.registerContentScripts([DESCRIPTION], callback);
    });
  }

  function ensureUnregistered(done) {
    chrome.scripting.getRegisteredContentScripts(function (scripts) {
      if (chrome.runtime.lastError) { if (done) done(); return; }
      var exists = (scripts || []).some(function (script) { return script.id === SCRIPT_ID; });
      if (!exists) { if (done) done(); return; }
      chrome.scripting.unregisterContentScripts({ ids: [SCRIPT_ID] }, function () {
        void chrome.runtime.lastError;
        if (done) done();
      });
    });
  }

  function sync() {
    chrome.permissions.contains({ origins: ORIGINS }, function (granted) {
      if (chrome.runtime.lastError) granted = false;
      if (granted) ensureRegistered();
      else ensureUnregistered();
    });
  }

  chrome.runtime.onInstalled.addListener(sync);
  chrome.runtime.onStartup.addListener(sync);
  chrome.permissions.onAdded.addListener(sync);
  chrome.permissions.onRemoved.addListener(sync);
  sync();
})();
