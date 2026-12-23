/*
 * Photos of the exercises (global GYM_PHOTOS). None is included: an icon stands in their place.
 * To use your own, put three WebP files in phone/web/ex/ for each exercise, named after its id in gym-catalog.js:
 *   c001.webp      small and square, 144 x 144
 *   c001-0.webp    start of the movement, 480 x 320
 *   c001-1.webp    end of the movement, 480 x 320
 * then add the id to IDS and publish again with setup.sh. The page is public: use only photos you may publish.
 */
(function (root) {
  'use strict';

  var IDS = []; // for example ['c001', 'c074']

  var GYM_PHOTOS = {};
  IDS.forEach(function (id) { GYM_PHOTOS[id] = 1; });

  if (typeof module !== 'undefined' && module.exports) module.exports = GYM_PHOTOS;
  if (root) root.GYM_PHOTOS = GYM_PHOTOS;
})(typeof window !== 'undefined' ? window : null);
