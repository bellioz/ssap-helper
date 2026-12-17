/* ══════════════════════════════════════════════════════════════════════
 * 2) showparts — копирование опций и отключение ссылок на коды
 * ══════════════════════════════════════════════════════════════════════ */

var showpartsInitialized = false;

function initShowparts() {
  if (showpartsInitialized) return;
  showpartsInitialized = true;

  /* ═════════════════════════════ настройки ═════════════════════════════ */

  var FEATURES = window.__ROE_FEATURES || {};
  var CFG = {
    // Показывать код без завершающей «A»: S524A -> S524, S5AKA -> S5AK
    stripTrailingA: true,
    // Соединитель перед последней опцией
    joiner: ' and ',
    // Разделитель между опциями, когда их три и больше: «A», «B» и «C»
    sep: ', ',
    // Тексты кнопок
    buttonTitle: 'Скопировать опции с Yes для этого блока',
    // Подсвечивать состояния: Yes — зелёным, No — красным
    highlightStates: FEATURES.highlight !== false,
    // Отключать ссылки на коды опций (клик не уводит со страницы)
    delinkCodes: FEATURES.delink !== false,
    // Добавлять кнопки копирования «For vehicles with»
    copyButtons: FEATURES.copy !== false
  };

  /* ═════════════════════════════ вспомогательное ═════════════════════════════ */

  var BLOCK_TAGS = {
    ADDRESS: 1, ARTICLE: 1, ASIDE: 1, BLOCKQUOTE: 1, CAPTION: 1, DD: 1, DIV: 1,
    DL: 1, DT: 1, FIELDSET: 1, FIGCAPTION: 1, FIGURE: 1, FOOTER: 1, FORM: 1,
    H1: 1, H2: 1, H3: 1, H4: 1, H5: 1, H6: 1, HEADER: 1, HR: 1, LI: 1, MAIN: 1,
    NAV: 1, OL: 1, P: 1, PRE: 1, SECTION: 1, TABLE: 1, TBODY: 1, THEAD: 1,
    TFOOT: 1, TR: 1, TD: 1, TH: 1, UL: 1
  };

  var HEADER_PHRASE = /for\s+vehicles\s+with/i;
  var HEADER_PREFIX = /^\s*for\s+vehicles\s+with\s*:?\s*/i;
  var CODE_TOKEN = /[A-Z][0-9A-Z]{2,6}/;
  var CODE_SELECTOR = 'a[href*="options?code="], .opt-code';
  var CODE_STATE_G = /\b([A-Z][0-9A-Z]{2,6})\s*=\s*(Yes|No)/gi;
  var CONNECTOR = /^(and|or|und|oder)$/i;
  var COLUMN_NOISE = /^(no\.?|description|supp\.?|qty|from|up to|part number|price|notes|at)$/i;

  function norm(s) {
    return String(s == null ? '' : s)
      .replace(/\u00a0/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  // Текст узла/фрагмента, разбитый на строки (учитываются <br> и блочные элементы)
  function linesFromNode(node) {
    var parts = [];

    (function walk(n) {
      if (!n) return;
      if (n.nodeType === 3) { parts.push(n.nodeValue); return; }
      if (n.nodeType === 9 || n.nodeType === 11) { // document / fragment
        for (var f = n.firstChild; f; f = f.nextSibling) walk(f);
        return;
      }
      if (n.nodeType !== 1) return;
      if (n.classList && n.classList.contains('roec-btn')) return;
      var tag = n.tagName;
      if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'NOSCRIPT') return;
      if (tag === 'BR') { parts.push('\n'); return; }
      var isBlock = !!BLOCK_TAGS[tag];
      if (isBlock) parts.push('\n');
      for (var c = n.firstChild; c; c = c.nextSibling) walk(c);
      if (isBlock) parts.push('\n');
    })(node);

    return parts.join('')
      .split('\n')
      .map(norm)
      .filter(Boolean);
  }

  // Строки между двумя точками документа
  function rangeLines(startNode, startOffset, endNode, endOffset) {
    try {
      var r = document.createRange();
      r.setStart(startNode, startOffset || 0);
      if (endNode) {
        var max = endNode.nodeType === 3
          ? (endNode.nodeValue || '').length
          : endNode.childNodes.length;
        var off = Math.min(endOffset == null ? max : endOffset, max);
        r.setEnd(endNode, off);
      }
      return linesFromNode(r.cloneContents());
    } catch (e) {
      return [];
    }
  }

  // Позиция сразу после «For vehicles with» внутри текстового узла
  function headerEndOffset(node) {
    var s = node.nodeValue || '';
    var i = s.search(HEADER_PHRASE);
    if (i < 0) return 0;
    var m = /^for\s+vehicles\s+with\s*:?\s*/i.exec(s.slice(i));
    return i + (m ? m[0].length : 0);
  }

  // Похожа ли строка на название опции
  function cleanNameLine(line) {
    var s = norm(line);
    if (!s) return '';
    s = s.replace(HEADER_PREFIX, '');
    s = s.replace(/^[-–—:;,\s]+/, '');
    s = s.replace(/\s*[;,]+\s*$/, '');
    s = norm(s);
    if (!s) return '';

    // убираем коды с состоянием (S524A=Yes)
    s = norm(s.replace(/\b[A-Z][0-9A-Z]{2,6}\s*=\s*(?:Yes|No)/gi, ' '));
    if (!s) return '';

    if (CONNECTOR.test(s) || COLUMN_NOISE.test(s)) return '';
    if (/^[\d\s\/.,:\-–—]+$/.test(s)) return '';
    if (/^\d{5,}$/.test(s)) return '';
    if (s.length > 120) return '';
    return s;
  }

  function totalChars(arr) {
    return arr.reduce(function (n, s) { return n + s.length; }, 0);
  }

  function displayCode(code) {
    if (CFG.stripTrailingA && /^[A-Z][0-9A-Z]{3}A$/.test(code)) return code.slice(0, -1);
    return code;
  }

  /* ── модель выражения ────────────────────────────────────────────────
   * expr = { groups: [[item, …], …], globals: [[item, …], …] }
   * Внутри группы опции связаны «and», между группами — «or».
   * globals — общие опции чертежа, они добавляются через «and».
   */

  function countItems(groups) {
    return groups.reduce(function (n, g) { return n + g.length; }, 0);
  }

  function flattenGroups(groups) {
    return groups.reduce(function (all, g) { return all.concat(g); }, []);
  }

  function hasItems(expr) {
    if (!expr) return false;
    return countItems(expr.groups || []) + countItems(expr.globals || []) > 0;
  }

  function quoteItem(it) {
    var c = displayCode(it.code);
    return it.name ? '"' + it.name + ' (' + c + ')"' : '"' + c + '"';
  }

  // Список через «and»: одна опция, «A and B», для трёх+ — «A, B and C»
  function formatAnd(items) {
    var parts = items.map(quoteItem);
    if (parts.length <= 1) return parts.join('');
    if (parts.length === 2) return parts[0] + CFG.joiner + parts[1];
    return parts.slice(0, -1).join(CFG.sep) + CFG.joiner + parts[parts.length - 1];
  }

  // Альтернативы через «or»; группу из нескольких опций берём в скобки
  function formatOr(groups) {
    if (groups.length === 1) return formatAnd(groups[0]);
    return groups.map(function (g) {
      var s = formatAnd(g);
      return g.length > 1 ? '(' + s + ')' : s;
    }).join(' or ');
  }

  function formatExpression(groups) {
    return groups.length > 1 ? formatOr(groups) : formatAnd(groups[0] || []);
  }

  function formatBlock(groups, globals) {
    var ownFlat = flattenGroups(groups);
    var globalFlat = flattenGroups(globals);

    // только «and» — единый список, чтобы работал формат с запятыми
    if (groups.length <= 1 && globals.length <= 1) {
      return formatAnd(globalFlat.concat(ownFlat));
    }

    var globalText = globalFlat.length ? formatExpression(globals) : '';
    var ownText = ownFlat.length ? formatExpression(groups) : '';

    if (globalText && ownText) {
      if (globals.length > 1) globalText = '(' + globalText + ')';
      if (groups.length > 1) ownText = '(' + ownText + ')';
      return globalText + ' and ' + ownText;
    }
    return globalText || ownText;
  }

  function buildText(expr) {
    var groups = (expr && expr.groups) || [];
    var globals = (expr && expr.globals) || [];
    var total = countItems(groups) + countItems(globals);
    if (!total) return '';

    var tail = total === 1 ? ' option!' : ' options!';
    return 'For vehicles with ' + formatBlock(groups, globals) + tail;
  }

  /* ═════════════════════════════ поиск блоков ═════════════════════════════ */

  function collectHeaderTextNodes() {
    var out = [];
    if (!document.body) return out;

    var walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, null);
    var n;
    while ((n = walker.nextNode())) {
      var v = n.nodeValue;
      if (!v || v.length > 300) continue;
      if (!HEADER_PHRASE.test(v)) continue;
      var el = n.parentElement;
      if (!el) continue;
      if (el.closest('.roec-btn')) continue;
      out.push(n);
    }
    return out;
  }

  function findScope(headerEl) {
    var el = headerEl;
    for (var depth = 0; el && el !== document.body && depth < 12; depth++) {
      if (el.querySelector && el.querySelector(CODE_SELECTOR)) return el;
      el = el.parentElement;
    }
    return headerEl.closest('tr') || headerEl.parentElement;
  }

  function inRegion(node, startEl, endEl) {
    if (!startEl) return true;
    var afterStart = !!(startEl.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_FOLLOWING);
    if (!afterStart) return false;
    if (endEl) {
      var beforeEnd = !!(node.compareDocumentPosition(endEl) & Node.DOCUMENT_POSITION_FOLLOWING);
      if (!beforeEnd) return false;
    }
    return true;
  }

  // Первая строка таблицы, привязанная к позиции детали (class="... pos01")
  function firstPartRowInTable() {
    var table = document.getElementById('partsList');
    if (!table) return null;
    var rows = table.querySelectorAll('tr');
    for (var i = 0; i < rows.length; i++) {
      if (/\bpos\d+/i.test(rows[i].className)) return rows[i];
    }
    return null;
  }

  function buildBlock(headerNode, endNode, firstRow) {
    var headerEl = headerNode.parentElement;
    if (!headerEl) return null;
    var scope = findScope(headerEl);
    if (!scope) return null;

    var anchors = Array.prototype.slice.call(
      scope.querySelectorAll(CODE_SELECTOR)
    ).filter(function (a) {
      return inRegion(a, headerEl, endNode);
    });

    // Блок без привязки к позиции (нет posNN) и стоящий до первой детали —
    // общая опция всего чертежа, она относится ко всем номерам.
    var row = headerEl.closest('tr');
    var isGlobal = !!(row && firstRow &&
      !/\bpos\d+/i.test(row.className) &&
      (row.compareDocumentPosition(firstRow) & Node.DOCUMENT_POSITION_FOLLOWING));

    return {
      headerNode: headerNode,
      headerEl: headerEl,
      endNode: endNode || null,
      scope: scope,
      anchors: anchors,
      isGlobal: isGlobal
    };
  }

  function eachBlock() {
    var headers = collectHeaderTextNodes();
    var firstRow = firstPartRowInTable(); // один раз на обход
    var blocks = [];
    headers.forEach(function (node, i) {
      var endEl = headers[i + 1] ? headers[i + 1].parentElement : null;
      var b = buildBlock(node, endEl, firstRow);
      if (b) blocks.push(b);
    });
    return blocks;
  }

  /* ═════════════════════════════ разбор опций ═════════════════════════════ */

  function stateAfterAnchor(anchor) {
    var cell = anchor.parentElement &&
      anchor.parentElement.closest('td, th, div, span, li, p, dl, dd');
    cell = cell || anchor.parentElement;
    if (!cell) return '';
    var txt;
    try {
      var r = document.createRange();
      r.setStartAfter(anchor);
      r.setEnd(cell, cell.childNodes.length);
      txt = r.toString();
    } catch (e) {
      txt = '';
    }
    var m = String(txt).replace(/^[\s\u00a0]+/, '').match(/^(?:=\s*)?(Yes|No)\b/i);
    return m ? m[1].toLowerCase() : '';
  }

  function findState(anchor, code, block) {
    // 1) состояние внутри самой ссылки: <a>S524A=Yes</a>
    var own = norm(anchor.textContent).match(/=\s*(Yes|No)/i);
    if (own) return own[1].toLowerCase();

    // 2) текст сразу после ссылки до конца ячейки
    var after = stateAfterAnchor(anchor);
    if (after) return after;

    // 3) ячейка / строка / таблица целиком
    var esc = code.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    var re = new RegExp(esc + '\\s*=\\s*(Yes|No)', 'i');
    var scopes = [
      anchor.closest('td, th'),
      anchor.closest('tr'),
      anchor.closest('table'),
      block && block.scope
    ];
    for (var i = 0; i < scopes.length; i++) {
      var el = scopes[i];
      if (!el) continue;
      var m = norm(el.textContent).match(re);
      if (m) return m[1].toLowerCase();
    }
    return '';
  }

  // Строки названий → токены в порядке появления: {name} | {conn}.
  // splitInline: резать ли строку по «and»/«or» внутри неё. Нужно только
  // когда названия и коды идут в строку подряд; иначе «Seat heating, front
  // and rear» развалилось бы на два названия.
  function parseNameTokens(lines, splitInline) {
    var tokens = [];
    lines.forEach(function (line) {
      var s = norm(line).replace(HEADER_PREFIX, '').trim();
      if (!s) return;

      if (CONNECTOR.test(s)) {
        tokens.push({ conn: s.toLowerCase() });
        return;
      }

      if (!splitInline) {
        var whole = cleanNameLine(s);
        if (whole) tokens.push({ name: whole });
        return;
      }

      var parts = s.split(/\s+(and|or|und|oder)\s+/i);
      parts.forEach(function (part, idx) {
        if (idx % 2 === 1) {
          tokens.push({ conn: part.toLowerCase() });
          return;
        }
        var name = cleanNameLine(part);
        if (name) tokens.push({ name: name });
      });
    });
    return tokens;
  }

  // Токены → { names, connectors }, где connectors[i] — связка между
  // names[i] и names[i + 1] («and» по умолчанию)
  function tokensToNames(tokens) {
    var names = [];
    var connectors = [];
    var pending = null;

    tokens.forEach(function (t) {
      if (t.conn) {
        if (names.length) pending = t.conn;
        return;
      }
      if (names.length) connectors.push(pending || 'and');
      names.push(t.name);
      pending = null;
    });

    return { names: names, connectors: connectors };
  }

  // Названия из строк: сначала без разреза строк, при несовпадении
  // количества — с разрезом по «and»/«or»
  function readNames(lines, count) {
    var plain = tokensToNames(parseNameTokens(lines, false));
    if (plain.names.length === count) return plain;

    var split = tokensToNames(parseNameTokens(lines, true));
    if (split.names.length === count) return split;

    return split.names.length > plain.names.length ? split : plain;
  }

  function chooseNames(primary, wide, count) {
    if (primary.names.length === count) return primary;
    if (wide.names.length === count) return wide;
    if (wide.names.length > primary.names.length) return wide;
    if (totalChars(wide.names) > totalChars(primary.names)) return wide;
    return primary;
  }

  function parseCodesAndNames(block) {
    var codes = [];
    var names = [];
    var connectors = [];
    var anchors = block.anchors;
    var hdrOffset = headerEndOffset(block.headerNode);

    if (anchors.length) {
      anchors.forEach(function (a) {
        var m = norm(a.textContent).match(CODE_TOKEN);
        if (!m) return;
        var code = m[0].toUpperCase();
        if (codes.some(function (c) { return c.code === code; })) return;
        codes.push({ code: code, state: findState(a, code, block) });
      });
    }

    if (codes.length) {
      // названия — от конца заголовка до первого кода
      var primary = readNames(
        rangeLines(block.headerNode, hdrOffset, anchors[0], 0),
        codes.length
      );

      // запасной вариант — до конца ячейки последнего кода (покрывает
      // названия, стоящие между кодами)
      var last = anchors[anchors.length - 1];
      var endEl = last.parentElement || last;
      var wide = readNames(
        rangeLines(block.headerNode, hdrOffset, endEl, endEl.childNodes.length),
        codes.length
      );

      var chosen = chooseNames(primary, wide, codes.length);
      names = chosen.names;
      connectors = chosen.connectors;
    }

    // Запасной вариант: коды в тексте, без ссылок
    if (!codes.length) {
      var lines = rangeLines(
        block.headerNode, 0,
        block.endNode || block.scope,
        block.endNode ? 0 : block.scope.childNodes.length
      );
      var text = lines.join('\n');
      var seen = {};
      var m;
      CODE_STATE_G.lastIndex = 0;
      while ((m = CODE_STATE_G.exec(text))) {
        var code = m[1].toUpperCase();
        if (seen[code]) continue;
        seen[code] = 1;
        codes.push({ code: code, state: m[2].toLowerCase() });
      }

      var fallback = readNames(lines, codes.length);
      names = fallback.names;
      connectors = fallback.connectors;
    }

    if (names.length > codes.length) {
      names = names.slice(0, codes.length);
      connectors = connectors.slice(0, Math.max(0, codes.length - 1));
    }

    return { codes: codes, names: names, connectors: connectors };
  }

  function parseYesGroupsRaw(block) {
    var parsed = parseCodesAndNames(block);
    var codes = parsed.codes;
    if (!codes.length) return [];

    var groups = [];
    var current = null;

    codes.forEach(function (c, i) {
      if (c.state !== 'yes') return;
      var conn = i > 0 ? (parsed.connectors[i - 1] || 'and') : 'and';
      if (!current || conn === 'or') {
        current = [];
        groups.push(current);
      }
      current.push({ code: c.code, name: parsed.names[i] || '' });
    });

    return groups;
  }

  function uniqueGroups(groups) {
    var seen = {};
    return groups.map(function (g) {
      return g.filter(function (it) {
        if (seen[it.code]) return false;
        seen[it.code] = true;
        return true;
      });
    }).filter(function (g) { return g.length; });
  }

  var globalCache = null;

  // Общие опции чертежа (блок без posNN в начале таблицы)
  function globalGroups() {
    if (globalCache) return globalCache;
    var all = [];
    eachBlock().forEach(function (b) {
      if (b.isGlobal) all = all.concat(parseYesGroupsRaw(b));
    });
    globalCache = uniqueGroups(all);
    return globalCache;
  }

  function parseYesGroups(block) {
    var own = parseYesGroupsRaw(block);
    // общие опции подставляем только если у самой детали есть опции с Yes
    if (block.isGlobal || !own.length) return { groups: own, globals: [] };

    var globals = globalGroups();
    if (!globals.length) return { groups: own, globals: [] };

    var seen = {};
    globals.forEach(function (g) {
      g.forEach(function (it) { seen[it.code] = true; });
    });

    var filtered = own.map(function (g) {
      return g.filter(function (it) { return !seen[it.code]; });
    }).filter(function (g) { return g.length; });

    return { groups: filtered, globals: globals };
  }

  /* ══════════════════════════ подсветка Yes / No ══════════════════════════ */

  function makeStateSpan(word) {
    var span = document.createElement('span');
    span.className = 'roec-state roec-state-' + (/^y/i.test(word) ? 'yes' : 'no');
    span.textContent = word;
    return span;
  }

  // Заменяет «=Yes» / «=No» (или отдельную ячейку с Yes/No) на подсвеченный текст
  function wrapStatesInNode(node) {
    var src = node.nodeValue;
    if (!src) return;

    var re = /(=\s*)(Yes|No)/gi;
    var parts = [];
    var last = 0;
    var found = false;
    var m;

    while ((m = re.exec(src))) {
      found = true;
      if (m.index > last) parts.push(document.createTextNode(src.slice(last, m.index)));
      parts.push(document.createTextNode(m[1]));
      parts.push(makeStateSpan(m[2]));
      last = re.lastIndex;
    }

    if (!found) {
      var only = src.trim();
      if (!/^(Yes|No)$/i.test(only)) return;
      parts.push(makeStateSpan(only));
    } else if (last < src.length) {
      parts.push(document.createTextNode(src.slice(last)));
    }

    var frag = document.createDocumentFragment();
    parts.forEach(function (p) { frag.appendChild(p); });
    node.parentNode.replaceChild(frag, node);
  }

  function highlightBlockStates(block) {
    if (!CFG.highlightStates) return;
    var root = (block.headerEl && block.headerEl.closest('tr')) || block.scope;
    if (!root) return;

    var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null);
    var nodes = [];
    var n;
    while ((n = walker.nextNode())) {
      var v = n.nodeValue;
      if (!v) continue;
      var pe = n.parentElement;
      if (pe && pe.closest('.roec-btn, .roec-state')) continue;
      var alone = /^(Yes|No)$/i.test(v.trim());
      var afterEq = /=\s*(Yes|No)/i.test(v);
      if (!alone && !afterEq) continue;
      nodes.push(n);
    }
    nodes.forEach(wrapStatesInNode);
  }

  /* ═════════════════════════════ интерфейс ═════════════════════════════ */

  var STYLE_CSS = [
    '.roec-btn{display:inline-flex;align-items:center;justify-content:center;',
    'width:20px;height:20px;margin:0 6px;padding:0;box-sizing:border-box;',
    'color:#1a3d6d;background:#eef4ff;border:1px solid #9bb8e0;border-radius:4px;',
    'cursor:pointer;vertical-align:middle;line-height:0;opacity:.95;',
    'text-transform:none;text-decoration:none;box-shadow:none}',
    '.roec-btn svg{display:block;width:13px;height:13px}',
    '.roec-btn:hover{background:#dbe8ff;opacity:1}',
    '.roec-btn:active{transform:translateY(1px)}',
    '.roec-btn.roec-err{color:#c62828;background:#ffecec;border-color:#e3a0a0}',
    '.roec-btn.roec-ok{color:#0f7b2f;background:#eafaee;border-color:#9ed3ae}',
    '.roec-state{font-weight:700}',
    '.roec-state-yes{color:#0f7b2f}',
    '.roec-state-no{color:#c62828}'
  ].join('');

  function injectStyles() {
    addStyle('roec-style', STYLE_CSS);
  }

  // Иконки кнопки: копирование, успех, ошибка
  var ICONS = {
    copy: '<svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">' +
      '<rect x="5.5" y="5.5" width="8.5" height="8.5" rx="1.5" fill="none" ' +
      'stroke="currentColor" stroke-width="1.5"/>' +
      '<path d="M10.5 3.5V3A1.5 1.5 0 0 0 9 1.5H3A1.5 1.5 0 0 0 1.5 3v6A1.5 1.5 0 0 0 3 10.5h.5" ' +
      'fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>',
    ok: '<svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">' +
      '<path d="M2.5 8.5 6 12l7.5-8" fill="none" stroke="currentColor" ' +
      'stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    err: '<svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">' +
      '<path d="M4 4l8 8M12 4l-8 8" fill="none" stroke="currentColor" ' +
      'stroke-width="2" stroke-linecap="round"/></svg>'
  };

  function flash(btn, icon, isError) {
    if (btn._roecTimer) clearTimeout(btn._roecTimer);
    btn.innerHTML = ICONS[icon] || ICONS.copy;
    btn.classList.toggle('roec-err', !!isError);
    btn.classList.toggle('roec-ok', !isError);
    btn._roecTimer = setTimeout(function () {
      btn.innerHTML = ICONS.copy;
      btn.classList.remove('roec-err');
      btn.classList.remove('roec-ok');
      btn._roecTimer = null;
    }, 1600);
  }

  function createButton(block) {
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'roec-btn';
    btn.innerHTML = ICONS.copy;
    btn.title = CFG.buttonTitle;
    btn.setAttribute('aria-label', CFG.buttonTitle);
    btn.addEventListener('click', function (ev) {
      ev.preventDefault();
      ev.stopPropagation();
      var expr = parseYesGroups(block);
      if (!hasItems(expr)) { flash(btn, 'err', true); return; }
      copyToClipboard(buildText(expr)).then(function () {
        flash(btn, 'ok');
      }, function () {
        flash(btn, 'err', true);
      });
    });
    return btn;
  }

  /* ═════════════════════════════ сборка страницы ═════════════════════════════ */

  var isRebuilding = false;

  function removeCopyButtons() {
    Array.prototype.forEach.call(
      document.querySelectorAll('.roec-btn'),
      function (el) { el.remove(); }
    );
  }

  function insertCopyButton(block) {
    var parent = block.headerNode.parentNode;
    if (!parent) return false;
    var frag = document.createDocumentFragment();
    frag.appendChild(document.createTextNode(' '));
    frag.appendChild(createButton(block));
    parent.insertBefore(frag, block.headerNode.nextSibling);
    return true;
  }

  function rebuild() {
    if (!document.body) return 0;
    isRebuilding = true;
    globalCache = null;
    injectStyles();
    removeCopyButtons();

    var added = 0;
    eachBlock().forEach(function (block) {
      highlightBlockStates(block);
      if (!CFG.copyButtons) return;
      if (!hasItems(parseYesGroups(block))) return;
      if (insertCopyButton(block)) added++;
    });

    // наши правки DOM (кнопки, подсветка) не должны запускать пересборку
    if (observer) observer.takeRecords();

    isRebuilding = false;
    return added;
  }

  function isOwnNode(n) {
    if (!n) return false;
    if (n.nodeType === 3) return !n.nodeValue || !n.nodeValue.trim();
    return n.nodeType === 1 && n.classList && (
      n.classList.contains('roec-btn') ||
      n.classList.contains('roec-tmp') ||
      n.classList.contains('roec-state')
    );
  }

  function isOwnMutation(m) {
    if (m.type === 'attributes') return true;
    var t = m.target;
    if (t) {
      var el = t.nodeType === 1 ? t : t.parentElement;
      if (el && el.closest && el.closest('.roec-btn')) return true;
    }
    var added = Array.prototype.slice.call(m.addedNodes || []);
    var removed = Array.prototype.slice.call(m.removedNodes || []);
    var all = added.concat(removed);
    if (!all.length) return true;
    return all.every(isOwnNode);
  }

  var rebuildTimer = null;
  function scheduleRebuild() {
    if (rebuildTimer) clearTimeout(rebuildTimer);
    rebuildTimer = setTimeout(function () {
      rebuildTimer = null;
      rebuild();
    }, 350);
  }

  var observer = null;

  function delinkAddedNodes(m) {
    var added = m.addedNodes;
    for (var j = 0; j < added.length; j++) {
      var node = added[j];
      if (node.nodeType !== 1) continue;
      if (node.tagName === 'A' && node.matches && node.matches(CODE_SELECTOR)) {
        node.replaceWith(makeCodeSpan(node));
      } else if (node.querySelectorAll) {
        delinkOptionCodes(node);
      }
    }
  }

  function watch() {
    observer = new MutationObserver(function (muts) {
      if (isRebuilding) return;
      var needRebuild = false;
      for (var i = 0; i < muts.length; i++) {
        if (CFG.delinkCodes) delinkAddedNodes(muts[i]);
        if (!isOwnMutation(muts[i])) needRebuild = true;
      }
      if (needRebuild) scheduleRebuild();
    });
    observer.observe(document.body || document.documentElement, { childList: true, subtree: true });
  }

  function init() {
    injectStyles();
    var added = rebuild();
    watch();

    // Нет кнопок — это нормально, если все опции в блоках =No. Сообщаем
    // только о настоящем сбое разбора (коды или состояния не распознаны),
    // и только в debug-канал, чтобы не засорять «Ошибки» расширения.
    if (added === 0) {
      var blocks = eachBlock();
      if (blocks.length) {
        var totalCodes = 0;
        var knownStates = 0;
        blocks.forEach(function (block) {
          parseCodesAndNames(block).codes.forEach(function (item) {
            totalCodes++;
            if (item.state) knownStates++;
          });
        });
        if (totalCodes === 0 || knownStates === 0) {
          try {
            console.debug('[ssap-helper] Не удалось распознать коды или состояния опций в блоках «For vehicles with».',
              window.SSAP && window.SSAP.options && window.SSAP.options.debug());
          } catch (e) { /* ignore */ }
        }
      }
    }
  }

  // Отладочное API: SSAP.options.debug()
  var api = {
    rebuild: rebuild,
    blocks: eachBlock,
    parseYesGroups: parseYesGroups,
    buildText: buildText,
    debug: function () {
      return eachBlock().map(function (b) {
        var parsed = parseCodesAndNames(b);
        var expr = parseYesGroups(b);
        return {
          isGlobal: b.isGlobal,
          codes: parsed.codes,
          names: parsed.names,
          groups: expr.groups,
          globals: expr.globals,
          text: hasItems(expr) ? buildText(expr) : ''
        };
      });
    }
  };

  if (window.SSAP) window.SSAP.options = api;

  // Устаревшее имя, оставлено для совместимости
  window.REALOEM_OPTIONS = api;

  // Настройки можно менять из консоли: SSAP.config.joiner = ' и '
  if (window.SSAP) window.SSAP.config = CFG;

  /* ═══════════════ отключение ссылок на коды опций ═══════════════ */

  function makeCodeSpan(link) {
    var span = document.createElement('span');
    span.className = link.className || 'opt-code';
    span.textContent = link.textContent;
    span.setAttribute('data-code', norm(link.textContent).toUpperCase());
    span.style.cursor = 'default';
    return span;
  }

  function delinkOptionCodes(root) {
    var scope = root || document;
    if (!scope.querySelectorAll) return;
    var codes = scope.querySelectorAll(CODE_SELECTOR);
    for (var i = 0; i < codes.length; i++) {
      var el = codes[i];
      if (el.tagName !== 'A') continue;
      el.replaceWith(makeCodeSpan(el));
    }
  }

  // сначала убираем ссылки с кодов опций, затем строим кнопки
  if (CFG.delinkCodes) delinkOptionCodes(document);

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
}

window.SSAP = {
  version: VERSION,
  marketGroup: initMarketGroup,
  showparts: initShowparts
};

if (IS_PARTSXREF && (!window.__ROE_FEATURES || window.__ROE_FEATURES.xref !== false)) initMarketGroup();
if (IS_SHOWPARTS) initShowparts();
