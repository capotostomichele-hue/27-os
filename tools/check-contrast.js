#!/usr/bin/env node
// WCAG contrast of the colours of the app: 4.5:1 for text, 3:1 for fills and symbols.
//
//   node tools/check-contrast.js                         web/styles.css
//   node tools/check-contrast.js phone/web/styles.css    the phone app
//
// Exit code 1 if a pair is under its limit, or if a surface cannot be read (SUPERFICIE MANCANTE).
// - Text is `color`, and `fill` for SVG text. Its background is the one of the same rule; if there is none, the text is tried on
//   every surface of the app and the worst one counts.
// - Surfaces: the dark colours of :root (--bg, --bg2, --panel*), --glass over the 12 stops of the sky (--sky-<phase>-<n>),
//   --glass-opaque, and --glass-top over --ink and over white.
// - Text with the class on-sky has no glass behind: it is tried on the sky, from the top to 30% of its height.
// - rgba(), color-mix(... p%, transparent) and opacity are blended with what is behind. A variable that is defined again
//   outside :root is tried with each of its values.
// - Fills: the colours --t-* and --a-* on the glass, the white symbol on the icon tiles (--i-<area>-1 and -2), and --ink
//   around --red.
'use strict';
const fs = require('fs');
const path = require('path');

const SURFACES = ['bg', 'bg2', 'panel', 'panel2', 'panel3'];
const MIN = 4.5;
const MIN_FILL = 3;
const SKY_PHASES = ['notte', 'alba', 'giorno', 'tramonto'];
const SKY_STOPS = [1, 2, 3];
const ON_SKY = /\.on-sky(?![\w-])/;
const SKY_DEPTHS = [0, .1, .2, .3];   // 0 is the top
const SKY_MID = .55;                  // where the middle stop is, if the stylesheet does not say it

// #rgb or #rrggbb -> #rrggbb, otherwise null
function hex6(v) {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(v).trim());
  if (!m) return null;
  let h = m[1].toLowerCase();
  if (h.length === 3) h = h.split('').map(c => c + c).join('');
  return '#' + h;
}

