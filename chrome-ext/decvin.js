/*
 * SSAP Helper — dec.vin: поиск по опциям и скрытие промо-блоков.
 *
 * Runs in the isolated world (manifest, document_end): chrome.storage is
 * available directly, so both features are switched on and off on a live
 * page without data-roe-* attributes.
 *
 * CroxyProxy (croxy.org, croxyproxy.com, blockaway.net) serves the proxied
 * dec.vin page from its own rotating IPs and adds
 * <base __cpgenerated href="https://dec.vin/...">. Other web proxies either
 * keep the same page structure under their own host (ProxFree uses an opaque
 * /secure-link/... URL) or break the dec.vin app altogether. The optional
 * background-registered content script matches every host once the user
 * grants the proxy permission (dec.vin itself is excluded and covered by the
 * manifest entry), so pageSupported() lets dec.vin, a Croxy page for dec.vin,
 * or any other page that identifies itself as dec.vin (title or DEC.VIN brand
 * and, for Croxy, a base pointing to dec.vin) through, and ignores every other
 * page immediately.
 *
 * Search: dec.vin renders the result page after fetch('/api/vehicle/<VIN>')
 * and replaces #contentBottom on every re-render, so a MutationObserver
 * attaches the panel whenever option rows appear and the query survives
 * re-renders. The filter logic matches option codes and descriptions (S522,
 * 522, S 522 or part of the description).
 *
 * Cleanup: #mileagePromo (BMW / MINI service history) and #epicvinPromo
 * (EpicVIN report) are hidden with a dedicated style element.
 *
 * Auction photos: when the decoded VIN has a record saved from bid.cars in
 * chrome.storage.local (auction.js), a gallery block is inserted above the
 * option list; it follows VIN changes/re-renders and can be switched off with
 * the decvin_auction setting.
 */

