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
 * 3) Auction photo fallback for proxied dec.vin pages: fetches mercury.bid.cars
 *    images directly from the extension (the CroxyProxy service worker routes
 *    page image requests through its own IP and gets a Cloudflare challenge).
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

  // pluto.bid.car serves the full-size originals only for bid.cars requests:
  // the extension fetch sends the bid.cars Referer via this dynamic rule.
  var PLUTO_ORIGINS = ['https://pluto.bid.car/*'];
  var PHOTO_HEADER_RULE_ID = 9001;
  var PHOTO_HEADER_RULE = {
    id: PHOTO_HEADER_RULE_ID,
    priority: 1,
    action: {
      type: 'modifyHeaders',
      requestHeaders: [
        { header: 'Referer', operation: 'set', value: 'https://bid.cars/' }
      ]
    },
    condition: {
      urlFilter: '||pluto.bid.car/',
      resourceTypes: ['xmlhttprequest', 'other']
    }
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

  function syncPhotoHeaderRule() {
    if (!chrome.declarativeNetRequest ||
        typeof chrome.declarativeNetRequest.updateDynamicRules !== 'function' ||
        !chrome.permissions || typeof chrome.permissions.contains !== 'function') {
      return;
    }
    chrome.permissions.contains({ origins: PLUTO_ORIGINS }, function (granted) {
      if (chrome.runtime.lastError) granted = false;
      chrome.declarativeNetRequest.updateDynamicRules({
        removeRuleIds: [PHOTO_HEADER_RULE_ID],
        addRules: granted ? [PHOTO_HEADER_RULE] : []
      }, function () {
        void chrome.runtime.lastError;
      });
    });
  }

  function sync() {
    syncScript(DESCRIPTION, ORIGINS);
    syncScript(BIDCARS_DESCRIPTION, BIDCARS_ORIGINS);
    syncPhotoHeaderRule();
  }

  function allowedPhotoUrl(raw) {
    var url;
    try {
      url = new URL(String(raw || ''));
    } catch (e) {
      return '';
    }
    var host = url.hostname.toLowerCase();
    if (url.protocol !== 'https:') return '';
    if (host !== 'mercury.bid.cars' && host !== 'pluto.bid.car') return '';
    if (url.username || url.password || url.port) return '';
    if (url.pathname.indexOf('..') !== -1) return '';
    if (!/\.(jpe?g|png|webp)$/i.test(url.pathname)) return '';
    return url.origin + url.pathname;
  }

  function bufferToBase64(buffer) {
    var bytes = new Uint8Array(buffer);
    var binary = '';
    var chunk = 0x8000;
    for (var i = 0; i < bytes.length; i += chunk) {
      binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(binary);
  }

  function fetchPhoto(url, sendResponse) {
    var timeout = setTimeout(function () {
      sendResponse({ ok: false, error: 'timeout' });
    }, 15000);
    var responded = false;
    function finish(result) {
      if (responded) return;
      responded = true;
      clearTimeout(timeout);
      sendResponse(result);
    }
    fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer' }).then(function (response) {
      if (!response || !response.ok) throw new Error('http ' + (response && response.status));
      var type = String(response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
      if (!/^image\//.test(type)) throw new Error('not an image');
      return response.arrayBuffer().then(function (buffer) {
        if (buffer.byteLength > 4 * 1024 * 1024) throw new Error('too large');
        finish({ ok: true, dataUrl: 'data:' + type + ';base64,' + bufferToBase64(buffer) });
      });
    }).catch(function (error) {
      finish({ ok: false, error: String(error && error.message || error) });
    });
  }

  if (chrome.runtime.onMessage && typeof chrome.runtime.onMessage.addListener === 'function') {
    chrome.runtime.onMessage.addListener(function (message, sender, sendResponse) {
      if (!message || message.type !== 'roe:fetch-image') return false;
      var url = allowedPhotoUrl(message.url);
      if (!url) {
        sendResponse({ ok: false, error: 'unsupported url' });
        return false;
      }
      fetchPhoto(url, sendResponse);
      return true;
    });
  }

  chrome.runtime.onInstalled.addListener(sync);
  chrome.runtime.onStartup.addListener(sync);
  chrome.permissions.onAdded.addListener(sync);
  chrome.permissions.onRemoved.addListener(sync);
  sync();
})();
