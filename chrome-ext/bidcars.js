/*
 * SSAP Helper — bid.cars: "Сохранить фото в SSAP Helper" button on lot pages.
 *
 * Registered dynamically by background.js only while the user granted the
 * optional https://*.bid.cars/* host permission (options → bid.cars). On a
 * lot page the button extracts VIN + mercury.bid.cars photo URLs and stores
 * them locally via auction.js; dec.vin shows the gallery for the same VIN.
 */

(function () {
  'use strict';

  if (self.SSAP_BIDCARS) return;

  var SETTINGS = self.__ROE_SETTINGS;
  var AUCTION = self.__ROE_AUCTION;
  var STYLE = self.__ROE_STYLE;
  if (!SETTINGS || !AUCTION || !STYLE) {
    if (self.console && console.error) {
      console.error('[SSAP Helper] bid.cars: settings.js, content-style.js or auction.js is missing');
    }
    return;
  }

  var VERSION = '6.3.18';
  var DEFAULTS = SETTINGS.defaults;
  var FEATURE = 'bidcars_save';
  var SITE_KEY = (self.__ROE_SITE_KEYS || {}).bidcars || '';
  var STYLE_ID = 'roe-bidcars-style';
  var BUTTON_ID = 'roe-bidcars-save';
  var LABEL_SAVE = 'Сохранить фото в SSAP Helper';
  var LABEL_UPDATE = 'Обновить фото в SSAP Helper';

  var CSS = [
    '.roe-bidcars-save{display:inline-flex;align-items:center;justify-content:center;gap:.4em;margin:0 0 .5rem;padding:.5rem .85rem;border:0;border-radius:6px;background:#2f6fd6;color:#fff;font:600 13px/1.25 Lato,-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Arial,sans-serif;cursor:pointer;white-space:nowrap;}',
    '.roe-bidcars-save:hover{background:#255bb4;}',
    '.roe-bidcars-save:focus-visible{outline:2px solid #8fb8ff;outline-offset:2px;}',
    '.roe-bidcars-save:disabled{opacity:.72;cursor:default;}',
    '.roe-bidcars-save.is-saved{background:#1f8f4e;}',
    '.roe-bidcars-save.is-error{background:#c0392b;}'
  ].join('\n');

  var enabled = false;
  var observer = null;
  var attachTimer = null;
  var resetTimer = null;

  function isLotPage() {
    if (location.protocol === 'file:') return true;
    return /\/lot\//i.test(location.pathname || '');
  }

  function findAnchor() {
    var container = document.querySelector('#productContainer');
    if (container) return container;
    var carousel = document.querySelector('#productCarousel');
    return carousel ? carousel.parentElement : null;
  }

  function currentVin() {
    return AUCTION.vinFromUrl(location.href) || AUCTION.findVin(document, location.href);
  }

  function scheduleReset(callback, delay) {
    if (resetTimer) clearTimeout(resetTimer);
    resetTimer = setTimeout(function () {
      resetTimer = null;
      callback();
    }, delay);
  }

  function refreshButtonLabel(button) {
    if (!button || !button.isConnected) return;
    var vin = currentVin();
    if (!vin) return;
    AUCTION.getByVin(vin, function (car) {
      if (!button.isConnected || !enabled || button.dataset.state !== 'idle') return;
      if (car && car.photos && car.photos.length) {
        button.textContent = LABEL_UPDATE + ' · ' + car.photos.length;
        button.title = 'Обновить сохранённые фото для VIN ' + vin;
      }
    });
  }

  function savePhotos(button) {
    if (button.dataset.state === 'saving') return;
    button.disabled = true;
    button.classList.remove('is-saved', 'is-error');
    button.dataset.state = 'saving';
    button.textContent = 'Сохраняю…';

    var car = AUCTION.extractBidCars(document, location.href);
    if (!car.vin) {
      showError(button, 'VIN не найден');
      return;
    }
    if (!car.photos.length) {
      showError(button, 'Фото не найдены');
      return;
    }

    AUCTION.saveCar(car, function (result) {
      if (!result || !result.ok) {
        showError(button, (result && result.error) ? result.error : 'Ошибка сохранения');
        return;
      }
      var count = result.car.photos.length;
      button.dataset.state = 'saved';
      button.classList.add('is-saved');
      button.textContent = 'Сохранено: ' + count + ' фото ✓';
      button.title = 'VIN ' + result.car.vin + ' сохранён в локальную базу SSAP Helper';
      button.disabled = false;
      if (resetTimer) clearTimeout(resetTimer);
      scheduleReset(function () {
        if (!button.isConnected || !enabled) return;
        button.dataset.state = 'idle';
        button.classList.remove('is-saved');
        button.textContent = LABEL_UPDATE + ' · ' + count;
        button.title = 'Обновить сохранённые фото для VIN ' + result.car.vin;
      }, 2000);
    });
  }

  function showError(button, message) {
    button.dataset.state = 'error';
    button.classList.add('is-error');
    button.textContent = 'Не удалось: ' + message;
    button.title = message;
    button.disabled = false;
    scheduleReset(function () {
      if (!button.isConnected || !enabled) return;
      button.dataset.state = 'idle';
      button.classList.remove('is-error');
      button.textContent = LABEL_SAVE;
      button.title = 'Сохранить VIN и фотографии лота в локальную базу SSAP Helper';
      refreshButtonLabel(button);
    }, 2400);
  }

  function createButton() {
    var button = document.createElement('button');
    button.type = 'button';
    button.id = BUTTON_ID;
    button.className = 'roe-bidcars-save';
    button.dataset.state = 'idle';
    button.textContent = LABEL_SAVE;
    button.title = 'Сохранить VIN и фотографии лота в локальную базу SSAP Helper';
    button.setAttribute('aria-live', 'polite');
    button.addEventListener('click', function () { savePhotos(button); });
    return button;
  }

  function attach() {
    if (!enabled || !isLotPage()) return;
    if (document.getElementById(BUTTON_ID)) return;
    var anchor = findAnchor();
    if (!anchor) return;
    var button = createButton();
    anchor.insertBefore(button, anchor.firstChild);
    if (observer) observer.takeRecords();
    refreshButtonLabel(button);
  }

  function start() {
    if (enabled) return;
    enabled = true;
    STYLE.ensure(STYLE_ID, CSS);
    attach();
    if (!observer) {
      observer = new MutationObserver(function () {
        if (!enabled || document.getElementById(BUTTON_ID)) return;
        if (attachTimer) return;
        attachTimer = setTimeout(function () {
          attachTimer = null;
          if (enabled) attach();
        }, 120);
      });
      observer.observe(document.documentElement || document.body, { childList: true, subtree: true });
    }
  }

  function stop() {
    if (!enabled) return;
    enabled = false;
    if (observer) {
      observer.disconnect();
      observer = null;
    }
    if (attachTimer) {
      clearTimeout(attachTimer);
      attachTimer = null;
    }
    if (resetTimer) {
      clearTimeout(resetTimer);
      resetTimer = null;
    }
    STYLE.remove(STYLE_ID);
    var button = document.getElementById(BUTTON_ID);
    if (button && button.parentNode) button.parentNode.removeChild(button);
  }

  function applySettings(settings) {
    var master = !!(settings && settings.master) &&
      (!SITE_KEY || !!settings[SITE_KEY]);
    if (master && settings[FEATURE]) start();
    else stop();
  }

  function init() {
    if (typeof chrome === 'undefined' || !chrome.storage || !chrome.storage.sync || !chrome.storage.sync.get) {
      return;
    }
    chrome.storage.sync.get(DEFAULTS, applySettings);
    if (chrome.storage.onChanged && chrome.storage.onChanged.addListener) {
      chrome.storage.onChanged.addListener(function (changes, area) {
        if (area !== 'sync') return;
        chrome.storage.sync.get(DEFAULTS, applySettings);
      });
    }
  }

  self.SSAP_BIDCARS = {
    version: VERSION,
    isEnabled: function () { return enabled; }
  };

  init();
})();