function luminance(hex) {
  const h = hex6(hex);
  if (!h) return 0;
  const n = parseInt(h.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255]
    .map(v => v / 255).map(v => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function ratio(a, b) {
  const x = luminance(a), y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

function stripComments(css) { return String(css).replace(/\/\*[\s\S]*?\*\//g, ''); }

// #hex, rgb() or rgba() -> { hex, alpha }, otherwise null
function rgbaOf(v) {
  v = String(v).trim();
  const h = hex6(v);
  if (h) return { hex: h, alpha: 1 };
  const r = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/i.exec(v);
  if (!r) return null;
  const a = r[4] == null ? 1 : /%$/.test(r[4]) ? parseFloat(r[4]) / 100 : parseFloat(r[4]);
  return { hex: hexOf([+r[1], +r[2], +r[3]]), alpha: a };
}

function colorText(c) {
  if (c.alpha >= 1) return c.hex;
  return 'rgba(' + rgbOf(c.hex).join(',') + ',' + c.alpha + ')';
}

// The variables of :root, resolved: { name: '#rrggbb' or 'rgba(r,g,b,a)' }. The first value wins, so a :root inside @media does
// not replace it.
function parseRoot(css) {
  const raw = {}, out = {};
  let m;
  const re = /(?:^|(?<=[{}]))\s*:root\s*\{([^}]*)\}/g, clean = stripComments(css);
  while ((m = re.exec(clean))) decls(m[1]).forEach(([p, v]) => { if (p.indexOf('--') === 0 && !(p.slice(2) in raw)) raw[p.slice(2)] = v; });
  function resolve(name, depth) {
    if (depth > 10 || !(name in raw)) return null;
    const v = raw[name], c = rgbaOf(v);
    if (c) return colorText(c);
    const r = /^var\(\s*--([a-z0-9_-]+)\s*\)$/i.exec(v);
    return r ? resolve(r[1], depth + 1) : null;
  }
  Object.keys(raw).forEach(k => { const h = resolve(k, 0); if (h) out[k] = h; });
  return out;
}

// The declarations of a block: [[property, value]]
function decls(body) {
  const out = [];
  let depth = 0, cur = '';
  for (const ch of String(body) + ';') {
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (ch === ';' && depth === 0) {
      const i = cur.indexOf(':');
      if (i > 0) out.push([cur.slice(0, i).trim().toLowerCase(), cur.slice(i + 1).replace(/!important/i, '').trim()]);
      cur = '';
    } else cur += ch;
  }
  return out;
}

function rgbOf(hex) { const n = parseInt(hex6(hex).slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
function hexOf(rgb) { return '#' + rgb.map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join(''); }
// a, with its alpha, over b
function blend(a, alpha, b) { const x = rgbOf(a), y = rgbOf(b); return hexOf(x.map((v, i) => v * alpha + y[i] * (1 - alpha))); }

// The selectors of a list. A comma inside :is(), :where() or :not() does not split them.
function selParts(sel) {
  const out = [];
  let depth = 0, cur = '';
  for (const ch of String(sel) + ',') {
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (ch === ',' && depth === 0) { if (cur.trim()) out.push(cur.trim()); cur = ''; } else cur += ch;
  }
  return out;
}

// Icons do not count as text: .ic, .tick or an SVG shape in the last part of the selector, but not SVG text.
function isIconSelector(part) {
  const p = part.replace(/:not\([^)]*\)/g, '').trim(), last = p.split(/[\s>+~]+/).pop() || '';
  if (/^text\b/i.test(last) || /\btext\b/i.test(last.replace(/\.[\w-]+/g, ''))) return false;
  return /\.(?:[\w-]+-)?ic(?![\w-])|\.tick(?![\w-])/.test(last) || /^svg\b|^path\b|^circle\b|^rect\b|^line\b|^polyline\b/i.test(last);
}

// What can be behind the text: surfaces, glass (the 12 blends of --glass, for the fills) and the names that cannot be read.
function surfacesOf(vars) {
  const missing = [], surfaces = [], glass = [];
  const opaque = k => { const c = vars[k] ? rgbaOf(vars[k]) : null; return c && c.alpha >= 1 ? c.hex : null; };
  const any = k => (vars[k] ? rgbaOf(vars[k]) : null);
  SURFACES.forEach(k => { const h = opaque(k); if (h) surfaces.push({ name: '--' + k, hex: h }); });
  const g = any('glass'), top = any('glass-top'), op = opaque('glass-opaque'), ink = opaque('ink');
  if (!g) missing.push('--glass');
  if (!top) missing.push('--glass-top');
  if (!op) missing.push('--glass-opaque');
  if (!ink) missing.push('--ink');
  SKY_PHASES.forEach(f => SKY_STOPS.forEach(n => {
    const k = 'sky-' + f + '-' + n, h = opaque(k);
    if (!h) { missing.push('--' + k); return; }
    if (g) glass.push({ name: '--glass su --' + k, hex: blend(g.hex, g.alpha, h) });
  }));
  glass.forEach(x => surfaces.push(x));
  if (op) surfaces.push({ name: '--glass-opaque', hex: op });
  if (top && ink) surfaces.push({ name: '--glass-top su --ink', hex: blend(top.hex, top.alpha, ink) });
  if (top) surfaces.push({ name: '--glass-top su #ffffff', hex: blend(top.hex, top.alpha, '#ffffff') });
  return { surfaces, missing, glass };
}

// The colours of the sky behind on-sky text, in each phase
function skyPointsOf(css, vars) {
  const m = /var\(\s*--sky-mid\s*\)\s+([\d.]+)%/.exec(stripComments(css)), mid = m ? parseFloat(m[1]) / 100 : SKY_MID, out = [];
  SKY_PHASES.forEach(f => {
    const s = SKY_STOPS.map(n => vars['sky-' + f + '-' + n] && rgbaOf(vars['sky-' + f + '-' + n]));
    if (s.some(c => !c)) return;
    SKY_DEPTHS.forEach(h => out.push({ name: 'cielo ' + f + ' al ' + Math.round(h * 100) + '%',
      hex: h <= mid ? blend(s[1].hex, mid ? h / mid : 1, s[0].hex) : blend(s[2].hex, (h - mid) / (1 - mid), s[1].hex) }));
  });
  return out;
}

// Every pair, the worst first: [{ text, bg, ratio, selector, ok, kind, min }], with skipped, surfaces and missing.
function check(css) {
  const clean = stripComments(css), vars = parseRoot(clean);
  const S = surfacesOf(vars), surfaces = S.surfaces, missing = S.missing.slice(), sky = skyPointsOf(clean, vars);
  const dark = surfaces.filter(s => SURFACES.indexOf(s.name.slice(2)) >= 0).map(s => s.hex);
  const alt = {}; // values given to a variable outside :root

  let m, re = /([^{}]+)\{([^{}]*)\}/g;
  while ((m = re.exec(clean))) {
    if (/^\s*:root\s*$/.test(m[1])) continue;
    decls(m[2]).forEach(([p, v]) => { if (p.indexOf('--') === 0) (alt[p.slice(2)] = alt[p.slice(2)] || []).push(v); });
  }
  const skipped = [];
  // A value -> [{ name, hex, alpha }], more than one if a variable has more values, null if it cannot be computed
  function colors(v, depth) {
    v = String(v).trim();
    if ((depth || 0) > 10) return null;
    const h = hex6(v);
    if (h) return [{ name: h, hex: h, alpha: 1 }];
    let r = /^var\(\s*--([a-z0-9_-]+)\s*(?:,([\s\S]*))?\)$/i.exec(v);
    if (r) {
      const out = [];
      const c = vars[r[1]] ? rgbaOf(vars[r[1]]) : null;
      if (c) out.push({ name: '--' + r[1], hex: c.hex, alpha: c.alpha });
      (alt[r[1]] || []).forEach(x => (colors(x, (depth || 0) + 1) || []).forEach(c => out.push({ name: '--' + r[1] + '=' + c.name, hex: c.hex, alpha: c.alpha })));
      if (!c && r[2]) (colors(r[2], (depth || 0) + 1) || []).forEach(x => out.push(x));
      return out.length ? out : null;
    }
    const c = rgbaOf(v);
    if (c) return [{ name: v, hex: c.hex, alpha: c.alpha }];
    r = /^color-mix\(\s*in\s+srgb\s*,\s*(.+?)\s+([\d.]+)%\s*,\s*(.+?)\s*\)$/i.exec(v);
    if (r) {
      const a = colors(r[1], (depth || 0) + 1), p = parseFloat(r[2]) / 100;
      if (!a) return null;
      if (/^transparent$/i.test(r[3])) return a.map(c => ({ name: v, hex: c.hex, alpha: c.alpha * p }));
      const b = colors(r[3], (depth || 0) + 1);
      if (!b) return null;
      const out = [];
      a.forEach(x => b.forEach(y => { const X = rgbOf(x.hex), Y = rgbOf(y.hex); out.push({ name: v, hex: hexOf(X.map((c, i) => c * p + Y[i] * (1 - p))), alpha: 1 }); }));
      return out;
    }
    return null;
  }
  const seen = {}, list = [];
  function add(t, b, sel) {
    const fg = t.alpha < 1 ? blend(t.hex, t.alpha, b.hex) : t.hex;
    const key = t.name + '|' + t.alpha + '|' + b.name;
    if (seen[key]) return;
    const q = ratio(fg, b.hex);
    seen[key] = true;
    list.push({ text: t.name + (t.alpha < 1 ? ' (alfa ' + Math.round(t.alpha * 100) / 100 + ')' : ''), bg: b.name, ratio: Math.round(q * 100) / 100, selector: sel, ok: q >= MIN, kind: 'testo', min: MIN });
  }
  function addFill(name, hex, b) {
    const q = ratio(hex, b.hex);
    list.push({ text: name, bg: b.name, ratio: Math.round(q * 100) / 100, selector: ':root', ok: q >= MIN_FILL, kind: 'riempimento', min: MIN_FILL });
  }
  re = /([^{}]+)\{([^{}]*)\}/g;
  while ((m = re.exec(clean))) {
    const sel = m[1].replace(/\s+/g, ' ').trim();
    if (/^:root$/i.test(sel) || /^@/.test(sel) || /^(from|to|\d+%)$/i.test(sel)) continue;
    const all = selParts(sel).filter(x => !isIconSelector(x));
    if (!all.length) continue;
    const ds = decls(m[2]);
    let col = null, bg = null, opacity = 1, fill = null, texty = false;
    ds.forEach(([p, v]) => {
      if (p === 'color') col = v;
      else if (p === 'fill') fill = v;
      else if (p === 'background' || p === 'background-color') bg = v;
      else if (p === 'opacity' && /^[\d.]+$/.test(v)) opacity = parseFloat(v) === 0 ? 1 : parseFloat(v); // 0 is a hidden state
      else if (/^font(-size|-family|-weight)?$/.test(p)) texty = true;
    });
    if (col == null && fill != null && (texty || all.some(x => /(^|[\s>])text\b/i.test(x)))) col = fill;
    if (col == null || /^(inherit|currentcolor|transparent|initial|unset)$/i.test(col.trim())) continue;
    const ts = colors(col);
    // each selector of the list on its own background
    [[all.filter(x => !ON_SKY.test(x)), surfaces], [all.filter(x => ON_SKY.test(x)), sky]].forEach(([parts, under]) => {
      if (!parts.length) return;
      const shown = parts.join(', ');
      if (!ts) {
        skipped.push({ selector: shown, value: col.trim() });
        if (under === sky) list.push({ text: col.trim(), bg: 'cielo', ratio: 0, selector: shown, ok: false, kind: 'testo', min: MIN });
        return;
      }
      ts.forEach(t0 => {
        const t = { name: t0.name, hex: t0.hex, alpha: t0.alpha * opacity };
        const bs = bg != null ? colors(bg) : null;
        if (bs && bs.every(b => b.alpha === 1)) { bs.forEach(b => add(t, b, shown)); return; }
        if (bs) { bs.forEach(b => under.forEach(s => add(t, { name: b.name + ' su ' + s.name, hex: blend(b.hex, b.alpha, s.hex) }, shown))); return; }
        // text with the colour of a dark surface sits on a light fill
        if (under !== sky && t.alpha === 1 && (dark.indexOf(t.hex) >= 0 || luminance(t.hex) < 0.02)) { const ink = vars.ink && rgbaOf(vars.ink); if (ink) add(t, { name: '--ink', hex: ink.hex }, shown); }
        else under.forEach(s => add(t, s, shown));
      });
    });
  }
  Object.keys(vars).forEach(k => {
    const n = /^i-([a-z]+)-1$/.exec(k), a = n && rgbaOf(vars[k]), b = n && vars['i-' + n[1] + '-2'] && rgbaOf(vars['i-' + n[1] + '-2']), ink = vars.ink && rgbaOf(vars.ink);
    if (a && b && ink) addFill('--ink (simbolo)', ink.hex, { name: 'riquadro --i-' + n[1], hex: blend(a.hex, .5, b.hex) });
  });
  if (S.glass.length) {
    Object.keys(vars).filter(k => /^[at]-/.test(k)).forEach(k => {
      const c = rgbaOf(vars[k]);
      if (c && c.alpha >= 1) S.glass.forEach(g => addFill('--' + k, c.hex, g));
    });
    const red = vars.red && rgbaOf(vars.red), ink = vars.ink && rgbaOf(vars.ink), track = vars.track && rgbaOf(vars.track);
    if (red && ink) {
      addFill('--ink (bordo)', ink.hex, { name: '--red', hex: red.hex });
      if (!track) missing.push('--track');
      else S.glass.forEach(g => addFill('--ink (bordo)', ink.hex, { name: '--track su ' + g.name, hex: blend(track.hex, track.alpha, g.hex) }));
    }
  } else if (vars.red && !vars.track) missing.push('--track');
  const out = list.sort((a, b) => a.ratio - b.ratio);
  out.skipped = skipped;
  out.surfaces = surfaces;
  out.missing = missing;
  return out;
}

if (require.main === module) {
  const file = process.argv[2] || path.join(__dirname, '..', 'web', 'styles.css');
  const list = check(fs.readFileSync(file, 'utf8'));
  list.forEach(o => {
    console.log((o.ok ? 'OK   ' : 'FAIL ') + (o.kind === 'riempimento' ? 'riempimento ' : '') + o.text + ' su ' + o.bg + '  ' + o.ratio.toFixed(2) + ':1' +
      (o.ok ? '' : ' (es. ' + o.selector.slice(0, 60) + ')'));
  });
  list.skipped.forEach(o => console.log('SALTO ' + o.value + ' (non calcolabile; ' + o.selector.slice(0, 60) + ')'));
  list.missing.forEach(n => console.log('SUPERFICIE MANCANTE: ' + n));
  const bad = list.filter(o => !o.ok).length;
  console.log('Contrasto: ' + list.length + ' coppie su ' + list.surfaces.length + ' superfici, ' + bad + ' sotto la soglia (testo ' + MIN +
    ':1, riempimenti ' + MIN_FILL + ':1)' + (list.skipped.length ? ', ' + list.skipped.length + ' colori non calcolabili' : '') +
    (list.missing.length ? ', ' + list.missing.length + ' superfici mancanti' : ''));
  process.exitCode = bad || list.missing.length ? 1 : 0;
}

module.exports = { luminance, ratio, parseRoot, check, isIconSelector, selParts, surfacesOf, skyPointsOf };
