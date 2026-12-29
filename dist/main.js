(function () {
  'use strict';
  if (window.__bstationTv || window.top !== window || !/(^|\.)bilibili\.tv$/.test(location.hostname)) return;
  window.__bstationTv = true;

  var KEY = { LEFT: 37, UP: 38, RIGHT: 39, DOWN: 40, OK: 13, BACK: 10009, PLAY: 415, PAUSE: 19,
    PLAYPAUSE: 10252, STOP: 413, FF: 417, RW: 412, IME_DONE: 65376, IME_CANCEL: 65385 };
  var current = null, ring, toast, toastTimer, exitArmed = 0, cssFull = null;

  function ready(fn) {
    if (document.body) fn(); else setTimeout(function () { ready(fn); }, 50);
  }
  function setup() {
    var s = document.createElement('style');
    s.textContent = '#btv-ring{position:fixed;z-index:2147483646;pointer-events:none;border:4px solid #00b5f0;' +
      'border-radius:10px;box-shadow:0 0 0 3px #fff,0 0 18px rgba(0,0,0,.6);display:none;box-sizing:border-box}' +
      '#btv-toast{position:fixed;z-index:2147483647;pointer-events:none;left:50%;bottom:12%;transform:translateX(-50%);' +
      'background:rgba(0,0,0,.85);color:#fff;font:600 30px sans-serif;padding:16px 30px;border-radius:14px;display:none}' +
      '.btv-full{position:fixed!important;left:0!important;top:0!important;width:100vw!important;height:100vh!important;' +
      'z-index:2147483000!important;background:#000!important;margin:0!important}';
    document.head.appendChild(s);
    ring = document.createElement('div'); ring.id = 'btv-ring';
    toast = document.createElement('div'); toast.id = 'btv-toast';
    document.body.appendChild(ring); document.body.appendChild(toast);
    setInterval(drawRing, 200);
    window.addEventListener('scroll', drawRing, true);
  }

  function say(text) {
    (document.fullscreenElement || document.body).appendChild(toast);
    toast.textContent = text; toast.style.display = 'block';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toast.style.display = 'none'; }, 1800);
  }

  /* ---------- video ---------- */
  function mainVideo() {
    var best = null, area = 0;
    [].forEach.call(document.querySelectorAll('video'), function (v) {
      var r = v.getBoundingClientRect(), a = r.width * r.height;
      if (a > area) { area = a; best = v; }
    });
    return area > 90000 ? best : null;
  }
  // Wadah terbesar yang ukurannya masih sama dengan video, supaya subtitle dan kontrol ikut fullscreen
  function playerBox(v) {
    var box = v, p = v.parentElement, vr = v.getBoundingClientRect();
    while (p && p !== document.body) {
      var r = p.getBoundingClientRect();
      if (r.width > vr.width + 10 || r.height > vr.height + 10) break;
      box = p; p = p.parentElement;
    }
    return box;
  }
  function isFull() { return !!(document.fullscreenElement || cssFull); }
  function fallbackFull(box) { cssFull = box; box.classList.add('btv-full'); }
  function enterFull(v) {
    var box = playerBox(v);
    v.muted = false; if (v.volume === 0) v.volume = 1;
    if (v.paused) play(v);
    try {
      var p = box.requestFullscreen();
      if (p && p.catch) p.catch(function () { fallbackFull(box); });
    } catch (e) { fallbackFull(box); }
    say('OK: jeda  |  Kiri/Kanan: 10 detik  |  Kembali: keluar');
  }
  function exitFull() {
    if (cssFull) { cssFull.classList.remove('btv-full'); cssFull = null; }
    if (document.fullscreenElement) document.exitFullscreen();
  }
  function play(v) { var p = v.play(); if (p && p.catch) p.catch(function () {}); }
  function toggle(v) { if (v.paused) { play(v); say('Putar'); } else { v.pause(); say('Jeda'); } }
  function fmt(t) {
    t = Math.max(0, Math.floor(t)); var h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60, s = t % 60;
    return (h ? h + ':' : '') + (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s;
  }
  function seek(v, d) {
    if (!isFinite(v.duration)) return;
    v.currentTime = Math.min(v.duration - 1, Math.max(0, v.currentTime + d));
    say(fmt(v.currentTime) + ' / ' + fmt(v.duration));
  }

  /* ---------- pilihan di layar ---------- */
  function shown(el, r) {
    if (r.width < 12 || r.height < 12) return false;
    if (r.bottom < -innerHeight || r.top > innerHeight * 2) return false;
    if (r.right < 4 || r.left > innerWidth - 4) return false;
    var c = getComputedStyle(el);
    return c.visibility !== 'hidden' && c.opacity !== '0' && c.display !== 'none';
  }
  function covered(el, r) {
    var x = r.left + r.width / 2, y = r.top + r.height / 2;
    if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) return false;
    var top = document.elementFromPoint(x, y);
    if (!top) return false;
    var p = el;
    for (var i = 0; i < 3 && p && p !== document.body; i++, p = p.parentElement) if (p.contains(top)) return false;
    return !top.contains(el);
  }
  function candidates() {
    var out = [], byHref = {}, v = mainVideo(), box = v && playerBox(v);
    if (box) out.push({ el: box, r: box.getBoundingClientRect() });
    [].forEach.call(document.querySelectorAll('a[href],button,input:not([type=checkbox]):not([type=radio]),textarea,[role=button],li,div,span,p'), function (el) {
      if (el.disabled || (box && (box.contains(el) || el.contains(box)))) return;
      var r = el.getBoundingClientRect();
      if (!shown(el, r)) return;
      if (/^(LI|DIV|SPAN|P)$/.test(el.tagName) && el.getAttribute('role') !== 'button') {
        if (getComputedStyle(el).cursor !== 'pointer' || el.querySelector('a[href],button')) return;
        if (el.parentElement.closest('a[href],button,[role=button]')) return;
        if (getComputedStyle(el.parentElement).cursor === 'pointer') return;
      }
      if (covered(el, r)) return;
      var item = { el: el, r: r };
      if (el.tagName === 'A') {   // gambar dan judul menuju link sama: ambil yang besar saja
        var old = byHref[el.href];
        if (old && Math.abs(old.r.top - r.top) < 500 && Math.abs(old.r.left - r.left) < 500) {
          if (old.r.width * old.r.height < r.width * r.height) { old.el = el; old.r = r; }
          return;
        }
        byHref[el.href] = item;
      }
      out.push(item);
    });
    // Kotak centang asli sering disembunyikan situs: pakai pembungkusnya yang terlihat
    [].forEach.call(document.querySelectorAll('input[type=checkbox],input[type=radio]'), function (inp) {
      if (inp.disabled || (box && box.contains(inp))) return;
      var el = inp, r = el.getBoundingClientRect();
      for (var i = 0; i < 4 && el && !shown(el, r); i++) {
        el = el.parentElement;
        if (el) r = el.getBoundingClientRect();
      }
      if (!el || !shown(el, r) || covered(el, r)) return;
      el.__btvInput = inp;
      out.push({ el: el, r: r });
    });
    return out;
  }
  function gap(a1, a2, b1, b2) { return Math.max(0, b1 - a2, a1 - b2); }
  function move(k) {
    var list = candidates();
    if (!list.length) return;
    if (!current || !document.contains(current) || !onScreen(current)) {
      var v = mainVideo();
      if (v && list[0].el.contains(v) && onScreen(v)) return select(list[0].el);
      var first = list.filter(function (i) { return i.r.top >= 60 && i.r.bottom <= innerHeight && i.r.left > 80; })[0] || list[0];
      return select(first.el);
    }
    var c = current.getBoundingClientRect(), best = null, score = Infinity;
    list.forEach(function (i) {
      var r = i.r, main, side;
      if (i.el === current || current.contains(i.el) || i.el.contains(current)) return;
      if (k === KEY.LEFT || k === KEY.RIGHT) {
        main = k === KEY.RIGHT ? r.left - c.right : c.left - r.right;
        side = gap(c.top, c.bottom, r.top, r.bottom);
      } else {
        main = k === KEY.DOWN ? r.top - c.bottom : c.top - r.bottom;
        side = gap(c.left, c.right, r.left, r.right);
      }
      if (main < -8) return;
      var align = (k === KEY.LEFT || k === KEY.RIGHT) ? Math.abs(r.top - c.top) : Math.abs(r.left - c.left);
      var s = Math.max(0, main) + side * 4 + align * 0.1;
      if (i.el.__btvInput) s -= 120;   // kotak centang kecil, dahulukan dari link di sekitarnya
      if (s < score) { score = s; best = i.el; }
    });
    if (best) select(best);
    else if (k === KEY.DOWN || k === KEY.UP) window.scrollBy(0, (k === KEY.DOWN ? 1 : -1) * innerHeight * 0.6);
  }
  function onScreen(el) {
    var r = el.getBoundingClientRect();
    return r.width > 0 && r.bottom > 0 && r.top < innerHeight;
  }
  function select(el) {
    current = el;
    var r = el.getBoundingClientRect();
    if (r.top < 90 || r.bottom > innerHeight - 60) el.scrollIntoView({ block: 'center', inline: 'nearest' });
    drawRing();
  }
  function drawRing() {
    if (!ring) return;
    if (!current || isFull() || !document.contains(current)) { ring.style.display = 'none'; return; }
    var r = current.getBoundingClientRect();
    if (!r.width) { ring.style.display = 'none'; return; }
    ring.style.display = 'block';
    ring.style.left = r.left - 6 + 'px'; ring.style.top = r.top - 6 + 'px';
    ring.style.width = r.width + 12 + 'px'; ring.style.height = r.height + 12 + 'px';
  }
  function isText(el) {
    return !!el && (el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && !/^(checkbox|radio|button|submit)$/.test(el.type)));
  }
  function press() {
    if (!current || !document.contains(current)) return move(KEY.DOWN);
    var v = mainVideo();
    if (v && current.contains(v)) return enterFull(v);
    if (current.__btvInput) return current.__btvInput.click();
    if (isText(current)) return current.focus();
    current.click();
  }
  function back() {
    if (isFull()) return exitFull();
    if (/^\/(id\/?)?$/.test(location.pathname)) {
      if (Date.now() - exitArmed < 2500) {
        try { window.tizen.application.getCurrentApplication().exit(); } catch (e) { history.back(); }
      } else { exitArmed = Date.now(); say('Tekan Kembali sekali lagi untuk keluar'); }
    } else if (history.length > 1) history.back();
    else location.href = 'https://www.bilibili.tv/id';
  }

  // TV tidak punya tab: semua link dibuka di layar yang sama
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[target=_blank]');
    if (a) a.removeAttribute('target');
  }, true);
  window.open = function (u) { if (u) location.href = u; return null; };

  window.addEventListener('keydown', function (e) {
    var k = e.keyCode, v = mainVideo(), a = document.activeElement;
    var typing = isText(a);
    if (typing) {
      if (k === KEY.IME_DONE || k === KEY.IME_CANCEL || k === KEY.BACK || k === KEY.UP || k === KEY.DOWN) a.blur();
      if (k !== KEY.UP && k !== KEY.DOWN) {
        if (k === KEY.BACK) { e.preventDefault(); e.stopImmediatePropagation(); }
        return;
      }
    }
    var used = true;
    if (k === KEY.BACK) back();
    else if (v && k === KEY.PLAYPAUSE) toggle(v);
    else if (v && k === KEY.PLAY) play(v);
    else if (v && (k === KEY.PAUSE || k === KEY.STOP)) v.pause();
    else if (v && k === KEY.FF) seek(v, 30);
    else if (v && k === KEY.RW) seek(v, -30);
    else if (isFull() && v) {
      if (k === KEY.OK) toggle(v);
      else if (k === KEY.RIGHT) seek(v, 10);
      else if (k === KEY.LEFT) seek(v, -10);
      else if (k === KEY.UP || k === KEY.DOWN) say(fmt(v.currentTime) + ' / ' + fmt(v.duration));
      else used = false;
    }
    else if (k >= 37 && k <= 40) move(k);
    else if (k === KEY.OK) press();
    else used = false;
    if (used) { e.preventDefault(); e.stopImmediatePropagation(); }
  }, true);

  ready(setup);
})();
