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
 * bimmerwork_english оставляет у опций только английское название: немецкая
 * строка (после второго <br>) оборачивается в span.roe-bw-de и скрывается
 * стилем, а первый <br> заменяется пробелом, чтобы код и английское название
 * шли в одной строке (таблица компактнее). Стили вставляются/убираются по настройкам (как «Блокировка рекламы»
 * на dec.vin), поэтому переключатели работают на открытой вкладке сразу.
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
  var FEATURE_ENGLISH = 'bimmerwork_english';
  var SITE_KEY = '';
  for (var i = 0; i < (SETTINGS.tabs || []).length; i++) {
    if (SETTINGS.tabs[i].id === 'bimmerwork') {
      SITE_KEY = SETTINGS.tabs[i].masterKey || '';
      break;
    }
  }

  var STYLE_ID = 'roe-bw-clean';
  var IMAGES_STYLE_ID = 'roe-bw-images';
  var ENGLISH_STYLE_ID = 'roe-bw-english';
  var LAYOUT_STYLE_ID = 'roe-bw-layout';
  var CLEAN_CSS = '#epic_report,tr:has(#epic_report),' +
    'tr:has(a[href*="paypal.com/donate"]),' +
    'tr:has(a[href*="epicvin.com"]),' +
    'a[href*="oemnavigations.com"],tr:has(a[href*="oemnavigations.com"]),' +
    'a[href*="carvertical"],tr:has(a[href*="carvertical"]){display:none!important;}';
  var IMAGES_CSS = 'img[src*="/image/options/"],' +
    'td:has(> img[src*="/image/options/"]){display:none!important;}';
  var ENGLISH_CSS = '.roe-bw-de{display:none!important;}';
  var LAYOUT_CSS = '.roe-bw-option > b{margin-right:0.75em;}';
  var OPTION_CODE = /^[0-9A-Z]{2,6}$/;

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

  function markCell(cell) {
    var firstEl = null;
    for (var i = 0; i < cell.childNodes.length; i++) {
      if (cell.childNodes[i].nodeType === 1) { firstEl = cell.childNodes[i]; break; }
    }
    if (!firstEl || firstEl.tagName !== 'B') return false;
    if (!OPTION_CODE.test((firstEl.textContent || '').trim().toUpperCase())) return false;
    if (cell.querySelector('.roe-bw-de')) return false;

    var brs = [];
    for (var j = 0; j < cell.childNodes.length; j++) {
      var child = cell.childNodes[j];
      if (child.nodeType === 1 && child.tagName === 'BR') brs.push(child);
    }
    if (brs.length < 2) return false;
    cell.classList.add('roe-bw-option');

    // Код и английское название — в одной строке: первый <br> → пробел.
    var firstBr = brs[0];
    var afterBr = firstBr.nextSibling;
    if (afterBr && afterBr.nodeType === 3) {
      afterBr.nodeValue = ' ' + afterBr.nodeValue.replace(/^\s+/, '');
    } else {
      cell.insertBefore(document.createTextNode(' '), afterBr);
    }
    cell.removeChild(firstBr);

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

  function markOptions() {
    if (!document.body) return;
    var marked = false;
    var cells = document.querySelectorAll('table td');
    for (var i = 0; i < cells.length; i++) {
      if (markCell(cells[i])) marked = true;
    }
    if (marked || document.querySelector('.roe-bw-option')) {
      toggleStyle(LAYOUT_STYLE_ID, LAYOUT_CSS, true);
    }
  }

  function setEnglish(on) {
    if (on) markOptions();
    toggleStyle(ENGLISH_STYLE_ID, ENGLISH_CSS, on);
  }

  function applySettings(settings) {
    var master = !!(settings && settings.master) &&
      (!SITE_KEY || !!settings[SITE_KEY]);
    setClean(master && !!settings[FEATURE_CLEAN]);
    setImages(master && !!settings[FEATURE_IMAGES]);
    setEnglish(master && !!settings[FEATURE_ENGLISH]);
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
    setEnglish: setEnglish,
    isCleanEnabled: function () { return !!document.getElementById(STYLE_ID); },
    isImagesEnabled: function () { return !!document.getElementById(IMAGES_STYLE_ID); },
    isEnglishEnabled: function () { return !!document.getElementById(ENGLISH_STYLE_ID); }
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', markOptions, { once: true });
  } else {
    markOptions();
  }

  init();
})();
