/*
 * Ad cleanup for realoem.com.
 *
 * Why this runs in the MAIN world (see manifest): AdThrive cloaks its ad
 * slots — the real DOM keeps randomized classes/ids (harzsgqwhv...), while
 * page scripts get friendly names via patched DOM getters. CSS only sees the
 * randomized names, so class/id rules cannot hide those slots. In the page's
 * own world we can still find them and force them closed with an inline
 * `display: none !important`, which the cascade cannot override.
 *
 * A geometry pass is the safety net: empty light-grey boxes of standard ad
 * sizes (300x250, 728x90, ...) are hidden even if names change again.
 *
 * The feature is switched by gate.js through the data-roe-css attribute on
 * the root element; switching it off restores every element we hid.
 */

(function () {
  'use strict';

  var AD_SELECTOR = [
    'ins.adsbygoogle',
    'iframe[id^="google_ads_iframe_"]',
    'iframe[src*="doubleclick.net"]',
    'iframe[src*="googlesyndication.com"]',
    'iframe[src*="adthrive"]',
    'iframe[src*="rapt-i-"]',
    '[id^="AdThrive_"]',
    '[class*="adthrive-ad"]',
    '[id*="mrec"]',
    '[class*="mrec"]',
    '[id*="gpt-ad"]',
    '[class*="gpt-ad"]',
    '[id*="google_ads"]',
    '[class*="google-ad"]',
    '[class*="ad-slot"]',
    '[id*="ad-slot"]',
    '[class*="adslot"]',
    '[id*="adslot"]',
    '[class*="advert"]',
    '[id*="advert"]',
    '[class*="gad-tall-"]',
    'div.gad-right',
    'div.gad-left'
  ].join(',');

  // Elements that mean "the wrapper also holds real page content".
  var CONTENT_SELECTOR = 'img,video,canvas,audio,table,form,a,p,ul,ol,h1,h2,h3,h4,h5,h6';

  // Ad slots often carry a visible "Advertisement" label inside the wrapper.
  var LABEL_RE = /^(advertisement|advert|ad|ads|sponsored|реклама|реклама\.?)$/i;

  // Standard IAB / ad-network slot sizes.
  var AD_SIZES = [
    [300, 250], [300, 600], [336, 280], [728, 90],
    [970, 90], [970, 250], [320, 100], [320, 50], [160, 600]
  ];

  var started = false;
  var observer = null;
  var timer = null;
  var hidden = [];
  var hiddenSet = new WeakSet();

  function hasVisibleContent(el) {
    var text = (el.textContent || '').replace(/\s+/g, ' ').trim();
    if (text && !LABEL_RE.test(text)) return true;

    var nodes = el.querySelectorAll(CONTENT_SELECTOR);
    for (var i = 0; i < nodes.length; i++) {
      var node = nodes[i];
      if (node.closest(AD_SELECTOR)) continue;
      var rect = node.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) return true;
    }
    return false;
  }

  function hide(el) {
    if (!el || hiddenSet.has(el)) return;
    if (el === document.body || el === document.documentElement) return;
    hiddenSet.add(el);
    hidden.push({
      el: el,
      value: el.style.getPropertyValue('display'),
      priority: el.style.getPropertyPriority('display')
    });
    el.style.setProperty('display', 'none', 'important');
  }

  function restoreAll() {
    for (var i = 0; i < hidden.length; i++) {
      var item = hidden[i];
      if (!item.el || !item.el.isConnected) continue;
      if (item.value) item.el.style.setProperty('display', item.value, item.priority);
      else item.el.style.removeProperty('display');
    }
    hidden = [];
    hiddenSet = new WeakSet();
  }

  function collapse(el) {
    var best = el;
    var node = el;

    // Climb while every ancestor looks like an ad-only wrapper.
    for (var i = 0; i < 5; i++) {
      var parent = node.parentElement;
      if (!parent || parent === document.body || parent === document.documentElement) break;
      if (!hasVisibleContent(parent)) {
        best = parent;
        node = parent;
      } else {
        break;
      }
    }

    hide(best);
  }

  function sweepAds(root) {
    var scope = root && root.querySelectorAll ? root : document;
    var nodes = scope.querySelectorAll(AD_SELECTOR);
    for (var i = 0; i < nodes.length; i++) {
      collapse(nodes[i]);
    }
  }

  function matchesAdSize(width, height) {
    for (var i = 0; i < AD_SIZES.length; i++) {
      if (Math.abs(width - AD_SIZES[i][0]) <= 8 &&
          Math.abs(height - AD_SIZES[i][1]) <= 8) return true;
    }
    return false;
  }

  function sweepPlaceholders() {
    var nodes = document.querySelectorAll('div,section,aside,iframe');
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      if (el === document.body || el === document.documentElement) continue;

      var rect = el.getBoundingClientRect();
      if (!rect.width || !rect.height) continue;
      if (!matchesAdSize(rect.width, rect.height)) continue;
      if ((el.textContent || '').replace(/\s+/g, '') !== '') continue;
      if (el.querySelector('img,video,canvas,table,form,a,ul,ol')) continue;

      hide(el);
    }
  }

  var scheduled = false;
  function schedule() {
    if (!started || scheduled) return;
    scheduled = true;
    requestAnimationFrame(function () {
      scheduled = false;
      if (!started) return;
      sweepAds(document);
      sweepPlaceholders();
    });
  }

  function start() {
    if (started) return;
    started = true;
    sweepAds(document);
    sweepPlaceholders();

    observer = new MutationObserver(schedule);
    observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['class', 'id', 'style']
    });

    // AdThrive places and refreshes units with delays.
    var ticks = 0;
    timer = setInterval(function () {
      sweepAds(document);
      if (++ticks % 3 === 0) sweepPlaceholders();
      if (ticks >= 40) {
        clearInterval(timer);
        timer = null;
      }
    }, 1000);
  }

  function stop() {
    if (!started) return;
    started = false;
    if (observer) { observer.disconnect(); observer = null; }
    if (timer) { clearInterval(timer); timer = null; }
    restoreAll();
  }

  function sync() {
    var root = document.documentElement;
    if (!root) return;
    if (root.getAttribute('data-roe-css') === 'off') stop();
    else start();
  }

  function boot() {
    var root = document.documentElement;
    if (!root) {
      document.addEventListener('DOMContentLoaded', boot, { once: true });
      return;
    }

    // gate.js sets the attribute right after a storage read; wait for it
    // briefly instead of flashing hidden ads for users who disabled them.
    new MutationObserver(sync).observe(root, {
      attributes: true,
      attributeFilter: ['data-roe-css']
    });

    if (root.hasAttribute('data-roe-css')) sync();
    else setTimeout(function () {
      if (!root.hasAttribute('data-roe-css')) sync();
    }, 500);
  }

  boot();
})();
