

(function (root, DATA) {
  'use strict';

  DATA = DATA || {};
  var uid = 0;
  function attrEsc(s) { return String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;'); }
  function a11y(opts) {
    return opts.title ? ' role="img" aria-label="' + attrEsc(opts.title) + '"' : ' aria-hidden="true"';
  }

  var FALLBACK = 'xp';
  function has(key) { return Object.prototype.hasOwnProperty.call(DATA, key); }
  function svg(key, opts) {
    opts = opts || {};
    var d = DATA[has(key) ? key : FALLBACK] || { vb: 512, body: '' };
    var size = opts.size ? ' width="' + opts.size + '" height="' + opts.size + '"' : '';
    return '<svg class="ic gi gi-' + (has(key) ? key : FALLBACK) + (opts.cls ? ' ' + opts.cls : '') + '" viewBox="0 0 ' + d.vb + ' ' + d.vb + '"' + size +
      ' fill="currentColor"' + a11y(opts) + ' focusable="false">' + (opts.title ? '<title>' + attrEsc(opts.title) + '</title>' : '') + d.body + '</svg>';
  }

  function inner(key, cx, cy, s, fill) {
    var d = DATA[has(key) ? key : FALLBACK] || { vb: 512, body: '' }, k = s / d.vb;
    return '<g transform="translate(' + (cx - s / 2).toFixed(2) + ' ' + (cy - s / 2).toFixed(2) + ') scale(' + k.toFixed(5) + ')" fill="' + fill + '">' + d.body + '</g>';
  }

  var UI = {
    flame: 'serie', shield: 'scudo', shieldEmpty: 'scudo', star: 'giornata-piena', sparkle: 'giornata-piena',
    trophy: 'trofeo', timer: 'cronometro', palm: 'vacanza', medal: 'medaglia', cal: 'calendario',
    comeback: 'serie', chart: 'andamento', bell: 'campanella', folder: 'diario', helmet: 'personaggio', crown: 'corona',
    level: 'livello', relapse: 'da-capo', week: 'trofeo', year: 'trofeo-alloro', grid: 'calendario', sun: 'giornata-piena',
    xp: 'xp', troppo: 'troppo', iphone: 'iphone',
    mac: 'mac', vetro: 'acqua', animazioni: 'xp',

    sliders: 'impostazioni', question: 'info', note: 'nota', sound: 'suono', soundOff: 'muto', link: 'collega', project: 'progetto',

    moon: 'sonno', screen: 'schermi', gym: 'palestra', pulse: 'hp', steps: 'passi', battery: 'xp', backup: 'copie', data: 'dati',

    fork: 'nutrizione', protein: 'proteine', kcal: 'kcal', micro: 'integratori',
    mealColazione: 'pasto-colazione', mealPranzo: 'pasto-pranzo', mealCena: 'pasto-cena', mealSpuntini: 'pasto-spuntini'
  };
  var GLYPH = {
    chevL: '‹', chevR: '›', check: '✓', x: '✕', plus: '+', trash: '✕', up: '↑', down: '↓', play: '▶', stop: '■',
    skip: '↷', download: '↓', upload: '↑', alert: '!',
    lock: '•', refresh: '↻', restore: '↺', copy: '⧉', search: '⌕',
    pause: '❚❚', expand: '⤢'
  };
  function glyph(name, opts) {
    opts = opts || {};
    return '<span class="ic glyph g-' + name + (opts.cls ? ' ' + opts.cls : '') + '"' +
      (opts.size ? ' style="width:' + opts.size + 'px;height:' + opts.size + 'px"' : '') + a11y(opts) + '><b>' + GLYPH[name] + '</b></span>';
  }
  function ui(name, opts) {
    if (Object.prototype.hasOwnProperty.call(GLYPH, name)) return glyph(name, opts);
    var o = opts ? Object.assign({}, opts) : {};
    if (name === 'shieldEmpty') o.cls = (o.cls ? o.cls + ' ' : '') + 'empty';
    return svg(UI[name] || (has(name) ? name : FALLBACK), o);
  }

  function mood(n, opts) {
    n = Math.max(1, Math.min(5, Math.round(n || 3)));
    opts = opts || {};
    return '<span class="ic mood-n m' + n + (opts.cls ? ' ' + opts.cls : '') + '" aria-hidden="true">' + svg('umore-' + n) + '</span>';
  }

  var TIER = {
    bronzo: { hi: '#f6d3b4', mid: '#cd8f62', lo: '#7d4724', ink: '#431f0b' },
    argento: { hi: '#ffffff', mid: '#c3cad6', lo: '#7b8595', ink: '#28303d' },
    oro: { hi: '#fff0bd', mid: '#f3bf42', lo: '#a66b0a', ink: '#4a2d00' },
    diamante: { hi: '#f1fcff', mid: '#8edaf3', lo: '#2c86b6', ink: '#06324a' },
    grigio: { hi: '#ffffff', mid: '#4c545d', lo: '#4c545d', ink: '#ffffff' }
  };
  var TIER_ICON = { bronzo: 'medaglia', argento: 'trofeo', oro: 'trofeo-alloro', diamante: 'trofeo-diamante' };
  var MEDAL_ART = {
    first_full: { ic: 'giornata-piena', n: '' },
    streak7: { ic: 'serie', n: '7' },
    streak30: { ic: 'serie', n: '30' },
    streak100: { ic: 'serie', n: '100' },
    weigh30: { ic: 'peso', n: '30' },
    legs10: { ic: 'palestra', n: '10' },
    study100: { ic: 'studio', n: '100' },
    clean30: { ic: 'evitare', n: '30' },
    clean100: { ic: 'evitare', n: '100' },
    week100: { ic: 'calendario', n: '7/7' },
    month80: { ic: 'calendario', n: '80%' },
    comeback10: { ic: 'hp', n: '10' },

    protein7: { ic: 'proteine', n: '7' }, protein30: { ic: 'proteine', n: '30' }, protein90: { ic: 'proteine', n: '90' }, protein180: { ic: 'proteine', n: '180' },
    diary14: { ic: 'nutrizione', n: '14' }, diary60: { ic: 'nutrizione', n: '60' }, diary150: { ic: 'nutrizione', n: '150' }, diary300: { ic: 'nutrizione', n: '300' },
    micro5: { ic: 'integratori', n: '5' }, micro20: { ic: 'integratori', n: '20' }, micro60: { ic: 'integratori', n: '60' }, micro120: { ic: 'integratori', n: '120' }
  };
  function medal(id, tier, earned, opts) {
    opts = opts || {};
    tier = TIER[tier] && tier !== 'grigio' ? tier : 'bronzo';
    var p = TIER[earned ? tier : 'grigio'], k = 'm' + (++uid), art = MEDAL_ART[id] || { ic: 'xp', n: '' };
    var size = opts.size || 64, n = art.n, cy = n ? 29.5 : 33, s = n ? 25 : 30, w = n ? 11 + n.length * 5.6 : 0, plate = 'x="' + (32 - w / 2).toFixed(1) + '" y="49.5" width="' + w.toFixed(1) + '" height="13.5" rx="6.75"';
    var grad = function (id, stops) {
      return '<linearGradient id="' + k + id + '" x1="0" y1="0" x2="0" y2="1">' + stops.map(function (c, i) { return '<stop offset="' + (i / (stops.length - 1)) + '" stop-color="' + c + '"/>'; }).join('') + '</linearGradient>';
    };

    var defs = '<defs>' + grad('g', [p.hi, p.mid, p.lo]) + grad('f', [p.lo, p.mid, p.hi]) + grad('t', [p.hi, p.mid]) +
      '<mask id="' + k + 'k"><path d="M0 0h64v64H0z" fill="#fff"/><circle cx="53" cy="11" r="11.6" fill="#000"/>' + (n ? '<rect ' + plate + ' fill="#000" stroke="#000" stroke-width="4"/>' : '') + '</mask></defs>';
    var coin = earned
      ? '<circle cx="32" cy="32" r="29.5" fill="url(#' + k + 'g)"/><circle cx="32" cy="32" r="25.2" fill="url(#' + k + 'f)"/>' +
        '<circle cx="32" cy="32" r="24.4" fill="' + p.mid + '" fill-opacity=".62"/>' +
        inner(TIER_ICON[tier], 32, cy + 0.9, s, '#fff" fill-opacity=".45') + inner(TIER_ICON[tier], 32, cy, s, p.ink)
      : '<circle cx="32" cy="32" r="28.7" fill="#fff" fill-opacity=".08" stroke="#fff" stroke-opacity=".34" stroke-width="1.6"/>' +
        '<circle cx="32" cy="32" r="24.4" fill="none" stroke="#fff" stroke-opacity=".12" stroke-width="1"/>' + inner(TIER_ICON[tier], 32, cy, s, '#fff" fill-opacity=".58');

    var badge = '<g class="medal-b gi-' + (has(art.ic) ? art.ic : FALLBACK) + '"><circle cx="53" cy="11" r="9.4" fill="' + (earned ? p.ink : p.mid) + '"/>' + inner(art.ic, 53, 11, 12.4, '#fff') + '</g>';
    var num = n ? '<rect class="medal-n" ' + plate + ' fill="' + (earned ? 'url(#' + k + 't)' : p.mid) + '"/>' +
      '<text x="32" y="59.7" text-anchor="middle" font-size="9.6" font-weight="700" fill="' + p.ink + '" font-family="ui-rounded,-apple-system,BlinkMacSystemFont,system-ui,sans-serif">' + n + '</text>' : '';
    return '<svg class="medal' + (earned ? ' earned' : ' locked') + ' tier-' + tier + (opts.cls ? ' ' + opts.cls : '') + '" viewBox="0 0 64 64" width="' + size + '" height="' + size + '"' +
      a11y(opts) + ' focusable="false">' + defs + '<g mask="url(#' + k + 'k)">' + coin + '</g>' + badge + num + '</svg>';
  }

  var CHAPTER_ICONS = ['cap-sisifo', 'cap-achille', 'cap-ercole', 'cap-alessandro', 'cap-napoleone', 'cap-nietzsche', 'cap-tu'];
  var ROMAN_LOCAL = [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'],
    [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
  function romanLocal(n) {
    var out = '';
    for (var i = 0; i < ROMAN_LOCAL.length; i++) while (n >= ROMAN_LOCAL[i][0]) { out += ROMAN_LOCAL[i][1]; n -= ROMAN_LOCAL[i][0]; }
    return out;
  }

  function levelTier(n) { return n >= 20 ? 'diamante' : n >= 13 ? 'oro' : n >= 7 ? 'argento' : 'bronzo'; }
  function level(n, opts) {
    opts = opts || {};
    n = Math.max(1, Math.min(3999, Math.floor(+n) || 1));
    var size = opts.size || 56;
    var c = Math.min(CHAPTER_ICONS.length, Math.ceil(Math.max(1, n) / 10)), k = n - 10 * (c - 1), s = romanLocal(k);
    var fs = s.length <= 2 ? 22 : s.length === 3 ? 18 : s.length === 4 ? 15 : 12;
    return '<svg class="lvcrest' + (opts.current ? ' current' : '') + '" viewBox="0 0 64 64" width="' + size + '" height="' + size + '" aria-hidden="true" focusable="false">' +
      '<path class="lv-rule" d="M32 3l25 14.5v29L32 61 7 46.5v-29z" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round"/>' +
      '<path class="lv-fill" d="M32 9.5l19.4 11.2v22.6L32 54.5 12.6 43.3V20.7z"/>' +
      (size >= 40 ? inner(CHAPTER_ICONS[c - 1], 32, 30, 34, 'currentColor" fill-opacity=".18') : '') +
      '<text class="lv-num" x="32" y="' + (fs >= 22 ? 40 : fs >= 18 ? 38.5 : fs >= 15 ? 37.5 : 36.5) + '" text-anchor="middle" font-size="' + fs +
      '" fill="currentColor" font-family="ui-rounded,-apple-system,BlinkMacSystemFont,system-ui,sans-serif" font-weight="600">' + s + '</text>' +
      '</svg>';
  }

  function habitKeys() {
    return Object.keys(DATA).filter(function (k) { return k.indexOf('area-') !== 0 && k.indexOf('umore-') !== 0; }).sort();
  }

  var ICONS = {
    habit: function (key, opts) { return svg(key, opts); },
    area: function (id, opts) { return svg('area-' + id, opts); },
    game: function (key, opts) { return svg(key, opts); },
    ui: ui,
    medal: medal,
    mood: mood,
    level: level,
    levelTier: levelTier,
    CHAPTER_ICONS: CHAPTER_ICONS.slice(),
    habitKeys: habitKeys,
    has: function (kind, key) {
      if (kind === 'area') return has('area-' + key);
      if (kind === 'ui') return !!(UI[key] || GLYPH[key]);
      return has(key);
    },
    keys: function () { return Object.keys(DATA); }
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = ICONS;
  if (root) root.ICONS = ICONS;
})(typeof window !== 'undefined' ? window : null,
   typeof window !== 'undefined' ? window.ICON_DATA : require('./icon-data.js'));
