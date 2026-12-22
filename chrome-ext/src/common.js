/*
 * SSAP Helper ? ????????? ???????-??????? realoem.com.
 *
 * build.ps1 ????????? common.js + market.js + showparts.js ? ????
 * IIFE ?????? content.js (?????????? ?????? data-roe-catalog).
 */

var IS_PARTSXREF = /\/partxref/i.test(location.pathname);
var IS_SHOWPARTS = /\/showparts/i.test(location.pathname);

var VERSION = '6.3.12';

/* ══════════════════════════════════════════════════════════════════════
 * Общее для модулей: стили и буфер обмена
 * ══════════════════════════════════════════════════════════════════════ */

// Идемпотентная вставка CSS: повторный вызов с тем же id ничего не делает
function addStyle(id, css) {
  if (document.getElementById(id)) return;
  var el = document.createElement('style');
  el.textContent = css;
  (document.head || document.documentElement).appendChild(el);
  el.id = id;
}

function legacyCopy(text) {
  var ta;
  try {
    ta = document.createElement('textarea');
    ta.className = 'roec-tmp';
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;top:-1000px;left:-1000px;opacity:0';
    document.body.appendChild(ta);
    ta.select();
    ta.setSelectionRange(0, text.length);
    return document.execCommand('copy');
  } catch (e) {
    return false;
  } finally {
    if (ta && ta.parentNode) ta.parentNode.removeChild(ta);
  }
}

// Возвращает true, если Clipboard API доступен и попытка записи запущена.
function writeWithClipboardApi(text, finish) {
  if (!navigator.clipboard || !navigator.clipboard.writeText) return false;
  try {
    var p = navigator.clipboard.writeText(text);
    if (p && typeof p.then === 'function') {
      p.then(function () { finish(true); }, function () { finish(false); });
    } else {
      finish(true);
    }
  } catch (e) {
    finish(false);
  }
  return true;
}

// Clipboard API → execCommand.
// Если браузер не ответил (нет разрешения/фокуса), через 1,5 с пробуем запасной способ.
function copyToClipboard(text) {
  return new Promise(function (resolve, reject) {
    var settled = false;
    var timer = null;

    function finish(clipboardOk) {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      if (clipboardOk || legacyCopy(text)) resolve();
      else reject(new Error('clipboard'));
    }

    if (writeWithClipboardApi(text, finish)) {
      if (!settled) timer = setTimeout(function () { finish(false); }, 1500);
      return;
    }
    finish(false);
  });
}
