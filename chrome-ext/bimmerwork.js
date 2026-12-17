/*
 * SSAP Helper — bimmer.work: скрытие блока дополнительных отчётов.
 *
 * На странице декодера (вкладка Vehicle: /vin/<hash>/) bimmer.work вставляет
 * в таблицу блок #epic_report «Great news: There may be additional records for
 * your vehicle!» — рекламу платного отчёта, строку с призывом
 * «Donate to bimmer.work, to keep this service online!» и строку Mileage
 * «Show mileage of this vehicle» (ссылка на EpicVIN); во вкладке Options
 * убирает баннер OEM NAVIGATIONS (oemnavigations.com) и строку-ссылку
 * «Get a detailed car report instantly!» (carvertical.deal). Отдельный
 * переключатель bimmerwork_images скрывает картинки опций (/image/options/…).
 * Стили вставляются/убираются по настройкам (как «Блокировка рекламы» на
 * dec.vin), поэтому переключатели работают на открытой вкладке сразу.
 * tr:has(...) убирает и пустые строки таблицы вокруг этих элементов.
 */

(function () {
  'use strict';

  if (window.SSAP_BIMMERWORK) return;

  var SETTINGS = self.__ROE_SETTINGS;
  if (!SETTINGS) {
    console.error('[SSAP Helper] settings.js is missing');
    return;
  }

  var DEFAULTS = SETTINGS.defaults;
  var FEATURE_CLEAN = 'bimmerwork_clean';
  var FEATURE_IMAGES = 'bimmerwork_images';
  var SITE_KEY = '';
  for (var i = 0; i < (SETTINGS.tabs || []).length; i++) {
    if (SETTINGS.tabs[i].id === 'bimmerwork') {
      SITE_KEY = SETTINGS.tabs[i].masterKey || '';
      break;
    }
  }

  var STYLE_ID = 'roe-bw-clean';
  var IMAGES_STYLE_ID = 'roe-bw-images';
  var CLEAN_CSS = '#epic_report,tr:has(#epic_report),' +
    'tr:has(a[href*="paypal.com/donate"]),' +
    'tr:has(a[href*="epicvin.com"]),' +
    'a[href*="oemnavigations.com"],tr:has(a[href*="oemnavigations.com"]),' +
    'a[href*="carvertical"],tr:has(a[href*="carvertical"]){display:none!important;}';
  var IMAGES_CSS = 'img[src*="/image/options/"],' +
    'td:has(> img[src*="/image/options/"]){display:none!important;}';

  function toggleStyle(id, css, on) {
    var style = document.getElementById(id);
    if (on) {
      if (style) return;
      style = document.createElement('style');
      style.id = id;
      style.textContent = css;
      (document.head || document.documentElement).appendChild(style);
    } else if (style && style.parentNode) {
      style.parentNode.removeChild(style);
    }
  }

  function setClean(on) {
    toggleStyle(STYLE_ID, CLEAN_CSS, on);
  }

  function setImages(on) {
    toggleStyle(IMAGES_STYLE_ID, IMAGES_CSS, on);
  }

  function applySettings(settings) {
    var master = !!(settings && settings.master) &&
      (!SITE_KEY || !!settings[SITE_KEY]);
    setClean(master && !!settings[FEATURE_CLEAN]);
    setImages(master && !!settings[FEATURE_IMAGES]);
  }

  function init() {
    if (typeof chrome === 'undefined' || !chrome.storage ||
        !chrome.storage.sync || !chrome.storage.sync.get) {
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

  window.SSAP_BIMMERWORK = {
    setClean: setClean,
    setImages: setImages,
    isCleanEnabled: function () { return !!document.getElementById(STYLE_ID); },
    isImagesEnabled: function () { return !!document.getElementById(IMAGES_STYLE_ID); }
  };

  init();
})();
