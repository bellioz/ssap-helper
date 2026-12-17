/*
 * Shared idempotent <style> helpers for content scripts.
 * Loaded before gate.js, option-search.js/decvin.js and bimmerwork.js;
 * exposes self.__ROE_STYLE = { ensure(id, css), remove(id), toggle(id, css, on) }.
 */

(function (global) {
  'use strict';

  function ensure(id, css) {
    if (!css) return null;
    var el = document.getElementById(id);
    if (el) return el;
    el = document.createElement('style');
    el.id = id;
    el.textContent = css;
    (document.head || document.documentElement).appendChild(el);
    return el;
  }

  function remove(id) {
    var el = document.getElementById(id);
    if (el && el.parentNode) el.parentNode.removeChild(el);
  }

  function toggle(id, css, on) {
    if (on) return ensure(id, css);
    remove(id);
    return null;
  }

  global.__ROE_STYLE = {
    ensure: ensure,
    remove: remove,
    toggle: toggle
  };
})(self);
