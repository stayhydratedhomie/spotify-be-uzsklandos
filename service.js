/* Vaizdai: TizenBrew tarnyba, kuri televizoriuje idiegia autoriaus programeles (org.vaizdai.*).
 * Paketa atsiuncia kompiuteris namu tinkle. Priimamas TIK autoriaus raktu pasirasytas failas,
 * todel niekas kitas tinkle nieko idiegti negali. Tik ES5, tik Node moduliai. */
(function () {
  'use strict';
  var http = require('http'), net = require('net'), crypto = require('crypto');
  var VERSIJA = '1.2.0', PORTAS = 8111, RIBA = 30 * 1024 * 1024;
  var KELIAS = '/home/owner/share/tmp/sdk_tools/vaizdai.tpk';
  var TV = (typeof process !== 'undefined' && process.env && process.env.SDB_HOST) || '127.0.0.1';
  var RAKTAS = ['-----BEGIN PUBLIC KEY-----',
    'MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEArgyMX6dCEK/OtfctVf/T',
    'OKvobg0FShUgQG2pIKjN7gMu2zL3rqHNe7unibTx/DNoQT5VLj2V21VrNuIbm11f',
    'IK0x7lxf9G+0gh+juVak7qc3zjGXBpCG6GGo0cEXMDEuOmvZ9gFRZy/8H2f/iPCy',
    'iOt7UnqgWAvWkJMOT4yefiOT2FcpzkQBw2bOsgVZZb9NVb8pU4sqBBI3pjhcjAfO',
    'mkUuVVCFDUyhhd+FmtYoFqeZQJd+7k41T2PH7beZTb3YfR1TwpAJOpv/P7WkJFO6',
    'Sr6lHKrmwn/kZp+CE1H57no0W1b256026QTcEN/g9O6Wiau3VTt8xLtPhGbmCsE1',
    '2wIDAQAB',
    '-----END PUBLIC KEY-----'].join('\n');
  var busena = 'laukia', zurnalas = '', programa = '', srv;

  function buf(x, e) { return Buffer.from ? Buffer.from(x, e) : new Buffer(x, e); }
  function tuscias(n) { return Buffer.alloc ? Buffer.alloc(n) : new Buffer(n); }
  function rasyk(t) { zurnalas = (zurnalas + t + '\n').slice(-3000); }

  /* ---- sdb protokolas (tas pats, kuri naudoja kurejo irankiai) ---- */
  function paketas(k, a, b, d) {
    d = d || tuscias(0);
    var p = tuscias(24 + d.length), c = buf(k).readUInt32LE(0), s = 0, i;
    for (i = 0; i < d.length; i++) s = (s + d[i]) >>> 0;
    p.writeUInt32LE(c, 0); p.writeUInt32LE(a, 4); p.writeUInt32LE(b, 8); p.writeUInt32LE(d.length, 12);
    p.writeUInt32LE(s, 16); p.writeUInt32LE((c ^ 0xffffffff) >>> 0, 20); d.copy(p, 24);
    return p;
  }
  function sdb(cb) {
    var l = net.connect({ host: TV, port: 26101 }), g = tuscias(0), srautai = {}, kitas = 1, max = 4096, baigta = false;
    function pabaiga(e) { if (baigta) return; baigta = true; cb(e); Object.keys(srautai).forEach(function (k) { srautai[k].uzdaryta(); }); }
    l.setTimeout(20000, function () { if (!baigta) { l.destroy(); pabaiga('sdb neatsako'); } });
    l.on('error', function (e) { pabaiga('sdb ' + e.code); });
    l.on('close', function () { pabaiga('sdb rysys nutruko'); Object.keys(srautai).forEach(function (k) { srautai[k].uzdaryta(); }); });
    l.on('connect', function () { l.write(paketas('CNXN', 0x01000000, 4096, buf('host::\0'))); });
    var rysys = {
      baik: function () { baigta = true; l.end(); },
      atidaryk: function (paslauga, duomenys, galas) {
        var id = kitas++, s = { nuotolinis: 0, eile: [], laukia: false, baigtas: false };
        s.siusk = function (d) { while (d.length) { s.eile.push(d.slice(0, max)); d = d.slice(max); } s.stumk(); };
        s.stumk = function () { if (s.laukia || !s.nuotolinis || !s.eile.length) return; s.laukia = true; l.write(paketas('WRTE', id, s.nuotolinis, s.eile.shift())); };
        s.gauta = duomenys;
        s.uzdaryta = function () { if (s.baigtas) return; s.baigtas = true; delete srautai[id]; galas(); };
        srautai[id] = s; l.write(paketas('OPEN', id, 0, buf(paslauga + '\0')));
        return s;
      }
    };
    l.on('data', function (d) {
      g = Buffer.concat([g, d]);
      while (g.length >= 24) {
        var n = g.readUInt32LE(12); if (g.length < 24 + n) return;
        var k = g.slice(0, 4).toString(), a = g.readUInt32LE(4), b = g.readUInt32LE(8), t = g.slice(24, 24 + n), s = srautai[b];
        g = g.slice(24 + n);
        if (k === 'CNXN') { max = Math.min(4096, b || 4096); if (!baigta) { baigta = true; l.setTimeout(0); cb(null, rysys); } }
        else if (k === 'AUTH') { l.destroy(); pabaiga('sdb reikalauja leidimo'); }
        else if (k === 'OKAY' && s) { s.nuotolinis = a; s.laukia = false; s.stumk(); }
        else if (k === 'WRTE' && s) { l.write(paketas('OKAY', b, a)); s.gauta(t); }
        else if (k === 'CLSE' && s) { l.write(paketas('CLSE', b, a)); s.uzdaryta(); }
      }
    });
  }
  function ikelk(r, failas, cb) {
    var ats = tuscias(0), baigta = false;
    function gala(e) { if (!baigta) { baigta = true; cb(e); } }
    var s = r.atidaryk('sync:', function (t) {
      ats = Buffer.concat([ats, t]); if (ats.length < 8) return;
      var k = ats.slice(0, 4).toString(); gala(k === 'OKAY' ? null : 'ikelti nepavyko: ' + ats.slice(8).toString());
    }, function () { gala('ikelimas nutruko'); });
    function dalis(k, n, d) { var h = tuscias(8); h.write(k, 0); h.writeUInt32LE(n, 4); return d ? Buffer.concat([h, d]) : h; }
    var kur = buf(KELIAS + ',33261'), v = [dalis('SEND', kur.length, kur)], i;
    for (i = 0; i < failas.length; i += 4000) v.push(dalis('DATA', Math.min(4000, failas.length - i), failas.slice(i, i + 4000)));
    v.push(dalis('DONE', Math.floor(Date.now() / 1000)));
    s.siusk(Buffer.concat(v));
  }
  function diek(vardas, failas) {
    busena = 'diegiu'; zurnalas = ''; programa = vardas;
    function gala(e) { busena = e ? 'klaida' : 'idiegta'; if (e) rasyk(e); }
    sdb(function (e, r) {
      if (e) return gala(e);
      rasyk('prisijungta');
      ikelk(r, failas, function (e2) {
        if (e2) { r.baik(); return gala(e2); }
        rasyk('ikelta ' + failas.length + ' B');
        var t = '', baigta = false, riba = setTimeout(function () { pab('diegimas uztruko per ilgai'); }, 90000);
        function pab(k) {
          if (baigta) return; baigta = true; clearTimeout(riba); r.baik(); rasyk(t);
          gala(k || (/fail|error|not allowed|invalid/i.test(t) ? 'televizorius atmete paketa' : (/install completed|key\[end\] val\[ok\]|spend time/i.test(t) ? null : 'neaiskus atsakymas')));
        }
        r.atidaryk('shell:0 vd_appinstall ' + vardas + ' ' + KELIAS, function (d) { t += d.toString(); if (/spend time/i.test(t)) setTimeout(pab, 300); }, function () { pab(); });
      });
    });
  }

  /* ---- HTTP: busena visiems namu tinkle, diegimas tik su parasu ---- */
  /* Parasas dengia ir varda, ir faila: kito vardo tam paciam failui priskirti negalima. */
  function parasasTinka(vardas, d, p) {
    try { var v = crypto.createVerify('RSA-SHA256'); v.update(buf(vardas + '\n')); v.update(d); return v.verify(RAKTAS, p, 'base64'); } catch (e) { return false; }
  }
  srv = http.createServer(function (q, r) {
    var vietinis = /^(::ffff:)?127\.0\.0\.1$/.test(q.socket.remoteAddress || '');
    function atsakyk(k) { r.writeHead(k, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }); r.end(JSON.stringify({ versija: VERSIJA, busena: busena, programa: programa, zurnalas: zurnalas })); }
    if (q.method === 'GET') return atsakyk(200);
    if (q.method === 'POST' && q.url === '/baigti' && vietinis) { atsakyk(200); srv.close(); return; }
    if (q.method !== 'POST' || q.url !== '/diegti') return atsakyk(404);
    if (busena === 'diegiu') return atsakyk(409);
    var v = [], n = 0, per = false;
    q.on('data', function (d) { n += d.length; if (n > RIBA) { per = true; q.destroy(); } else v.push(d); });
    q.on('end', function () {
      if (per) return;
      var d = Buffer.concat(v), vardas = String(q.headers['x-paketas'] || '');
      if (!d.length || !/^org\.vaizdai\.[a-z0-9]{1,20}$/.test(vardas) || !parasasTinka(vardas, d, String(q.headers['x-parasas'] || ''))) return atsakyk(403);
      if (busena === 'diegiu') return atsakyk(409);
      diek(vardas, d); atsakyk(202);
    });
  });
  srv.on('error', function () {});
  srv.listen(PORTAS, '0.0.0.0');
})();
