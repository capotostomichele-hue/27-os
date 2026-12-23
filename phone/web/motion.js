

(function (root) {
  'use strict';
  var PRESET = {
    mac: { step: 40, dur: 760, cap: 8, total: 1100, num: 960, count: true, rise: 18, ease: 'cubic-bezier(.22,1,.36,1)' },

    phone: { step: 32, dur: 720, cap: 8, total: 960, num: 820, count: false, rise: 22, ease: 'cubic-bezier(.22,1,.36,1)' }
  };
  var SIDE = 40, MAX_CARDS = 60, MAX_ITEMS = 160;

  function ease(p) { return p <= 0 ? 0 : p >= 1 ? 1 : 1 - Math.pow(1 - p, 4); }

  function stagger(n, o) {
    o = o || PRESET.mac;
    var last = Math.max(0, Math.min(o.cap, Math.floor((o.total - o.dur) / o.step))), out = [];
    for (var i = 0; i < n; i++) out.push(Math.min(i, last) * o.step);
    return out;
  }

  function innerDelay(cardDelay, o) { return Math.max(0, Math.min(cardDelay || 0, o.total - o.num)); }

  var NUM = /^([^\d]*?)([+\-−]?)(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d+))?([^\d]*)$/;
  var MONTHS = 'gen|feb|mar|apr|mag|giu|lug|ago|set|ott|nov|dic';
  var DATEY = new RegExp('^\\s*[:/°^]|^\\s*(?:' + MONTHS + ')[a-z]*\\.?(?:\\s|$)|^\\s*e lode', 'i');
  var TIMEY = /(?:^|\s)(?:ore|alle|dalle|entro|fino|lun|mar|mer|gio|ven|sab|dom|luned[iì]|marted[iì]|mercoled[iì]|gioved[iì]|venerd[iì]|sabato|domenica)\.?\s*$|[:/]\s*$/i;
  function numFormat(text) {
    var s = String(text === null || text === undefined ? '' : text), m = NUM.exec(s);
    if (!m || DATEY.test(m[5]) || TIMEY.test(m[1])) return null;
    var int = m[3].replace(/\./g, ''), grouped = m[3].indexOf('.') > 0, dec = m[4] ? m[4].length : 0;
    if (int.length > 1 && int.charAt(0) === '0') return null;
    if (!grouped && !dec && /^(19|20)\d\d$/.test(int) && !m[5].trim()) return null;
    var value = +(int + (dec ? '.' + m[4] : ''));
    if (!(value > 0) || int.length > 9) return null;
    return { text: s, pre: m[1], sign: m[2], value: value, dec: dec, grouped: grouped, suf: m[5] };
  }

  function numFrame(f, p) {
    if (p >= 1) return f.text;
    var parts = (f.value * Math.max(0, p)).toFixed(f.dec).split('.');
    var int = f.grouped ? parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, '.') : parts[0];
    return f.pre + f.sign + int + (f.dec ? ',' + parts[1] : '') + f.suf;
  }

  function nearest(boxes, x, y) {
    var best = -1, bx = Infinity, by = Infinity;
    boxes.forEach(function (b, i) {
      if (!b) return;
      var dx = x < b.left ? b.left - x : x > b.right ? x - b.right : 0, dy = y < b.top ? b.top - y : y > b.bottom ? y - b.bottom : 0;
      if (dx < bx - 0.5 || (Math.abs(dx - bx) <= 0.5 && dy < by)) { best = i; bx = dx; by = dy; }
    });
    return best;
  }

  function tipPlace(a, w, h, W, H) {
    var x = Math.max(8, Math.min(W - w - 8, (a.left + a.right) / 2 - w / 2)), y = a.top - h - 8;
    if (y < 8) y = Math.min(H - h - 8, a.bottom + 8);
    return { x: Math.round(x), y: Math.round(Math.max(8, y)) };
  }

  var CSS = ':root{--mo:1}' +
    '.mo-n{-webkit-text-fill-color:transparent;font-variant-numeric:tabular-nums}' +
    '.mo-n.mo-rel{position:relative}.mo-n.mo-ib{display:inline-block}' +
    '.mo-n::after{content:attr(data-mo-f);content:attr(data-mo-f)/"";position:absolute;inset:0;padding:inherit;box-sizing:border-box;' +
    'white-space:nowrap;pointer-events:none;-webkit-text-fill-color:currentColor}' +
    '.ring-txt .mo-n::after{text-align:center}' +
    '.mo-tip{position:fixed;left:0;top:0;z-index:97;max-width:min(280px,calc(100vw - 16px));padding:7px 11px;border-radius:10px;' +
    'background:var(--glass-opaque,#1a2436);border:1px solid var(--glass-line,rgba(255,255,255,.16));color:var(--ink,#f3efe7);' +
    'font-size:14px;font-weight:600;line-height:1.35;white-space:pre-line;font-variant-numeric:tabular-nums;pointer-events:none;' +
    'box-shadow:0 8px 24px rgba(0,0,0,.35)}' +
    '.mo-tip[hidden]{display:none}' +
    'svg.chart:focus-visible,[data-tips]:focus-visible,[data-tip]:focus-visible{outline:2px solid var(--ink,#f3efe7);outline-offset:3px;border-radius:6px}';

  function ensureCss(doc) {
    if (doc.getElementById('mo-css')) return;
    if (root.getComputedStyle(doc.documentElement).getPropertyValue('--mo').trim()) return;
    var st = doc.createElement('style');
    st.id = 'mo-css'; st.textContent = CSS;
    doc.head.appendChild(st);
  }

  function allowed(settingOn) {
    if (settingOn === false || !root || !root.document) return false;
    if (root.document.visibilityState === 'hidden') return false;
    return !(root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }
  var SKIP = '[data-mo="skip"],[hidden],#focusView,.fv,#gym';

  var AUTO_NUM = '.kpi-num,.body-num b,.ring-txt b,.mtile b,.th-k b,.waist-big b,.gi-ring b,.sl-ring b';
  var NO_NUM = '#view-universita,#sec-exams,input,button,select,textarea,[contenteditable],[aria-live],[role="timer"],[data-timer-text]';
  var AUTO_RING = '.ring-fg,.ring-edge,.gi-fg,.gi-edge,.sl-fg';
  var AUTO_BAR = '.bar>i,.mini-bar>i,.nm-bar>i,.fz-bar>i,.o-bar>i,.gi-bar>i';
  var AUTO_VBAR = 'svg.chart rect.bbar,svg.chart rect.sbar,svg.chart rect.bbrange,svg.chart rect[fill^="url(#"]';
  var AUTO_LINE = 'svg.chart path.line';
  var GROUP = '.cols,.o-below,.tiles,[data-mo="group"]';
  var runs = [];

  function all(el, sel) { return Array.prototype.slice.call(el.querySelectorAll(sel)); }
  function skipped(el, extra) { return !!el.closest(SKIP + (extra ? ',' + extra : '')); }

  function cardsOf(el, out, depth) {
    Array.prototype.forEach.call(el.children, function (c) {
      if (out.length >= MAX_CARDS || /^(SCRIPT|STYLE|TEMPLATE)$/.test(c.tagName) || c.matches(SKIP) || !c.getClientRects().length) return;
      var mark = c.getAttribute('data-mo');
      var open = mark !== 'card' && depth < 4 && c.children.length && (c.matches(GROUP) || (!c.classList.contains('card') && all(c, '.card,[data-mo="card"]').length > 1));
      if (open) cardsOf(c, out, depth + 1); else out.push(c);
    });
    return out;
  }
  function finish(run) {
    if (run.done) return;
    run.done = true;
    clearTimeout(run.timer);
    if (run.raf) root.cancelAnimationFrame(run.raf);
    run.anims.forEach(function (a) { try { a.cancel(); } catch (e) {  } });
    run.nums.forEach(clearNum);
    runs = runs.filter(function (r) { return r !== run; });
  }
  function clearNum(n) {
    n.el.classList.remove('mo-n', 'mo-rel', 'mo-ib');
    if (n.bare) n.el.removeAttribute('class');
    n.el.removeAttribute('data-mo-f');
  }

  function cancel(el) {
    runs.slice().forEach(function (r) { if (!el || r.root === el || el.contains(r.root) || r.root.contains(el)) finish(r); });
  }

  function enter(el, opts) {
    opts = opts || {};
    if (el) cancel(el);
    if (!el || !el.isConnected || !allowed(opts.on)) return false;
    try { return start(el, opts); } catch (e) { cancel(el); return false; }
  }
  function start(el, opts) {
    var o = opts.phone ? PRESET.phone : PRESET.mac, auto = opts.auto !== false, doc = el.ownerDocument;
    ensureCss(doc);
    var run = { root: el, anims: [], nums: [], done: false, timer: 0, raf: 0 };
    runs.push(run);
    run.timer = setTimeout(function () { finish(run); }, o.total + 150);
    function play(node, frames, delay, dur, easing) {
      if (typeof node.animate !== 'function') return;

      run.anims.push(node.animate(frames, { delay: delay, duration: dur, easing: easing || o.ease, fill: 'backwards' }));
    }
    function pickAll(mark, sel) {
      return all(el, '[data-mo="' + mark + '"]' + (auto && sel ? ',' + sel : '')).filter(function (n) { return !skipped(n); }).slice(0, MAX_ITEMS);
    }
    var cards = opts.cards ? all(el, opts.cards).filter(function (c) { return !skipped(c) && c.getClientRects().length; }).slice(0, MAX_CARDS) : cardsOf(el, [], 0);
    var delays = stagger(cards.length, o);
    function delayOf(node) {
      for (var i = 0; i < cards.length; i++) if (cards[i].contains(node)) return innerDelay(delays[i], o);
      return 0;
    }

    var nums = (o.count ? pickAll('num', AUTO_NUM) : []).map(function (n) {
      if (n.children.length || (n.getAttribute('data-mo') !== 'num' && n.closest(NO_NUM))) return null;
      var f = numFormat(n.textContent), cs = f && n.getClientRects().length ? root.getComputedStyle(n) : null;
      if (!cs || /flex/.test(cs.display)) return null;
      return { el: n, f: f, delay: delayOf(n), rel: cs.position === 'static', ib: cs.display === 'inline', bare: !n.hasAttribute('class'), last: '' };
    }).filter(Boolean);
    var rings = pickAll('ring', AUTO_RING).map(function (n) { return { el: n, len: parseFloat(n.getAttribute('stroke-dasharray')), delay: delayOf(n) }; });
    var bars = pickAll('bar', AUTO_BAR + ',' + AUTO_VBAR).map(function (n) {
      var svg = !!n.ownerSVGElement, up = svg ? n.getAttribute('data-mo-dir') !== 'x' : n.getAttribute('data-mo-dir') === 'y', at = up ? '50% 100%' : '0% 50%';

      if (svg) at = up ? '0px ' + ((+n.getAttribute('y') || 0) + (+n.getAttribute('height') || 0)) + 'px' : (+n.getAttribute('x') || 0) + 'px 0px';
      return { el: n, up: up, at: at, delay: delayOf(n) };
    });
    var lines = pickAll('line', AUTO_LINE).map(function (n) {
      var len = 0;
      try { len = Math.ceil(n.getTotalLength()) + 1; } catch (e) { len = 0; }
      return { el: n, len: root.getComputedStyle(n).strokeDasharray === 'none' ? len : 0, delay: delayOf(n) };
    });

    var move = opts.from ? 'translateX(' + (opts.from > 0 ? SIDE : -SIDE) + 'px)' : 'translateY(' + o.rise + 'px)';
    cards.forEach(function (c, i) { play(c, [{ opacity: 0, transform: move }, { opacity: 1, transform: 'none' }], delays[i], o.dur); });
    rings.forEach(function (r) {
      if (r.len > 0) play(r.el, [{ strokeDashoffset: r.len + 'px' }, { strokeDashoffset: '0px' }], r.delay, o.num);
    });
    bars.forEach(function (b) {
      var s = b.up ? 'scaleY' : 'scaleX';
      play(b.el, [{ transform: s + '(0)', transformOrigin: b.at }, { transform: s + '(1)', transformOrigin: b.at }], b.delay, o.num);
    });
    lines.forEach(function (l) {
      var d = l.len + 'px ' + l.len + 'px';
      if (l.len > 1) play(l.el, [{ strokeDasharray: d, strokeDashoffset: l.len + 'px' }, { strokeDasharray: d, strokeDashoffset: '0px' }], l.delay, o.num, o.ease);
    });
    nums.forEach(function (n) {
      run.nums.push(n);
      n.el.setAttribute('data-mo-f', n.last = numFrame(n.f, 0));
      n.el.classList.add('mo-n');
      if (n.rel) n.el.classList.add('mo-rel');
      if (n.ib) n.el.classList.add('mo-ib');
    });
    if (nums.length) {
      var t0 = Date.now();
      run.raf = root.requestAnimationFrame(function step() {
        run.raf = 0;
        if (run.done) return;
        var t = Date.now() - t0, left = false;
        run.nums = run.nums.filter(function (n) {

          var p = (t - n.delay) / o.num;
          if (p >= 1 || !n.el.isConnected || n.el.textContent !== n.f.text) { clearNum(n); return false; }
          var s = numFrame(n.f, ease(p));
          if (s !== n.last) n.el.setAttribute('data-mo-f', n.last = s);
          return (left = true);
        });
        if (left) run.raf = root.requestAnimationFrame(step);
      });
    }
    return true;
  }

  var CHART = 'svg.chart,[data-tips]';

  function pointsOf(chart) {
    return all(chart, '[data-tip],title').map(function (n) { return n.tagName.toLowerCase() === 'title' ? n.parentNode : n; })
      .filter(function (n, i, l) { return n !== chart && l.indexOf(n) === i; });
  }
  function textOf(n) {
    if (!n.getAttribute('data-tip')) {
      var t = Array.prototype.filter.call(n.children, function (c) { return c.tagName.toLowerCase() === 'title'; })[0];
      if (!t) return '';

      n.setAttribute('data-tip', t.textContent);
      if (!n.getAttribute('aria-label')) n.setAttribute('aria-label', t.textContent);
      n.removeChild(t);
    }
    return n.getAttribute('data-tip') || '';
  }

  function attachTips(el) {
    if (!el || !root || !root.document) return function () {};
    if (el.__moTips) return el.__moTips;
    var doc = el.ownerDocument || el, tip = null, live = null, cur = null, watch = null, byKey = false, kind = 'mouse';
    ensureCss(doc);
    function box() {
      if (tip && tip.isConnected) return;
      tip = doc.createElement('div'); tip.className = 'mo-tip'; tip.hidden = true; tip.setAttribute('aria-hidden', 'true');

      live = doc.createElement('div'); live.setAttribute('aria-live', 'polite');
      live.style.cssText = 'position:fixed;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap';
      doc.body.appendChild(tip); doc.body.appendChild(live);
    }
    function hide() {
      cur = null; byKey = false;
      if (tip) { tip.hidden = true; live.textContent = ''; }
      if (watch) { watch.disconnect(); watch = null; }
    }
    function place() {
      var p = tipPlace(cur.getBoundingClientRect(), tip.offsetWidth, tip.offsetHeight, root.innerWidth, root.innerHeight);
      tip.style.transform = 'translate(' + p.x + 'px,' + p.y + 'px)';
    }
    function onScroll() { if (cur && byKey) place(); else if (cur) hide(); }
    function show(n, key) {
      var text = textOf(n);
      if (!text) { hide(); return; }
      box();
      if (n !== cur || key) {
        cur = n; byKey = !!key;
        tip.textContent = text; tip.hidden = false;
        place();
        if (key) live.textContent = text;
      }
      if (!watch && root.MutationObserver) {
        watch = new root.MutationObserver(function () { if (cur && !cur.isConnected) hide(); });
        watch.observe(doc.body, { childList: true, subtree: true });
      }
    }

    function hit(ev) {
      var t = ev.target;
      if (!t || !t.closest || !el.contains(t) || t.closest('.fv,#focusView')) return null;
      var chart = t.closest(CHART), one = t.closest('[data-tip]');
      if (one && chart && !chart.contains(one)) one = null;
      if (!chart) return one;
      var pts = pointsOf(chart), i = nearest(pts.map(function (p) { return p.getBoundingClientRect(); }), ev.clientX, ev.clientY);
      return i < 0 ? one : pts[i];
    }
    function onMove(ev) {
      if (ev.pointerType && ev.pointerType !== 'mouse') return;
      var n = hit(ev);
      if (n) show(n); else if (cur && !byKey) hide();
    }
    function onLeave(ev) { if (!ev.relatedTarget && !byKey && ev.pointerType === 'mouse') hide(); }
    function onDown(ev) { kind = ev.pointerType || 'mouse'; }

    function onClick(ev) {
      if (kind === 'mouse' || ev.detail === 0) return;
      var n = hit(ev);
      if (n && n !== cur) show(n); else if (cur) hide();
    }

    function onKey(ev) {
      if (ev.key === 'Tab') {
        all(doc, CHART).forEach(function (c) { if (!c.hasAttribute('tabindex') && pointsOf(c).length) c.setAttribute('tabindex', '0'); });
        all(doc, '[data-tip]').forEach(function (n) {
          if (!n.closest(CHART) && !n.hasAttribute('tabindex') && !n.matches('a[href],button,input,select,textarea') && !n.closest('button,a[href]')) n.setAttribute('tabindex', '0');
        });
        return;
      }
      if (ev.key === 'Escape' && cur) { hide(); return; }
      var c = doc.activeElement;
      if (!c || !c.matches || !c.matches(CHART) || !el.contains(c) || ev.metaKey || ev.ctrlKey || ev.altKey || !/^(ArrowLeft|ArrowRight|Home|End)$/.test(ev.key)) return;
      var pts = pointsOf(c).map(function (p) { return { p: p, x: p.getBoundingClientRect() }; })
        .sort(function (a, b) { return (a.x.left + a.x.right) - (b.x.left + b.x.right) || a.x.top - b.x.top; }).map(function (q) { return q.p; });
      if (!pts.length) return;
      var i = pts.indexOf(cur);
      i = ev.key === 'Home' ? 0 : ev.key === 'End' ? pts.length - 1 : ev.key === 'ArrowRight' ? Math.min(pts.length - 1, i + 1) : i < 0 ? pts.length - 1 : Math.max(0, i - 1);
      ev.preventDefault(); ev.stopImmediatePropagation();
      show(pts[i], true);
    }
    function onFocus(ev) {
      var t = ev.target;
      if (!t.matches || !t.matches(':focus-visible')) return;
      if (t.matches(CHART)) { var p = pointsOf(t); if (p.length) show(p[p.length - 1], true); }
      else if (t.matches('[data-tip]')) show(t, true);
    }
    function onBlur() { if (byKey) hide(); }
    var win = root, on = [[el, 'pointermove', onMove], [el, 'pointerout', onLeave], [el, 'pointerdown', onDown], [el, 'click', onClick], [win, 'keydown', onKey],
      [el, 'focusin', onFocus], [el, 'focusout', onBlur], [win, 'scroll', onScroll], [win, 'blur', hide]];
    on.forEach(function (x) { x[0].addEventListener(x[1], x[2], x[1] === 'keydown' || x[1] === 'scroll' ? { capture: true, passive: x[1] === 'scroll' } : false); });
    el.__moTips = function () {
      on.forEach(function (x) { x[0].removeEventListener(x[1], x[2], x[1] === 'keydown' || x[1] === 'scroll'); });
      hide();
      if (tip) { tip.remove(); live.remove(); tip = live = null; }
      delete el.__moTips;
    };
    return el.__moTips;
  }

  if (root && root.document) root.document.addEventListener('visibilitychange', function () { if (root.document.visibilityState === 'hidden') cancel(); });

  var MOTION = { PRESET: PRESET, CSS: CSS, allowed: allowed, enter: enter, cancel: cancel, attachTips: attachTips,
    ease: ease, stagger: stagger, innerDelay: innerDelay, numFormat: numFormat, numFrame: numFrame, nearest: nearest, tipPlace: tipPlace };
  if (typeof module !== 'undefined' && module.exports) module.exports = MOTION;
  if (root) root.MOTION = MOTION;
})(typeof window !== 'undefined' ? window : null);
