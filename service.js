/* Spotify be uzsklandos: TizenBrew tarnyba, veikia paciame televizoriuje.
 * Kol ekrane atidarytas Spotify, kas 45 s nusiuncia zalia pultelio mygtuka.
 * Spotify jo nenaudoja, todel ekrane nieko nesimato, bet uzsklandos laikmatis
 * prasideda is naujo. Tik ES5 ir Node moduliai, nes televizoriaus Node senas. */
(function () {
  'use strict';
  var http = require('http'), tls = require('tls'), crypto = require('crypto'), fs = require('fs'), os = require('os');

  var env = (typeof process !== 'undefined' && process.env) || {};
  var TV = env.TV_HOST || '127.0.0.1';
  var VARDAS = env.TV_NAME || 'Spotify be uzsklandos';
  var FAILAS = env.TV_HOST ? '.busena.json' : '/home/owner/share/spotify-be-uzsklandos.json';
  var SPOTIFY = '3201606009684', MYGTUKAS = 'KEY_GREEN', PORTAS = 8098, VERSIJA = '1.0.2';
  var KAS = 45 * 1000, RIBA = 6 * 3600 * 1000;

  var b = { ijungta: true, token: '', adresas: '' };
  try {
    var s = JSON.parse(fs.readFileSync(FAILAS, 'utf8'));
    b.ijungta = s.ijungta !== false; b.token = s.token || ''; b.adresas = s.adresas || '';
  } catch (e) { /* pirmas paleidimas */ }
  function saugoti() { try { fs.writeFileSync(FAILAS, JSON.stringify(b)); } catch (e) { klaida = 'Nepavyko issaugoti: ' + e.message; } }

  var klaida = '', leista = !!b.token, atmesta = false, spotify = false, nuo = 0, paskutinis = 0, siunciama = false, prasoma = false, naujas = '';

  /* Vietinis adresas, o jei per ji leidimo neduoda, televizoriaus adresas namu tinkle. */
  function adresai() {
    var a = [TV], n = os.networkInterfaces();
    Object.keys(n).forEach(function (k) {
      n[k].forEach(function (i) { if ((i.family === 'IPv4' || i.family === 4) && !i.internal && a.indexOf(i.address) < 0) a.push(i.address); });
    });
    return a;
  }

  function arSpotify(cb) {
    var baigta = false;
    function gal(v) { if (!baigta) { baigta = true; cb(v); } }
    var r = http.get({ host: TV, port: 8001, path: '/api/v2/applications/' + SPOTIFY }, function (res) {
      var t = ''; res.on('data', function (d) { t += d; });
      res.on('end', function () { try { gal(JSON.parse(t).visible === true); } catch (e) { gal(false); } });
    });
    r.on('error', function () { gal(false); });
    r.setTimeout(5000, function () { r.abort(); gal(false); });
  }

  function kadras(op, tekstas) {
    var d = Buffer.from(tekstas, 'utf8'), k = crypto.randomBytes(4), h;
    if (d.length < 126) { h = Buffer.from([0x80 | op, 0x80 | d.length]); }
    else { h = Buffer.from([0x80 | op, 0x80 | 126, d.length >> 8, d.length & 255]); }
    for (var i = 0; i < d.length; i++) d[i] ^= k[i % 4];
    return Buffer.concat([h, k, d]);
  }

  /* Prisijungia kaip pultelis; jei mygtukas nurodytas, ji paspaudzia. */
  function pultelis(mygtukas, laukti, cb, adresas) {
    if (siunciama) return cb('uzimta');
    siunciama = true;
    adresas = adresas || b.adresas || TV;
    var baigta = false, buf = Buffer.alloc(0), prisijungta = false, laikas;
    var kelias = '/api/v2/channels/samsung.remote.control?name=' + encodeURIComponent(Buffer.from(VARDAS, 'utf8').toString('base64')) +
      (b.token ? '&token=' + encodeURIComponent(b.token) : '');
    var l = tls.connect({ host: adresas, port: 8002, rejectUnauthorized: false }, function () {
      l.write('GET ' + kelias + ' HTTP/1.1\r\nHost: ' + adresas + ':8002\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: ' +
        crypto.randomBytes(16).toString('base64') + '\r\nSec-WebSocket-Version: 13\r\n\r\n');
    });
    function pabaiga(k) {
      if (baigta) return;
      baigta = true; siunciama = false; clearTimeout(laikas);
      try { l.end(); l.destroy(); } catch (e) { /* jau uzdaryta */ }
      cb(k);
    }
    laikas = setTimeout(function () { pabaiga('Televizorius neatsake'); }, laukti);
    l.on('error', function (e) { pabaiga(e.message); });
    l.on('close', function () { pabaiga('Rysys nutruko'); });
    l.on('data', function (d) {
      buf = Buffer.concat([buf, d]);
      if (!prisijungta) {
        var g = buf.indexOf('\r\n\r\n');
        if (g < 0) return;
        if (buf.slice(0, 12).toString() !== 'HTTP/1.1 101') return pabaiga('Televizorius atmete rysi');
        prisijungta = true; buf = buf.slice(g + 4);
      }
      while (!baigta && buf.length >= 2) {
        var op = buf[0] & 15, n = buf[1] & 127, p = 2;
        if (n === 126) { if (buf.length < 4) return; n = buf.readUInt16BE(2); p = 4; }
        else if (n === 127) { if (buf.length < 10) return; n = buf.readUInt32BE(6); p = 10; }
        if (buf.length < p + n) return;
        var t = buf.slice(p, p + n).toString('utf8'); buf = buf.slice(p + n);
        if (op === 8) return pabaiga('Televizorius uzdare rysi');
        if (op === 1) zinute(t);
      }
    });
    function zinute(t) {
      var m; try { m = JSON.parse(t); } catch (e) { return; }
      if (m.event === 'ms.channel.unauthorized') { b.token = ''; leista = false; saugoti(); return pabaiga('Leidimas neduotas'); }
      if (m.event === 'ms.channel.timeOut') { return pabaiga('Leidimo langas uzsidare'); }
      if (m.event !== 'ms.channel.connect') return;
      if (m.data && m.data.token && String(m.data.token) !== b.token) b.token = String(m.data.token);
      if (!leista || b.adresas !== adresas) { b.adresas = adresas; saugoti(); }
      leista = true; atmesta = false;
      if (!mygtukas) return pabaiga('');
      l.write(kadras(1, JSON.stringify({ method: 'ms.remote.control', params: { Cmd: 'Click', DataOfCmd: mygtukas, Option: 'false', TypeOfRemote: 'SendRemoteKey' } })));
      setTimeout(function () { paskutinis = Date.now(); pabaiga(''); }, 500);
    }
  }

  function leidimas() {
    if (prasoma || leista) return;
    if (siunciama) { setTimeout(leidimas, 500); return; }
    var a = adresai(), kl = [], raktas = b.token;
    prasoma = true; atmesta = false;
    (function kitas(i) {
      if (naujas) { b.token = naujas; naujas = ''; prasoma = false; return leidimas(); }
      if (i >= a.length) { prasoma = false; atmesta = true; b.token = ''; klaida = kl.join('; '); return; }
      b.token = raktas;
      pultelis('', raktas ? 10000 : 30000, function (k) {
        if (!k) { prasoma = false; naujas = ''; klaida = ''; ciklas(); return; }
        kl.push(a[i] + ': ' + k); kitas(i + 1);
      }, a[i]);
    })(0);
  }

  function ciklas() {
    if (!b.ijungta || !leista) return;
    arSpotify(function (v) {
      spotify = v;
      if (!v) { nuo = 0; return; }
      if (!nuo) nuo = Date.now();
      if (Date.now() - nuo > RIBA) return;
      pultelis(MYGTUKAS, 10000, function (k) { klaida = k; });
    });
  }

  function busena() {
    return JSON.stringify({ ijungta: b.ijungta, leista: leista, atmesta: atmesta, spotify: spotify, paskutinis: paskutinis, klaida: klaida, versija: VERSIJA });
  }

  /* Is namu tinklo pasiekiama tik tol, kol nera leidimo: tada galima perduoti rakta. */
  var srv = http.createServer(function (req, res) {
    var vietinis = /^(::ffff:)?127\.0\.0\.1$/.test(req.socket.remoteAddress || '');
    if (!vietinis && leista) { res.writeHead(403); return res.end(); }
    if (req.method === 'POST' && req.url === '/raktas' && !leista) {
      var t = '';
      req.on('data', function (d) { t += d; if (t.length > 64) req.destroy(); });
      req.on('end', function () {
        if (/^[0-9]{4,20}$/.test(t)) { naujas = t; if (!prasoma) { b.token = t; naujas = ''; leidimas(); } }
        res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(busena());
      });
      return;
    }
    if (req.method === 'POST' && req.url === '/jungiklis') { b.ijungta = !b.ijungta; nuo = 0; saugoti(); if (b.ijungta && !leista) leidimas(); }
    else if (req.method === 'POST' && req.url === '/leidimas') { leidimas(); }
    res.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' });
    res.end(busena());
  });
  srv.on('error', function () { /* kita kopija jau veikia, sita nieko nedaro */ });
  srv.listen(PORTAS, '0.0.0.0', function () {
    if (!leista) leidimas();
    setInterval(ciklas, KAS); ciklas();
  });
})();
