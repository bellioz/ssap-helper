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
    '.roe-auction-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(9rem,1fr));gap:.5rem;}',
    '.roe-auction-item{display:block;aspect-ratio:4/3;overflow:hidden;background:#0d1014;border:.0625rem solid var(--line,#262B32);}',
    '.roe-auction-item img{display:block;width:100%;height:100%;object-fit:cover;}',
    '.roe-auction-item:hover img{opacity:.9;}',
    '@media print{.roe-auction{display:none!important;}}'
  ].join('\n');

  function createGallery(car, opts) {
    opts = opts || {};
    var photos = [];
    var rawPhotos = car && Array.isArray(car.photos) ? car.photos : [];
    for (var i = 0; i < rawPhotos.length; i++) {
      var photo = normalizePhotoUrl(rawPhotos[i]);
      if (photo && photos.indexOf(photo) === -1) photos.push(photo);
    }
    var vin = normalizeVin(car && car.vin);
    var section = document.createElement('section');
    section.id = 'roe-auction';
    section.className = 'roe-auction';
    section.setAttribute('data-roe-auction', '');
    section.setAttribute('aria-label', 'Фото с аукциона');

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
      var link = document.createElement('a');
      link.className = 'roe-auction-item';
      link.href = photos[p];
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      var img = document.createElement('img');
      img.src = photos[p];
      img.alt = (car && car.title ? car.title + ' — ' : '') + 'фото ' + (p + 1);
      img.loading = 'lazy';
      img.referrerPolicy = 'no-referrer';
      img.setAttribute('referrerpolicy', 'no-referrer');
      link.appendChild(img);
      grid.appendChild(link);
    }
    section.appendChild(grid);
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
    getAll: getAll,
    getByVin: getByVin,
    saveCar: saveCar,
    removeCar: removeCar,
    createGallery: createGallery
  };
})(self);
