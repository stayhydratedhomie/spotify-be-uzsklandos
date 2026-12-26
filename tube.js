/* TUBE: TizenBrew tarnyba si scenariju ivykdo savo lange vos jam atsidarius.
 * Jis padaro ta pati, ka ranka pasirinktas TizenTube modulis: pranesa tarnybai ir pereina i jo puslapi. ES5. */
(function () {
  if (!/tizenbrew-ui/.test(location.href) || window.__tube) return;
  window.__tube = true;
  var e = document.documentElement; e.style.background = '#0f0f0f'; e.style.opacity = '0';
  var baigta = false, w;
  function rodyk() { if (!baigta) { baigta = true; e.style.opacity = ''; e.style.background = ''; } }
  setTimeout(rodyk, 12000); // nepavykus lieka iprastas moduliu sarasas
  function klausk() { w.send(JSON.stringify({ type: 4 })); }
  w = new WebSocket('ws://localhost:8081');
  w.onerror = rodyk;
  w.onopen = klausk;
  w.onmessage = function (z) {
    var m = JSON.parse(z.data), i, t = null;
    if (m.type !== 4 || baigta) return;
    if (!m.payload) { setTimeout(klausk, 200); return; }
    for (i = 0; i < m.payload.length; i++) if (/tizentube/i.test(m.payload[i].name + ' ' + m.payload[i].appName) && m.payload[i].appPath) { t = m.payload[i]; break; }
    if (!t) { rodyk(); return; }
    baigta = true;
    for (i = 0; i < (t.keys || []).length; i++) { try { tizen.tvinputdevice.registerKey(t.keys[i]); } catch (x) {} }
    w.send(JSON.stringify({ type: 5, payload: t }));
    setTimeout(function () { location.href = t.appPath; }, 120);
  };
})();
