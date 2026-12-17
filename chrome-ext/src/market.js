/* ══════════════════════════════════════════════════════════════════════
 * 1) partxref — группировка по рынкам
 * ══════════════════════════════════════════════════════════════════════ */

var marketGroupInitialized = false;

function initMarketGroup() {
  if (marketGroupInitialized) return;
  marketGroupInitialized = true;

  const US_MARKET = 'USA';

  const STYLES = `
      .rgw{margin:8px 0;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;}
      .rgw .gh{display:block;width:100%;box-sizing:border-box;border:0;text-align:left;font-family:inherit;line-height:1.35;background:#1a73e8;color:#fff;padding:5px 12px;font-weight:700;font-size:15px;border-radius:4px;margin:8px 0 0 0;cursor:pointer;user-select:none;}
      .rgw .gh:hover{opacity:0.9;}
      .rgw .gh.collapsed::before{content:"\\25B8 ";}.rgw .gh::before{content:"\\25BE ";}
      .rgw .gh .count{font-weight:400;font-size:12px;margin-left:6px;opacity:0.8;}
      .rgw .gc{margin:2px 0 4px 0;overflow-x:auto;}
      .rgw table{border-collapse:collapse;width:100%;font-size:13px;white-space:nowrap;}
      .rgw th{background:#e8e8e8;padding:4px 8px;text-align:left;font-weight:600;cursor:pointer;user-select:none;border-bottom:2px solid #ccc;}
      .rgw th:hover{background:#ddd;}
      .rgw th .sort{color:#888;font-size:10px;margin-left:3px;}
      .rgw td{padding:3px 8px;border-bottom:1px solid #eee;vertical-align:top;}
      .rgw tr:hover td{background:#f0f6ff;}
      .rgw tr.rgw-us td{background:#f5f8ff;}
      .rgw tr.rgw-us:hover td{background:#e8f0fe;}
      .rgw .c-trim{font-weight:600;}
      .rgw .c-eng{color:#d32f2f;font-weight:600;}
      .rgw .c-mkt{font-style:italic;color:#888;}
      .rgw .c-link a{color:#1a73e8;text-decoration:none;}
      .rgw .c-link a:hover{text-decoration:underline;}
      .rgw-bar{display:flex;gap:8px;align-items:center;margin:6px 0;}
      .rgw-bar button{display:inline-block;font-family:inherit;font-size:13px;font-weight:600;color:#1a73e8;text-decoration:none;padding:4px 10px;border:1px solid #1a73e8;border-radius:4px;background:#fff;cursor:pointer;}
      .rgw-bar button:hover{background:#e8f0fe;}
      .rgw-bar button[aria-pressed="true"]{background:#e8f0fe;}
      .rgw .gh:focus-visible,.rgw th:focus-visible,.rgw-bar button:focus-visible{outline:2px solid #1a73e8;outline-offset:2px;}
      .rgw-status{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0;}
  `;

  /* ========== Helpers ========== */

  addStyle('rgw-style', STYLES);

  function escapeHtml(s) {
      const d = document.createElement('div');
      d.textContent = s;
      return d.innerHTML;
  }

  function toFullUrl(href) {
      if (!href) return '';
      return href.includes('://') ? href : window.location.origin + href;
  }

  /* ========== Parsing ========== */

  function parseEntry(text) {
      const parts = text.split(',');
      if (parts.length < 5) return null;
      return {
          chassis: parts[0].replace(/\s+/g, ' ').trim(),
          trim: parts[1].trim(),
          body: parts[2].trim(),
          engine: parts[3].trim(),
          transmission: parts.length >= 7 ? parts[4].trim() : '',
          market: parts[parts.length - 2].trim(),
          code: (parts[parts.length - 1].trim().match(/\(([^)]+)\)/) || [])[1] || ''
      };
  }

  function isDetailView(container) {
      const li = container && container.querySelector('ul li');
      return li && li.firstChild && li.firstChild.nodeType === 3;
  }

  function detectSeriesInfo(entries) {
      const seen = {};
      for (const entry of entries) seen[entry.p.chassis] = true;
      const names = Object.keys(seen);
      const hasLCI = names.some(n => /lci/i.test(n));
      const hasPre = names.some(n => !/lci/i.test(n));
      const label = names[0] ? names[0].replace(/\s+LCI/i, '').trim() : '';
      const suffix = hasLCI && hasPre ? ' LCI + Pre-LCI' : hasLCI ? ' LCI' : '';
      return { label, suffix };
  }

  /* ========== Table ========== */

  function buildTable(label, entries, showTrans) {
      if (!entries.length) return '';
      const isOther = label.startsWith('Other');
      const cls = isOther ? ' collapsed' : '';
      const disp = isOther ? ' style="display:none"' : '';

      let h = `<button type="button" class="gh${cls}" data-gh="1" aria-expanded="${isOther ? 'false' : 'true'}">${label} <span class="count">${entries.length}</span></button>`;
      h += `<div class="gc"${disp}><table>`;
      h += '<thead><tr>';
      h += '<th scope="col" data-sort="trim" tabindex="0" aria-sort="none">Trim<span class="sort"></span></th>';
      h += '<th scope="col" data-sort="body" tabindex="0" aria-sort="none">Body<span class="sort"></span></th>';
      h += '<th scope="col" data-sort="engine" tabindex="0" aria-sort="none">Engine<span class="sort"></span></th>';
      if (showTrans) h += '<th scope="col" data-sort="trans" tabindex="0" aria-sort="none">Trans<span class="sort"></span></th>';
      h += '<th scope="col" data-sort="market" tabindex="0" aria-sort="none">Market<span class="sort"></span></th>';
      h += '<th scope="col">Link</th></tr></thead><tbody>';

      for (const entry of entries) {
          const e = entry.p;
          const link = entry.link;
          const isUs = e.market === US_MARKET;
          const rowCls = isUs ? ' class="rgw-us"' : '';
          const partLink = link && link.href
              ? `<a href="${escapeHtml(toFullUrl(link.href))}" target="_blank">${escapeHtml(link.text)}</a>`
              : '';
          h += `<tr${rowCls}>`;
          h += `<td class="c-trim">${escapeHtml(e.trim)}</td>`;
          h += `<td class="c-body">${escapeHtml(e.body)}</td>`;
          h += `<td class="c-eng">${escapeHtml(e.engine)}</td>`;
          if (showTrans) h += `<td class="c-trans">${escapeHtml(e.transmission)}</td>`;
          h += `<td class="c-mkt">${escapeHtml(e.market)}</td>`;
          h += `<td class="c-link">${partLink}</td>`;
          h += '</tr>';
      }
      h += '</tbody></table></div>';
      return h;
  }

  function sortRows(rows, col, dir) {
      const items = Array.from(rows, row => {
          const td = row.cells[col];
          return { row, val: (td ? td.textContent.trim() : '').toLowerCase() };
      });
      items.sort((a, b) => {
          const va = isNaN(a.val) ? a.val : parseInt(a.val, 10);
          const vb = isNaN(b.val) ? b.val : parseInt(b.val, 10);
          if (va < vb) return dir === 'asc' ? -1 : 1;
          if (va > vb) return dir === 'asc' ? 1 : -1;
          return 0;
      });
      const tbody = rows[0].parentNode;
      for (const item of items) tbody.appendChild(item.row);
  }

  function sortByHeader(th) {
      const idx = Array.prototype.indexOf.call(th.parentNode.children, th);
      const table = th.closest('table');
      if (!table) return;
      const dir = th.dataset.sortDir === 'asc' ? 'desc' : 'asc';
      th.dataset.sortDir = dir;
      table.querySelectorAll('th[data-sort]').forEach(h => {
          const s = h.querySelector('.sort');
          if (s) s.textContent = '';
          h.setAttribute('aria-sort', 'none');
      });
      const indicator = th.querySelector('.sort');
      if (indicator) indicator.textContent = dir === 'asc' ? '▲' : '▼';
      th.setAttribute('aria-sort', dir === 'asc' ? 'ascending' : 'descending');
      sortRows(table.querySelectorAll('tbody tr'), idx, dir);
  }

  function extractTableData(table) {
      const rows = table.querySelectorAll('tr');
      const lines = [];
      for (const row of rows) {
          const cells = row.querySelectorAll('th, td');
          const vals = Array.from(cells, c => c.textContent.trim().replace(/\t/g, ' '));
          if (vals.length) lines.push(vals.join('\t'));
      }
      return lines.join('\n');
  }

  /* ========== Main ========== */

  function groupMarkets() {
      const div = document.querySelector('div.partSearchResults');
      const ul = div && div.querySelector('ul');
      if (!ul || div.querySelector('.rgw') || !isDetailView(div)) return;

      const usEntries = [];
      const otherEntries = [];
      const items = ul.querySelectorAll('li');

      for (const li of items) {
          let child = li.firstChild;
          while (child && child.nodeType === 3 && !child.textContent.trim()) child = child.nextSibling;
          const text = child && child.nodeType === 3 ? child.textContent.replace(/\s+/g, ' ').trim() : '';
          const p = parseEntry(text);
          if (!p) continue;
          const a = li.querySelector('a');
          const link = a ? { href: a.getAttribute('href'), text: a.textContent } : null;
          (p.market === US_MARKET ? usEntries : otherEntries).push({ p, link });
      }

      if (!usEntries.length && !otherEntries.length) return;

      const showTrans = [...usEntries, ...otherEntries].some(e => e.p.transmission);

      const info = detectSeriesInfo(usEntries);
      const usLabel = 'US Models' + (info.label ? ` — ${info.label}` : '') + info.suffix;

      const html = buildTable(usLabel, usEntries, showTrans) + buildTable('Other Markets', otherEntries, showTrans);

      const wrap = document.createElement('div');
      wrap.className = 'rgw' + (showTrans ? '' : ' no-trans');
      wrap.innerHTML = html;

      const bar = document.createElement('div');
      bar.className = 'rgw-bar';

      const orig = document.createElement('button');
      orig.type = 'button';
      orig.textContent = 'show original';
      orig.dataset.og = '1';
      orig.setAttribute('aria-pressed', 'false');

      const copyBtn = document.createElement('button');
      copyBtn.type = 'button';
      copyBtn.textContent = 'copy table';
      copyBtn.dataset.copy = '1';

      const status = document.createElement('span');
      status.className = 'rgw-status';
      status.setAttribute('role', 'status');
      status.setAttribute('aria-live', 'polite');

      bar.append(orig, copyBtn, status);
      div.insertBefore(bar, ul);
      div.insertBefore(wrap, ul);
      ul.style.display = 'none';
  }

  /* ========== Events ========== */

  document.addEventListener('click', e => {
      const t = e.target;
      const div = document.querySelector('div.partSearchResults');
      if (!div || !t.closest) return;

      const origButton = t.closest('button[data-og]');
      if (origButton) {
          e.preventDefault();
          const rgw = div.querySelector('.rgw');
          const ul = div.querySelector('ul');
          if (!ul) return;
          const isHidden = ul.style.display === 'none';
          ul.style.display = isHidden ? '' : 'none';
          if (rgw) rgw.style.display = isHidden ? 'none' : '';
          origButton.textContent = isHidden ? 'show grouped' : 'show original';
          origButton.setAttribute('aria-pressed', isHidden ? 'true' : 'false');
          return;
      }

      const copyButton = t.closest('button[data-copy]');
      if (copyButton) {
          const table = div.querySelector('.rgw table');
          if (!table) return;
          const text = extractTableData(table);
          const origLabel = copyButton.textContent;
          const bar = copyButton.closest('.rgw-bar');
          const status = bar && bar.querySelector('.rgw-status');
          const restore = () => setTimeout(() => {
              copyButton.textContent = origLabel;
              if (status) status.textContent = '';
          }, 1500);
          copyToClipboard(text).then(() => {
              copyButton.textContent = 'copied!';
              if (status) status.textContent = 'copied!';
              restore();
          }, () => {
              copyButton.textContent = 'copy failed';
              if (status) status.textContent = 'copy failed';
              restore();
          });
          return;
      }

      const th = t.closest('th[data-sort]');
      if (th) {
          sortByHeader(th);
          return;
      }

      const gh = t.closest('.gh[data-gh]');
      if (!gh) return;
      const gc = gh.nextElementSibling;
      if (!gc || !gc.classList.contains('gc')) return;
      const hidden = gc.style.display === 'none';
      gc.style.display = hidden ? '' : 'none';
      gh.classList.toggle('collapsed', !hidden);
      gh.setAttribute('aria-expanded', hidden ? 'true' : 'false');
  });

  document.addEventListener('keydown', e => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      const t = e.target;
      const th = t && t.closest ? t.closest('th[data-sort]') : null;
      if (!th) return;
      e.preventDefault();
      sortByHeader(th);
  });

  /* ========== Init ========== */

  function tryGroup() {
      const div = document.querySelector('div.partSearchResults');
      if (div && div.querySelector('ul li')) {
          groupMarkets();
          return true;
      }
      return false;
  }

  if (!tryGroup()) {
      const obs = new MutationObserver(() => {
          if (tryGroup()) obs.disconnect();
      });
      obs.observe(document.body || document.documentElement, { childList: true, subtree: true });
  }
}
