/*
 * Standard IAB / ad-network slot sizes and tolerance matching, shared by
 * gate.js (isolated world: ad report) and ads.js (MAIN world: placeholder
 * sweep). Chrome loads content scripts per world, so the manifest includes
 * this file in both worlds; each gets its own copy of the helper.
 */

(function (global) {
  'use strict';

  var SIZES = [
    [300, 250], [300, 600], [336, 280], [728, 90],
    [970, 90], [970, 250], [320, 100], [320, 50], [160, 600]
  ];

  global.__RO_AD_SIZE = {
    sizes: SIZES,
    matches: function (width, height) {
      for (var i = 0; i < SIZES.length; i++) {
        if (Math.abs(width - SIZES[i][0]) <= 8 &&
            Math.abs(height - SIZES[i][1]) <= 8) return true;
      }
      return false;
    }
  };
})(self);
