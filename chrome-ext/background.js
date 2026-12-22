/*
 * Service worker: keeps optional content scripts in sync with optional host
 * permissions granted from the options page.
 *
 * 1) CroxyProxy (dec.vin web-proxy): proxied pages are served from rotating
 *    server IPs, so the script is registered for /result.html* on any host
 *    only while the user granted the optional all-sites access; decvin.js
 *    itself verifies the Croxy <base href> points to dec.vin.
 * 2) bid.cars photo saver: registered for bid.cars only while the user granted
 *    the optional bid.cars host permission (options → bid.cars).
 */

(function () {
  'use strict';

  var SCRIPT_ID = 'decvin-proxy';
  var ORIGINS = ['*://*/*'];
  var DESCRIPTION = {
    id: SCRIPT_ID,
    matches: ['*://*/*'],
    excludeMatches: ['*://*.dec.vin/*'],
    js: ['settings.js', 'content-style.js', 'option-search.js', 'auction.js', 'decvin.js'],
    runAt: 'document_end',
    allFrames: false,
    persistAcrossSessions: true
  };

  var BIDCARS_ID = 'bidcars';
  var BIDCARS_ORIGINS = ['*://*.bid.cars/*'];
  var BIDCARS_DESCRIPTION = {
    id: BIDCARS_ID,
    matches: ['*://*.bid.cars/*'],
    js: ['settings.js', 'content-style.js', 'auction.js', 'bidcars.js'],
    runAt: 'document_idle',
    allFrames: false,
    persistAcrossSessions: true
  };

  function findRegistered(id, done) {
    chrome.scripting.getRegisteredContentScripts(function (scripts) {
      if (chrome.runtime.lastError) {
        void chrome.runtime.lastError;
        done(null);
        return;
      }
      var found = null;
      (scripts || []).forEach(function (script) {
        if (script.id === id) found = script;
      });
      done(found);
    });
  }

  function sameList(a, b) {
    return JSON.stringify(a || []) === JSON.stringify(b || []);
  }

  function sameScript(script, description) {
    return !!script &&
      sameList(script.js, description.js) &&
      sameList(script.matches, description.matches) &&
      sameList(script.excludeMatches, description.excludeMatches) &&
      (script.runAt || 'document_idle') === description.runAt &&
      !!script.allFrames === description.allFrames &&
      (script.persistAcrossSessions === undefined ||
        script.persistAcrossSessions === description.persistAcrossSessions);
  }

  function registerScript(description, done) {
    chrome.scripting.registerContentScripts([description], function () {
      void chrome.runtime.lastError;
      if (done) done();
    });
  }

  function ensureRegistered(description, done) {
    findRegistered(description.id, function (existing) {
      if (!existing) {
        registerScript(description, done);
        return;
      }
      if (sameScript(existing, description)) {
        if (done) done();
        return;
      }
      // A dynamic registration survives extension updates. Re-register it
      // when its file list/metadata is stale (for example an old
      // ["settings.js", "decvin.js"] entry without option-search.js or a
      // bid.cars entry without auction.js).
      chrome.scripting.unregisterContentScripts({ ids: [description.id] }, function () {
        void chrome.runtime.lastError;
        registerScript(description, done);
      });
    });
  }

  function ensureUnregistered(id, done) {
    findRegistered(id, function (existing) {
      if (!existing) {
        if (done) done();
        return;
      }
      chrome.scripting.unregisterContentScripts({ ids: [id] }, function () {
        void chrome.runtime.lastError;
        if (done) done();
      });
    });
  }

  function syncScript(description, origins) {
    chrome.permissions.contains({ origins: origins }, function (granted) {
      if (chrome.runtime.lastError) granted = false;
      if (granted) ensureRegistered(description);
      else ensureUnregistered(description.id);
    });
  }

  function sync() {
    syncScript(DESCRIPTION, ORIGINS);
    syncScript(BIDCARS_DESCRIPTION, BIDCARS_ORIGINS);
  }

  chrome.runtime.onInstalled.addListener(sync);
  chrome.runtime.onStartup.addListener(sync);
  chrome.permissions.onAdded.addListener(sync);
  chrome.permissions.onRemoved.addListener(sync);
  sync();
})();
