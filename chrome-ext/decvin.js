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
 * re-renders. The filter logic mirrors the SSAP Tools VIN decoder (S522,
 * 522, S 522 or part of the description).
 *
 * Cleanup: #mileagePromo (BMW / MINI service history) and #epicvinPromo
 * (EpicVIN report) are hidden with a dedicated style element.
 */

(function () {
  'use strict';

  // On dec.vin/result.html the static manifest script and the optional proxy
  // script both match; only the first one may initialise.
  if (window.SSAP_DECVIN) return;

  var SETTINGS = self.__ROE_SETTINGS;
  if (!SETTINGS) {
    console.error('[SSAP Helper] settings.js is missing');
    return;
  }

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

  if (!pageSupported()) return;

  var DEFAULTS = SETTINGS.defaults;
  var FEATURE_SEARCH = 'decvin_search';
  var FEATURE_CLEAN = 'decvin_clean';
  var SITE_KEY = '';
  for (var tabIndex = 0; tabIndex < (SETTINGS.tabs || []).length; tabIndex++) {
    if (SETTINGS.tabs[tabIndex].id === 'decvin') {
      SITE_KEY = SETTINGS.tabs[tabIndex].masterKey || '';
      break;
    }
  }

  var VERSION = '6.2.0';
  var STYLE_ID = 'roe-dv-style';
  var CLEAN_STYLE_ID = 'roe-dv-clean';
  var CLEAN_CSS = '#mileagePromo,#epicvinPromo{display:none!important;}';
  var HIDDEN_CLASS = 'roe-dv-hidden';
  var BEST_CLASS = 'roe-dv-best';

  // Стили повторяют родные блоки dec.vin: .cat-filter (панель и подпись),
  // .pay-input/.vin-field input (поле, фокус) и тёмную палитру из :root.
  var STYLES = [
    '.roe-dv-panel{margin:0 0 1rem;padding:.75rem 1rem;border:.0625rem solid var(--line,#262B32);background:var(--panel,#161A1F);font-family:"IBM Plex Sans",-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Arial,sans-serif;}',
    '.roe-dv-row{display:flex;align-items:center;flex-wrap:wrap;gap:.625rem 1rem;}',
    '.roe-dv-label{flex:0 0 auto;font-family:"IBM Plex Mono",ui-monospace,monospace;font-size:.6875rem;line-height:1.2;color:var(--muted-2,#565D68);letter-spacing:.03em;text-transform:uppercase;cursor:pointer;}',
    '.roe-dv-field{display:flex;align-items:center;flex:1 1 14rem;min-width:0;height:2.75rem;background:var(--panel-2,#12151A);border:.0625rem solid var(--line,#262B32);transition:border-color .15s,background .15s;}',
    '.roe-dv-field:focus-within{border-color:var(--accent,#3FA9F5);background:#12161B;}',
    '.roe-dv-input{flex:1;min-width:0;height:100%;padding:0 .875rem;border:0;outline:0;background:transparent;color:var(--text,#EDEFF2);font-family:"IBM Plex Mono",ui-monospace,monospace;font-size:.9375rem;letter-spacing:.04em;}',
    '.roe-dv-input::placeholder{color:var(--muted,#7C8592);letter-spacing:0;}',
    '.roe-dv-input::-webkit-search-cancel-button,.roe-dv-input::-webkit-search-decoration{-webkit-appearance:none;appearance:none;}',
    '.roe-dv-clear{flex:none;align-self:stretch;min-width:2.25rem;padding:0 .625rem;border:0;border-left:.0625rem solid var(--line,#262B32);background:transparent;color:var(--muted,#7C8592);font-family:"IBM Plex Mono",ui-monospace,monospace;font-size:1.05rem;line-height:1;cursor:pointer;}',
    '.roe-dv-clear:hover{color:var(--accent,#3FA9F5);}',
    '.roe-dv-clear[hidden]{display:none;}',
    '.roe-dv-count{display:block;margin-top:.5rem;font-family:"IBM Plex Mono",ui-monospace,monospace;font-size:.6875rem;letter-spacing:.03em;color:var(--muted,#7C8592);}',
    '.roe-dv-empty{margin:.5rem 0 0;font-size:.8125rem;color:var(--accent-b,#F2A93B);}',
    '.roe-dv-empty[hidden]{display:none;}',
    '.' + HIDDEN_CLASS + '{display:none!important;}',
    '.eq-row.' + BEST_CLASS + '{background:rgba(63,169,245,.14);box-shadow:inset 3px 0 var(--accent,#3FA9F5);}',
    '@media print{.roe-dv-panel{display:none!important;}}'
  ].join('\n');

  var enabled = false;
  var cleanEnabled = false;
  var observer = null;
  var panel = null;
  var input = null;
  var clearButton = null;
  var countNode = null;
  var emptyNode = null;
  var query = '';

  /* ───────────────────────── matching (same as SSAP Tools) ───────────────────────── */

  function normalizeOptionText(value) {
    return String(value || '')
      .toLocaleUpperCase()
      .replace(/[^\p{L}\p{N}]+/gu, ' ')
      .trim();
  }

  function optionDigits(value) {
    return (String(value || '').match(/\d+/g) || []).join('');
  }

  function optionCodeWithoutPrefix(value) {
    return String(value || '').replace(/^[SP](?=\d)/, '');
  }

  function optionMatchRank(queryNorm, code, name, queryDigits) {
    if (!queryNorm) return 0;
    var queryWithoutPrefix = optionCodeWithoutPrefix(queryNorm);
    var codeWithoutPrefix = optionCodeWithoutPrefix(code);
    if (code === queryWithoutPrefix) return 6;
    if (code === queryNorm) return 5;
    if (codeWithoutPrefix === queryWithoutPrefix) return 4;
    var codeDigits = optionDigits(code);
    if (queryDigits && codeDigits === queryDigits) {
      if (
        queryWithoutPrefix.startsWith(codeWithoutPrefix) ||
        codeWithoutPrefix.startsWith(queryWithoutPrefix)
      ) {
        return 3;
      }
      return 2;
    }
    if (code.includes(queryNorm) || name.includes(queryNorm)) return 1;
    return 0;
  }

  function hasConsecutiveMatch(queryNorm, code, name) {
    var queryWithoutPrefix = optionCodeWithoutPrefix(queryNorm);
    if (queryWithoutPrefix.length < 2) return false;
    var queryVariants = [queryNorm, queryWithoutPrefix];
    var valueVariants = [code, name, optionCodeWithoutPrefix(code)];
    for (var i = 0; i < valueVariants.length; i++) {
      var value = valueVariants[i];
      for (var j = 0; j < queryVariants.length; j++) {
        var variant = queryVariants[j];
        if (value.includes(variant) || (value.length >= 2 && variant.startsWith(value))) {
          return true;
        }
      }
    }
    return false;
  }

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

  function ensureStyles() {
    if (document.getElementById(STYLE_ID)) return;
    var style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = STYLES;
    (document.head || document.documentElement).appendChild(style);
  }

  /* ───────────────────────── filtering ───────────────────────── */

  function applyFilter() {
    if (!panel) return;
    var queryNorm = normalizeOptionText(query.trim());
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
      if (show) visible++;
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

    if (countNode) {
      var text = 'Показано: ' + visible + ' из ' + total;
      if (countNode.textContent !== text) countNode.textContent = text;
    }
    if (emptyNode) emptyNode.hidden = visible !== 0;
    if (clearButton) clearButton.hidden = !input || input.value.length === 0;
  }

  function clearSearch() {
    query = '';
    if (input) input.value = '';
    applyFilter();
  }

  /* ───────────────────────── panel lifecycle ───────────────────────── */

  function createPanel() {
    var wrap = document.createElement('div');
    wrap.className = 'roe-dv-panel';
    wrap.setAttribute('data-roe-decvin', '');

    var row = document.createElement('div');
    row.className = 'roe-dv-row';

    var label = document.createElement('label');
    label.className = 'roe-dv-label';
    label.htmlFor = 'roe-dv-input';
    label.textContent = 'Поиск по опциям';

    var field = document.createElement('div');
    field.className = 'roe-dv-field';

    input = document.createElement('input');
    input.id = 'roe-dv-input';
    input.type = 'search';
    input.className = 'roe-dv-input';
    input.placeholder = 'Код или название опции';
    input.setAttribute('aria-label', 'Поиск по опциям');
    input.autocomplete = 'off';
    input.spellcheck = false;
    input.value = query;

    clearButton = document.createElement('button');
    clearButton.type = 'button';
    clearButton.className = 'roe-dv-clear';
    clearButton.setAttribute('aria-label', 'Очистить поиск');
    clearButton.title = 'Очистить поиск';
    clearButton.textContent = '×';

    field.appendChild(input);
    field.appendChild(clearButton);
    row.appendChild(label);
    row.appendChild(field);

    countNode = document.createElement('span');
    countNode.className = 'roe-dv-count';
    countNode.setAttribute('aria-live', 'polite');

    emptyNode = document.createElement('p');
    emptyNode.className = 'roe-dv-empty';
    emptyNode.textContent = 'Ничего не найдено по фильтру';
    emptyNode.hidden = true;

    wrap.appendChild(row);
    wrap.appendChild(countNode);
    wrap.appendChild(emptyNode);

    input.addEventListener('input', function () {
      query = input.value;
      applyFilter();
    });
    input.addEventListener('keydown', function (event) {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        clearSearch();
      }
    });
    clearButton.addEventListener('click', function () {
      clearSearch();
      if (input) input.focus();
    });
    return wrap;
  }

  function attach() {
    if (!enabled) return;
    var host = findHost();
    if (!host) return;
    if (panel && panel.parentNode === host) {
      applyFilter();
      return;
    }
    if (panel && panel.parentNode) panel.parentNode.removeChild(panel);
    panel = createPanel();
    ensureStyles();
    host.insertBefore(panel, host.firstChild);
    applyFilter();
  }

  function isOwnNode(node) {
    if (!node) return false;
    if (node === panel) return true;
    return !!(panel && panel.contains(node));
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
    if (panel && panel.parentNode) panel.parentNode.removeChild(panel);
    panel = null;
    input = null;
    clearButton = null;
    countNode = null;
    emptyNode = null;
    query = '';
    rowInfoCache = new WeakMap();
    var hidden = document.querySelectorAll('.' + HIDDEN_CLASS);
    for (var i = 0; i < hidden.length; i++) hidden[i].classList.remove(HIDDEN_CLASS);
    var best = document.querySelectorAll('.' + BEST_CLASS);
    for (var j = 0; j < best.length; j++) best[j].classList.remove(BEST_CLASS);
    var style = document.getElementById(STYLE_ID);
    if (style && style.parentNode) style.parentNode.removeChild(style);
  }

  /* ───────────────────────── promo cleanup ───────────────────────── */

  function setClean(on) {
    cleanEnabled = !!on;
    var style = document.getElementById(CLEAN_STYLE_ID);
    if (cleanEnabled) {
      if (!style) {
        style = document.createElement('style');
        style.id = CLEAN_STYLE_ID;
        style.textContent = CLEAN_CSS;
        (document.head || document.documentElement).appendChild(style);
      }
    } else if (style && style.parentNode) {
      style.parentNode.removeChild(style);
    }
  }

  /* ───────────────────────── settings ───────────────────────── */

  function applySettings(settings) {
    var master = !!(settings && settings.master) &&
      (!SITE_KEY || !!settings[SITE_KEY]);
    if (master && settings[FEATURE_SEARCH]) enable();
    else disable();
    setClean(master && !!settings[FEATURE_CLEAN]);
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

  window.SSAP_DECVIN = {
    version: VERSION,
    enable: enable,
    disable: disable,
    attach: attach,
    setClean: setClean,
    isEnabled: function () { return enabled; },
    isCleanEnabled: function () { return cleanEnabled; },
    isProxyPage: isProxyPage,
    query: function () { return query; }
  };

  init();
})();
