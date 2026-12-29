/*
 * SSAP Helper — shared bid.cars auction photo helpers.
 *
 * Loaded on bid.cars (dynamic content script, registered only while the user
 * granted the optional host permission) and on dec.vin (manifest + proxy
 * scripts). Stores VIN -> { lotUrl, title, auction, date, photos } in
 * chrome.storage.local; no network requests are made here, photo URLs point
 * to mercury.bid.cars and are rendered with referrerpolicy="no-referrer".
 *
 * Exposes self.__ROE_AUCTION.
 */

(function (global) {
  'use strict';

  var STORAGE_KEY = 'auction_cars';
  var MAX_CARS = 500;
  var MAX_PHOTOS = 60;
  var VIN_RE = /^[A-HJ-NPR-Z0-9]{17}$/;
  var VIN_GLOBAL_RE = /(^|[^A-HJ-NPR-Z0-9])([A-HJ-NPR-Z0-9]{17})(?![A-HJ-NPR-Z0-9])/gi;
  var PHOTO_HOSTS = { 'mercury.bid.cars': true, 'pluto.bid.car': true };
  var LOT_URL_RE = /^https:\/\/([a-z0-9-]+\.)?bid\.cars\//i;
  var GALLERY_STYLE_ID = 'roe-auction-style';

  /* ───────────────────────── VIN helpers ───────────────────────── */

  function extractVins(text) {
    var source = String(text == null ? '' : text);
    var list = [];
    var match;
    VIN_GLOBAL_RE.lastIndex = 0;
    while ((match = VIN_GLOBAL_RE.exec(source))) {
      var vin = match[2].toUpperCase();
      if (list.indexOf(vin) === -1) list.push(vin);
      if (VIN_GLOBAL_RE.lastIndex <= match.index) VIN_GLOBAL_RE.lastIndex = match.index + 1;
    }
    return list;
  }

  function normalizeVin(value) {
    var text = String(value == null ? '' : value).trim().toUpperCase();
    if (VIN_RE.test(text)) return text;
    var list = extractVins(text);
    return list.length ? list[0] : '';
  }

  function vinFromUrl(url) {
    var raw = String(url || '');
    if (!raw) return '';
    try {
      var parsed = new URL(raw, 'https://dec.vin/');
      var params = parsed.searchParams;
      var keys = ['vins', 'vin', 'vinNum', 'vin_number'];
      for (var i = 0; i < keys.length; i++) {
        var value = params.get(keys[i]);
        if (!value) continue;
        var parts = value.split(',');
        for (var j = 0; j < parts.length; j++) {
          var vin = normalizeVin(parts[j]);
          if (vin) return vin;
        }
      }
      return normalizeVin(decodeURIComponent(parsed.pathname));
    } catch (e) {
      return normalizeVin(raw);
    }
  }

  function findLabelledVin(doc) {
    var labels = doc.querySelectorAll('th, dt, label, .label, strong, b');
    for (var i = 0; i < labels.length; i++) {
      var text = String(labels[i].textContent || '').replace(/\s+/g, ' ').trim().toUpperCase();
      if (!/^(VIN|VIN NUMBER):?$/.test(text)) continue;
      var next = labels[i].nextElementSibling;
      var vin = next ? normalizeVin(next.textContent || '') : '';
      if (!vin && labels[i].parentElement) vin = normalizeVin(labels[i].parentElement.textContent || '');
      if (vin) return vin;
    }
    return '';
  }

  function findInputVin(doc) {
    var inputs = doc.querySelectorAll('input[value], textarea');
    for (var i = 0; i < inputs.length; i++) {
      var raw = inputs[i].getAttribute ? inputs[i].getAttribute('value') : '';
      if (!raw && inputs[i].value) raw = inputs[i].value;
      var vin = normalizeVin(raw || '');
      if (vin) return vin;
    }
    return '';
  }

  function findVin(doc, url) {
    var fromUrl = vinFromUrl(url);
    if (fromUrl) return fromUrl;
    if (!doc) return '';
    var ld = readVehicleJsonLd(doc);
    if (ld && ld.vehicleIdentificationNumber) {
      var ldVin = normalizeVin(ld.vehicleIdentificationNumber);
      if (ldVin) return ldVin;
    }
    var titleVin = normalizeVin(doc.title || '');
    if (titleVin) return titleVin;
    var nodes = doc.querySelectorAll('[class*="vin" i], [id*="vin" i], [itemprop="vehicleIdentificationNumber"]');
    for (var i = 0; i < nodes.length; i++) {
      var nodeVin = normalizeVin(nodes[i].textContent || '');
      if (nodeVin) return nodeVin;
    }
    var labelledVin = findLabelledVin(doc);
    if (labelledVin) return labelledVin;
    var inputVin = findInputVin(doc);
    if (inputVin) return inputVin;
    if (doc.body) {
      var bodyVins = extractVins(String(doc.body.textContent || '').slice(0, 200000));
      if (bodyVins.length) return bodyVins[0];
    }
    return '';
  }

  /* ───────────────────────── bid.cars extraction ───────────────────────── */

  function isVehicleType(type) {
    if (Array.isArray(type)) {
      for (var i = 0; i < type.length; i++) {
        if (isVehicleType(type[i])) return true;
      }
      return false;
    }
    return String(type || '').toLowerCase() === 'vehicle';
  }

  function findVehicleObject(value, depth) {
    if (!value || typeof value !== 'object' || depth > 5) return null;
    if (Array.isArray(value)) {
      for (var i = 0; i < value.length; i++) {
        var found = findVehicleObject(value[i], depth + 1);
        if (found) return found;
      }
      return null;
    }
    if (isVehicleType(value['@type']) || value.vehicleIdentificationNumber) return value;
    var keys = Object.keys(value);
    for (var k = 0; k < keys.length; k++) {
      var child = value[keys[k]];
      if (child && typeof child === 'object') {
        var nested = findVehicleObject(child, depth + 1);
        if (nested) return nested;
      }
    }
    return null;
  }

  function readVehicleJsonLd(doc) {
    if (!doc || !doc.querySelectorAll) return null;
    var scripts = doc.querySelectorAll('script[type="application/ld+json"]');
    for (var i = 0; i < scripts.length; i++) {
      var raw = scripts[i].textContent || '';
      if (raw.indexOf('Vehicle') === -1 && raw.indexOf('vehicleIdentificationNumber') === -1) continue;
      try {
        var vehicle = findVehicleObject(JSON.parse(raw), 0);
        if (vehicle) return vehicle;
      } catch (e) { /* skip malformed JSON-LD */ }
    }
    return null;
  }

  function normalizePhotoUrl(raw) {
    var text = String(raw || '').trim();
    if (!text) return '';
    try {
      var parsed = new URL(text, 'https://bid.cars/');
      if (parsed.protocol !== 'https:') return '';
      var host = parsed.hostname.toLowerCase();
      if (!PHOTO_HOSTS[host]) return '';
      if (!/\.(jpe?g|png|webp)$/i.test(parsed.pathname)) return '';
      // pluto.bid.car serves the full-size original on bid.cars only; the
      // same file is available from mercury.bid.cars and loads cross-origin.
      if (host === 'pluto.bid.car') host = 'mercury.bid.cars';
      return 'https://' + host + parsed.pathname;
    } catch (e) {
      return '';
    }
  }

  // Full-size originals mirror the mercury thumbnail paths.
  function fullPhotoUrl(url) {
    var match = /^https:\/\/mercury\.bid\.cars\/(.+)$/i.exec(String(url || ''));
    return match ? 'https://pluto.bid.car/' + match[1] : '';
  }

  function photoNumber(url) {
    var match = /-(\d+)\.(?:jpe?g|png|webp)$/i.exec(String(url || ''));
    return match ? parseInt(match[1], 10) : 999999;
  }

  function containsVin(url, vin) {
    return !!vin && String(url || '').toUpperCase().indexOf(vin) !== -1;
  }

  function extractBidCarsPhotos(doc, vin) {
    if (!doc || !doc.querySelectorAll) return [];
    var slideUrls = [];
    var imageUrls = [];
    var i;
    var slides = doc.querySelectorAll('.f-carousel__slide[data-src]');
    for (i = 0; i < slides.length; i++) {
      var slideUrl = normalizePhotoUrl(slides[i].getAttribute('data-src'));
      if (slideUrl) slideUrls.push(slideUrl);
    }
    var images = doc.querySelectorAll('img[src], img[data-src], img[data-lazy-src]');
    for (i = 0; i < images.length; i++) {
      var image = images[i];
      var attrs = ['src', 'data-src', 'data-lazy-src'];
      var alt = image.getAttribute('alt') || '';
      for (var a = 0; a < attrs.length; a++) {
        var photoUrl = normalizePhotoUrl(image.getAttribute(attrs[a]));
        if (!photoUrl) continue;
        if (vin && !containsVin(photoUrl, vin) && alt.toUpperCase().indexOf(vin) === -1) continue;
        imageUrls.push(photoUrl);
      }
    }
    var seen = {};
    var combined = [];
    function push(url) {
      if (!url || seen[url] || combined.length >= MAX_PHOTOS) return;
      seen[url] = true;
      combined.push(url);
    }
    // Carousel slides always belong to the current lot; use them first.
    for (i = 0; i < slideUrls.length; i++) push(slideUrls[i]);
    for (i = 0; i < imageUrls.length; i++) push(imageUrls[i]);
    combined.sort(function (a, b) { return photoNumber(a) - photoNumber(b); });
    return combined;
  }

  function canonicalLotUrl(url) {
    try {
      var parsed = new URL(String(url || ''));
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return '';
      return parsed.origin + parsed.pathname;
    } catch (e) {
      return '';
    }
  }

  function lotIdFromUrl(url) {
    try {
      var match = /\/lot\/([^/?#]+)/i.exec(new URL(String(url || '')).pathname);
      return match ? decodeURIComponent(match[1]) : '';
    } catch (e) {
      return '';
    }
  }

  function extractTitle(doc, ld) {
    if (ld && ld.name) {
      var ldName = String(ld.name).split('|')[0].replace(/\s+/g, ' ').trim();
      if (ldName) return ldName;
    }
    var h1 = doc && doc.querySelector ? doc.querySelector('h1') : null;
    var h1Text = h1 ? String(h1.textContent || '').replace(/\s+/g, ' ').trim() : '';
    if (h1Text && !normalizeVin(h1Text)) return h1Text;
    var title = doc ? String(doc.title || '') : '';
    return title.split('|')[0].replace(/\s+/g, ' ').trim();
  }

  function extractAuctionName(doc, ld) {
    var haystack = String((ld && ld.description) || '') + ' ' + String((ld && ld.name) || '');
    var bodyText = doc && doc.body ? String(doc.body.textContent || '').slice(0, 50000) : '';
    haystack += ' ' + bodyText;
    var match = /\b(IAAI|Copart|Manheim)\b/i.exec(haystack);
    return match ? match[1].toUpperCase() : '';
  }

  function extractBidCars(doc, url) {
    var pageUrl = String(url || (doc && doc.location && doc.location.href) || '');
    var ld = readVehicleJsonLd(doc);
    var vin = vinFromUrl(pageUrl);
    if (!vin && ld && ld.vehicleIdentificationNumber) vin = normalizeVin(ld.vehicleIdentificationNumber);
    if (!vin) vin = findVin(doc, pageUrl);
    var record = {
      vin: vin,
      source: 'bid.cars',
      lotUrl: canonicalLotUrl(pageUrl),
      lotId: lotIdFromUrl(pageUrl),
      title: extractTitle(doc, ld),
      auction: extractAuctionName(doc, ld),
      date: ld && ld.purchaseDate ? String(ld.purchaseDate) : '',
      photos: extractBidCarsPhotos(doc, vin)
    };
    return record;
  }

  /* ───────────────────────── local storage ───────────────────────── */

  function hasLocalStorage() {
    return typeof chrome !== 'undefined' && !!chrome.storage &&
      !!chrome.storage.local &&
      typeof chrome.storage.local.get === 'function' &&
      typeof chrome.storage.local.set === 'function';
  }

  function getAll(done) {
    if (!hasLocalStorage()) {
      done({});
      return;
    }
    chrome.storage.local.get(STORAGE_KEY, function (result) {
      if (chrome.runtime && chrome.runtime.lastError) {
        done({});
        return;
      }
      var map = result && result[STORAGE_KEY];
      done(map && typeof map === 'object' ? map : {});
    });
  }

  function getByVin(vin, done) {
    var key = normalizeVin(vin);
    if (!key) {
      done(null);
      return;
    }
    getAll(function (map) {
      done(map[key] || null);
    });
  }

  function pruneOldest(map) {
    var keys = Object.keys(map);
    if (keys.length <= MAX_CARS) return;
    keys.sort(function (a, b) {
      return String(map[a] && map[a].savedAt || '').localeCompare(String(map[b] && map[b].savedAt || ''));
    });
    while (keys.length > MAX_CARS) delete map[keys.shift()];
  }

  function saveCar(car, done) {
    done = done || function () {};
    var vin = normalizeVin(car && car.vin);
    if (!vin) {
      done({ ok: false, error: 'VIN не найден' });
      return;
    }
    var photos = [];
    var sourcePhotos = car && Array.isArray(car.photos) ? car.photos : [];
    for (var i = 0; i < sourcePhotos.length && photos.length < MAX_PHOTOS; i++) {
      var photo = normalizePhotoUrl(sourcePhotos[i]);
      if (photo && photos.indexOf(photo) === -1) photos.push(photo);
    }
    if (!photos.length) {
      done({ ok: false, error: 'Фото не найдены' });
      return;
    }
    if (!hasLocalStorage()) {
      done({ ok: false, error: 'Хранилище недоступно' });
      return;
    }
    var record = {
      vin: vin,
      source: 'bid.cars',
      lotUrl: String(car.lotUrl || ''),
      lotId: String(car.lotId || ''),
      title: String(car.title || ''),
      auction: String(car.auction || ''),
      date: String(car.date || ''),
      photos: photos,
      savedAt: new Date().toISOString()
    };
    getAll(function (map) {
      map[vin] = record;
      pruneOldest(map);
      var patch = {};
      patch[STORAGE_KEY] = map;
      chrome.storage.local.set(patch, function () {
        if (chrome.runtime && chrome.runtime.lastError) {
          done({ ok: false, error: 'Не удалось сохранить фото' });
          return;
        }
        done({ ok: true, car: record });
      });
    });
  }

  function removeCar(vin, done) {
    done = done || function () {};
    var key = normalizeVin(vin);
    if (!key || !hasLocalStorage()) {
      done(false);
      return;
    }
    getAll(function (map) {
      if (!map[key]) {
        done(true);
        return;
      }
      delete map[key];
      var patch = {};
      patch[STORAGE_KEY] = map;
      chrome.storage.local.set(patch, function () {
        done(!(chrome.runtime && chrome.runtime.lastError));
      });
    });
  }

  /* ───────────────────────── photo fallback loader ───────────────────────── */

  // Shared by dec.vin and bimmer.work. On proxied pages the proxy service
  // worker intercepts mercury.bid.cars image requests and the CDN returns a
  // Cloudflare challenge; background.js fetches the image directly instead.
  function createPhotoLoader() {
    var cache = {};
    var blobCache = {};
    var pending = {};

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

    function apply(url, img, dataUrl) {
      if (!url || !img || !dataUrl) return;
      var blobUrl = blobCache[url] || dataUrlToBlobUrl(dataUrl);
      if (blobUrl) blobCache[url] = blobUrl;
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

    function resolve(url, img) {
      if (!url || !img) return;
      if (!/^https:\/\/(?:mercury\.bid\.cars|pluto\.bid\.car)\//i.test(url)) return;
      if (img.getAttribute('data-photo-fallback') === '1') return;
      if (cache[url]) {
        apply(url, img, cache[url]);
        return;
      }
      var waiting = pending[url];
      if (waiting) {
        if (waiting.imgs.indexOf(img) === -1) waiting.imgs.push(img);
        return;
      }
      if (typeof chrome === 'undefined' || !chrome.runtime ||
          typeof chrome.runtime.sendMessage !== 'function') {
        return;
      }
      waiting = pending[url] = { imgs: [img] };
      chrome.runtime.sendMessage({ type: 'roe:fetch-image', url: url }, function (response) {
        var entry = pending[url];
        if (entry) delete pending[url];
        if (chrome.runtime && chrome.runtime.lastError) return;
        if (!response || !response.ok || !response.dataUrl) return;
        cache[url] = response.dataUrl;
        var list = entry ? entry.imgs.slice() : [img];
        for (var i = 0; i < list.length; i++) apply(url, list[i], response.dataUrl);
      });
    }

    return { resolve: resolve, apply: apply };
  }

  /* ───────────────────────── VIN → bid.cars lot link ───────────────────────── */

  function bidCarsSearchUrl(vin) {
    var value = normalizeVin(vin);
    if (!value) return '';
    return 'https://bid.cars/en/search/archived/results?search-type=typing&query=' + encodeURIComponent(value);
  }

  function savedLotUrl(car) {
    var url = String(car && car.lotUrl || '');
    return LOT_URL_RE.test(url) ? url : '';
  }

  function createVinLotLink(vin, car, opts) {
    var value = normalizeVin(vin);
    if (!value) return null;
    var lotUrl = savedLotUrl(car);
    var link = document.createElement('a');
    link.className = 'roe-lot-link' + (opts && opts.light ? ' roe-lot-link-light' : '');
    link.href = lotUrl || bidCarsSearchUrl(value);
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.setAttribute('data-roe-lot-link', '1');
    link.setAttribute('data-vin', value);
    if (lotUrl) {
      link.textContent = 'Лот на bid.cars ↗';
      link.title = 'Открыть лот ' + value + ' на bid.cars';
    } else {
      link.textContent = 'Найти в архиве bid.cars ↗';
      link.title = 'Найти ' + value + ' в архиве bid.cars';
    }
    return link;
  }

  function syncVinLotLink(container, afterEl, vin, car, opts) {
    var value = normalizeVin(vin);
    if (!container || !value) return null;
    var existing = null;
    var children = container.children || [];
    for (var i = 0; i < children.length; i++) {
      if (children[i].classList && children[i].classList.contains('roe-lot-link')) {
        existing = children[i];
        break;
      }
    }
    var fresh = createVinLotLink(value, car, opts);
    if (!existing) {
      if (afterEl && afterEl.parentNode === container) {
        container.insertBefore(fresh, afterEl.nextSibling);
      } else {
        container.appendChild(fresh);
      }
      return fresh;
    }
    existing.href = fresh.href;
    existing.textContent = fresh.textContent;
    existing.title = fresh.title;
    existing.className = fresh.className;
    existing.setAttribute('data-vin', value);
    return existing;
  }

  function clearVinLotLinks(root) {
    var scope = root || document;
    var links = scope.querySelectorAll ? scope.querySelectorAll('.roe-lot-link') : [];
    for (var i = 0; i < links.length; i++) {
      if (links[i].parentNode) links[i].parentNode.removeChild(links[i]);
    }
  }

  /* ───────────────────────── gallery host controller ───────────────────────── */

  // Shared lifecycle for decoder pages: fetch the saved car, mount or reuse the
  // gallery, sync the VIN lot links and keep both in step with DOM mutations.
  function createAuctionController(opts) {
    opts = opts || {};
    var enabled = false;
    var galleryEl = null;
    var galleryObserver = null;
    var timer = null;
    var seq = 0;

    function contains(node) {
      if (!node) return false;
      if (galleryEl && (node === galleryEl || galleryEl.contains(node))) return true;
      return !!(node.classList && node.classList.contains('roe-lot-link'));
    }

    function isOwnNode(node) {
      return contains(node) || (typeof opts.isOwnNode === 'function' && !!opts.isOwnNode(node));
    }

    function isOwnMutation(mutation) {
      if (isOwnNode(mutation.target)) return true;
      if (mutation.type !== 'childList') return false;
      var nodes = [];
      var added = mutation.addedNodes || [];
      var removed = mutation.removedNodes || [];
      var i;
      for (i = 0; i < added.length; i++) nodes.push(added[i]);
      for (i = 0; i < removed.length; i++) nodes.push(removed[i]);
      if (!nodes.length) return false;
      for (i = 0; i < nodes.length; i++) {
        if (!isOwnNode(nodes[i])) return false;
      }
      return true;
    }

    function takeRecords() {
      if (typeof opts.onRecords === 'function') opts.onRecords();
      if (galleryObserver) galleryObserver.takeRecords();
    }

    function notifyRemoved() {
      if (typeof opts.onGalleryRemoved === 'function') opts.onGalleryRemoved();
    }

    function cleanupGallery() {
      if (galleryEl && typeof galleryEl._roeGalleryCleanup === 'function') {
        try { galleryEl._roeGalleryCleanup(); } catch (e) { /* ignore */ }
      }
    }

    function clearLotLinks() {
      if (typeof opts.clearLotLinks === 'function') opts.clearLotLinks();
    }

    function remove() {
      seq++;
      cleanupGallery();
      if (galleryEl && galleryEl.parentNode) galleryEl.parentNode.removeChild(galleryEl);
      galleryEl = null;
      notifyRemoved();
      takeRecords();
    }

    function canRender() {
      return typeof opts.canRender !== 'function' || !!opts.canRender();
    }

    function refresh() {
      if (!enabled) {
        remove();
        clearLotLinks();
        return;
      }
      if (typeof chrome === 'undefined' || !chrome.storage ||
          !chrome.storage.local || typeof chrome.storage.local.get !== 'function') {
        return;
      }
      var vin = opts.getVin();
      if (!vin || !canRender()) {
        remove();
        clearLotLinks();
        return;
      }
      var currentSeq = ++seq;
      getByVin(vin, function (car) {
        if (currentSeq !== seq || !enabled) return;
        if (typeof opts.updateLotLinks === 'function') opts.updateLotLinks(vin, car);
        if (!car || !car.photos || !car.photos.length) {
          remove();
          return;
        }
        if (!canRender()) {
          remove();
          return;
        }
        if (galleryEl && galleryEl.parentNode &&
            typeof opts.shouldReuse === 'function' &&
            opts.shouldReuse(galleryEl, vin, car)) {
          takeRecords();
          return;
        }
        cleanupGallery();
        var gallery = null;
        var galleryOpts = opts.galleryOptions ? (opts.galleryOptions(car) || {}) : {};
        galleryOpts.onRemoved = function () {
          if (galleryEl === gallery) {
            galleryEl = null;
            notifyRemoved();
            takeRecords();
          }
        };
        gallery = createGallery(car, galleryOpts);
        gallery.setAttribute('data-vin', vin);
        if (typeof opts.place !== 'function' || !opts.place(gallery, galleryEl)) return;
        galleryEl = gallery;
        if (typeof opts.onShown === 'function') opts.onShown(car);
        takeRecords();
      });
    }

    function startObserver() {
      if (galleryObserver) return;
      galleryObserver = new MutationObserver(function (mutations) {
        if (!enabled) return;
        if (galleryEl && galleryEl.querySelector &&
            galleryEl.querySelector('.roe-lightbox:not([hidden])')) return;
        var relevant = false;
        for (var i = 0; i < mutations.length; i++) {
          if (!isOwnMutation(mutations[i])) {
            relevant = true;
            break;
          }
        }
        if (!relevant || timer) return;
        timer = setTimeout(function () {
          timer = null;
          if (enabled) refresh();
        }, 100);
      });
      galleryObserver.observe(document.body || document.documentElement, {
        childList: true,
        subtree: true
      });
    }

    function stopObserver() {
      if (galleryObserver) {
        galleryObserver.disconnect();
        galleryObserver = null;
      }
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
    }

    function setEnabled(on) {
      enabled = !!on;
      if (enabled) {
        if (typeof opts.onEnable === 'function') opts.onEnable();
        startObserver();
        refresh();
      } else {
        stopObserver();
        if (typeof opts.onDisable === 'function') opts.onDisable();
        remove();
        clearLotLinks();
      }
    }

    return {
      contains: contains,
      isEnabled: function () { return enabled; },
      refresh: refresh,
      setEnabled: setEnabled
    };
  }

  /* ───────────────────────── gallery DOM ───────────────────────── */

  var GALLERY_CSS = [
    '.roe-auction{margin:0 0 1rem;padding:.875rem 1rem 1rem;border:.0625rem solid var(--line,#262B32);background:var(--panel,#161A1F);color:var(--text,#EDEFF2);font-family:"IBM Plex Sans",-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Arial,sans-serif;}',
    '.roe-auction-head{display:flex;align-items:baseline;flex-wrap:wrap;gap:.5rem .875rem;margin-bottom:.75rem;}',
    '.roe-auction-kicker{font-family:"IBM Plex Mono",ui-monospace,monospace;font-size:.6875rem;line-height:1.2;letter-spacing:.03em;text-transform:uppercase;color:var(--muted-2,#565D68);}',
    '.roe-auction-title{font-size:.9375rem;font-weight:600;min-width:0;overflow-wrap:anywhere;}',
    '.roe-auction-meta{font-family:"IBM Plex Mono",ui-monospace,monospace;font-size:.6875rem;color:var(--muted,#7C8592);}',
    '.roe-auction-lot{margin-left:auto;font-size:.75rem;color:var(--accent,#3FA9F5);text-decoration:none;white-space:nowrap;}',
    '.roe-auction-lot:hover{text-decoration:underline;}',
    '.roe-auction-remove{padding:.25rem .5rem;border:.0625rem solid var(--line,#262B32);background:transparent;color:var(--muted,#7C8592);font-family:"IBM Plex Mono",ui-monospace,monospace;font-size:.6875rem;cursor:pointer;}',
    '.roe-auction-remove:hover{color:var(--accent-b,#F2A93B);border-color:var(--accent-b,#F2A93B);}',
    '.roe-auction-remove:disabled{opacity:.6;cursor:default;}',
    '.roe-auction.roe-auction-light{--line:#dee2e6;--panel:#f8f9fa;--text:#212529;--muted:#6c757d;--muted-2:#6c757d;--accent:#2f6fd6;--accent-b:#c0392b;border-color:#dee2e6;border-radius:.5rem;background:#f8f9fa;color:#212529;}',
    '.roe-lot-link{display:inline-flex;align-items:center;margin-left:.6rem;padding:.2rem .6rem;border:.0625rem solid var(--line,#262B32);border-radius:999px;background:var(--panel-2,#12151A);color:var(--accent,#3FA9F5);font-family:"IBM Plex Sans",-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Arial,sans-serif;font-size:.75rem;font-weight:600;line-height:1.3;text-decoration:none;vertical-align:middle;white-space:nowrap;cursor:pointer;}',
    '.roe-lot-link:hover{border-color:var(--accent,#3FA9F5);color:var(--accent,#3FA9F5);text-decoration:none;}',
    '.roe-lot-link.roe-lot-link-light{--line:#adb5bd;--panel-2:#fff;--accent:#2f6fd6;color:#2f6fd6;background:#fff;border-color:#adb5bd;font-family:system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif;font-size:.8rem;}',
    '.roe-auction-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(9rem,1fr));gap:.5rem;}',
    '.roe-auction-item{display:block;aspect-ratio:4/3;overflow:hidden;background:#0d1014;border:.0625rem solid var(--line,#262B32);cursor:zoom-in;}',
    '.roe-auction-item img{display:block;width:100%;height:100%;object-fit:cover;}',
    '.roe-auction-item:hover img{opacity:.9;}',
    '.roe-lightbox{position:fixed;inset:0;z-index:2147483000;display:flex;flex-direction:column;background:rgba(8,9,11,.96);color:#EDEFF2;font-family:"IBM Plex Sans",-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Arial,sans-serif;}',
    '.roe-lightbox[hidden]{display:none!important;}',
    '.roe-lightbox-top{display:flex;align-items:center;gap:1rem;padding:.75rem 1rem;border-bottom:.0625rem solid #262B32;background:#111418;flex:0 0 auto;}',
    '.roe-lightbox-count{font-family:"IBM Plex Mono",ui-monospace,monospace;font-size:.75rem;color:#9aa6b5;white-space:nowrap;}',
    '.roe-lightbox-title{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:.875rem;font-weight:600;}',
    '.roe-lightbox-close{width:2.25rem;height:2.25rem;flex:0 0 auto;border:.0625rem solid #2c3644;background:#181d24;color:#EDEFF2;font-size:1.4rem;line-height:1;cursor:pointer;border-radius:6px;}',
    '.roe-lightbox-close:hover{border-color:#3FA9F5;color:#fff;}',
    '.roe-lightbox-stage{position:relative;flex:1 1 auto;min-height:0;display:flex;align-items:center;justify-content:center;padding:1rem 4.75rem;overflow:hidden;}',
    '.roe-lightbox-img{max-width:100%;max-height:100%;object-fit:contain;background:#0d1014;border:.0625rem solid #262B32;box-shadow:0 18px 50px rgba(0,0,0,.45);user-select:none;-webkit-user-drag:none;}',
    '.roe-lightbox-nav{position:absolute;top:50%;transform:translateY(-50%);width:3rem;height:3.5rem;border:.0625rem solid #2c3644;background:rgba(17,20,24,.88);color:#EDEFF2;font-size:2rem;line-height:1;cursor:pointer;border-radius:8px;z-index:2;}',
    '.roe-lightbox-nav:hover{background:#1c2532;border-color:#3FA9F5;color:#fff;}',
    '.roe-lightbox-prev{left:1rem;}',
    '.roe-lightbox-next{right:1rem;}',
    '.roe-lightbox-thumbs{flex:0 0 auto;display:flex;gap:.375rem;overflow-x:auto;padding:.625rem 1rem;border-top:.0625rem solid #262B32;background:#111418;}',
    '.roe-lightbox-thumb{flex:0 0 auto;width:5.25rem;height:3.5rem;padding:0;border:2px solid transparent;background:#0d1014;overflow:hidden;cursor:pointer;border-radius:4px;opacity:.65;}',
    '.roe-lightbox-thumb.is-active{border-color:#3FA9F5;opacity:1;}',
    '.roe-lightbox-thumb img{width:100%;height:100%;object-fit:cover;display:block;}',
    '.roe-auction-lock{overflow:hidden!important;}',
    '@media (max-width:640px){.roe-lightbox-stage{padding:1rem 3.25rem;}.roe-lightbox-nav{width:2.5rem;height:3rem;font-size:1.5rem;}.roe-lightbox-prev{left:.375rem;}.roe-lightbox-next{right:.375rem;}}',
    '@media print{.roe-auction,.roe-lightbox{display:none!important;}}'
  ].join('\n');

  function normalizeGalleryPhotos(rawPhotos) {
    var photos = [];
    var list = Array.isArray(rawPhotos) ? rawPhotos : [];
    for (var i = 0; i < list.length; i++) {
      var photo = normalizePhotoUrl(list[i]);
      if (photo && photos.indexOf(photo) === -1) photos.push(photo);
    }
    return photos;
  }

  function wirePhotoFallback(img, url, fallback, preload) {
    img.setAttribute('data-photo-url', url);
    img.setAttribute('referrerpolicy', 'no-referrer');
    img.referrerPolicy = 'no-referrer';
    img.addEventListener('error', function () {
      if (img.getAttribute('data-photo-fallback') === '1' || !fallback) return;
      var src = img.getAttribute('src') || '';
      if (src.indexOf('https://') !== 0) return;
      fallback(url, img);
    });
    if (preload && fallback) fallback(url, img);
  }

  function createLightbox(opts) {
    var photos = opts.photos || [];
    var fullPhotos = [];
    for (var f = 0; f < photos.length; f++) fullPhotos.push(fullPhotoUrl(photos[f]));
    var titleText = String(opts.title || '');
    var photoAlt = opts.photoAlt || function (index) { return 'фото ' + (index + 1); };
    var fallback = opts.fallback || null;
    var preloadPhotos = !!opts.preloadPhotos;
    var gridImageAt = opts.gridImageAt || function () { return null; };
    var currentIndex = 0;
    var lightboxOpen = false;
    var lastFocus = null;
    var thumbButtons = [];
    var zoom = 1;
    var ZOOM_MIN = 1;
    var ZOOM_MAX = 5;
    var ZOOM_STEP = 1.25;
    var zoomX = 0;
    var zoomY = 0;
    var dragging = false;
    var dragX = 0;
    var dragY = 0;

    function requestFallback(img, url) {
      if (!fallback || !url || img.getAttribute('data-photo-fallback') === '1') return;
      fallback(url, img);
    }

    var lightbox = document.createElement('div');
    lightbox.className = 'roe-lightbox';
    lightbox.hidden = true;
    lightbox.setAttribute('role', 'dialog');
    lightbox.setAttribute('aria-modal', 'true');
    lightbox.setAttribute('aria-label', 'Просмотр фотографий');

    var lbTop = document.createElement('div');
    lbTop.className = 'roe-lightbox-top';
    var lbCount = document.createElement('span');
    lbCount.className = 'roe-lightbox-count';
    lbTop.appendChild(lbCount);
    var lbTitle = document.createElement('span');
    lbTitle.className = 'roe-lightbox-title';
    lbTitle.textContent = titleText;
    lbTop.appendChild(lbTitle);
    var closeButton = document.createElement('button');
    closeButton.type = 'button';
    closeButton.className = 'roe-lightbox-close';
    closeButton.setAttribute('aria-label', 'Закрыть просмотр');
    closeButton.title = 'Закрыть (Esc)';
    closeButton.textContent = '×';
    lbTop.appendChild(closeButton);
    lightbox.appendChild(lbTop);

    var stage = document.createElement('div');
    stage.className = 'roe-lightbox-stage';
    var prevButton = document.createElement('button');
    prevButton.type = 'button';
    prevButton.className = 'roe-lightbox-nav roe-lightbox-prev';
    prevButton.setAttribute('aria-label', 'Предыдущее фото');
    prevButton.title = 'Предыдущее фото (←)';
    prevButton.textContent = '‹';
    stage.appendChild(prevButton);
    var mainImg = document.createElement('img');
    mainImg.className = 'roe-lightbox-img';
    mainImg.alt = '';
    mainImg.draggable = false;
    mainImg.setAttribute('referrerpolicy', 'no-referrer');
    mainImg.referrerPolicy = 'no-referrer';
    mainImg.addEventListener('error', function () {
      if (mainImg.getAttribute('data-photo-fallback') === '1') return;
      var url = mainImg.getAttribute('data-photo-url') || '';
      var src = mainImg.getAttribute('src') || '';
      if (url && src.indexOf('https://') === 0) requestFallback(mainImg, url);
    });
    stage.appendChild(mainImg);
    var nextButton = document.createElement('button');
    nextButton.type = 'button';
    nextButton.className = 'roe-lightbox-nav roe-lightbox-next';
    nextButton.setAttribute('aria-label', 'Следующее фото');
    nextButton.title = 'Следующее фото (→)';
    nextButton.textContent = '›';
    stage.appendChild(nextButton);
    lightbox.appendChild(stage);

    var thumbs = document.createElement('div');
    thumbs.className = 'roe-lightbox-thumbs';
    lightbox.appendChild(thumbs);

    function applyZoom() {
      if (zoom === 1 && zoomX === 0 && zoomY === 0) {
        mainImg.style.transform = '';
        mainImg.style.cursor = '';
        return;
      }
      mainImg.style.transform = 'translate(' + zoomX + 'px,' + zoomY + 'px) scale(' + zoom + ')';
      mainImg.style.cursor = dragging ? 'grabbing' : (zoom > 1 ? 'grab' : '');
    }

    function clampZoom() {
      if (zoom <= 1) {
        zoom = 1;
        zoomX = 0;
        zoomY = 0;
        return;
      }
      var maxX = Math.max(0, (mainImg.offsetWidth * zoom - stage.clientWidth) / 2);
      var maxY = Math.max(0, (mainImg.offsetHeight * zoom - stage.clientHeight) / 2);
      zoomX = Math.max(-maxX, Math.min(maxX, zoomX));
      zoomY = Math.max(-maxY, Math.min(maxY, zoomY));
    }

    function resetZoom() {
      zoom = 1;
      zoomX = 0;
      zoomY = 0;
      dragging = false;
      applyZoom();
    }

    function onWheel(event) {
      if (!lightboxOpen) return;
      event.preventDefault();
      var delta = event.deltaY || 0;
      if (!delta) return;
      var factor = delta < 0 ? ZOOM_STEP : 1 / ZOOM_STEP;
      var nextZoom = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, zoom * factor));
      if (nextZoom !== zoom) {
        var rect = stage.getBoundingClientRect();
        var pointX = event.clientX - (rect.left + rect.width / 2);
        var pointY = event.clientY - (rect.top + rect.height / 2);
        var ratio = nextZoom / zoom;
        zoomX = pointX - (pointX - zoomX) * ratio;
        zoomY = pointY - (pointY - zoomY) * ratio;
      }
      zoom = nextZoom;
      clampZoom();
      applyZoom();
    }

    function onDragMove(event) {
      if (!dragging || zoom <= 1) return;
      zoomX += event.clientX - dragX;
      zoomY += event.clientY - dragY;
      dragX = event.clientX;
      dragY = event.clientY;
      clampZoom();
      applyZoom();
    }

    function onDragEnd() {
      if (!dragging) return;
      dragging = false;
      applyZoom();
    }

    mainImg.addEventListener('mousedown', function (event) {
      if (!lightboxOpen || zoom <= 1 || event.button !== 0) return;
      event.preventDefault();
      dragging = true;
      dragX = event.clientX;
      dragY = event.clientY;
      applyZoom();
    });

    function showIndex(next) {
      if (!photos.length) return;
      currentIndex = ((next % photos.length) + photos.length) % photos.length;
      resetZoom();
      var url = photos[currentIndex];
      var fullUrl = fullPhotos[currentIndex] || '';
      var gridImg = gridImageAt(currentIndex);
      var src = gridImg ? (gridImg.getAttribute('src') || url) : url;
      var useFull = !!(fullUrl && fallback);
      mainImg.setAttribute('data-photo-url', useFull ? fullUrl : url);
      if (useFull) {
        // Show the thumbnail immediately, then swap in the full-size original
        // fetched through the service worker.
        mainImg.removeAttribute('data-photo-fallback');
        mainImg.removeAttribute('referrerpolicy');
      } else if (src.indexOf('data:') === 0 || src.indexOf('blob:') === 0) {
        mainImg.setAttribute('data-photo-fallback', '1');
        mainImg.removeAttribute('referrerpolicy');
      } else {
        mainImg.removeAttribute('data-photo-fallback');
        mainImg.setAttribute('referrerpolicy', 'no-referrer');
        mainImg.referrerPolicy = 'no-referrer';
      }
      mainImg.src = src;
      mainImg.alt = photoAlt(currentIndex);
      if (useFull) requestFallback(mainImg, fullUrl);
      else if (src.indexOf('https://') === 0 && preloadPhotos) requestFallback(mainImg, url);
      lbCount.textContent = (currentIndex + 1) + ' / ' + photos.length;
      for (var t = 0; t < thumbButtons.length; t++) {
        var active = t === currentIndex;
        thumbButtons[t].classList.toggle('is-active', active);
        if (active) thumbButtons[t].setAttribute('aria-current', 'true');
        else thumbButtons[t].removeAttribute('aria-current');
      }
      var activeThumb = thumbButtons[currentIndex];
      if (activeThumb && activeThumb.scrollIntoView) {
        try { activeThumb.scrollIntoView({ block: 'nearest', inline: 'center' }); } catch (e) { /* ignore */ }
      }
    }

    function makeThumb(index) {
      var url = photos[index];
      var thumb = document.createElement('button');
      thumb.type = 'button';
      thumb.className = 'roe-lightbox-thumb';
      thumb.setAttribute('aria-label', 'Фото ' + (index + 1));
      thumb.setAttribute('data-photo-url', url);
      thumb.addEventListener('click', function (event) {
        event.stopPropagation();
        showIndex(index);
      });
      var gridImg = gridImageAt(index);
      var src = gridImg ? (gridImg.getAttribute('src') || url) : url;
      var timg = document.createElement('img');
      timg.alt = '';
      if (src.indexOf('data:') === 0 || src.indexOf('blob:') === 0) {
        timg.setAttribute('data-photo-url', url);
        timg.setAttribute('data-photo-fallback', '1');
        timg.src = src;
      } else {
        timg.src = src;
        wirePhotoFallback(timg, url, fallback, preloadPhotos);
      }
      thumb.appendChild(timg);
      return thumb;
    }

    function renderThumbs() {
      thumbs.textContent = '';
      thumbButtons = [];
      for (var k = 0; k < photos.length; k++) {
        var thumb = makeThumb(k);
        thumbs.appendChild(thumb);
        thumbButtons.push(thumb);
      }
    }

    function onKeyDown(event) {
      if (!lightboxOpen) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        close();
        return;
      }
      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        event.stopPropagation();
        showIndex(currentIndex - 1);
        return;
      }
      if (event.key === 'ArrowRight') {
        event.preventDefault();
        event.stopPropagation();
        showIndex(currentIndex + 1);
        return;
      }
      if (event.key === 'Tab') {
        var focusables = [closeButton, prevButton, nextButton].concat(thumbButtons);
        var pos = focusables.indexOf(document.activeElement);
        if (event.shiftKey) pos = pos <= 0 ? focusables.length - 1 : pos - 1;
        else pos = (pos + 1) % focusables.length;
        event.preventDefault();
        event.stopPropagation();
        if (focusables[pos]) focusables[pos].focus();
        return;
      }
      event.stopPropagation();
    }

    function open(index) {
      if (!photos.length) return;
      lastFocus = document.activeElement;
      renderThumbs();
      lightboxOpen = true;
      lightbox.hidden = false;
      document.documentElement.classList.add('roe-auction-lock');
      window.addEventListener('keydown', onKeyDown, true);
      window.addEventListener('mousemove', onDragMove);
      window.addEventListener('mouseup', onDragEnd);
      showIndex(index);
      try { closeButton.focus(); } catch (e) { /* ignore */ }
    }

    function close() {
      if (!lightboxOpen) return;
      lightboxOpen = false;
      lightbox.hidden = true;
      document.documentElement.classList.remove('roe-auction-lock');
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('mousemove', onDragMove);
      window.removeEventListener('mouseup', onDragEnd);
      resetZoom();
      if (lastFocus && lastFocus.isConnected && typeof lastFocus.focus === 'function') {
        try { lastFocus.focus(); } catch (e) { /* ignore */ }
      }
      lastFocus = null;
    }

    closeButton.addEventListener('click', function (event) {
      event.stopPropagation();
      close();
    });
    prevButton.addEventListener('click', function (event) {
      event.stopPropagation();
      showIndex(currentIndex - 1);
    });
    nextButton.addEventListener('click', function (event) {
      event.stopPropagation();
      showIndex(currentIndex + 1);
    });
    lightbox.addEventListener('click', function (event) {
      event.stopPropagation();
      if (event.target === lightbox || event.target === stage) close();
    });
    var touchX = null;
    stage.addEventListener('touchstart', function (event) {
      if (event.touches && event.touches.length === 1) touchX = event.touches[0].clientX;
    }, { passive: true });
    stage.addEventListener('touchend', function (event) {
      if (touchX === null) return;
      var touch = event.changedTouches && event.changedTouches[0];
      var dx = touch ? touch.clientX - touchX : 0;
      touchX = null;
      if (Math.abs(dx) > 40) showIndex(currentIndex + (dx < 0 ? 1 : -1));
    }, { passive: true });
    stage.addEventListener('wheel', onWheel, { passive: false });

    return { el: lightbox, open: open, close: close };
  }

  function createGallery(car, opts) {
    opts = opts || {};
    var photos = normalizeGalleryPhotos(car && car.photos);
    var vin = normalizeVin(car && car.vin);
    var fallback = typeof opts.fallback === 'function' ? opts.fallback : null;
    var preloadPhotos = !!opts.preloadPhotos;
    var items = [];
    var section = document.createElement('section');
    section.id = 'roe-auction';
    section.className = 'roe-auction' + (opts.light ? ' roe-auction-light' : '');
    section.setAttribute('data-roe-auction', '');
    section.setAttribute('aria-label', 'Фото с аукциона');

    function photoAlt(index) {
      return (car && car.title ? car.title + ' — ' : '') + 'фото ' + (index + 1);
    }

    var lightbox = createLightbox({
      photos: photos,
      title: String(car && car.title || vin || ''),
      photoAlt: photoAlt,
      fallback: fallback,
      preloadPhotos: preloadPhotos,
      gridImageAt: function (index) {
        var item = items[index];
        return item ? item.querySelector('img') : null;
      }
    });

    var head = document.createElement('div');
    head.className = 'roe-auction-head';

    var kicker = document.createElement('span');
    kicker.className = 'roe-auction-kicker';
    kicker.textContent = 'Фото с аукциона';
    head.appendChild(kicker);

    var title = document.createElement('span');
    title.className = 'roe-auction-title';
    title.textContent = String(car && car.title || vin || '');
    if (title.textContent) head.appendChild(title);

    var metaParts = [];
    if (car && car.auction) metaParts.push(String(car.auction));
    metaParts.push(photos.length + ' фото');
    var meta = document.createElement('span');
    meta.className = 'roe-auction-meta';
    meta.textContent = metaParts.join(' · ');
    head.appendChild(meta);

    var lotUrl = String(car && car.lotUrl || '');
    if (LOT_URL_RE.test(lotUrl)) {
      var lotLink = document.createElement('a');
      lotLink.className = 'roe-auction-lot';
      lotLink.href = lotUrl;
      lotLink.target = '_blank';
      lotLink.rel = 'noopener noreferrer';
      lotLink.textContent = 'Открыть лот ↗';
      head.appendChild(lotLink);
    }

    var removeButton = document.createElement('button');
    removeButton.type = 'button';
    removeButton.className = 'roe-auction-remove';
    removeButton.textContent = 'Удалить';
    removeButton.title = 'Удалить фото этого VIN из локальной базы';
    removeButton.addEventListener('click', function () {
      if (!vin) return;
      removeButton.disabled = true;
      removeCar(vin, function (ok) {
        if (ok) {
          lightbox.close();
          if (section.parentNode) section.parentNode.removeChild(section);
          if (opts.onRemoved) opts.onRemoved();
        } else {
          removeButton.disabled = false;
          removeButton.textContent = 'Не удалось удалить';
        }
      });
    });
    head.appendChild(removeButton);
    section.appendChild(head);

    var grid = document.createElement('div');
    grid.className = 'roe-auction-grid';
    for (var p = 0; p < photos.length; p++) {
      (function (index) {
        var photoUrl = photos[index];
        var link = document.createElement('a');
        link.className = 'roe-auction-item';
        link.href = photoUrl;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.setAttribute('data-photo-url', photoUrl);
        link.addEventListener('click', function (event) {
          if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
          event.preventDefault();
          lightbox.open(index);
        });
        var img = document.createElement('img');
        img.alt = photoAlt(index);
        img.loading = 'lazy';
        img.src = photoUrl;
        wirePhotoFallback(img, photoUrl, fallback, preloadPhotos);
        link.appendChild(img);
        grid.appendChild(link);
        items.push(link);
      })(p);
    }
    section.appendChild(grid);
    section.appendChild(lightbox.el);
    section._roeGalleryCleanup = lightbox.close;
    if (vin) section.setAttribute('data-vin', vin);
    return section;
  }

  global.__ROE_AUCTION = {
    STORAGE_KEY: STORAGE_KEY,
    GALLERY_STYLE_ID: GALLERY_STYLE_ID,
    GALLERY_CSS: GALLERY_CSS,
    normalizeVin: normalizeVin,
    extractVins: extractVins,
    vinFromUrl: vinFromUrl,
    findVin: findVin,
    extractBidCars: extractBidCars,
    normalizePhotoUrl: normalizePhotoUrl,
    fullPhotoUrl: fullPhotoUrl,
    getAll: getAll,
    getByVin: getByVin,
    saveCar: saveCar,
    removeCar: removeCar,
    createPhotoLoader: createPhotoLoader,
    bidCarsSearchUrl: bidCarsSearchUrl,
    createVinLotLink: createVinLotLink,
    syncVinLotLink: syncVinLotLink,
    clearVinLotLinks: clearVinLotLinks,
    createAuctionController: createAuctionController,
    createGallery: createGallery
  };
})(self);
