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
    js: ['settings.js', 'content-style.js', 'option-search.js', 'decvin.js'],
    runAt: 'document_end',
    allFrames: false,
    persistAcrossSessions: true
  };

  function findRegistered(done) {
    chrome.scripting.getRegisteredContentScripts(function (scripts) {
      if (chrome.runtime.lastError) {
        void chrome.runtime.lastError;
        done(null);
        return;
      }
      var found = null;
      (scripts || []).forEach(function (script) {
        if (script.id === SCRIPT_ID) found = script;
      });
      done(found);
    });
  }

  function sameList(a, b) {
    return JSON.stringify(a || []) === JSON.stringify(b || []);
  }

  function sameScript(script) {
    return !!script &&
      sameList(script.js, DESCRIPTION.js) &&
      sameList(script.matches, DESCRIPTION.matches) &&
      sameList(script.excludeMatches, DESCRIPTION.excludeMatches) &&
      (script.runAt || 'document_idle') === DESCRIPTION.runAt &&
      !!script.allFrames === DESCRIPTION.allFrames &&
      (script.persistAcrossSessions === undefined ||
        script.persistAcrossSessions === DESCRIPTION.persistAcrossSessions);
  }

  function registerScript(done) {
    chrome.scripting.registerContentScripts([DESCRIPTION], function () {
      void chrome.runtime.lastError;
      if (done) done();
    });
  }

  function ensureRegistered(done) {
    findRegistered(function (existing) {
      if (!existing) {
        registerScript(done);
        return;
      }
      if (sameScript(existing)) {
        if (done) done();
        return;
      }
      // A dynamic registration survives extension updates. Re-register it
      // when its file list/metadata is stale (for example an old
      // ["settings.js", "decvin.js"] entry without option-search.js).
      chrome.scripting.unregisterContentScripts({ ids: [SCRIPT_ID] }, function () {
        void chrome.runtime.lastError;
        registerScript(done);
      });
    });
  }

  function ensureUnregistered(done) {
    findRegistered(function (existing) {
      if (!existing) {
        if (done) done();
        return;
      }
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