(function () {
  'use strict';

  // On dec.vin/result.html the static manifest script and the optional proxy
  // script both match; only the first one may initialise.
  if (window.SSAP_DECVIN) return;
  // The dynamic proxy script is registered on every host, so bounce from
  // unrelated pages before checking proxy-only dependencies; otherwise Google
  // Drive and other sites log missing option-search.js/content-style.js.
  if (!pageSupported()) return;

  var SETTINGS = self.__ROE_SETTINGS;
  if (!SETTINGS) {
    console.error('[SSAP Helper] settings.js is missing');
    return;
  }
  var SEARCH = self.__ROE_OPTION_SEARCH;
  if (!SEARCH) {
    console.error('[SSAP Helper] option-search.js is missing');
    return;
  }
  var STYLE = self.__ROE_STYLE;
  if (!STYLE) {
    console.error('[SSAP Helper] content-style.js is missing');
    return;
  }
  var AUCTION = self.__ROE_AUCTION || null;

  function isDecvinHost(host) {
    return host === 'dec.vin' || /\.dec\.vin$/i.test(host);
  }

  function proxiedBaseHost() {
    var bases = document.querySelectorAll('base[href]');
    for (var i = 0; i < bases.length; i++) {
      try {
        var host = new URL(bases[i].getAttribute('href'), location.href).hostname;
        if (isDecvinHost(host.toLowerCase())) return host;
      } catch (e) { /* skip malformed base */ }
    }
    return '';
  }

  // Croxy stamps proxied pages with __cpp/__cpgenerated attributes and keeps
  // __cpo=<base64 origin> in the query; the base tag points back to dec.vin.
  function hasCroxyMarker() {
    return document.documentElement.hasAttribute('__cpp') ||
      document.body && document.body.hasAttribute('__cpp') ||
      /[?&]__cpo=/.test(location.search) ||
      !!document.querySelector('[__cpgenerated]');
  }

  // Any non-dec.vin page that carries the dec.vin identity: proxies usually
  // keep the title ("... | dec.vin") and the DEC.VIN brand in the header.
  function hasDecvinIdentity() {
    if ((document.title || '').toLowerCase().indexOf('dec.vin') !== -1) return true;
    var brand = document.querySelector('.brand-name');
    return !!brand && (brand.textContent || '').trim().toUpperCase() === 'DEC.VIN';
  }

  function isProxyPage() {
    if (location.protocol !== 'http:' && location.protocol !== 'https:') return false;
    if (isDecvinHost((location.hostname || '').toLowerCase())) return false;
    return hasDecvinIdentity() || (hasCroxyMarker() && !!proxiedBaseHost());
  }

  // The dynamic proxy content script runs on every host once the proxy
  // permission is granted, so bail out unless this is dec.vin itself or a
  // proxied copy of it. file:// is allowed for the test fixtures.
  function pageSupported() {
    if (location.protocol !== 'http:' && location.protocol !== 'https:') return true;
    return isDecvinHost((location.hostname || '').toLowerCase()) || isProxyPage();
  }

  var DEFAULTS = SETTINGS.defaults;
  var FEATURE_SEARCH = 'decvin_search';
  var FEATURE_CLEAN = 'decvin_clean';
  var FEATURE_AUCTION = 'decvin_auction';
  var SITE_KEY = (self.__ROE_SITE_KEYS || {}).decvin || '';

  var VERSION = '6.3.12';
  var STYLE_ID = 'roe-dv-style';
  var CLEAN_STYLE_ID = 'roe-dv-clean';
  var AUCTION_STYLE_ID = AUCTION ? AUCTION.GALLERY_STYLE_ID : 'roe-auction-style';
  var CLEAN_CSS = '#mileagePromo,#epicvinPromo{display:none!important;}';
  var HIDDEN_CLASS = 'roe-dv-hidden';
  var BEST_CLASS = 'roe-dv-best';

  var STYLES = SEARCH.panelCss + '\n' +
    '.eq-row.' + BEST_CLASS + '{background:rgba(63,169,245,.14);box-shadow:inset 3px 0 var(--accent,#3FA9F5);}';

  var enabled = false;
  var cleanEnabled = false;
  var auctionEnabled = false;
  var auctionEl = null;
  var auctionObserver = null;
  var auctionTimer = null;
  var auctionSeq = 0;
  var auctionPhotoCache = {};
  var auctionPhotoBlobCache = {};
  var auctionPhotoPending = {};
  var observer = null;
  var search = SEARCH.createSearch({
    styleId: STYLE_ID,
    styleCss: STYLES,
    autoFocus: true,
    onFilter: function () { applyFilter(); }
  });

  var normalizeOptionText = SEARCH.normalize;
  var optionDigits = SEARCH.digits;
  var optionMatchRank = SEARCH.rank;
  var hasConsecutiveMatch = SEARCH.best;

  /* ───────────────────────── DOM helpers ───────────────────────── */

  function rowInfo(row) {
    var cells = row.querySelectorAll('.c');
    var code = '';
    var nameParts = [];
    for (var i = 0; i < cells.length; i++) {
      var cell = cells[i];
      if (cell.classList.contains('code')) {
        if (!code) code = (cell.textContent || '').trim();
        continue;
      }
      if (cell.classList.contains('icon-cell') || cell.classList.contains('chk')) continue;
      nameParts.push(cell.textContent || '');
    }
    if (!code && cells.length) code = (cells[0].textContent || '').trim();
    var name = nameParts.join(' ').trim();
    return { code: code, name: name || (row.textContent || '').trim() };
  }

  // dec.vin replaces the option rows on every render, so a WeakMap keyed by
  // the row element stays fresh automatically; relevant mutations clear it
  // for the rare case of in-place edits.
  var rowInfoCache = new WeakMap();

  function cachedRowInfo(row) {
    var info = rowInfoCache.get(row);
    if (info) return info;
    var raw = rowInfo(row);
    info = {
      code: normalizeOptionText(raw.code),
      name: normalizeOptionText(raw.name)
    };
    rowInfoCache.set(row, info);
    return info;
  }

  function collectRows() {
    var nodes = document.querySelectorAll('.eq-row');
    var list = [];
    for (var i = 0; i < nodes.length; i++) {
      var row = nodes[i];
      if (row.classList.contains('eq-head')) continue;
      var info = cachedRowInfo(row);
      list.push({ row: row, code: info.code, name: info.name });
    }
    return list;
  }

  function firstOptionRow() {
    var rows = document.querySelectorAll('.eq-row');
    for (var i = 0; i < rows.length; i++) {
      if (!rows[i].classList.contains('eq-head')) return rows[i];
    }
    return null;
  }

  function findHost() {
    var first = firstOptionRow();
    if (!first) return null;
    var bottom = document.getElementById('contentBottom');
    if (bottom && bottom.querySelector('.eq-row')) return bottom;
    return first.closest('.eq-kind') || first.closest('.section') || first.parentElement;
  }

  /* ───────────────────────── filtering ───────────────────────── */

  function applyFilter() {
    if (!search.panel()) return;
    SEARCH.clearHighlights(document);
    var queryNorm = normalizeOptionText(search.query().trim());
    var queryDigits = optionDigits(queryNorm);
    var rows = collectRows();
    var total = rows.length;
    var visible = 0;
    var i;

    for (i = 0; i < rows.length; i++) {
      var item = rows[i];
      var show = !queryNorm || optionMatchRank(queryNorm, item.code, item.name, queryDigits) > 0;
      item.row.classList.toggle(HIDDEN_CLASS, !show);
      var best = show && !!queryNorm && hasConsecutiveMatch(queryNorm, item.code, item.name);
      item.row.classList.toggle(BEST_CLASS, best);
      if (show) {
        visible++;
        if (queryNorm) SEARCH.highlight(item.row, search.query());
      }
    }

    var groups = document.querySelectorAll('.eq-group');
    var groupRowsSelector = '.eq-row:not(.eq-head):not(.' + HIDDEN_CLASS + ')';
    for (i = 0; i < groups.length; i++) {
      var group = groups[i];
      var groupVisible = !queryNorm || !!group.querySelector(groupRowsSelector);
      group.classList.toggle(HIDDEN_CLASS, !groupVisible);
    }

    var kinds = document.querySelectorAll('.eq-kind');
    for (i = 0; i < kinds.length; i++) {
      var kind = kinds[i];
      var kindVisible = true;
      if (queryNorm) {
        if (kind.querySelector('.eq-group')) {
          kindVisible = !!kind.querySelector('.eq-group:not(.' + HIDDEN_CLASS + ')');
        } else {
          kindVisible = !!kind.querySelector(groupRowsSelector);
        }
      }
      kind.classList.toggle(HIDDEN_CLASS, !kindVisible);
    }

    search.update(visible, total);
    // Highlight <mark> nodes are our own DOM mutations; drop their observer
    // records so the row-render observer does not reattach in a loop.
    if (observer) observer.takeRecords();
  }

  /* ───────────────────────── panel lifecycle ───────────────────────── */

  function attach() {
    if (!enabled) return;
    var host = findHost();
    if (!host) return;
    var panel = search.panel();
    if (panel && panel.parentNode === host) {
      applyFilter();
      return;
    }
    if (panel && panel.parentNode) panel.parentNode.removeChild(panel);
    host.insertBefore(search.buildPanel(), host.firstChild);
    search.focusInitial();
    applyFilter();
    refreshAuction();
  }

  function isOwnNode(node) {
    if (!node) return false;
    var panel = search.panel();
    if (node === panel) return true;
    if (panel && panel.contains(node)) return true;
    if (auctionEl && (node === auctionEl || auctionEl.contains(node))) return true;
    return false;
  }

  function isOwnMutation(mutation) {
    if (isOwnNode(mutation.target)) return true;
    if (mutation.type !== 'childList') return false;
    var nodes = [];
    var i;
    var added = mutation.addedNodes || [];
    var removed = mutation.removedNodes || [];
    for (i = 0; i < added.length; i++) nodes.push(added[i]);
    for (i = 0; i < removed.length; i++) nodes.push(removed[i]);
    if (!nodes.length) return false;
    for (i = 0; i < nodes.length; i++) {
      if (!isOwnNode(nodes[i])) return false;
    }
    return true;
  }

  function startObserver() {
    if (observer) return;
    observer = new MutationObserver(function (mutations) {
      if (!enabled) return;
      var relevant = false;
      for (var i = 0; i < mutations.length; i++) {
        if (!isOwnMutation(mutations[i])) {
          relevant = true;
          break;
        }
      }
      if (!relevant) return;
      rowInfoCache = new WeakMap();
      attach();
      // Собственные правки панели не должны запускать наблюдатель заново.
      if (observer) observer.takeRecords();
    });
    observer.observe(document.body || document.documentElement, {
      childList: true,
      subtree: true
    });
  }

  function enable() {
    if (enabled) return;
    enabled = true;
    if (document.body || document.documentElement) {
      startObserver();
      attach();
    } else {
      document.addEventListener('DOMContentLoaded', function () {
        if (!enabled) return;
        startObserver();
        attach();
      }, { once: true });
    }
  }

  function disable() {
    if (!enabled) return;
    enabled = false;
    if (observer) {
      observer.disconnect();
      observer = null;
    }
    search.destroy();
    SEARCH.clearHighlights(document);
    rowInfoCache = new WeakMap();
    var hidden = document.querySelectorAll('.' + HIDDEN_CLASS);
    for (var i = 0; i < hidden.length; i++) hidden[i].classList.remove(HIDDEN_CLASS);
    var best = document.querySelectorAll('.' + BEST_CLASS);
    for (var j = 0; j < best.length; j++) best[j].classList.remove(BEST_CLASS);
  }

  /* ───────────────────────── auction photos ───────────────────────── */

  function findAuctionHost() {
    var bottom = document.getElementById('contentBottom');
    if (bottom) return bottom;
    return document.querySelector('main, #app, .content') || null;
  }

  function findVehiclePhotosSection() {
    var content = document.getElementById('content');
    if (!content || !content.children) return null;
    for (var i = 0; i < content.children.length; i++) {
      var section = content.children[i];
      if (!section.classList || !section.classList.contains('section')) continue;
      var heading = section.querySelector('h3');
      if (heading && /^\s*Vehicle photos\s*$/i.test(heading.textContent || '')) return section;
    }
    return null;
  }

  function cleanupAuctionEl() {
    if (auctionEl && typeof auctionEl._roeGalleryCleanup === 'function') {
      try { auctionEl._roeGalleryCleanup(); } catch (e) { /* ignore */ }
    }
  }

  function removeAuction() {
    auctionSeq++;
    cleanupAuctionEl();
    if (auctionEl && auctionEl.parentNode) auctionEl.parentNode.removeChild(auctionEl);
    auctionEl = null;
    if (observer) observer.takeRecords();
    if (auctionObserver) auctionObserver.takeRecords();
  }

  function dataUrlToBlobUrl(dataUrl) {
    try {
      var comma = dataUrl.indexOf(',');
      if (comma < 0) return '';
      var header = dataUrl.slice(5, comma);
      var mime = header.split(';')[0] || 'image/jpeg';
      var binary = atob(dataUrl.slice(comma + 1));
      var bytes = new Uint8Array(binary.length);
      for (var i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      return URL.createObjectURL(new Blob([bytes], { type: mime }));
    } catch (e) {
      return '';
    }
  }

  function applyAuctionPhoto(url, img, dataUrl) {
    if (!url || !img || !dataUrl) return;
    var blobUrl = auctionPhotoBlobCache[url] || dataUrlToBlobUrl(dataUrl);
    if (blobUrl) auctionPhotoBlobCache[url] = blobUrl;
    var scope = document;
    try {
      if (img.closest) scope = img.closest('.roe-auction') || document;
    } catch (e) { scope = document; }
    var imgs = scope.querySelectorAll ? scope.querySelectorAll('img[data-photo-url]') : [];
    var i;
    for (i = 0; i < imgs.length; i++) {
      if (imgs[i].getAttribute('data-photo-url') !== url) continue;
      if (imgs[i].getAttribute('data-photo-fallback') !== '1') {
        imgs[i].setAttribute('data-photo-fallback', '1');
        imgs[i].removeAttribute('referrerpolicy');
      }
      if (imgs[i].getAttribute('src') !== dataUrl) imgs[i].src = dataUrl;
    }
    if (img.getAttribute('data-photo-fallback') !== '1') {
      img.setAttribute('data-photo-fallback', '1');
      img.removeAttribute('referrerpolicy');
    }
    if (img.getAttribute('src') !== dataUrl) img.src = dataUrl;
    if (blobUrl && scope.querySelectorAll) {
      var links = scope.querySelectorAll('.roe-auction-item[data-photo-url]');
      for (i = 0; i < links.length; i++) {
        if (links[i].getAttribute('data-photo-url') === url) links[i].href = blobUrl;
      }
    }
  }

  // On proxied dec.vin pages (CroxyProxy and similar) the proxy service worker
  // intercepts mercury.bid.cars image requests and routes them through the
  // proxy IP, where the CDN returns a Cloudflare challenge. Fetch such images
  // directly in the extension service worker and swap in the data URL.
  function resolveAuctionPhoto(url, img) {
    if (!url || !img) return;
    if (!/^https:\/\/mercury\.bid\.cars\//i.test(url)) return;
    if (img.getAttribute('data-photo-fallback') === '1') return;
    if (auctionPhotoCache[url]) {
      applyAuctionPhoto(url, img, auctionPhotoCache[url]);
      return;
    }
    var pending = auctionPhotoPending[url];
    if (pending) {
      if (pending.imgs.indexOf(img) === -1) pending.imgs.push(img);
      return;
    }
    if (typeof chrome === 'undefined' || !chrome.runtime ||
        typeof chrome.runtime.sendMessage !== 'function') {
      return;
    }
    pending = auctionPhotoPending[url] = { imgs: [img] };
    chrome.runtime.sendMessage({ type: 'roe:fetch-image', url: url }, function (response) {
      var entry = auctionPhotoPending[url];
      if (entry) delete auctionPhotoPending[url];
      if (chrome.runtime && chrome.runtime.lastError) return;
      if (!response || !response.ok || !response.dataUrl) return;
      auctionPhotoCache[url] = response.dataUrl;
      var list = entry ? entry.imgs.slice() : [img];
      for (var i = 0; i < list.length; i++) {
        applyAuctionPhoto(url, list[i], response.dataUrl);
      }
    });
  }

  function placeAuction(gallery) {
    var anchor = findVehiclePhotosSection();
    var old = auctionEl;
    if (anchor && anchor.parentNode) {
      anchor.parentNode.insertBefore(gallery, anchor.nextSibling);
      if (old && old !== gallery && old.parentNode) old.parentNode.removeChild(old);
      return true;
    }
    if (old && old.parentNode) {
      old.parentNode.replaceChild(gallery, old);
      return true;
    }
    var host = findAuctionHost();
    if (!host) return false;
    host.insertBefore(gallery, host.firstChild);
    return true;
  }

  function refreshAuction() {
    if (!auctionEnabled || !AUCTION) {
      removeAuction();
      return;
    }
    if (typeof chrome === 'undefined' || !chrome.storage ||
        !chrome.storage.local || typeof chrome.storage.local.get !== 'function') {
      return;
    }
    var vin = AUCTION.findVin(document, location.href);
    if (!vin) {
      removeAuction();
      return;
    }
    var seq = ++auctionSeq;
    AUCTION.getByVin(vin, function (car) {
      if (seq !== auctionSeq || !auctionEnabled) return;
      if (!car || !car.photos || !car.photos.length) {
        removeAuction();
        return;
      }
      cleanupAuctionEl();
      var gallery = AUCTION.createGallery(car, {
        preloadPhotos: isProxyPage(),
        fallback: resolveAuctionPhoto,
        onRemoved: function () {
          if (auctionEl === gallery) {
            auctionEl = null;
            if (observer) observer.takeRecords();
            if (auctionObserver) auctionObserver.takeRecords();
          }
        }
      });
      gallery.setAttribute('data-vin', vin);
      if (!placeAuction(gallery)) return;
      auctionEl = gallery;
      if (observer) observer.takeRecords();
      if (auctionObserver) auctionObserver.takeRecords();
    });
  }

  function startAuctionObserver() {
    if (auctionObserver) return;
    auctionObserver = new MutationObserver(function (mutations) {
      if (!auctionEnabled) return;
      if (auctionEl && auctionEl.querySelector && auctionEl.querySelector('.roe-lightbox:not([hidden])')) return;
      var relevant = false;
      for (var i = 0; i < mutations.length; i++) {
        if (!isOwnMutation(mutations[i])) {
          relevant = true;
          break;
        }
      }
      if (!relevant || auctionTimer) return;
      auctionTimer = setTimeout(function () {
        auctionTimer = null;
        if (auctionEnabled) refreshAuction();
      }, 100);
    });
    auctionObserver.observe(document.body || document.documentElement, {
      childList: true,
      subtree: true
    });
  }

  function stopAuctionObserver() {
    if (auctionObserver) {
      auctionObserver.disconnect();
      auctionObserver = null;
    }
    if (auctionTimer) {
      clearTimeout(auctionTimer);
      auctionTimer = null;
    }
  }

  function setAuction(on) {
    auctionEnabled = !!on && !!AUCTION;
    if (auctionEnabled) {
      STYLE.ensure(AUCTION_STYLE_ID, AUCTION.GALLERY_CSS);
      startAuctionObserver();
      refreshAuction();
    } else {
      stopAuctionObserver();
      STYLE.remove(AUCTION_STYLE_ID);
      removeAuction();
    }
  }

  /* ───────────────────────── promo cleanup ───────────────────────── */

  function setClean(on) {
    cleanEnabled = !!on;
    STYLE.toggle(CLEAN_STYLE_ID, CLEAN_CSS, cleanEnabled);
  }

  /* ───────────────────────── settings ───────────────────────── */

  function applySettings(settings) {
    var master = !!(settings && settings.master) &&
      (!SITE_KEY || !!settings[SITE_KEY]);
    if (master && settings[FEATURE_SEARCH]) enable();
    else disable();
    setClean(master && !!settings[FEATURE_CLEAN]);
    setAuction(master && !!settings[FEATURE_AUCTION]);
  }

  function init() {
    if (typeof chrome === 'undefined' || !chrome.storage || !chrome.storage.sync || !chrome.storage.sync.get) {
      return;
    }
    chrome.storage.sync.get(DEFAULTS, applySettings);
    if (chrome.storage.onChanged && chrome.storage.onChanged.addListener) {
      chrome.storage.onChanged.addListener(function (changes, area) {
        if (area === 'sync') {
          chrome.storage.sync.get(DEFAULTS, applySettings);
          return;
        }
        if (area === 'local' && AUCTION && changes && changes[AUCTION.STORAGE_KEY]) {
          refreshAuction();
        }
      });
    }
  }

  window.SSAP_DECVIN = {
    version: VERSION,
    enable: enable,
    disable: disable,
    attach: attach,
    setClean: setClean,
    isEnabled: function () { return enabled; },
    isCleanEnabled: function () { return cleanEnabled; },
    isAuctionEnabled: function () { return auctionEnabled; },
    refreshAuction: refreshAuction,
    isProxyPage: isProxyPage,
    query: function () { return search.query(); }
  };

  init();
})();
