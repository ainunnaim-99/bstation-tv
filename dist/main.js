(function () {
  'use strict';
  if (window.__bstationTv || window.top !== window || !/(^|\.)bilibili\.tv$/.test(location.hostname)) return;
  window.__bstationTv = true;

  var KEY = { LEFT: 37, UP: 38, RIGHT: 39, DOWN: 40, OK: 13, BACK: 10009, PLAY: 415, PAUSE: 19,
    PLAYPAUSE: 10252, STOP: 413, FF: 417, RW: 412, IME_DONE: 65376, IME_CANCEL: 65385 };
  var current = null, ring, toast, toastTimer, exitArmed = 0, cssFull = null;
  var ctl = null, menu = null, wakeTimer = null;   // tombol pemutar yang disorot, dan menu yang terbuka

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
    say('OK: jeda  |  Kiri/Kanan: 10 detik  |  Bawah: menu  |  Kembali: keluar');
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

  /* ---------- tombol pemutar (jeda, episode berikutnya, kualitas, dst.) ---------- */
  function fire(el, type) {
    var r = el.getBoundingClientRect();
    el.dispatchEvent(new MouseEvent(type, { bubbles: type !== 'mouseenter' && type !== 'mouseleave', cancelable: true,
      view: window, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }));
  }
  function wake() { var d = document.querySelector('.player-mobile-display'); if (d) fire(d, 'mousemove'); }
  function ctlButtons() {
    return [].filter.call(document.querySelectorAll('.player-mobile-control-bar-bottom .player-mobile-control-btn'), function (b) {
      return b.getBoundingClientRect().width > 0 && !/progress-time/.test(b.className);
    });
  }
  function openCtl() {
    var b = ctlButtons();
    if (!b.length) return false;
    ctl = b[0]; wake();
    clearInterval(wakeTimer);
    wakeTimer = setInterval(function () { if (ctl && !document.contains(ctl)) closeCtl(); else wake(); }, 800);
    drawRing();
    return true;
  }
  function closeMenu() { if (menu) { fire(menu.dd, 'mouseleave'); menu = null; } drawRing(); }
  function closeCtl() { closeMenu(); ctl = null; clearInterval(wakeTimer); drawRing(); }
  function pickCtl(v) {
    var dd = ctl.querySelector('.ip-dropdown');
    if (/btn-fullscreen/.test(ctl.className)) { closeCtl(); return isFull() ? exitFull() : enterFull(v); }
    if (/control-btn-vol/.test(ctl.className)) return fire(ctl.querySelector('.ip-volume-icon') || ctl, 'click');
    if (/state-icon/.test(ctl.className)) return toggle(v);
    if (dd) {
      fire(dd, 'mouseenter');
      var items = [].slice.call(dd.querySelectorAll('.ip-dropdown--wrap li, .ip-dropdown--wrap .ip-checkbox'));
      if (!items.length) return fire(dd, 'mouseleave');
      var on = 0;
      items.forEach(function (i, n) { if (/\bactive\b/.test(i.className)) on = n; });
      menu = { dd: dd, items: items, i: on };
      setTimeout(drawRing, 60);
      return;
    }
    fire(ctl.querySelector('.ip-next-episode,.ip-widescreen-button') || ctl, 'click');
  }
  // Mengembalikan true kalau tombol remote sudah dipakai di sini
  function ctlKey(k, v) {
    if (menu) {
      if (!document.contains(menu.dd)) menu = null;
      else if (k === KEY.UP || k === KEY.DOWN) {
        menu.i = Math.max(0, Math.min(menu.items.length - 1, menu.i + (k === KEY.DOWN ? 1 : -1)));
        menu.items[menu.i].scrollIntoView({ block: 'nearest' }); drawRing();
      } else if (k === KEY.OK) {
        var it = menu.items[menu.i];
        fire(it.querySelector('.ip-checkbox__switch') || it, 'click');
        closeMenu();
      } else closeMenu();
      return true;
    }
    if (k === KEY.LEFT || k === KEY.RIGHT) {
      var b = ctlButtons(), n = b.indexOf(ctl) + (k === KEY.RIGHT ? 1 : -1);
      if (b[n]) ctl = b[n];
      wake(); drawRing();
      return true;
    }
    if (k === KEY.OK) { wake(); pickCtl(v); return true; }
    if (k === KEY.UP || k === KEY.BACK) { closeCtl(); return true; }
    if (k === KEY.DOWN) { closeCtl(); return isFull(); }
    return false;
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
  // Kotak gulir (misalnya daftar episode) yang sedang memotong elemen ini dari pandangan
  function clipper(el, r) {
    var y = r.top + r.height / 2, x = r.left + r.width / 2;
    for (var p = el.parentElement; p && p !== document.body; p = p.parentElement) {
      if (p.scrollHeight > p.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(p).overflowY)) {
        var b = p.getBoundingClientRect();
        if (y < b.top || y > b.bottom || x < b.left || x > b.right) return p;
      }
    }
    return null;
  }
  function candidates() {
    var out = [], byHref = {}, v = mainVideo(), box = v && playerBox(v);
    if (box) out.push({ el: box, r: box.getBoundingClientRect() });
    [].forEach.call(document.querySelectorAll('a[href],button,input:not([type=checkbox]):not([type=radio]),textarea,[role=button],li,div,span,p'), function (el) {
      if (el.disabled || (box && (box.contains(el) || el.contains(box)))) return;
      var r = el.getBoundingClientRect();
      if (!shown(el, r)) return;
      if (/^(LI|DIV|SPAN|P)$/.test(el.tagName) && el.getAttribute('role') !== 'button') {
        if ((getComputedStyle(el).cursor !== 'pointer' && !/section-bar__item/.test(el.className)) || el.querySelector('a[href],button')) return;
        if (el.parentElement.closest('a[href],button,[role=button]')) return;
        if (getComputedStyle(el.parentElement).cursor === 'pointer') return;
      }
      if (/section-bar__item/.test(el.className)) {   // rentang episode di luar jendela: pakai tombol < >
        var m = el.closest('.section-bar__main').getBoundingClientRect(), cx = r.left + r.width / 2;
        if (cx < m.left || cx > m.right) return;
      }
      var clip = clipper(el, r);
      if (clip ? !(current && clip.contains(current)) : covered(el, r)) return;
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
    if (best) {
      // Masuk ke daftar episode: mulai dari episode yang sedang diputar
      var list2 = best.closest('.ep-list');
      if (list2 && !list2.contains(current)) best = list2.querySelector('.ep-item--active') || best;
      var bar = best.closest('.section-bar'), act = bar && bar.querySelector('.section-bar__item.active');
      if (act && !bar.contains(current) && list.some(function (i) { return i.el === act; })) best = act;
      select(best);
    }
    else if (k === KEY.DOWN || k === KEY.UP) window.scrollBy(0, (k === KEY.DOWN ? 1 : -1) * innerHeight * 0.6);
  }
  function onScreen(el) {
    var r = el.getBoundingClientRect();
    return r.width > 0 && r.bottom > 0 && r.top < innerHeight;
  }
  function select(el) {
    current = el;
    var r = el.getBoundingClientRect();
    if (clipper(el, r) || el.closest('.ep-list')) { el.scrollIntoView({ block: 'nearest', inline: 'nearest' }); r = el.getBoundingClientRect(); }
    if (r.top < 90 || r.bottom > innerHeight - 60) el.scrollIntoView({ block: 'center', inline: 'nearest' });
    drawRing();
  }
  function drawRing() {
    if (!ring) return;
    var target = menu ? menu.items[menu.i] : ctl || (isFull() ? null : current);
    if (!target || !document.contains(target)) { ring.style.display = 'none'; return; }
    var host = document.fullscreenElement || document.body;
    if (ring.parentElement !== host) host.appendChild(ring);
    var r = target.getBoundingClientRect();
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
    var used = true, left = !!ctl;   // baru keluar dari tombol pemutar: Bawah lanjut ke halaman
    if (ctl && v && (k === KEY.OK || k === KEY.BACK || (k >= 37 && k <= 40)) && ctlKey(k, v)) { /* sudah dipakai */ }
    else if (k === KEY.BACK) back();
    else if (v && k === KEY.PLAYPAUSE) toggle(v);
    else if (v && k === KEY.PLAY) play(v);
    else if (v && (k === KEY.PAUSE || k === KEY.STOP)) v.pause();
    else if (v && k === KEY.FF) seek(v, 30);
    else if (v && k === KEY.RW) seek(v, -30);
    else if (isFull() && v) {
      if (k === KEY.OK) toggle(v);
      else if (k === KEY.RIGHT) seek(v, 10);
      else if (k === KEY.LEFT) seek(v, -10);
      else if (k === KEY.UP || k === KEY.DOWN) { if (!openCtl()) say(fmt(v.currentTime) + ' / ' + fmt(v.duration)); }
      else used = false;
    }
    else if (k === KEY.DOWN && v && !left && current && current.contains(v) && openCtl()) { /* masuk ke tombol pemutar */ }
    else if (k >= 37 && k <= 40) move(k);
    else if (k === KEY.OK) press();
    else used = false;
    if (used) { e.preventDefault(); e.stopImmediatePropagation(); }
  }, true);

  ready(setup);
})();
