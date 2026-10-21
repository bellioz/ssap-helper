// ==UserScript==
// @name         RealOEM Delink Option Codes
// @namespace    http://realoem.com/
// @version      1.0
// @run-at       document-idle
// @description  Replaces SXXXA option links (S202A, S206A, ...) with plain text on showparts pages
// @author       You
// @match        https://www.realoem.com/bmw/*/showparts*
// @grant        none
// ==/UserScript==

(function() {
    'use strict';

    function delink(root) {
        const links = (root || document).querySelectorAll
            ? (root || document).querySelectorAll('a.opt-code, a[href*="/options?code="]')
            : [];
        for (const a of links) {
            // Заменяем ссылку обычным текстом, сохраняя код опции (S202A и т.д.)
            // Хвосты вида "=No" / "=Yes" лежат в соседнем текстовом узле, их не трогаем.
            a.replaceWith(document.createTextNode(a.textContent));
        }
    }

    delink(document);

    // На случай динамической подгрузки / перерисовки таблицы
    const obs = new MutationObserver((mutations) => {
        for (const m of mutations) {
            for (const node of m.addedNodes) {
                if (node.nodeType !== 1) continue;
                if (node.matches && (node.matches('a.opt-code, a[href*="/options?code="]'))) {
                    node.replaceWith(document.createTextNode(node.textContent));
                } else if (node.querySelectorAll) {
                    delink(node);
                }
            }
        }
    });
    obs.observe(document.body, { childList: true, subtree: true });
})();
