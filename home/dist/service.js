'use strict';
// Layanan kecil di TV. Ditulis dengan gaya lama karena Node di TV bisa versi tua.
(function () {
  var http = require('http'), fs = require('fs'), os = require('os'), path = require('path'), crypto = require('crypto');
  var PORT = 8095, APP_ORIGIN = 'http://127.0.0.1:8081', MAX = 300 * 1024 * 1024, WINDOW_MS = 10 * 60 * 1000;
  var NAME = 'tv-home-background.mp4';
  var pair = null, busy = false;   // pair: {pin, until, wrong}

  function pickDir() {
    var list = [(typeof process !== 'undefined' && process.env.TVHOME_DIR) || '', '/home/owner/share', os.tmpdir()];
    for (var i = 0; i < list.length; i++) {
      if (!list[i]) continue;
      try {
        var t = path.join(list[i], '.tvhome-test');
        fs.writeFileSync(t, 'x'); fs.unlinkSync(t);
        return list[i];
      } catch (e) { /* coba tempat berikutnya */ }
    }
    return null;
  }
  var DIR = pickDir(), FILE = DIR && path.join(DIR, NAME), TMP = FILE && FILE + '.part';

  function info() { try { return fs.statSync(FILE); } catch (e) { return null; } }
  function active() { if (pair && Date.now() > pair.until) pair = null; return pair; }
  function lanIp() {
    var n = os.networkInterfaces(), k, i;
    for (k in n) for (i = 0; i < n[k].length; i++)
      if ((n[k][i].family === 'IPv4' || n[k][i].family === 4) && !n[k][i].internal) return n[k][i].address;
    return null;
  }
  function send(res, code, body, type) {
    res.writeHead(code, { 'Content-Type': (type || 'application/json') + '; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
    res.end(typeof body === 'string' ? body : JSON.stringify(body));
  }
  // Perintah dari layar TV hanya diterima dari TV itu sendiri
  function fromTv(req) {
    var a = req.socket.remoteAddress || '';
    return (a === '127.0.0.1' || a === '::ffff:127.0.0.1') && req.headers.host === '127.0.0.1:' + PORT &&
      (!req.headers.origin || req.headers.origin === APP_ORIGIN);
  }

  function video(req, res) {
    var s = info();
    if (!s) return send(res, 404, { error: 'kosong' });
    var start = 0, end = s.size - 1, code = 200, m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
    var h = { 'Content-Type': 'video/mp4', 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store' };
    if (m && (m[1] || m[2])) {
      if (m[1]) { start = Number(m[1]); if (m[2]) end = Math.min(end, Number(m[2])); }
      else start = Math.max(0, s.size - Number(m[2]));
      if (start > end) { res.writeHead(416, { 'Content-Range': 'bytes */' + s.size }); return res.end(); }
      code = 206; h['Content-Range'] = 'bytes ' + start + '-' + end + '/' + s.size;
    }
    h['Content-Length'] = end - start + 1;
    res.writeHead(code, h);
    if (req.method === 'HEAD') return res.end();
    var f = fs.createReadStream(FILE, { start: start, end: end });
    f.on('error', function () { res.destroy ? res.destroy() : res.end(); });
    res.on('close', function () { f.destroy(); });
    f.pipe(res);
  }

  function upload(req, res) {
    var p = active(), len = Number(req.headers['content-length']);
    function no(code, msg) { res.setHeader('Connection', 'close'); send(res, code, { error: msg }); req.resume(); }
    if (!p) return no(403, 'Buka menu Ganti background di TV dulu.');
    if (String(req.headers['x-pin'] || '') !== p.pin) {
      if (++p.wrong >= 5) pair = null;
      return no(403, pair ? 'PIN salah.' : 'PIN salah terlalu sering. Buka lagi menunya di TV.');
    }
    if (!FILE) return no(500, 'TV tidak memberi tempat menyimpan.');
    if (!len) return no(411, 'File kosong.');
    if (len > MAX) return no(413, 'File terlalu besar. Maksimal 300 MB.');
    if (busy) return no(409, 'Masih ada kiriman lain yang berjalan.');
    busy = true;
    var got = 0, head = Buffer.alloc ? Buffer.alloc(0) : new Buffer(0), done = false, out = fs.createWriteStream(TMP);
    function fail(code, msg) {
      if (done) return; done = true; busy = false;
      req.unpipe(out); out.end();
      try { fs.unlinkSync(TMP); } catch (e) { /* memang belum ada */ }
      no(code, msg);
    }
    req.on('data', function (c) {
      got += c.length;
      if (head.length < 12) {
        head = Buffer.concat([head, c.slice(0, 12)]);
        if (head.length >= 12 && head.toString('latin1', 4, 8) !== 'ftyp') fail(415, 'Ini bukan video MP4.');
      }
      if (got > MAX) fail(413, 'File terlalu besar.');
    });
    req.on('aborted', function () { fail(400, 'Kiriman terputus.'); });
    out.on('error', function () { fail(507, 'Gagal menyimpan. Penyimpanan TV mungkin penuh.'); });
    out.on('finish', function () {
      if (done) return;
      if (got !== len) return fail(400, 'Kiriman tidak lengkap.');
      done = true; busy = false;
      try { fs.renameSync(TMP, FILE); } catch (e) { return send(res, 500, { error: 'Gagal menyimpan.' }); }
      pair = null;
      send(res, 200, { ok: true });
    });
    req.pipe(out);
  }

  // Cadangan: minta TV sendiri yang membuka aplikasinya
  function launch(id, res) {
    if (!/^[A-Za-z0-9._-]{3,80}$/.test(id)) return send(res, 400, { error: 'id' });
    var r = http.request({ host: '127.0.0.1', port: 8001, method: 'POST', path: '/api/v2/applications/' + id, timeout: 5000 }, function (x) {
      x.resume(); send(res, x.statusCode < 300 ? 200 : 502, { ok: x.statusCode < 300, status: x.statusCode });
    });
    var ended = false;
    r.on('timeout', function () { r.abort(); });
    r.on('error', function () { if (!ended) { ended = true; send(res, 502, { ok: false }); } });
    r.end();
  }

  var PAGE = '<!doctype html><html lang="id"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<title>Kirim background</title><style>*{box-sizing:border-box}body{margin:0;min-height:100vh;background:#10151f;color:#eef1f6;font:17px/1.5 -apple-system,sans-serif;padding:32px 22px;max-width:480px;margin:auto}' +
    'h1{font-size:26px;margin:0 0 6px}p{color:#a9b3c4;margin:0 0 26px}label{display:block;font-weight:600;margin:20px 0 8px}' +
    'input{width:100%;font:inherit;color:inherit;background:#1b2331;border:1px solid #39455a;border-radius:12px;padding:14px}#pin{font-size:28px;letter-spacing:.3em;text-align:center}' +
    'button{width:100%;margin-top:28px;padding:16px;border:0;border-radius:12px;background:#f08a3c;color:#1a0f06;font:700 18px/1 inherit;font-family:inherit}button:disabled{opacity:.5}' +
    'progress{width:100%;margin-top:22px}#m{margin-top:14px;font-weight:600}</style>' +
    '<h1>Kirim background ke TV</h1><p>Pilih video MP4, lalu isi PIN yang tampil di TV.</p><form id="f"><label for="v">Video</label><input id="v" type="file" accept="video/mp4,.mp4" required>' +
    '<label for="pin">PIN di TV</label><input id="pin" inputmode="numeric" maxlength="6" autocomplete="off" required><button id="b">Kirim ke TV</button></form>' +
    '<progress id="p" max="100" value="0" hidden></progress><div id="m" role="status"></div><script>' +
    'var $=function(i){return document.getElementById(i)};$("f").onsubmit=function(e){e.preventDefault();var f=$("v").files[0];if(!f)return;' +
    'var x=new XMLHttpRequest;x.open("POST","/upload");x.setRequestHeader("X-Pin",$("pin").value.trim());x.setRequestHeader("Content-Type","application/octet-stream");' +
    '$("b").disabled=true;$("p").hidden=false;$("m").textContent="Mengirim. Jangan tutup halaman ini.";' +
    'x.upload.onprogress=function(q){if(q.lengthComputable)$("p").value=q.loaded/q.total*100};' +
    'x.onload=function(){var r={};try{r=JSON.parse(x.responseText)}catch(z){}$("b").disabled=false;$("m").textContent=r.ok?"Berhasil. Lihat TV-nya.":(r.error||"Gagal mengirim.")};' +
    'x.onerror=function(){$("b").disabled=false;$("m").textContent="Kiriman terputus. Cek PIN dan WiFi, lalu coba lagi."};x.send(f)}</script></html>';

  var server = http.createServer(function (req, res) {
    var u = req.url.split('?'), p = u[0], tv = fromTv(req);
    if (tv && req.headers.origin) {
      res.setHeader('Access-Control-Allow-Origin', APP_ORIGIN); res.setHeader('Vary', 'Origin');
    }
    if (p === '/' && req.method === 'GET') return active() ? send(res, 200, PAGE, 'text/html') :
      send(res, 403, '<meta charset="utf-8"><meta name="viewport" content="width=device-width"><p style="font:18px sans-serif;padding:24px">Buka menu Ganti background di TV dulu, lalu muat ulang halaman ini.</p>', 'text/html');
    if (p === '/upload' && req.method === 'POST') return upload(req, res);
    if (!tv) return send(res, 403, { error: 'ditolak' });
    if (p === '/video') return video(req, res);
    if (p === '/status') { var s = info(); return send(res, 200, { video: s ? String(s.mtime.getTime()) + '-' + s.size : null, pairing: !!active(), busy: busy, storage: !!FILE }); }
    if (req.method !== 'POST') return send(res, 404, { error: 'tidak ada' });
    if (p === '/pair') {
      pair = { pin: String(100000 + crypto.randomBytes(4).readUInt32BE(0) % 900000), until: Date.now() + WINDOW_MS, wrong: 0 };
      return send(res, 200, { pin: pair.pin, ip: lanIp(), port: PORT });
    }
    if (p === '/unpair') { pair = null; return send(res, 200, { ok: true }); }
    if (p === '/remove') { try { fs.unlinkSync(FILE); } catch (e) { /* sudah kosong */ } return send(res, 200, { ok: true }); }
    if (p === '/launch') return launch(decodeURIComponent((u[1] || '').replace(/^id=/, '')), res);
    send(res, 404, { error: 'tidak ada' });
  });
  server.timeout = 0; server.requestTimeout = 0;
  server.on('error', function (e) { console.log('tv-home: ' + e.message); });
  server.listen(PORT, '0.0.0.0');
})();
