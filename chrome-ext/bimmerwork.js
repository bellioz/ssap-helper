/*
 * SSAP Helper — bimmer.work: скрытие блока дополнительных отчётов.
 *
 * На странице декодера (вкладка Vehicle: /vin/<hash>/) bimmer.work вставляет
 * в таблицу блок #epic_report «Great news: There may be additional records for
 * your vehicle!» — рекламу платного отчёта, строку с призывом
 * «Donate to bimmer.work, to keep this service online!» и строку Mileage
 * «Show mileage of this vehicle» (ссылка на EpicVIN); во вкладке Options
 * убирает баннер OEM NAVIGATIONS (oemnavigations.com) и строку-ссылку
 * «Get a detailed car report instantly!» (carvertical.deal).
 * bimmerwork_compact делает страницу опций компактной: скрывает картинки
 * опций (/image/options/…), оставляет только английское название (немецкая
 * строка после второго <br> оборачивается в span.roe-bw-de и скрывается) и
 * ставит код с названием в одну строку (первый <br> скрывается, у кода
 * появляется отступ). Стили вставляются/убираются по настройкам (как
 * «Блокировка рекламы» на dec.vin), поэтому переключатели работают на
 * открытой вкладке сразу. tr:has(...) убирает и пустые строки таблицы
 * вокруг этих элементов.
 */

