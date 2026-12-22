/*
 * Shared option-search logic and panel for dec.vin and bimmer.work.
 *
 * Matching accepts query `S522`, `522`, `S 522` or part of the option name;
 * code matches rank above description matches and hasConsecutiveMatch marks
 * the best results for highlighting.
 *
 * createPanel() builds the same DOM block both sites inject above the option
 * list (classes roe-dv-*), leaving state and filtering to the caller.
 */

(function (global) {
  'use strict';

  var STYLE = global.__ROE_STYLE || null;

  /* ───────────────────────── option matching ───────────────────────── */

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

  /* ───────────────────────── match highlighting ───────────────────────── */

  var MATCH_CLASS = 'roe-dv-match';
  var HIDDEN_CLASS = 'roe-dv-hidden';
  var BEST_CLASS = 'roe-dv-best';

  function isEditableTarget(target) {
    if (!target) return false;
    var tag = target.tagName ? target.tagName.toUpperCase() : '';
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' ||
      target.isContentEditable === true;
  }

  function isSearchShortcut(event) {
    if (!event || event.defaultPrevented || event.isComposing || event.altKey) return false;
    var key = String(event.key || '');
    var ctrlK = (event.ctrlKey || event.metaKey) && key.toLowerCase() === 'k';
    var slash = key === '/' && !event.ctrlKey && !event.metaKey;
    if (!ctrlK && !slash) return false;
    if (slash && isEditableTarget(event.target)) return false;
    return true;
  }

  function queryVariants(query) {
    var compact = normalizeOptionText(query).replace(/\s+/g, '');
    if (!compact) return [];
    var list = [];
    function add(value) {
      if (value && list.indexOf(value) === -1) list.push(value);
    }
    add(compact);
    add(optionCodeWithoutPrefix(compact));
    return list;
  }

  // Compact uppercase letters/digits while mapping every compact character
  // back to its original range, so matches stay aligned with the source text.
  function compactWithMap(text) {
    var source = String(text || '');
    var chars = [];
    var map = [];
    var index = 0;
    while (index < source.length) {
      var codePoint = source.codePointAt(index);
      var ch = String.fromCodePoint(codePoint);
      var kept = ch.toLocaleUpperCase().replace(/[^\p{L}\p{N}]+/gu, '');
      for (var i = 0; i < kept.length; i++) {
        chars.push(kept.charAt(i));
        map.push([index, index + ch.length]);
      }
      index += ch.length;
    }
    return { text: chars.join(''), map: map };
  }

  function mergeRanges(ranges) {
    if (ranges.length < 2) return ranges;
    ranges.sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; });
    var merged = [ranges[0]];
    for (var i = 1; i < ranges.length; i++) {
      var last = merged[merged.length - 1];
      if (ranges[i][0] <= last[1]) {
        if (ranges[i][1] > last[1]) last[1] = ranges[i][1];
      } else {
        merged.push(ranges[i]);
      }
    }
    return merged;
  }

  function matchRanges(text, query) {
    var variants = queryVariants(query);
    if (!variants.length) return [];
    var compact = compactWithMap(text);
    if (!compact.text) return [];
    var ranges = [];
    for (var v = 0; v < variants.length; v++) {
      var variant = variants[v];
      var from = 0;
      while (from <= compact.text.length - variant.length) {
        var found = compact.text.indexOf(variant, from);
        if (found < 0) break;
        ranges.push([
          compact.map[found][0],
          compact.map[found + variant.length - 1][1]
        ]);
        from = found + variant.length;
      }
    }
    if (!ranges.length && compact.text.length >= 2) {
      for (var p = 0; p < variants.length; p++) {
        if (variants[p].length > compact.text.length &&
            variants[p].indexOf(compact.text) === 0) {
          ranges.push([0, String(text).length]);
          break;
        }
      }
    }
    return mergeRanges(ranges);
  }

  function isSkippedNode(node) {
    var parent = node.parentNode;
    if (!parent) return true;
    var tag = parent.tagName ? parent.tagName.toUpperCase() : '';
    if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'TEXTAREA' || tag === 'NOSCRIPT') return true;
    return !!(parent.closest && parent.closest('mark.' + MATCH_CLASS));
  }

  function wrapTextNode(node, ranges) {
    var text = node.nodeValue || '';
    var parent = node.parentNode;
    if (!parent || !ranges.length) return 0;
    var fragment = document.createDocumentFragment();
    var offset = 0;
    for (var i = 0; i < ranges.length; i++) {
      var start = ranges[i][0];
      var end = ranges[i][1];
      if (start > offset) fragment.appendChild(document.createTextNode(text.slice(offset, start)));
      var mark = document.createElement('mark');
      mark.className = MATCH_CLASS;
      mark.textContent = text.slice(start, end);
      fragment.appendChild(mark);
      offset = end;
    }
    if (offset < text.length) fragment.appendChild(document.createTextNode(text.slice(offset)));
    parent.replaceChild(fragment, node);
    return ranges.length;
  }

  function highlightMatches(root, query) {
    if (!root || !query || !root.querySelectorAll) return 0;
    var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null);
    var nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    var count = 0;
    for (var i = 0; i < nodes.length; i++) {
      var node = nodes[i];
      if (isSkippedNode(node)) continue;
      var ranges = matchRanges(node.nodeValue, query);
      if (ranges.length) count += wrapTextNode(node, ranges);
    }
    return count;
  }

  function clearHighlights(root) {
    if (!root || !root.querySelectorAll) return;
    var marks = root.querySelectorAll('mark.' + MATCH_CLASS);
    for (var i = 0; i < marks.length; i++) {
      var mark = marks[i];
      var parent = mark.parentNode;
      if (!parent) continue;
      parent.replaceChild(document.createTextNode(mark.textContent || ''), mark);
      if (parent.normalize) parent.normalize();
    }
  }

  // Restore rows hidden/highlighted by an active option filter.
  function clearFilterArtifacts(root) {
    var scope = root || document;
    clearHighlights(scope);
    if (!scope.querySelectorAll) return;
    var hidden = scope.querySelectorAll('.' + HIDDEN_CLASS);
    for (var i = 0; i < hidden.length; i++) hidden[i].classList.remove(HIDDEN_CLASS);
    var best = scope.querySelectorAll('.' + BEST_CLASS);
    for (var j = 0; j < best.length; j++) best[j].classList.remove(BEST_CLASS);
  }

  /* ───────────────────────── shared panel CSS ───────────────────────── */

  // Стили повторяют родные блоки dec.vin: .cat-filter (панель и подпись),
  // .pay-input/.vin-field input (поле, фокус) и тёмную палитру из :root.
  var PANEL_CSS = [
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
    'mark.roe-dv-match{background:rgba(63,169,245,.28);color:inherit;border-radius:2px;padding:0 .08em;}',
    '.roe-dv-hidden{display:none!important;}',
    '@media print{.roe-dv-panel{display:none!important;}}'
  ].join('\n');

  /* ───────────────────────── shared panel DOM ───────────────────────── */

  function createPanel(opts) {
    opts = opts || {};
    var wrap = document.createElement('div');
    wrap.className = 'roe-dv-panel';
    wrap.setAttribute('data-roe-search', '');

    var row = document.createElement('div');
    row.className = 'roe-dv-row';

    var label = document.createElement('label');
    label.className = 'roe-dv-label';
    label.htmlFor = 'roe-dv-input';
    label.textContent = 'Поиск по опциям';

    var field = document.createElement('div');
    field.className = 'roe-dv-field';

    var input = document.createElement('input');
    input.id = 'roe-dv-input';
    input.type = 'search';
    input.className = 'roe-dv-input';
    input.placeholder = 'Код или название опции';
    input.setAttribute('aria-label', 'Поиск по опциям');
    input.setAttribute('aria-keyshortcuts', '/ Control+K');
    input.autocomplete = 'off';
    input.spellcheck = false;
    input.value = opts.initialQuery || '';

    var clearButton = document.createElement('button');
    clearButton.type = 'button';
    clearButton.className = 'roe-dv-clear';
    clearButton.setAttribute('aria-label', 'Очистить поиск');
    clearButton.title = 'Очистить поиск';
    clearButton.textContent = '×';
    clearButton.hidden = input.value.length === 0;

    field.appendChild(input);
    field.appendChild(clearButton);
    row.appendChild(label);
    row.appendChild(field);

    var countNode = document.createElement('span');
    countNode.className = 'roe-dv-count';
    countNode.setAttribute('aria-live', 'polite');

    var emptyNode = document.createElement('p');
    emptyNode.className = 'roe-dv-empty';
    emptyNode.textContent = 'Ничего не найдено по фильтру';
    emptyNode.hidden = true;

    wrap.appendChild(row);
    wrap.appendChild(countNode);
    wrap.appendChild(emptyNode);

    input.addEventListener('input', function () {
      if (opts.onInput) opts.onInput(input.value);
    });
    input.addEventListener('keydown', function (event) {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        if (opts.onEscape) opts.onEscape();
      }
    });
    clearButton.addEventListener('click', function () {
      if (opts.onClear) opts.onClear();
      input.focus();
    });

    return {
      el: wrap,
      input: input,
      clearButton: clearButton,
      countNode: countNode,
      emptyNode: emptyNode
    };
  }

  /* ───────────────────────── search controller ───────────────────────── */

  // Owns the panel/query/style lifecycle shared by dec.vin and bimmer.work.
  // Site code only filters its own rows and calls update(visible, total).
  function createSearch(opts) {
    opts = opts || {};
    var query = '';
    var panel = null;
    var input = null;
    var clearButton = null;
    var countNode = null;
    var emptyNode = null;
    var autoFocusPending = opts.autoFocus !== false;
    var shortcutHandler = null;

    function removeShortcut() {
      if (!shortcutHandler) return;
      document.removeEventListener('keydown', shortcutHandler, true);
      shortcutHandler = null;
    }

    function bindShortcut() {
      removeShortcut();
      shortcutHandler = function (event) {
        if (!isSearchShortcut(event)) return;
        if (!panel || !input || !panel.isConnected) return;
        event.preventDefault();
        input.focus();
      };
      document.addEventListener('keydown', shortcutHandler, true);
    }

    function focusInitial() {
      if (!autoFocusPending) return false;
      if (!panel || !input || !panel.isConnected) return false;
      autoFocusPending = false;
      var active = document.activeElement;
      if (active && active !== document.body && active !== document.documentElement) return false;
      try {
        input.focus({ preventScroll: true });
      } catch (e) {
        input.focus();
      }
      return document.activeElement === input;
    }

    function ensureStyle() {
      if (!opts.styleId || !STYLE) return;
      STYLE.ensure(opts.styleId, opts.styleCss);
    }

    function removeStyle() {
      if (!opts.styleId || !STYLE) return;
      STYLE.remove(opts.styleId);
    }

    function notify() {
      if (opts.onFilter) opts.onFilter(query);
    }

    function clear() {
      query = '';
      if (input) input.value = '';
      notify();
    }

    function buildPanel() {
      ensureStyle();
      var parts = createPanel({
        initialQuery: query,
        onInput: function (value) {
          query = value;
          notify();
        },
        onEscape: clear,
        onClear: clear
      });
      panel = parts.el;
      input = parts.input;
      clearButton = parts.clearButton;
      countNode = parts.countNode;
      emptyNode = parts.emptyNode;
      bindShortcut();
      return panel;
    }

    function removePanel() {
      if (panel && panel.parentNode) panel.parentNode.removeChild(panel);
      removeShortcut();
      panel = null;
      input = null;
      clearButton = null;
      countNode = null;
      emptyNode = null;
    }

    function destroy() {
      removePanel();
      removeStyle();
      query = '';
    }

    function update(visible, total) {
      if (countNode) {
        var text = 'Показано: ' + visible + ' из ' + total;
        if (countNode.textContent !== text) countNode.textContent = text;
      }
      if (emptyNode) emptyNode.hidden = visible !== 0;
      if (clearButton) clearButton.hidden = !input || input.value.length === 0;
    }

    return {
      query: function () { return query; },
      panel: function () { return panel; },
      ensureStyle: ensureStyle,
      buildPanel: buildPanel,
      removePanel: removePanel,
      focusInitial: focusInitial,
      destroy: destroy,
      clear: clear,
      update: update
    };
  }

  global.__ROE_OPTION_SEARCH = {
    normalize: normalizeOptionText,
    digits: optionDigits,
    rank: optionMatchRank,
    best: hasConsecutiveMatch,
    highlight: highlightMatches,
    clearHighlights: clearHighlights,
    clearFilterArtifacts: clearFilterArtifacts,
    isEditableTarget: isEditableTarget,
    isSearchShortcut: isSearchShortcut,
    hiddenClass: HIDDEN_CLASS,
    bestClass: BEST_CLASS,
    panelCss: PANEL_CSS,
    createPanel: createPanel,
    createSearch: createSearch
  };
})(self);
