/*
 * BMW generations reference page (data generated from tools/bmw_generations).
 * Filters by search, US model year and series; switches
 * metric/imperial torque units, exports CSV and prints.
 */

(function () {
  'use strict';

  var DATA = self.__ROE_BMW_GENERATIONS;
  if (!DATA || !DATA.generations) {
    console.error('[SSAP Helper] generations-data.js is missing');
    return;
  }
  var HIGHLIGHT = self.__ROE_OPTION_SEARCH;
  if (!HIGHLIGHT || typeof HIGHLIGHT.highlight !== 'function' || typeof HIGHLIGHT.clearHighlights !== 'function') {
    console.error('[SSAP Helper] option-search.js is missing');
    return;
  }

  var search = document.getElementById('gen-search');
  var clearButton = document.getElementById('gen-search-clear');
  var yearSelect = document.getElementById('gen-year');
  var exportButton = document.getElementById('gen-export');
  var printButton = document.getElementById('gen-print');
  var unitsButton = document.getElementById('gen-units');
  var rowsEl = document.getElementById('gen-rows');
  var countEl = document.getElementById('gen-count');
  var themeToggle = document.getElementById('theme');
  var chips = Array.prototype.slice.call(document.querySelectorAll('.gen-chip'));
  if (!search || !yearSelect || !rowsEl || !countEl) return;

  var PHASE_LABELS = { pre: 'Pre-LCI', lci: 'LCI', all: 'Все годы' };
  var UNIT_LABELS = { metric: 'Метрические', imperial: 'Имперские' };
  var UNITS_KEY = 'ssap.bmw.units';

  var units = 'metric';
  try {
    var storedUnits = localStorage.getItem(UNITS_KEY);
    if (storedUnits === 'metric' || storedUnits === 'imperial') units = storedUnits;
  } catch (e) { /* localStorage may be unavailable */ }

  function formatPower(trim, unitSystem) {
    var text = trim.hp + ' л.с. (' + trim.kw + ' кВт)';
    if (trim.torqueNm) {
      text += unitSystem === 'imperial'
        ? ' · ' + trim.torqueLbft + ' lb-ft'
        : ' · ' + trim.torqueNm + ' Н·м';
    }
    return text;
  }

  function seriesMatches(series, chip) {
    if (chip === 'all') return true;
    if (chip === 'X') return /^X\d+$/.test(series);
    return series === chip;
  }

  function activeSeries() {
    var active = chips.filter(function (chip) {
      return chip.classList.contains('is-active');
    })[0];
    return active ? active.getAttribute('data-series') : 'all';
  }

  function setActiveSeries(value) {
    chips.forEach(function (chip) {
      var active = chip.getAttribute('data-series') === value;
      chip.classList.toggle('is-active', active);
      chip.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
  }

  function versionLabel() {
    try {
      var version = chrome.runtime.getManifest().version;
      return version ? 'v' + version : '';
    } catch (e) {
      return '';
    }
  }

  var verEl = document.getElementById('gen-ver');
  if (verEl) {
    var version = versionLabel();
    if (version) verEl.textContent = version;
  }

  if (window.SSAP_THEME && themeToggle) {
    themeToggle.checked = window.SSAP_THEME.isDark();
    themeToggle.addEventListener('change', function () {
      window.SSAP_THEME.set(themeToggle.checked ? 'dark' : 'light');
    });
  }

  /* ───────────────────────── build table ───────────────────────── */

  var records = [];
  var groupHeaders = [];
  var emptyRow = null;
  var total = 0;

  for (var y = DATA.maxYear; y >= DATA.minYear; y--) {
    var option = document.createElement('option');
    option.value = String(y);
    option.textContent = String(y);
    yearSelect.appendChild(option);
  }

  function cell(className, text) {
    var td = document.createElement('td');
    if (className) td.className = className;
    td.textContent = text;
    return td;
  }

  DATA.generations.forEach(function (gen, genIndex) {
    var groupBase = 'g' + (genIndex + 1);
    var groupSearch = [
      gen.modelRu, gen.modelEn, gen.bodyRu, gen.bodyEn, gen.chassis
    ].join(' ').toLowerCase();

    (gen.groups || []).forEach(function (group) {
      var groupId = groupBase + '-' + group.phase;

      var header = document.createElement('tr');
      header.className = 'gen-group';
      header.setAttribute('data-group', groupId);
      var th = document.createElement('th');
      th.colSpan = 6;
      th.scope = 'colgroup';

      var phaseBadge = document.createElement('span');
      phaseBadge.className = 'gen-phase' +
        (group.phase === 'lci' ? ' is-lci' : group.phase === 'all' ? ' is-all' : '');
      phaseBadge.textContent = PHASE_LABELS[group.phase] + ' (' + group.years + ')';
      th.appendChild(phaseBadge);

      var groupName = document.createElement('span');
      groupName.className = 'gen-group-name';
      groupName.textContent = gen.modelRu;
      th.appendChild(groupName);

      var groupMeta = document.createElement('span');
      groupMeta.className = 'gen-group-meta';
      groupMeta.textContent = gen.bodyRu + ' · ' + gen.chassis + ' · ' + gen.usYears;
      th.appendChild(groupMeta);

      header.appendChild(th);
      rowsEl.appendChild(header);
      groupHeaders.push({ el: header, id: groupId });

      (group.trims || []).forEach(function (trim) {
        var row = document.createElement('tr');
        row.className = 'gen-row';
        row.setAttribute('data-group', groupId);
        row.setAttribute('data-series', gen.series);

        var powerCell = cell('gen-power', formatPower(trim, units));
        row.appendChild(cell('gen-model', trim.model));
        row.appendChild(cell('gen-years', trim.years));
        row.appendChild(cell('gen-engine', trim.engineRu));
        row.appendChild(powerCell);
        row.appendChild(cell('gen-trans', trim.transRu));
        row.appendChild(cell('gen-note', trim.noteRu || '—'));

        rowsEl.appendChild(row);
        total++;
        records.push({
          el: row,
          gen: gen,
          groupId: groupId,
          groupSearch: groupSearch,
          trim: trim,
          powerCell: powerCell,
          series: gen.series,
          search: trim.search || '',
          firstYear: trim.startYear,
          lastYear: trim.endYear
        });
      });
    });
  });

  emptyRow = document.createElement('tr');
  emptyRow.id = 'gen-empty';
  emptyRow.className = 'gen-empty';
  emptyRow.hidden = true;
  var emptyTd = document.createElement('td');
  emptyTd.colSpan = 6;
  emptyTd.appendChild(document.createTextNode(
    'Ничего не найдено. Измените запрос или выберите другой год. '
  ));
  var resetButton = document.createElement('button');
  resetButton.type = 'button';
  resetButton.id = 'gen-reset';
  resetButton.textContent = 'Сбросить фильтры';
  emptyTd.appendChild(resetButton);
  emptyRow.appendChild(emptyTd);
  rowsEl.appendChild(emptyRow);

  /* ───────────────────────── filters ───────────────────────── */

  function currentState() {
    return {
      q: search.value.trim(),
      year: yearSelect.value ? Number(yearSelect.value) : null,
      series: activeSeries()
    };
  }

  function applyFilters() {
    HIGHLIGHT.clearHighlights(rowsEl);
    var rawQuery = search.value.trim();
    var query = rawQuery.toLowerCase();
    var rawYear = yearSelect.value;
    var year = rawYear ? Number(rawYear) : null;
    var series = activeSeries();
    var visibleGroups = {};
    var shown = 0;

    records.forEach(function (rec) {
      var matchesText = !query ||
        rec.search.indexOf(query) !== -1 ||
        rec.groupSearch.indexOf(query) !== -1;
      var matchesYear = year === null || (rec.firstYear <= year && year <= rec.lastYear);
      var matchesSeries = seriesMatches(rec.series, series);
      var visible = matchesText && matchesYear && matchesSeries;
      rec.el.hidden = !visible;
      if (visible) {
        shown++;
        visibleGroups[rec.groupId] = true;
        if (rawQuery) HIGHLIGHT.highlight(rec.el, rawQuery);
      }
    });

    groupHeaders.forEach(function (header) {
      header.el.hidden = !visibleGroups[header.id];
      if (!header.el.hidden && rawQuery) HIGHLIGHT.highlight(header.el, rawQuery);
    });

    emptyRow.hidden = shown !== 0;
    countEl.textContent = 'Показано версий: ' + shown + ' из ' + total;
    if (clearButton) clearButton.hidden = !query;
  }

  function clearSearch() {
    search.value = '';
    applyFilters();
    search.focus();
  }

  function resetFilters() {
    search.value = '';
    yearSelect.value = '';
    setActiveSeries('all');
    applyFilters();
    search.focus();
  }

  search.addEventListener('input', applyFilters);
  if (clearButton) clearButton.addEventListener('click', clearSearch);
  resetButton.addEventListener('click', resetFilters);
  yearSelect.addEventListener('change', applyFilters);

  function isTypingTarget(target) {
    if (!target) return false;
    var tag = target.tagName ? target.tagName.toUpperCase() : '';
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' ||
      target.isContentEditable === true;
  }

  document.addEventListener('keydown', function (event) {
    if (event.defaultPrevented || event.isComposing || event.altKey) return;
    var key = String(event.key || '');
    var ctrlK = (event.ctrlKey || event.metaKey) && key.toLowerCase() === 'k';
    var slash = key === '/' && !event.ctrlKey && !event.metaKey;
    if (!ctrlK && !slash) return;
    if (slash && isTypingTarget(event.target)) return;
    event.preventDefault();
    search.focus();
  }, true);

  chips.forEach(function (chip) {
    chip.addEventListener('click', function () {
      setActiveSeries(chip.getAttribute('data-series'));
      applyFilters();
    });
  });

  /* ───────────────────────── units ───────────────────────── */

  function renderUnits() {
    if (unitsButton) {
      unitsButton.textContent = UNIT_LABELS[units];
      unitsButton.setAttribute('aria-pressed', units === 'imperial' ? 'true' : 'false');
    }
    records.forEach(function (rec) {
      rec.powerCell.textContent = formatPower(rec.trim, units);
    });
  }

  if (unitsButton) {
    unitsButton.addEventListener('click', function () {
      units = units === 'metric' ? 'imperial' : 'metric';
      try {
        localStorage.setItem(UNITS_KEY, units);
      } catch (e) { /* ignore */ }
      renderUnits();
      applyFilters();
    });
  }

  /* ───────────────────────── CSV / print ───────────────────────── */

  function csvEscape(value) {
    var text = String(value == null ? '' : value);
    if (/[";\r\n]/.test(text)) return '"' + text.replace(/"/g, '""') + '"';
    return text;
  }

  function buildCsv() {
    var lines = [[
      'Поколение', 'Фаза', 'Модель', 'Годы выпуска',
      'Двигатель', 'Мощность', 'Трансмиссия', 'Примечание'
    ].map(csvEscape).join(';')];

    records.forEach(function (rec) {
      if (rec.el.hidden) return;
      lines.push([
        rec.gen.modelRu + ' · ' + rec.gen.bodyRu + ' · ' + rec.gen.chassis,
        PHASE_LABELS[rec.trim.phase],
        rec.trim.model,
        rec.trim.years,
        rec.trim.engineRu,
        formatPower(rec.trim, units),
        rec.trim.transRu,
        rec.trim.noteRu
      ].map(csvEscape).join(';'));
    });
    return lines.join('\r\n') + '\r\n';
  }

  if (exportButton) {
    exportButton.addEventListener('click', function () {
      var blob = new Blob(['\ufeff' + buildCsv()], { type: 'text/csv;charset=utf-8' });
      var url = URL.createObjectURL(blob);
      var link = document.createElement('a');
      link.href = url;
      link.download = 'bmw-generations.csv';
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    });
  }

  if (printButton) {
    printButton.addEventListener('click', function () {
      window.print();
    });
  }

  /* ───────────────────────── init ───────────────────────── */

  renderUnits();
  setActiveSeries('all');
  applyFilters();

  window.SSAP_GENERATIONS = {
    data: DATA,
    applyFilters: applyFilters,
    buildCsv: buildCsv,
    currentState: currentState,
    total: total,
    rowCount: function () { return records.length; },
    visibleCount: function () {
      return records.filter(function (rec) { return !rec.el.hidden; }).length;
    },
    setUnits: function (value) {
      if (value !== 'metric' && value !== 'imperial') return;
      units = value;
      renderUnits();
      applyFilters();
    }
  };
})();