(function () {
  'use strict';

  if (window.SSAP_BIMMERWORK) return;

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
  var AUCTION_LOADER = AUCTION && typeof AUCTION.createPhotoLoader === 'function'
    ? AUCTION.createPhotoLoader()
    : null;

  var DEFAULTS = SETTINGS.defaults;
  var FEATURE_CLEAN = 'bimmerwork_clean';
  var FEATURE_COMPACT = 'bimmerwork_compact';
  var FEATURE_SEARCH = 'bimmerwork_search';
  var FEATURE_AUCTION = 'bimmerwork_auction';
  var SITE_KEY = (self.__ROE_SITE_KEYS || {}).bimmerwork || '';
  var AUCTION_STYLE_ID = AUCTION ? AUCTION.GALLERY_STYLE_ID : 'roe-auction-style';

  var STYLE_ID = 'roe-bw-clean';
  var IMAGES_STYLE_ID = 'roe-bw-images';
  var ENGLISH_STYLE_ID = 'roe-bw-english';
  var LAYOUT_STYLE_ID = 'roe-bw-layout';
  var SEARCH_STYLE_ID = 'roe-bw-search-style';
  var HIDDEN_CLASS = SEARCH.hiddenClass;
  var BEST_CLASS = SEARCH.bestClass;
  var CLEAN_CSS = '#epic_report,tr:has(#epic_report),' +
    'tr:has(a[href*="paypal.com/donate"]),' +
    'tr:has(a[href*="epicvin.com"]),' +
    'a[href*="oemnavigations.com"],tr:has(a[href*="oemnavigations.com"]),' +
    'a[href*="carvertical"],tr:has(a[href*="carvertical"]){display:none!important;}';
  var IMAGES_CSS = 'img[src*="/image/options/"],' +
    'td:has(> img[src*="/image/options/"]){display:none!important;}';
  var ENGLISH_CSS = '.roe-bw-de{display:none!important;}';
  var LAYOUT_CSS = '.roe-bw-option > b{margin-right:0.75em;}' +
    '.roe-bw-option > br{display:none!important;}';
  // Панель поиска в светлой теме Bootstrap/bimmer.work: системный шрифт,
  // белое поле с рамкой #ced4da, синий фокус #47ABFF и серые подписи.
  var BIMMERWORK_SEARCH_CSS = [
    '.roe-dv-panel{margin:0 0 1rem;padding:.75rem 1rem;border:1px solid #dee2e6;border-radius:.5rem;background:#f8f9fa;color:#212529;font-family:system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif;}',
    '.roe-dv-label{font-family:inherit;font-size:.75rem;font-weight:700;letter-spacing:.04em;color:#6c757d;}',
    '.roe-dv-field{background:#fff;border:1px solid #ced4da;border-radius:.375rem;transition:border-color .15s ease-in-out,box-shadow .15s ease-in-out;}',
    '.roe-dv-field:focus-within{border-color:#47ABFF;background:#fff;box-shadow:0 0 0 .2rem rgba(71,171,255,.2);}',
    '.roe-dv-input{font-family:inherit;font-size:1rem;color:#212529;letter-spacing:0;}',
    '.roe-dv-input::placeholder{color:#6c757d;letter-spacing:0;}',
    '.roe-dv-clear{border-left:1px solid #ced4da;color:#6c757d;font-family:inherit;font-size:1.25rem;}',
    '.roe-dv-clear:hover{color:#212529;background:#e9ecef;}',
    '.roe-dv-count{font-family:inherit;font-size:.875rem;letter-spacing:0;color:#6c757d;}',
    '.roe-dv-empty{font-size:.875rem;color:#dc3545;}'
  ].join('\n');
  var SEARCH_CSS = SEARCH.panelCss + '\n' + BIMMERWORK_SEARCH_CSS + '\n' +
    'mark.roe-dv-match{background:rgba(71,171,255,.28);color:#212529;border-radius:.15rem;padding:0 .08em;}\n' +
    'tr.' + BEST_CLASS + ' td{background-color:rgba(71,171,255,.12)!important;}';
  var OPTION_CODE = /^[0-9A-Z]{2,6}$/;

  function setClean(on) {
    STYLE.toggle(STYLE_ID, CLEAN_CSS, on);
  }

  function markCell(cell) {
    var firstEl = null;
    for (var i = 0; i < cell.childNodes.length; i++) {
      if (cell.childNodes[i].nodeType === 1) { firstEl = cell.childNodes[i]; break; }
    }
    if (!firstEl || firstEl.tagName !== 'B') return false;
    if (!OPTION_CODE.test((firstEl.textContent || '').trim().toUpperCase())) return false;
    if (cell.classList.contains('roe-bw-option')) return false;

    var brs = [];
    for (var j = 0; j < cell.childNodes.length; j++) {
      var child = cell.childNodes[j];
      if (child.nodeType === 1 && child.tagName === 'BR') brs.push(child);
    }
    cell.classList.add('roe-bw-option');
    if (brs.length < 2) return true;

    var node = brs[1];
    var wrap = document.createElement('span');
    wrap.className = 'roe-bw-de';
    cell.insertBefore(wrap, node);
    while (node) {
      var next = node.nextSibling;
      wrap.appendChild(node);
      node = next;
    }
    return true;
  }

  var itemCache = null;

  function markOptions() {
    if (!document.body) return;
    var cells = document.querySelectorAll('table td');
    for (var i = 0; i < cells.length; i++) markCell(cells[i]);
    itemCache = null;
  }

  function setCompact(on) {
    if (on) markOptions();
    STYLE.toggle(IMAGES_STYLE_ID, IMAGES_CSS, on);
    STYLE.toggle(ENGLISH_STYLE_ID, ENGLISH_CSS, on);
    STYLE.toggle(LAYOUT_STYLE_ID, LAYOUT_CSS, on);
  }

  /* ───────────────────────── option search ───────────────────────── */

  var searchEnabled = false;
  var search = SEARCH.createSearch({
    styleId: SEARCH_STYLE_ID,
    styleCss: SEARCH_CSS,
    autoFocus: true,
    onFilter: function () { applyFilter(); }
  });

  function cellNameText(cell) {
    var parts = [];
    for (var i = 0; i < cell.childNodes.length; i++) {
      var child = cell.childNodes[i];
      if (child.nodeType === 3) {
        parts.push(child.nodeValue || '');
      } else if (child.nodeType === 1 && child.classList &&
                 (child.classList.contains('roe-bw-de') ||
                  child.classList.contains('roe-dv-match'))) {
        parts.push(child.textContent || '');
      }
    }
    return parts.join(' ');
  }

  function getItems() {
    if (itemCache) return itemCache;
    itemCache = [];
    var cells = document.querySelectorAll('td.roe-bw-option');
    for (var i = 0; i < cells.length; i++) {
      var cell = cells[i];
      var row = cell.closest('tr');
      if (!row) continue;
      var codeEl = null;
      for (var j = 0; j < cell.childNodes.length; j++) {
        if (cell.childNodes[j].nodeType === 1 && cell.childNodes[j].tagName === 'B') {
          codeEl = cell.childNodes[j];
          break;
        }
      }
      itemCache.push({
        row: row,
        code: SEARCH.normalize(codeEl ? codeEl.textContent : ''),
        name: SEARCH.normalize(cellNameText(cell))
      });
    }
    return itemCache;
  }

  function applyFilter() {
    if (!search.panel()) return;
    SEARCH.clearHighlights(document);
    var queryNorm = SEARCH.normalize(search.query().trim());
    var queryDigits = SEARCH.digits(queryNorm);
    var items = getItems();
    var total = items.length;
    var visible = 0;
    var table = null;

    for (var i = 0; i < items.length; i++) {
      var item = items[i];
      if (!table) table = item.row.closest('table');
      var show = !queryNorm || SEARCH.rank(queryNorm, item.code, item.name, queryDigits) > 0;
      item.row.classList.toggle(HIDDEN_CLASS, !show);
      var best = show && !!queryNorm && SEARCH.best(queryNorm, item.code, item.name);
      item.row.classList.toggle(BEST_CLASS, best);
      if (show) {
        visible++;
        if (queryNorm) SEARCH.highlight(item.row, search.query());
      }
    }

    if (table) {
      var rows = table.querySelectorAll('tr');
      for (var j = 0; j < rows.length; j++) {
        if (!rows[j].querySelector('td.roe-bw-option')) {
          rows[j].classList.toggle(HIDDEN_CLASS, !!queryNorm);
        }
      }
    }

    search.update(visible, total);
  }

  function attachPanel() {
    if (!searchEnabled || !document.body) return;
    markOptions();
    var firstCell = document.querySelector('td.roe-bw-option');
    if (!firstCell) return;
    var table = firstCell.closest('table');
    if (!table) return;
    var anchor = table.closest('.table-responsive') || table;
    if (!anchor.parentNode) return;
    var panel = search.panel();
    if (panel && panel.parentNode && panel.nextSibling === anchor) {
      applyFilter();
      return;
    }
    if (panel && panel.parentNode) panel.parentNode.removeChild(panel);
    anchor.parentNode.insertBefore(search.buildPanel(), anchor);
    search.focusInitial();
    applyFilter();
  }

  function detachPanel() {
    search.destroy();
    SEARCH.clearFilterArtifacts(document);
  }

  function setSearch(on) {
    on = !!on;
    if (on === searchEnabled) {
      if (on && !search.panel()) attachPanel();
      return;
    }
    searchEnabled = on;
    if (on) {
      if (document.body) attachPanel();
    } else {
      detachPanel();
    }
  }

  /* ───────────────────────── auction photos ───────────────────────── */

  var auctionEnabled = false;
  var auctionEl = null;
  var auctionObserver = null;
  var auctionTimer = null;
  var auctionSeq = 0;
  var auctionRenderedStamp = '';

  function findAuctionVin() {
    return AUCTION ? AUCTION.findVin(document, location.href) : '';
  }

  // The Vehicle tab has a summary table whose first row is labelled VIN.
  function findVehicleTable() {
    var tables = document.querySelectorAll('table');
    for (var i = 0; i < tables.length; i++) {
      var rows = tables[i].rows || tables[i].querySelectorAll('tr');
      for (var j = 0; j < rows.length && j < 3; j++) {
        var cell = rows[j].querySelector('th, td');
        if (cell && /^\s*VIN:?\s*$/i.test(cell.textContent || '')) return tables[i];
      }
    }
    return null;
  }

  // Auction photos live only on the Vehicle tab, above its summary table.
  function findAuctionAnchor() {
    var table = findVehicleTable();
    return table ? (table.closest('.table-responsive') || table) : null;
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
    auctionRenderedStamp = '';
    if (auctionObserver) auctionObserver.takeRecords();
  }

  function placeAuction(gallery) {
    var anchor = findAuctionAnchor();
    if (!anchor || !anchor.parentNode) return false;
    var old = auctionEl;
    anchor.parentNode.insertBefore(gallery, anchor);
    if (old && old !== gallery && old.parentNode) old.parentNode.removeChild(old);
    return true;
  }

  function refreshVinLotLinks(vin, car) {
    if (!AUCTION) return;
    AUCTION.clearVinLotLinks(document);
    if (!auctionEnabled || !vin) return;
    var table = findVehicleTable();
    if (!table) return;
    var rows = table.rows || table.querySelectorAll('tr');
    for (var i = 0; i < rows.length; i++) {
      var head = rows[i].querySelector('th, td');
      if (!head || !/^\s*VIN:?\s*$/i.test(head.textContent || '')) continue;
      var cell = rows[i].querySelector('td');
      if (cell) AUCTION.syncVinLotLink(cell, cell.querySelector('code'), vin, car, { light: true });
      return;
    }
  }

  function refreshAuction() {
    if (!auctionEnabled || !AUCTION) {
      removeAuction();
      if (AUCTION) AUCTION.clearVinLotLinks(document);
      return;
    }
    if (typeof chrome === 'undefined' || !chrome.storage ||
        !chrome.storage.local || typeof chrome.storage.local.get !== 'function') {
      return;
    }
    var vin = findAuctionVin();
    var anchor = findAuctionAnchor();
    if (!vin || !anchor || !anchor.parentNode) {
      removeAuction();
      AUCTION.clearVinLotLinks(document);
      return;
    }
    var seq = ++auctionSeq;
    AUCTION.getByVin(vin, function (car) {
      if (seq !== auctionSeq || !auctionEnabled) return;
      refreshVinLotLinks(vin, car);
      if (!car || !car.photos || !car.photos.length) {
        removeAuction();
        return;
      }
      var currentAnchor = findAuctionAnchor();
      if (!currentAnchor || !currentAnchor.parentNode) {
        removeAuction();
        return;
      }
      var stamp = String(car.savedAt || '');
      if (auctionEl && auctionEl.parentNode &&
          auctionEl.getAttribute('data-vin') === vin &&
          auctionRenderedStamp === stamp &&
          auctionEl.nextElementSibling === currentAnchor) {
        if (auctionObserver) auctionObserver.takeRecords();
        return;
      }
      cleanupAuctionEl();
      var gallery = AUCTION.createGallery(car, {
        light: true,
        fallback: AUCTION_LOADER ? AUCTION_LOADER.resolve : null,
        onRemoved: function () {
          if (auctionEl === gallery) {
            auctionEl = null;
            auctionRenderedStamp = '';
            if (auctionObserver) auctionObserver.takeRecords();
          }
        }
      });
      gallery.setAttribute('data-vin', vin);
      if (!placeAuction(gallery)) return;
      auctionEl = gallery;
      auctionRenderedStamp = stamp;
      if (auctionObserver) auctionObserver.takeRecords();
    });
  }

  function isOwnActionNode(node) {
    if (!node) return false;
    if (auctionEl && (node === auctionEl || auctionEl.contains(node))) return true;
    return !!(node.classList && node.classList.contains('roe-lot-link'));
  }

  function isOwnAuctionMutation(mutation) {
    if (!auctionEl && !mutation.target.classList) return false;
    if (isOwnActionNode(mutation.target)) return true;
    if (mutation.type !== 'childList') return false;
    var nodes = Array.prototype.slice.call(mutation.addedNodes || [])
      .concat(Array.prototype.slice.call(mutation.removedNodes || []));
    if (!nodes.length) return false;
    for (var i = 0; i < nodes.length; i++) {
      if (!isOwnActionNode(nodes[i])) return false;
    }
    return true;
  }

  function startAuctionObserver() {
    if (auctionObserver) return;
    auctionObserver = new MutationObserver(function (mutations) {
      if (!auctionEnabled) return;
      if (auctionEl && auctionEl.querySelector &&
          auctionEl.querySelector('.roe-lightbox:not([hidden])')) return;
      var relevant = false;
      for (var i = 0; i < mutations.length; i++) {
        if (!isOwnAuctionMutation(mutations[i])) {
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
      if (AUCTION) AUCTION.clearVinLotLinks(document);
    }
  }

  function applySettings(settings) {
    var master = !!(settings && settings.master) &&
      (!SITE_KEY || !!settings[SITE_KEY]);
    setClean(master && !!settings[FEATURE_CLEAN]);
    setCompact(master && !!settings[FEATURE_COMPACT]);
    setSearch(master && !!settings[FEATURE_SEARCH]);
    setAuction(master && !!settings[FEATURE_AUCTION]);
  }

  function init() {
    if (typeof chrome === 'undefined' || !chrome.storage ||
        !chrome.storage.sync || !chrome.storage.sync.get) {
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

  window.SSAP_BIMMERWORK = {
    setClean: setClean,
    setCompact: setCompact,
    setSearch: setSearch,
    isCleanEnabled: function () { return !!document.getElementById(STYLE_ID); },
    isCompactEnabled: function () { return !!document.getElementById(LAYOUT_STYLE_ID); },
    isSearchEnabled: function () { return searchEnabled; },
    isAuctionEnabled: function () { return auctionEnabled; },
    query: function () { return search.query(); }
  };

  function onReady() {
    markOptions();
    if (searchEnabled) attachPanel();
    if (auctionEnabled) refreshAuction();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', onReady, { once: true });
  } else {
    onReady();
  }

  init();
})();
