/*
 * SSAP Helper — поиск по опциям на dec.vin.
 *
 * Runs in the isolated world (manifest, document_end): chrome.storage is
 * available directly, so the feature is switched on and off on a live page
 * without data-roe-* attributes.
 *
 * dec.vin renders the result page after fetch('/api/vehicle/<VIN>') and
 * replaces #contentBottom on every re-render, so a MutationObserver attaches
 * the panel whenever option rows appear and the query survives re-renders.
 * The filter logic mirrors the SSAP Tools VIN decoder (S522, 522, S 522 or
 * part of the description).
 */

(function () {
  'use strict';

  var SETTINGS = self.__ROE_SETTINGS;
  if (!SETTINGS) {
    console.error('[SSAP Helper] settings.js is missing');
    return;
  }

  var DEFAULTS = SETTINGS.defaults;
  var FEATURE = 'decvin_search';

  var VERSION = '6.2.0';
  var STYLE_ID = 'roe-dv-style';
  var HIDDEN_CLASS = 'roe-dv-hidden';

  var STYLES = [
    '.roe-dv-panel{margin:0 0 1rem;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Arial,sans-serif;}',
    '.roe-dv-box{display:flex;align-items:center;gap:.5rem;background:var(--panel,#161A1F);border:1px solid var(--line,#262B32);border-radius:.5rem;padding:.4rem .75rem;}',
    '.roe-dv-box:focus-within{border-color:var(--accent,#3FA9F5);}',
    '.roe-dv-input{flex:1;min-width:0;border:0;outline:0;background:transparent;color:var(--text,#EDEFF2);font:inherit;font-size:.875rem;}',
    '.roe-dv-input::placeholder{color:var(--muted,#7C8592);}',
    '.roe-dv-input::-webkit-search-cancel-button{display:none;}',
    '.roe-dv-clear{flex:none;border:0;background:transparent;color:var(--muted,#7C8592);font-size:1.1rem;line-height:1;cursor:pointer;padding:0 .15rem;}',
    '.roe-dv-clear:hover{color:var(--accent,#3FA9F5);}',
    '.roe-dv-count{display:block;margin-top:.35rem;font-size:.75rem;color:var(--muted,#7C8592);font-family:"IBM Plex Mono",ui-monospace,monospace;}',
    '.roe-dv-empty{margin:.5rem 0 0;font-size:.8125rem;color:var(--accent-b,#F2A93B);}',
    '.' + HIDDEN_CLASS + '{display:none!important;}',
    '@media print{.roe-dv-panel{display:none!important;}}'
  ].join('\n');

  var enabled = false;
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

  function collectRows() {
    var nodes = document.querySelectorAll('.eq-row');
    var list = [];
    for (var i = 0; i < nodes.length; i++) {
      var row = nodes[i];
      if (row.classList.contains('eq-head')) continue;
      var info = rowInfo(row);
      list.push({
        row: row,
        code: normalizeOptionText(info.code),
        name: normalizeOptionText(info.name)
      });
    }
    return list;
  }

  function hasOptionRows() {
    var rows = document.querySelectorAll('.eq-row');
    for (var i = 0; i < rows.length; i++) {
      if (!rows[i].classList.contains('eq-head')) return true;
    }
    return false;
  }

  function findHost() {
    if (!hasOptionRows()) return null;
    var bottom = document.getElementById('contentBottom');
    if (bottom && bottom.querySelector('.eq-row')) return bottom;
    var rows = document.querySelectorAll('.eq-row');
    var first = null;
    for (var i = 0; i < rows.length; i++) {
      if (!rows[i].classList.contains('eq-head')) {
        first = rows[i];
        break;
      }
    }
    if (!first) return null;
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

    var box = document.createElement('div');
    box.className = 'roe-dv-box';

    input = document.createElement('input');
    input.type = 'search';
    input.className = 'roe-dv-input';
    input.placeholder = 'Поиск опции';
    input.setAttribute('aria-label', 'Поиск опции');
    input.autocomplete = 'off';
    input.spellcheck = false;
    input.value = query;

    clearButton = document.createElement('button');
    clearButton.type = 'button';
    clearButton.className = 'roe-dv-clear';
    clearButton.setAttribute('aria-label', 'Очистить поиск');
    clearButton.title = 'Очистить поиск';
    clearButton.textContent = '×';

    box.appendChild(input);
    box.appendChild(clearButton);

    countNode = document.createElement('span');
    countNode.className = 'roe-dv-count';
    countNode.setAttribute('aria-live', 'polite');

    emptyNode = document.createElement('p');
    emptyNode.className = 'roe-dv-empty';
    emptyNode.textContent = 'Ничего не найдено по фильтру';
    emptyNode.hidden = true;

    wrap.appendChild(box);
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
    var hidden = document.querySelectorAll('.' + HIDDEN_CLASS);
    for (var i = 0; i < hidden.length; i++) hidden[i].classList.remove(HIDDEN_CLASS);
    var style = document.getElementById(STYLE_ID);
    if (style && style.parentNode) style.parentNode.removeChild(style);
  }

  /* ───────────────────────── settings ───────────────────────── */

  function applySettings(settings) {
    var on = !!(settings && settings.master && settings[FEATURE]);
    if (on) enable();
    else disable();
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
    isEnabled: function () { return enabled; },
    query: function () { return query; }
  };

  init();
})();
