/*
 * SSAP Helper — bimmer.work: скрытие блока дополнительных отчётов.
 *
 * На странице декодера (вкладка Vehicle: /vin/<hash>/) bimmer.work вставляет
 * в таблицу блок #epic_report «Great news: There may be additional records for
 * your vehicle!» — рекламу платного отчёта, строку с призывом
 * «Donate to bimmer.work, to keep this service online!» и строку Mileage
 * «Show mileage of this vehicle» (ссылка на EpicVIN); во вкладке Options
 * убирает баннер OEM NAVIGATIONS (oemnavigations.com), строку-ссылку
 * «Get a detailed car report instantly!» (carvertical.deal) и картинки
 * опций (/image/options/…). Стиль
 * вставляется/убирается по настройкам (как «Блокировка рекламы» на dec.vin),
 * поэтому переключатель работает на открытой вкладке сразу. tr:has(...)
 * убирает и пустые строки таблицы вокруг этих элементов.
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
  var SITE_KEY = '';
  for (var i = 0; i < (SETTINGS.tabs || []).length; i++) {
    if (SETTINGS.tabs[i].id === 'bimmerwork') {
      SITE_KEY = SETTINGS.tabs[i].masterKey || '';
      break;
    }
  }

  var STYLE_ID = 'roe-bw-clean';
  var CLEAN_CSS = '#epic_report,tr:has(#epic_report),' +
    'tr:has(a[href*="paypal.com/donate"]),' +
    'tr:has(a[href*="epicvin.com"]),' +
    'a[href*="oemnavigations.com"],tr:has(a[href*="oemnavigations.com"]),' +
    'a[href*="carvertical"],tr:has(a[href*="carvertical"]),' +
    'img[src*="/image/options/"],td:has(> img[src*="/image/options/"]){display:none!important;}';

  function setClean(on) {
    var style = document.getElementById(STYLE_ID);
    if (on) {
      if (style) return;
      style = document.createElement('style');
      style.id = STYLE_ID;
      style.textContent = CLEAN_CSS;
      (document.head || document.documentElement).appendChild(style);
    } else if (style && style.parentNode) {
      style.parentNode.removeChild(style);
    }
  }

  function applySettings(settings) {
    var master = !!(settings && settings.master) &&
      (!SITE_KEY || !!settings[SITE_KEY]);
    setClean(master && !!settings[FEATURE_CLEAN]);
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
    isCleanEnabled: function () { return !!document.getElementById(STYLE_ID); }
  };

  init();
})();
