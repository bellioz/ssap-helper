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

  var AD_SIZE = self.__RO_AD_SIZE;
  if (!AD_SIZE) console.error('[SSAP Helper] ad-sizes.js is missing');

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
    if (!el || hiddenSet.has(el)) return;

    var best = el;
    var node = el;

    // Climb while every ancestor looks like an ad-only wrapper.
    for (var i = 0; i < 5; i++) {
      var parent = node.parentElement;
      if (!parent || parent === document.body || parent === document.documentElement) break;
      // Already hidden as a whole by an earlier sweep: nothing left to do.
      if (hiddenSet.has(parent)) return;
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
      if (!hiddenSet.has(nodes[i])) collapse(nodes[i]);
    }
  }

  function sweepPlaceholders() {
    if (!AD_SIZE) return;
    var nodes = document.querySelectorAll('div,section,aside,iframe');
    var found = [];
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      if (el === document.body || el === document.documentElement) continue;
      if (hiddenSet.has(el)) continue;
      // Cheap DOM checks first: layout reads are the expensive part.
      if ((el.textContent || '').replace(/\s+/g, '') !== '') continue;
      if (el.querySelector('img,video,canvas,table,form,a,ul,ol')) continue;

      var rect = el.getBoundingClientRect();
      if (!rect.width || !rect.height) continue;
      if (!AD_SIZE.matches(rect.width, rect.height)) continue;

      found.push(el);
    }
    for (var j = 0; j < found.length; j++) hide(found[j]);
  }

  var scheduled = false;
  var lastPlaceholderSweep = 0;

  function schedule() {
    if (!started || scheduled) return;
    scheduled = true;
    var finished = false;
    var fallbackTimer = null;
    function run() {
      if (finished) return;
      finished = true;
      scheduled = false;
      if (fallbackTimer !== null) {
        clearTimeout(fallbackTimer);
        fallbackTimer = null;
      }
      if (!started) return;
      sweepAds(document);
      var now = Date.now();
      if (now - lastPlaceholderSweep >= 500) {
        lastPlaceholderSweep = now;
        sweepPlaceholders();
      }
    }
    // rAF keeps the sweep in the paint cycle; the timer fallback still runs
    // the sweep when frames are throttled (background tab, headless CI).
    fallbackTimer = setTimeout(run, 100);
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(run);
    else run();
  }

  function start() {
    if (started) return;
    started = true;
    sweepAds(document);
    sweepPlaceholders();
    // Allow the first mutation-driven sweep right away: start() may run
    // before the body is parsed, when the initial sweep had nothing to see.
    lastPlaceholderSweep = 0;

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
      if (++ticks % 3 === 0) {
        sweepPlaceholders();
        lastPlaceholderSweep = Date.now();
      }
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

  function isPending(root) {
    return root.getAttribute('data-roe-ready') === 'pending';
  }

  function sync() {
    var root = document.documentElement;
    if (!root || isPending(root)) return;
    if (root.getAttribute('data-roe-css') === 'off') stop();
    else start();
  }

  function boot() {
    var root = document.documentElement;
    if (!root) {
      document.addEventListener('DOMContentLoaded', boot, { once: true });
      return;
    }

    // gate.js marks the settings as pending before its async storage read and
    // then publishes data-roe-css + data-roe-ready=on together. Wait for them
    // instead of flashing hidden ads for users who disabled them.
    new MutationObserver(sync).observe(root, {
      attributes: true,
      attributeFilter: ['data-roe-css', 'data-roe-ready']
    });

    if (isPending(root)) return;
    if (root.hasAttribute('data-roe-css')) sync();
    else setTimeout(function () {
      var current = document.documentElement;
      if (!current || isPending(current) || current.hasAttribute('data-roe-css')) return;
      sync();
    }, 500);
  }

  boot();
})();
