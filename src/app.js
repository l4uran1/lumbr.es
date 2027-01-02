(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var DATA = JSON.parse($('data').textContent);
  var SCENES = DATA.scenes;
  var CFG = DATA.config;
  var GIFT = location.hash.slice(1); // se lee ya: al elegir paisaje en la portada cambia la dirección y la almohadilla se pierde
  // Los regalos llegan por /regalo/<lugar>/ (misma página, con su título al compartir): se quita /regalo de la dirección.
  if (/^\/regalo\//.test(location.pathname)) try { history.replaceState(null, '', location.pathname.replace(/^\/regalo/, '') + location.search + location.hash); } catch (e) {}
  // Páginas con intención (site: /nochevieja/, /san-juan/, /dormir/, /concentrarte/): se decide ya, porque el regalo,
  // el encendido y la dirección dependen de ello. EVT: noches con cuenta atrás hasta medianoche (Nochevieja y San Juan).
  var MODE = DATA.mode || '', SJ = MODE === 'sanjuan', NYE = MODE === 'nochevieja', EVT = NYE || SJ;
  // Hora de España: la medianoche es la peninsular, o la de Canarias (una hora más tarde) si se está allí.
  // Canarias se decide por la IP (/api/hora, cabecera de Vercel) y, mientras no responde o sin ella, por la zona del dispositivo.
  // El reloj del dispositivo se corrige con el del servidor, así que da igual que vaya adelantado o atrasado.
  var clockOff = 0, CANARY = false;
  try { CANARY = Intl.DateTimeFormat().resolvedOptions().timeZone === 'Atlantic/Canary'; } catch (e) {}
  // Quien elige a mano «hora canaria» o «peninsular» (aviso de Nochevieja) manda sobre la IP y el dispositivo.
  // Se guarda también en una cookie para que el servidor no redirija a la portada antes de la medianoche canaria.
  var canaryPick = null; try { canaryPick = localStorage.getItem('lumbres.canary'); } catch (e) {}
  if (canaryPick !== null) CANARY = canaryPick === '1';
  function canaryCookie() { try { document.cookie = 'lumbres_canary=' + (CANARY ? 1 : 0) + '; path=/; max-age=31536000; samesite=lax'; } catch (e) {} }
  canaryCookie();
  function now() { return Date.now() + clockOff; }
  // Con ?ensayo (o ?ensayo=segundos) la medianoche llega a los 116 s: minuto y medio de «Prepara las uvas» antes de la bola.
  // En el ensayo de Nochevieja, los paisajes siguen este guion (segundos respecto a medianoche), pensado para grabar la promo:
  // cada 17 s mientras se preparan las uvas; 3 s antes de la bola; al acabar de bajar (y quieto durante los cuartos);
  // justo antes de las campanadas, la Alhambra; y con el «¡Feliz…!» y los fuegos, Cuenca de noche.
  var ENSAYO = /[?&]ensayo(?:=(-?\d+))?/.exec(location.search), ensayoAt = ENSAYO ? Date.now() + (+(ENSAYO[1] || 116)) * 1000 : 0;
  var ENSAYO_PLAN = [[-116, 'bardenas-reales'], [-99, 'aiguestortes'], [-82, 'valle-de-aran'], [-65, 'mallorca'], [-48, 'cadaques'],
    [-31, 'teide'], [-21, 'cabo-de-palos'], [-2, 'la-alhambra'], [36, 'cuenca']];
  // En el ensayo, &fin=segundos acorta los diez minutos después de las uvas (para probar el final sin esperar).
  var FIN = ENSAYO && /[?&]fin=(\d+)/.exec(location.search), AFTER = FIN ? Math.max(100, +FIN[1]) : 10 * 60;
  function midnight() {
    if (ENSAYO) return ensayoAt;
    // La del 31 de diciembre (1 de enero, 00:00) o la del 23 de junio (24, 00:00), en hora de España: UTC+1 en invierno y
    // UTC+2 en verano en la península; una hora menos en Canarias. Si ya pasó hace más de un día, la del año siguiente.
    var off = ((SJ ? 2 : 1) - (CANARY ? 1 : 0)) * 3600000, m = SJ ? 5 : 0, dd = SJ ? 24 : 1, y = new Date(now()).getUTCFullYear();
    var t = Date.UTC(y, m, dd) - off;
    if (now() > t + 24 * 3600000) t = Date.UTC(y + 1, m, dd) - off;
    return t;
  }
  var nyeAt = midnight();
  if (EVT && !ENSAYO && window.fetch) {
    var askT = Date.now();
    fetch('/api/hora/', { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (d) {
      if (d.t) clockOff = d.t - (askT + Date.now()) / 2;
      if (d.tz && canaryPick === null) { CANARY = d.tz === 'Atlantic/Canary'; canaryCookie(); }
      nyeAt = midnight(); nyeYear = yearOf();
    }).catch(function () {});
  }

  // Para dormir: fuego lento, la mitad final se va apagando (llama, sonido y pantalla) y al final no aparece nada.
  // Para concentrarse: sin cambios de paisaje ni avisos que distraigan; al terminar, una campana suave.
  var CONF = { dormir: { fixed: true, quiet: true }, concentrarte: { fixed: true, quiet: true } }[MODE] || {};
  if (MODE) document.body.classList.add('mode-' + MODE);
  // Modo grabación (?grabar), para vídeos: solo el paisaje y el fuego, encendido solo y sin fin, sin avisos, sin analítica,
  // sin contador y sin cambiar de paisaje. Opciones: &tiempo=nieve|lluvia|niebla, &hora=noche|tarde|dia|manana y
  // &velocidad=0|1|2 (rápida, intermedia, baja). scripts/grabar-video.mjs lo usa para generar los vídeos.
  var REC = /[?&]grabar\b/.test(location.search), RECQ = REC ? new URLSearchParams(location.search) : null;
  if (REC) { document.body.classList.add('rec'); CONF = { fixed: true, quiet: true }; }

  /* ---------- Paisajes ---------- */
  // Cada paisaje puede tener varias fotos (scenes.json -> images) y se elige una al azar.
  // Si no tiene ninguna, o el archivo falla, se dibuja una ilustración provisional.
  var sc = $('scene'), sx = sc.getContext('2d'), W = sc.width, H = sc.height;
  function rng(s) { return function () { s |= 0; s = s + 0x6D2B79F5 | 0; var t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  function drawFallback(s) {
    var r = rng(s.seed), g = sx.createLinearGradient(0, 0, 0, H * .72), i, k, x;
    g.addColorStop(0, s.sky[0]); g.addColorStop(.6, s.sky[1]); g.addColorStop(1, s.sky[2]);
    sx.fillStyle = g; sx.fillRect(0, 0, W, H);
    var n = Math.round(260 * (s.stars || 0));
    for (i = 0; i < n; i++) { var y = r() * H * .5; sx.fillStyle = 'rgba(255,250,240,' + (.25 + r() * .6) * (1 - y / (H * .5)) + ')'; sx.fillRect(r() * W, y, r() < .1 ? 2 : 1, r() < .1 ? 2 : 1); }
    var mx = W * (.18 + r() * .64), my = H * (.14 + r() * .14), mg = sx.createRadialGradient(mx, my, 0, mx, my, 150);
    mg.addColorStop(0, 'rgba(255,244,220,.95)'); mg.addColorStop(.13, 'rgba(255,244,220,.9)'); mg.addColorStop(.15, 'rgba(255,236,200,.22)'); mg.addColorStop(1, 'rgba(255,236,200,0)');
    sx.fillStyle = mg; sx.fillRect(mx - 150, my - 150, 300, 300);
    var L = s.ridges.length;
    for (k = 0; k < L; k++) {
      var base = H * (.5 + .13 * k), amp = H * .15 * s.peak / (1 + k * .55), p1 = r() * 9, p2 = r() * 9, p3 = r() * 9, f = 1 + r() * .8;
      if (s.water && k === L - 1) {
        var wy = H * s.water, wg = sx.createLinearGradient(0, wy, 0, H);
        wg.addColorStop(0, s.sky[2]); wg.addColorStop(.12, s.sky[1]); wg.addColorStop(1, s.sky[0]);
        sx.globalAlpha = .8; sx.fillStyle = wg; sx.fillRect(0, wy, W, H - wy); sx.globalAlpha = 1;
        for (i = 0; i < 70; i++) { var ry = wy + r() * (H - wy) * .6, rw = 20 + r() * 90; sx.fillStyle = 'rgba(255,236,200,' + (.04 + r() * .1) + ')'; sx.fillRect(mx - rw / 2 + (r() - .5) * 160, ry, rw, 1.5); }
        base = H * .86; amp = H * .07;
      }
      sx.fillStyle = s.ridges[k]; sx.beginPath(); sx.moveTo(0, H);
      for (x = 0; x <= W; x += 6) {
        var u = x / W * Math.PI * 2 * f;
        var v = .5 * Math.sin(u + p1) + .3 * Math.sin(u * 2.3 + p2) + .35 * Math.abs(Math.sin(u * 4.1 + p3)) + .06 * Math.sin(u * 17 + p1);
        sx.lineTo(x, base - amp * v);
      }
      sx.lineTo(W, H); sx.closePath(); sx.fill();
    }
    if (s.trees) {
      sx.fillStyle = s.ridges[L - 1];
      for (i = 0; i < 70 * s.trees; i++) {
        var tx = r() * W, th = 40 + r() * 110 * s.trees, ty = H * (.8 + r() * .1);
        if (Math.abs(tx - W / 2) < W * .16) th *= .45;
        sx.beginPath(); sx.moveTo(tx, ty - th); sx.lineTo(tx + th * .2, ty); sx.lineTo(tx - th * .2, ty); sx.closePath(); sx.fill();
      }
    }
    var fg = sx.createLinearGradient(0, H * .8, 0, H); fg.addColorStop(0, 'rgba(5,7,11,0)'); fg.addColorStop(1, 'rgba(5,7,11,.95)');
    sx.fillStyle = fg; sx.fillRect(0, H * .8, W, H * .2);
  }

  var cur = null;
  try { localStorage.removeItem('lumbres.favs'); } catch (e) {} // limpia los antiguos favoritos
  var photo = $('photo'), tag = $('placeTag');
  // Fotos en WebP (más ligeras) si el navegador las admite; si no, o si falta el archivo, el JPEG de siempre.
  var WEBP = false;
  function imgUrl(img) { return '/img/' + (WEBP ? img.file.replace(/\.jpe?g$/i, '.webp') : img.file); }
  photo.onerror = function () {
    if (/\.webp$/.test(photo.src) && cur && cur.shown) { photo.src = '/img/' + cur.shown.file; return; }
    photo.hidden = true; backdrop.classList.add('nophoto'); setTag(null);
  };
  // Panel «Sobre…»: el texto del paisaje que se está viendo. Sin texto, no hay enlace.
  function setAbout(s) {
    var has = Boolean(s.about && s.about.length), body = $('aboutBody');
    $('aboutOpen').hidden = !has;
    $('soundCredit').innerHTML = s.sound ? s.sound.creditHtml : '';
    if (!has) return;
    $('aboutName').textContent = s.name; $('aboutTitle').textContent = s.name;
    body.textContent = '';
    s.about.forEach(function (t) { var p = document.createElement('p'); p.textContent = t; body.appendChild(p); });
  }
  function setTag(credit) {
    tag.textContent = '';
    if (credit && credit.name) {
      tag.appendChild(document.createTextNode('Foto: '));
      if (credit.url) { var a = document.createElement('a'); a.href = credit.url; a.rel = 'noopener'; a.target = '_blank'; a.textContent = credit.name; tag.appendChild(a); }
      else tag.appendChild(document.createTextNode(credit.name));
    } else tag.textContent = 'Ilustración provisional';
  }
  function byId(id) { for (var i = 0; i < SCENES.length; i++) if (SCENES[i].id === id) return SCENES[i]; return null; }
  function byPath() { return byId(location.pathname.replace(/^\/|\/$/g, '')); }
  // Al azar, pero sin repetir: se recorren todos los lugares, barajados, antes de volver a empezar.
  var bag = [];
  function randomScene() {
    if (!bag.length) { bag = SCENES.slice(); for (var i = bag.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), t = bag[i]; bag[i] = bag[j]; bag[j] = t; } }
    var s = bag.pop();
    return s === cur && SCENES.length > 1 ? randomScene() : s;
  }
  // Cambio de paisaje: la foto nueva se descarga y decodifica antes de tocar nada; mientras, el fondo se funde a oscuro.
  // Luego cambian a la vez foto, encuadre, nombre y crédito, y se vuelve a ver. Así la foto anterior nunca se
  // descoloca con el encuadre de la siguiente. Además se deja precargado el siguiente paisaje al azar.
  var WX = null, wx = null, rainG = null, storyEl = null, storyG = null, storyId = '', storyAud = 0;
  var showTok = 0, nextUp = null, backdrop = document.querySelector('.backdrop');
  function pickImg(s) { return s.images && s.images.length ? s.images[Math.floor(Math.random() * s.images.length)] : null; }
  function loadImg(img) {
    var i = new Image(); i.src = imgUrl(img);
    return (i.decode ? i.decode() : new Promise(function (ok, ko) { i.onload = ok; i.onerror = ko; })).catch(function () {});
  }
  function showScene(s, mode, instant) {
    cur = s; var tok = ++showTok;
    var img = s.next || pickImg(s); s.next = null;
    var url = '/' + s.id + '/';
    // En las páginas con intención la dirección no cambia aunque cambie el paisaje.
    if (!MODE) try { if (mode === 'push') history.pushState(null, '', url); else if (mode === 'replace') history.replaceState(null, '', url); } catch (e) {}
    function apply() {
      if (tok !== showTok) return; // ya se ha pedido otro paisaje
      drawFallback(s.fallback);
      s.shown = img; backdrop.classList.toggle('nophoto', !img);
      if (img) { photo.hidden = false; photo.alt = s.name + ', ' + s.region; photo.style.objectPosition = img.focus || '50% 50%'; photo.src = imgUrl(img); setTag(img.credit); }
      else { photo.hidden = true; photo.removeAttribute('src'); setTag(null); }
      $('placeName').textContent = s.name; $('placeRegion').textContent = s.region;
      if (!MODE && location.pathname !== '/') document.title = 'Lumbre en ' + s.name + ' (' + s.region + ') · Lumbr.es';
      setAbout(s); placeSound(s); weatherShow(); storyShow();
      backdrop.classList.toggle('asis', Boolean(img && img.dusk === false)); // fotos que ya son de atardecer: sin velo azul
      backdrop.classList.remove('out');
      nextUp = randomScene(); nextUp.next = pickImg(nextUp); if (nextUp.next) loadImg(nextUp.next);
    }
    if (instant) { apply(); return; }
    backdrop.classList.add('out');
    var fade = new Promise(function (ok) { setTimeout(ok, 350); });
    Promise.all([img ? loadImg(img) : null, fade]).then(apply);
  }
  function skyTone() {
    var h = new Date().getHours(), t = h >= 6 && h < 10 ? 'manana' : h >= 10 && h < 18 ? 'dia' : h >= 18 && h < 21 ? 'tarde' : 'noche';
    if (REC && /^(manana|dia|tarde|noche)$/.test(RECQ.get('hora') || '')) t = RECQ.get('hora');
    backdrop.classList.remove('t-manana', 't-dia', 't-tarde', 't-noche'); backdrop.classList.add('t-' + t);
  }
  skyTone(); setInterval(skyTone, 5 * 60 * 1000);
  var first = (ENSAYO && NYE && byId(ENSAYO_PLAN[0][1])) || byId(DATA.initial) || byPath();
  // Si se entra por un lugar concreto (elegido o regalado), se queda fijo; solo cambia solo si se llegó al azar.
  var autoScenes = !first && !CONF.fixed;
  // Antes de la primera foto se comprueba (en milisegundos) si el navegador decodifica WebP.
  var webpTest = new Image();
  webpTest.onload = webpTest.onerror = function () {
    WEBP = webpTest.width === 1;
    loadLogs();
    if (first) showScene(first, null, true); else showScene(randomScene(), null, true); // la portada se queda en lumbr.es
    if (REC) { st.total = 1e9; ignite(); }
  };
  webpTest.src = 'data:image/webp;base64,UklGRhoAAABXRUJQVlA4TA0AAAAvAAAAEAcQERGIiP4HAA==';
  addEventListener('popstate', function () { var s = byPath(); if (s && s !== cur) showScene(s); });
  // Mientras la lumbre arde, el paisaje cambia solo cada sceneMinutes (site.config.json; 0 lo desactiva).
  var litT = 0, marks = {}, giftAsked = false;
  var sceneT = 0, SCENE_EVERY = Math.max(0, +CFG.sceneMinutes || 0) * 60;
  $('nextScene').onclick = function () { sceneT = 0; showScene(nextUp || randomScene(), 'push'); logEvent('Otro paisaje'); };

  /* ---------- Estado de la lumbre ---------- */
  // Analítica: eventos con nombre; si el script no está cargado, no hace nada.
  function logEvent(name, data) { if (REC) return; try { if (window.lumbreEvent) window.lumbreEvent(name, data); } catch (e) {} }
  function setState(c) { var b = document.body.classList; b.remove('lit', 'unlit', 'embers'); c.split(' ').forEach(function (x) { b.add(x); }); storyMark(); }
  // El mensaje de fin de lumbre nace oculto en el HTML y se habilita aquí, ya con los estilos cargados.
  $('done').hidden = false;
  var st = { lit: false, embers: false, total: 5 * 60, left: 5 * 60, level: 0, boost: 0 };
  var pressed = $('times').querySelector('[aria-pressed="true"]');
  if (pressed) { st.total = st.left = st.picked = +pressed.dataset.min * 60; $('clock').textContent = fmt(st.left); }
  // Al consumirse, «+5 min» junto al reloj la vuelve a encender; «Encender otra» solo queda en Concentrarte (otra sesión).
  if (MODE !== 'concentrarte') $('again').hidden = true;
  if (MODE === 'concentrarte') { $('done').querySelector('h2').textContent = 'Sesión terminada'; $('done').querySelector('p').textContent = 'Buen trabajo. Descansa unos minutos antes de la siguiente.'; $('again').textContent = 'Otra sesión'; }
  var noteT, sayCount = 0;
  // Aviso breve. Con "link" añade un enlace (se usa para la propina) y se queda algo más de tiempo.
  function say(t, link) {
    if (REC) return;
    var n = $('note'); n.hidden = false; n.textContent = t;
    if (link) { var l = document.createElement('a'); l.href = link.url; if (!link.same) { l.target = '_blank'; l.rel = 'noopener'; } l.textContent = link.text; n.appendChild(l); }
    sayCount++;
    n.classList.add('show'); clearTimeout(noteT); noteT = setTimeout(function () { n.classList.remove('show'); }, link ? 7000 : 3600);
  }
  // Compartir: el enlace es el del paisaje que se está viendo. En móvil abre el menú del sistema; si no lo hay, copia el enlace.
  function copyText(t) {
    if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(t).catch(function () { return copyOld(t); });
    return copyOld(t);
  }
  function copyOld(t) {
    return new Promise(function (ok, no) {
      var a = document.createElement('textarea'); a.value = t; a.setAttribute('readonly', ''); a.style.cssText = 'position:fixed;left:-99px;top:0;opacity:0';
      document.body.appendChild(a); a.select(); var done = false; try { done = document.execCommand('copy'); } catch (e) {}
      a.remove(); if (done) ok(); else no();
    });
  }
  // Regalar la lumbre: primero pregunta el nombre (opcional) y luego comparte el enlace del paisaje.
  // El nombre viaja tras la almohadilla (#Laura): esa parte del enlace no se envía al servidor.
  // Formato corto y legible: #Nombre, #Nombre:Dedicatoria o #Nombre:Dedicatoria:minutos (los minutos solo si no son 120).
  // Los espacios van como "_" y las letras con tilde tal cual; solo se codifican los signos que podrían cortar el enlace.
  function giftPart(t) { return t.replace(/[^\p{L}\p{N} .-]/gu, function (c) { return encodeURIComponent(c).replace(/[!'()*_~]/g, function (x) { return '%' + x.charCodeAt(0).toString(16).toUpperCase(); }); }).replace(/ /g, '_').replace(/\.$/, '%2E'); }
  function giftHash(who, note, min) { var p = [giftPart(who)]; if (note || min !== 120) p.push(giftPart(note || '')); if (min !== 120) p.push(String(min)); return '#' + p.join(':'); }
  var giftForm = $('gift'), giftName = $('giftName');
  function giftReset() { giftForm.hidden = true; $('share').hidden = false; }
  $('share').onclick = function () {
    // Devolver un regalo: el panel completo (dedicatoria, duración, WhatsApp), con el mismo lugar.
    if (this.dataset.vuelta && giftBox.showModal && window.lumbreGift) { window.lumbreGift.open(cur && cur.id); logEvent('Abre el regalo', { lugar: cur && cur.id, via: 'de vuelta' }); return; }
    try { giftName.value = localStorage.getItem('lumbres.name') || ''; } catch (e) {}
    $('share').hidden = true; giftForm.hidden = false;
  };
  giftForm.onsubmit = function (e) {
    e.preventDefault();
    var who = giftName.value.replace(/\s+/g, ' ').trim().slice(0, 30);
    try { if (who) localStorage.setItem('lumbres.name', who); else localStorage.removeItem('lumbres.name'); } catch (err) {}
    var min = Math.round((st.picked || st.total) / 60);
    var url = location.origin + (who ? '/regalo' : '') + (cur ? '/' + cur.id + '/' : '/') + (who ? giftHash(who, '', min) : '');
    var where = cur ? ' en ' + cur.name : '';
    var data = { title: 'Lumbr.es', text: (who ? 'Te regalo una lumbre' : 'Una pausa junto al fuego') + where + '.', url: url };
    var via = (who ? 'con nombre' : 'sin nombre') + ($('share').dataset.vuelta ? ', de vuelta' : '');
    giftReset();
    if (navigator.share) {
      navigator.share(data).then(function () { logEvent('Comparte', { via: 'menu', regalo: via }); }).catch(function () {}); // si cancela, no pasa nada
      return;
    }
    copyText(url).then(function () { say('Enlace copiado. Pégalo donde quieras.'); logEvent('Comparte', { via: 'copia', regalo: via }); },
      function () { say('Copia este enlace: ' + url); });
  };
  // Ayuda para la tele: un panel breve, desde el menú de ayuda o desde un regalo recibido.
  var aboutBox = $('aboutBox');
  $('aboutOpen').onclick = function () { if (aboutBox.showModal) { $('aboutCredits').open = false; aboutBox.showModal(); logEvent('Abre sobre el lugar', { lugar: cur && cur.id }); } };
  $('aboutClose').onclick = function () { aboutBox.close(); };
  aboutBox.addEventListener('click', function (e) { if (e.target === aboutBox) aboutBox.close(); });
  var tvBox = $('tvBox');
  function tvOpen(from) { if (tvBox.showModal) tvBox.showModal(); else tvBox.setAttribute('open', ''); logEvent('Abre la ayuda de la tele', { desde: from }); }
  $('tv').onclick = function () { helpSet(false); tvOpen('ayuda'); };
  $('giftTv').onclick = function () { tvOpen('regalo'); };
  $('tvClose').onclick = function () { if (tvBox.close) tvBox.close(); else tvBox.removeAttribute('open'); };
  tvBox.addEventListener('click', function (e) { if (e.target === tvBox) tvBox.close(); });
  // «Regala una lumbre» abre un panel aquí mismo, sin apagar nada. Sin <dialog>, o abriéndolo en otra pestaña, lleva a /regala/.
  var giftBox = $('giftBox');
  $('giftClose').onclick = function () { giftBox.close(); };
  giftBox.addEventListener('click', function (e) { if (e.target === giftBox) giftBox.close(); });
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[href^="/regala/"]');
    if (!a || e.ctrlKey || e.metaKey || e.shiftKey || !giftBox.showModal || !window.lumbreGift) return;
    e.preventDefault(); helpSet(false); $('note').classList.remove('show');
    window.lumbreGift.open(cur && cur.id); logEvent('Abre el regalo', a.dataset.temporada ? { lugar: cur && cur.id, temporada: a.dataset.temporada } : { lugar: cur && cur.id });
  });
  if (CFG.tipUrl) { $('tipLink').href = CFG.tipUrl; $('tipLink').hidden = false; }
  // Si la propina es de Ko-fi y el navegador tiene <dialog>, los enlaces a tipUrl abren el panel de Ko-fi en un modal.
  // Si no, siguen abriendo Ko-fi en una pestaña nueva, como antes.
  var tipBox = $('tipBox'), tipEmbed = null;
  if (CFG.tipUrl && /^https:\/\/(www\.)?ko-fi\.com\//.test(CFG.tipUrl) && tipBox && tipBox.showModal) {
    tipEmbed = CFG.tipUrl.split('?')[0].replace(/\/?$/, '/') + '?hidefeed=true&widget=true&embed=true&preview=true';
    $('tipOut').href = CFG.tipUrl;
    $('tipClose').onclick = function () { tipBox.close(); };
    tipBox.addEventListener('click', function (e) { // clic fuera del panel (en el fondo oscuro)
      var r = tipBox.getBoundingClientRect();
      if (e.target === tipBox && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)) tipBox.close();
    });
    document.addEventListener('click', function (e) {
      var a = e.target.closest && e.target.closest('a');
      if (!a || a.id === 'tipOut' || a.getAttribute('href') !== CFG.tipUrl) return;
      e.preventDefault();
      if (!$('tipFrame').src) $('tipFrame').src = tipEmbed; // se carga solo la primera vez que se abre
      $('note').classList.remove('show');
      tipBox.showModal(); logEvent('Abre la propina');
    });
  }
  function fmt(s) { s = Math.max(0, Math.ceil(s)); var h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = s % 60; return (h ? h + ':' : '') + (m < 10 ? '0' : '') + m + ':' + (x < 10 ? '0' : '') + x; }
  $('times').onclick = function (e) {
    var b = e.target.closest('button'); if (!b) return;
    [].forEach.call(this.children, function (c) { c.setAttribute('aria-pressed', c === b); });
    st.total = (+b.dataset.min) * 60; st.picked = st.total; st.left = st.total; $('clock').textContent = fmt(st.left);
  };
  // Lumbre regalada: si el enlace trae #Nombre o #Nombre:Dedicatoria, lo dice el titular, muestra la dedicatoria y deja elegida la duración.
  (function () {
    var h = GIFT; if (!h) return;
    var q = {}, dec = function (v) { try { return decodeURIComponent(v); } catch (e) { return v; } };
    if (/(^|&)de=/.test(h)) h.split('&').forEach(function (kv) { var i = kv.indexOf('='); if (i > 0) q[kv.slice(0, i)] = dec(kv.slice(i + 1)); }); // enlaces antiguos
    else { var parts = h.split(':').map(function (v) { return dec(v.replace(/_/g, ' ')); }); q.de = parts[0]; q.nota = parts[1] || ''; q.min = parts[2] || 120; }
    try { if (location.hash) history.replaceState(null, '', location.pathname); } catch (e) {} // fuera del enlace antes de que lo vea la analítica
    var who = (q.de || '').replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 30);
    if (!who) return;
    var t = $('hearthTitle'); t.textContent = who + (SJ ? ' te regala una noche de San Juan junto al fuego' : EVT ? ' te regala una Nochevieja junto al fuego' : ' te regala una lumbre'); t.classList.add('gifted'); $('giftTv').hidden = false; if (!nyeCounting()) $('light').textContent = 'Enciéndela';
    var note = (q.nota || '').replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 80);
    // Al consumirse, se propone devolver el gesto: el mismo «Regala esta lumbre», con el nombre de quien la regaló.
    if (who && !EVT && MODE !== 'concentrarte') {
      $('done').querySelector('p').textContent = 'Te la regaló ' + who + '. ¿Le devuelves el gesto?';
      $('share').querySelector('span').textContent = 'Regálale tú una lumbre';
      $('share').dataset.vuelta = '1';
    }
    if (note) { var n = $('hearthNote'); n.textContent = '«' + note + '»'; n.hidden = false; n.dataset.gift = '1'; n.className = 'gift-note'; }
    // Si la duración del regalo no está entre las de la página (los regalos de 2 h, o los antiguos de 5 min), se añade su botón.
    var gm = Math.round(+q.min || 0), chip = $('times').querySelector('[data-min="' + gm + '"]');
    if (!chip && gm >= 1 && gm <= 240) {
      chip = document.createElement('button'); chip.className = 'chip'; chip.dataset.min = gm; chip.setAttribute('aria-pressed', 'false');
      chip.textContent = gm < 60 ? gm + ' min' : Math.floor(gm / 60) + ' h' + (gm % 60 ? ' ' + (gm % 60) : '');
      var after = [].filter.call($('times').children, function (c) { return +c.dataset.min > gm; })[0];
      $('times').insertBefore(chip, after || null); // en su orden
    }
    if (chip) chip.click();
    logEvent('Abre un regalo');
  })();
  function ignite(auto) {
    st.tailMax = 0; document.body.style.removeProperty('--sleep'); document.querySelector('.timer').hidden = false;
    if (nyeCounting()) { st.total = Math.ceil(toMidnight()) + AFTER; st.tailMax = 60; } // a las 00:09 empieza a apagarse; a las 00:10, brasas
    // Nochevieja, llegando ya pasada la medianoche (y antes de las 00:10): arde lo que queda hasta las 00:10, como la de todos.
    else if (auto === true && NYE && toMidnight() <= 0) { st.total = Math.max(20, Math.ceil(AFTER + toMidnight())); st.tailMax = Math.min(60, st.total); }
    st.lit = true; st.embers = false; st.left = st.total; sceneT = 0; litT = 0; marks = {}; setState('lit'); audioStart();
    if (auto === 'leño') logEvent('Echa un leño', { tras: 'consumirse' });
    else logEvent('Enciende la lumbre', { minutos: Math.round(st.total / 60), paisaje: cur ? cur.id : '' });
    playFire();
    keepAwake();
    liveStart();
  }
  // Pantalla encendida mientras arde. El navegador suelta el bloqueo al cambiar de pestaña o de app: se pide otra vez al volver.
  var wake = null;
  function keepAwake() {
    if (wake || !navigator.wakeLock) return;
    try { navigator.wakeLock.request('screen').then(function (w) { wake = w; w.addEventListener('release', function () { wake = null; }); }).catch(function () {}); } catch (e) {}
  }
  function letSleep() { if (wake) { try { wake.release(); } catch (e) {} wake = null; } }
  document.addEventListener('visibilitychange', function () { if (!document.hidden && st.lit && !st.embers) keepAwake(); });
  $('light').onclick = function () { ignite(); };
  // El nombre del lugar abre una lista con todos los lugares. Elegir uno cambia el paisaje en la misma página,
  // con la lumbre encendida o apagada, y lo deja fijo. Sin JavaScript, el enlace sigue llevando a /lugares/.
  var menu = $('placesMenu'), menuList = $('placesList'), placeLink = $('placeLink');
  SCENES.slice().sort(function (a, b) { return a.name.localeCompare(b.name, 'es'); }).forEach(function (s) {
    var li = document.createElement('li'), b = document.createElement('button');
    b.type = 'button'; b.dataset.id = s.id;
    var n = document.createElement('span'); n.className = 'pm-name'; n.textContent = s.name;
    var r = document.createElement('span'); r.className = 'pm-region'; r.textContent = s.region;
    b.appendChild(n); b.appendChild(r); li.appendChild(b); menuList.appendChild(li);
  });
  function menuOpen(on) {
    menu.hidden = !on; placeLink.setAttribute('aria-expanded', on);
    if (!on) return;
    var r = document.querySelector('.place').getBoundingClientRect();
    menu.style.top = Math.round(r.bottom + 8) + 'px';
    [].forEach.call(menuList.querySelectorAll('button'), function (b) { b.setAttribute('aria-current', cur && b.dataset.id === cur.id ? 'true' : 'false'); });
    var c = menuList.querySelector('[aria-current="true"]') || menuList.querySelector('button');
    if (c) { c.scrollIntoView({ block: 'nearest' }); c.focus({ preventScroll: true }); }
  }
  placeLink.addEventListener('click', function (e) { e.preventDefault(); menuOpen(menu.hidden); if (!menu.hidden) logEvent('Abre los lugares'); });
  menuList.addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return;
    menuOpen(false);
    var s = byId(b.dataset.id); if (!s || s === cur) return;
    autoScenes = false; sceneT = 0; showScene(s, 'push'); logEvent('Elige lugar', { lugar: s.id });
  });
  document.addEventListener('click', function (e) { if (!menu.hidden && !menu.contains(e.target) && !placeLink.contains(e.target)) menuOpen(false); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !menu.hidden) { menuOpen(false); placeLink.focus(); } });
  $('again').onclick = function () { giftReset(); storyStop(); st.lit = false; st.embers = false; setState('unlit'); st.total = st.picked || st.total; st.left = st.total; $('clock').textContent = fmt(st.left); };
  $('log').onclick = function () {
    // Consumida, el leño la vuelve a encender cinco minutos (en Nochevieja y San Juan el botón no se ve).
    // Es gratis, como mientras arde, y el aviso ofrece la propina al lado.
    if (st.embers && !EVT) {
      st.total = 300; ignite('leño'); st.boost = 1; crackle(1); crackle(.8);
      say('Un leño más: 5 minutos extra.', CFG.tipUrl ? { url: CFG.tipUrl, text: '¿Invitas tú a uno?' } : null);
      return;
    }
    if (!st.lit || st.embers) { say('Primero enciende la lumbre.'); return; }
    st.boost = 1; st.left += 300; st.total = Math.max(st.total, st.left);
    crackle(1); crackle(.8); logEvent('Echa un leño');
    // El leño es gratis; la propina se ofrece al lado, sin abrir nada por su cuenta.
    say('Un leño más: 5 minutos extra.', CFG.tipUrl ? { url: CFG.tipUrl, text: '¿Invitas tú a uno?' } : null);
  };
  /* ---------- Quema lo que quieras dejar atrás ---------- */
  // Se escribe, cae a la lumbre y arde. El texto no se guarda ni se envía: solo se cuenta que alguien ha quemado algo.
  var burnForm = $('burnForm'), burnText = $('burnText');
  // Ideas para empezar a escribir (cambian cada vez) y lo que queda después, en grande, mientras sube el humo.
  var BURN_HINTS = ['Una preocupación que no te deja dormir…', 'Algo que no salió como querías…', 'Un «y si…» que vuelve una y otra vez…',
    'Una prisa, un rencor, un miedo…', 'Algo que ya no quieres cargar…', 'Lo que te dijiste y no era verdad…'];
  var BURN_AFTER = ['Ya es humo', 'Ya pesa menos', 'Que se lo lleve el fuego', 'Respira hondo'];
  function burnDone() {
    var t = BURN_AFTER[Math.floor(Math.random() * BURN_AFTER.length)];
    if (!nyeBox.hidden && !nyeBox.classList.contains('fade')) { say(t + '.'); return; } // en plena cuenta atrás, sin tapar nada
    nyeShow('', t, 'soft');
    setTimeout(function () { nyeBox.classList.add('fade'); setTimeout(function () { if (nyeBox.classList.contains('fade')) nyeBox.hidden = true; }, 1300); }, 3200);
  }
  var reduceMotion = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  function sparks(n, x, y, spread, soft) {
    if (reduceMotion) return;
    for (var i = 0; i < n; i++) {
      var e = document.createElement('span'); e.className = 'spark';
      e.style.left = (x + (Math.random() - .5) * spread) + 'px'; e.style.top = y + 'px';
      e.style.setProperty('--dx', ((Math.random() - .5) * (soft ? 70 : 140)) + 'px'); e.style.setProperty('--dy', -((soft ? 70 : 120) + Math.random() * (soft ? 190 : 280)) + 'px');
      e.style.setProperty('--t', (1.1 + Math.random() * 1.5) + 's'); e.style.animationDelay = (Math.random() * .7) + 's';
      document.body.appendChild(e); setTimeout(e.remove.bind(e), 3400);
    }
  }
  $('burn').onclick = function () {
    if (!st.lit || st.embers) { say('Primero enciende la lumbre.'); return; }
    burnForm.querySelector('label').textContent = '¿Qué quieres soltar?';
    burnText.placeholder = BURN_HINTS[Math.floor(Math.random() * BURN_HINTS.length)];
    burnText.value = ''; burnForm.hidden = false; burnText.focus(); logEvent('Abre quemar');
  };
  $('burnCancel').onclick = function () { burnForm.hidden = true; if (sjWish) sjFelices(); };
  burnText.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); if (burnForm.requestSubmit) burnForm.requestSubmit(); else burnForm.onsubmit(e); }
    if (e.key === 'Escape') { burnForm.hidden = true; if (sjWish) sjFelices(); }
  });
  burnForm.onsubmit = function (e) {
    e.preventDefault();
    var t = burnText.value.replace(/\s+/g, ' ').trim();
    if (!t) { burnText.focus(); return; }
    burnForm.hidden = true; burnText.value = '';
    burnPaper(t); logEvent('Quema algo');
  };
  function burnPaper(t) {
    var r = $('pit').getBoundingClientRect(), cx = r.left + r.width / 2, fy = r.top + r.height * .55;
    if (reduceMotion) { st.boost = 1; burnDone(); return; }
    var p = document.createElement('div'); p.className = 'paper'; p.textContent = t; p.style.top = (r.top + r.height * .7) + 'px';
    document.body.appendChild(p);
    setTimeout(function () { st.boost = 1.2; whoosh(); crackle(1); sparks(18, cx, fy, r.width * .35); }, 1100);
    setTimeout(function () { sparks(12, cx, fy, r.width * .3); }, 2400);
    setTimeout(function () { p.remove(); if (sjWish) sjFelices(); else burnDone(); }, 4000);
  }

  /* ---------- Nochevieja ---------- */
  // En /nochevieja/ hay siempre una cuenta atrás hasta medianoche. Cuando quedan 12 horas la lumbre se enciende sola y
  // arde hasta medianoche; cinco minutos antes, «Prepara las uvas»; luego, como en la Puerta del Sol, baja la bola con el
  // carillón, suenan los cuartos y, desde las 00:00:00, las doce campanadas cada tres segundos, con una uva por campanada.
  function yearOf() { return ENSAYO ? new Date().getFullYear() + 1 : new Date(nyeAt + 2 * 3600000).getUTCFullYear(); }
  var nyeYear = yearOf();
  function toMidnight() { return (nyeAt - now()) / 1000; }
  function nyeCounting() { var t = toMidnight(); return EVT && t > 0 && t <= 12 * 3600; }
  function human(t) { var h = Math.floor(t / 3600), m = Math.ceil((t % 3600) / 60); if (m === 60) { h++; m = 0; } return (h ? h + ' h' + (m ? ' ' : '') : '') + (m || !h ? m + ' min' : ''); }
  var nyeArmed = false, nyeNoteT = 0;
  function nyeNote() {
    var n = $('hearthNote'); if (n.dataset.gift) return;
    var t = toMidnight();
    n.textContent = NYE
      ? (t > 0 ? 'Cuando queden 12 horas para las campanadas, la lumbre se encenderá sola, arderá hasta medianoche y dará las doce campanadas. Hora ' + (CANARY ? 'de Canarias.' : 'peninsular.')
        : '¡Feliz año nuevo! Que arda bonito.')
      : SJ
      ? (nyeCounting() ? 'Arde hasta medianoche. A las doce, escribe lo que quieras dejar atrás y échalo al fuego. Quedan ' + human(t) + '.'
        : t <= 0 ? '¡Feliz San Juan! Que arda bonito.'
        : 'El 23 de junio, desde mediodía, esta lumbre arderá hasta medianoche para quemar lo que quieras dejar atrás.')
      : (nyeCounting() ? 'Arde hasta medianoche y da las doce campanadas con la hora de este dispositivo. Quedan ' + human(t) + '.'
        : t <= 0 ? '¡Feliz año nuevo! Que arda bonito.'
        : 'El 31 de diciembre, desde mediodía, esta lumbre arderá hasta medianoche y dará las doce campanadas.');
    n.className = 'nye-note'; n.hidden = false;
    if (NYE && toMidnight() > 0) {
      var b = document.createElement('button'); b.type = 'button'; b.className = 'tz-switch';
      b.textContent = CANARY ? '¿Estás en la península o en Baleares? Usa su hora' : '¿Estás en Canarias? Usa la hora canaria';
      b.onclick = function () {
        CANARY = !CANARY; canaryPick = CANARY ? '1' : '0';
        try { localStorage.setItem('lumbres.canary', canaryPick); } catch (e) {}
        canaryCookie(); nyeAt = midnight(); nyeNote(); if (!st.lit) nyeHearth();
        logEvent('Cambia la hora', { canarias: CANARY ? 'sí' : 'no' });
      };
      n.appendChild(document.createTextNode(' ')); n.appendChild(b);
    }
  }
  // Cuenta atrás de la pantalla de inicio: días, horas, minutos y segundos hasta medianoche; pasada, la felicitación.
  // «Faltan · días · horas · min · seg · para las campanadas»; sin días cuando queda menos de uno. Pasada la medianoche,
  // la felicitación. Para los lectores de pantalla, el mismo dato en una frase (se actualiza cada minuto).
  var countLast = -1, countSay = '';
  function nyeCount() {
    var t = toMidnight(), s = Math.max(0, Math.ceil(t));
    if (s === countLast) return; countLast = s;
    var box = $('nyeCount'), two = function (v) { return (v < 10 ? '0' : '') + v; };
    if (t <= 0) {
      $('ncUnits').hidden = true; $('ncBottom').hidden = true; $('ncTop').textContent = '¡Feliz ' + nyeYear + '!'; $('ncTop').className = 'nc-feliz';
      box.setAttribute('aria-label', '¡Feliz ' + nyeYear + '!'); return;
    }
    var d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60), sec = s % 60;
    $('ncDays').hidden = !d; $('ncD').textContent = d; $('ncDl').textContent = d === 1 ? 'día' : 'días';
    $('ncH').textContent = two(h); $('ncM').textContent = two(m);
    var e = $('ncS'); e.textContent = two(sec); e.classList.remove('tick'); void e.offsetWidth; e.classList.add('tick');
    var spoken = 'Faltan ' + (d ? d + (d === 1 ? ' día, ' : ' días, ') : '') + h + ' horas y ' + m + ' minutos para las campanadas';
    if (spoken !== countSay) { countSay = spoken; box.setAttribute('aria-label', spoken); }
  }
  function nyeHearth() {
    var on = nyeCounting(); nyeArmed = on;
    if (NYE) {
      // Antes de medianoche no hay botón ni duraciones: solo la cuenta atrás. Pasada, vuelve a ser una lumbre normal.
      var before = toMidnight() > 0;
      $('nyeCount').hidden = false; $('times').hidden = before; $('light').hidden = before; nyeCount(); nyeNote();
      // Hasta que se encienda, el reloj y «+5 min» no sirven: fuera de la barra.
      document.querySelector('.timer').hidden = before && !on && !st.lit;
      return;
    }
    $('times').hidden = on; $('light').textContent = on ? (SJ ? 'Enciende hasta medianoche' : 'Enciende hasta las campanadas') : ($('hearthTitle').classList.contains('gifted') ? 'Enciéndela' : 'Enciende la lumbre');
    nyeNote();
  }
  if (EVT) {
    nyeHearth();
    $('clock').title = SJ ? 'Lo que falta para medianoche' : 'Lo que falta para las campanadas';
    if (!SJ) { var gr = $('grapes'); for (var gi = 0; gi < 12; gi++) gr.appendChild(document.createElement('span')); }
  } else if (!MODE) {
    // En la portada y los paisajes, en los días de antes, un enlace discreto a la noche que se acerca.
    var nd = new Date(), nm = nd.getMonth(), nday = nd.getDate(), early = nd.getHours() < 1;
    if ((nm === 11 && nday >= 20) || (nm === 0 && nday === 1 && early)) $('nyeLink').hidden = false;
    else if ((nm === 5 && nday >= 16 && nday <= 23) || (nm === 5 && nday === 24 && early)) {
      $('nyeLink').href = '/san-juan/'; $('nyeLinkText').textContent = 'La noche de San Juan, junto al fuego'; $('nyeLink').hidden = false;
    }
  }
  // «Regala una lumbre», en las fechas de regalar: Reyes, San Valentín, Día del Padre (19 de marzo) y Día de la Madre
  // (primer domingo de mayo), la semana de antes. En Nochevieja y San Juan, y en Dormir y Concentrarte, como siempre.
  if (!MODE) (function () {
    var d = new Date(), m = d.getMonth(), n = d.getDate(), why = '';
    if (m === 0 && n >= 2 && n <= 6) why = 'por Reyes';
    else if (m === 1 && n >= 7 && n <= 14) why = 'por San Valentín';
    else if (m === 2 && n >= 12 && n <= 19) why = 'por el Día del Padre';
    else if (m === 4 || m === 3) { var mom = 1 + (7 - new Date(d.getFullYear(), 4, 1).getDay()) % 7; if ((m === 4 && n <= mom && n >= mom - 7) || (m === 3 && mom - 7 < 1 && n >= 30 + mom - 7)) why = 'por el Día de la Madre'; }
    var a = document.querySelector('.hearth .gift-link'); if (!why || !a || !a.lastChild) return;
    a.lastChild.textContent = 'Regala una lumbre ' + why; a.dataset.temporada = why;
  })();
  // Campanas sintetizadas: varios parciales que se apagan a ritmos distintos. Suenan aunque el fuego esté en silencio.
  // Campana de verdad (grabada en Marolles, Francia; Wikimedia Commons, CC BY-SA 4.0) para las campanadas y,
  // más aguda, para los cuartos. Se carga en cuanto hay sonido; si no ha llegado, suena la campana sintetizada.
  var bellBuf = null, bellAsked = false;
  function bellLoad() {
    if (bellAsked || !ac || !NYE) return; bellAsked = true;
    fetch('/audio/campana.m4a').then(function (r) { return r.arrayBuffer(); })
      .then(function (b) { return new Promise(function (ok, ko) { ac.decodeAudioData(b, ok, ko); }); })
      .then(function (buf) { bellBuf = buf; }).catch(function () { bellAsked = false; });
    fwPrep();
  }
  // Sonido de los fuegos artificiales: una grabación de verdad (un espectáculo de fuegos, Posples, y fuegos lejanos
  // de una ciudad, Archos; Freesound, CC0), de 81 s, lo que duran las seis pasadas del vídeo. Se prepara con la campana.
  var fwEl = null;
  function fwPrep() {
    if (fwEl || !ac) return;
    fwEl = new Audio(); fwEl.crossOrigin = 'anonymous'; fwEl.preload = 'auto'; fwEl.src = '/audio/fuegos.m4a';
    var g = ac.createGain(); g.gain.value = .9; ac.createMediaElementSource(fwEl).connect(g); g.connect(ac.destination);
  }
  var fwOn = false, fwUnlocked = false;
  function fwSound(off) {
    if (!ac || muted) return;
    fwPrep(); fwOn = true; fwEl.muted = false; try { fwEl.currentTime = off || 0; } catch (e) {}
    fwEl.play().catch(function () {});
  }
  // En iPhone, un sonido solo puede empezar justo después de un toque. Los fuegos empiezan solos a las 00:00:36,
  // así que con el primer toque (el de «Toca la pantalla…») se reproduce un instante en silencio y queda desbloqueado.
  function fwUnlock() {
    if (fwUnlocked || !NYE || !ac) return;
    fwPrep(); fwUnlocked = true;
    if (fwOn) return;
    fwEl.muted = true;
    var p = fwEl.play();
    var done = function () { if (!fwOn) { fwEl.pause(); try { fwEl.currentTime = 0; } catch (e) {} } fwEl.muted = false; };
    if (p && p.then) p.then(done, function () { fwEl.muted = false; fwUnlocked = false; }); else done();
  }
  function bellReal(rate, vol, delay) {
    if (!ac || !bellBuf) return false;
    var s = ac.createBufferSource(), g = ac.createGain(); s.buffer = bellBuf; s.playbackRate.value = rate; g.gain.value = vol;
    s.connect(g); g.connect(ac.destination); s.start(ac.currentTime + (delay || 0));
    return true;
  }
  function bell(freq, dur, vol, delay) {
    if (!ac) return;
    var t = ac.currentTime + (delay || 0), out = ac.createGain(); out.gain.value = vol; out.connect(ac.destination);
    [[.5, .45, 1], [1, 1, 1], [2, .55, .7], [2.76, .35, .5], [5.4, .2, .3], [8.93, .1, .2]].forEach(function (p) {
      var o = ac.createOscillator(), g = ac.createGain(); o.frequency.value = freq * p[0];
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(p[1], t + .005); g.gain.exponentialRampToValueAtTime(.0001, t + dur * p[2]);
      o.connect(g); g.connect(out); o.start(t); o.stop(t + dur + .1);
    });
  }
  var nyeBox = $('nye'), nyeBig = $('nyeBig'), nyeLabel = $('nyeLabel'), calmTo = 1;
  function nyeShow(label, big, cls) {
    nyeBox.hidden = false; nyeBox.classList.remove('fade', 'quiet');
    nyeLabel.textContent = label; nyeBig.textContent = big; nyeBig.className = 'nye-big' + (cls ? ' ' + cls : '');
    void nyeBig.offsetWidth; nyeBig.classList.add('pop');
  }
  // Al empezar el último minuto, si la lumbre no estaba encendida, se enciende sola (el inicio se funde y deja sitio).
  // Sin un toque previo el navegador no deja sonar nada: se pide uno y con él arrancan las campanas.
  function wakeSound() { document.removeEventListener('pointerdown', wakeSound); audioStart(); fwUnlock(); }
  // Y, por si acaso, cualquier toque o tecla con la lumbre encendida despierta el sonido si el navegador lo tenía parado.
  ['pointerdown', 'keydown'].forEach(function (ev) {
    document.addEventListener(ev, function () { if (st.lit && !st.embers && (!ac || ac.state !== 'running')) audioStart(); fwUnlock(); }, true);
  });
  function askSound() {
    if (ac && ac.state === 'running') return;
    say(SJ ? 'Toca la pantalla para oír el fuego.' : 'Toca la pantalla para oír el fuego y las campanadas.');
    document.addEventListener('pointerdown', wakeSound);
    // Si nadie toca, el aviso vuelve cada 20 s hasta que haya sonido.
    if (!soundAskT) soundAskT = setInterval(function () {
      if (ac && ac.state === 'running') { clearInterval(soundAskT); soundAskT = 0; return; }
      if (!document.hidden) say(SJ ? 'Toca la pantalla para oír el fuego.' : 'Toca la pantalla para oír el fuego y las campanadas.');
    }, 20000);
  }
  var soundAskT = 0;
  var PREP = NYE ? -300 : -60;
  var NYE_EVENTS = [{ at: PREP, f: function (late) {
    if (!st.lit || st.embers) ignite(true);
    nyeShow(SJ ? 'Prepara lo que quieres quemar' : 'Prepara las uvas', NYE ? '5:00' : '60');
    askSound(); // también si se llega con la cuenta atrás empezada (y en el ensayo, que arranca a menos de 5 minutos)
  } }];
  if (SJ) {
    // San Juan: a medianoche, llamarada y chispas; luego se abre el papel para quemar lo que se quiera dejar atrás.
    NYE_EVENTS.push({ at: 0, f: function (late) {
      nyeShow('Noche de San Juan', 'Medianoche', 'year');
      if (!late) {
        st.boost = 1.6; whoosh();
        var r = $('pit').getBoundingClientRect(); sparks(50, r.left + r.width / 2, r.top + r.height * .5, r.width * .5);
        logEvent('Medianoche de San Juan', { encendida: st.lit ? 'sí' : 'no' });
        setTimeout(function () {
          preparePostal('sanjuan');
          if (st.lit && burnForm.hidden) {
            nyeBox.classList.add('fade'); sjWish = true;
            burnForm.querySelector('label').textContent = 'Es medianoche. ¿Qué quieres dejar atrás?'; burnText.value = ''; burnForm.hidden = false; burnText.focus();
          } else sjFelices();
        }, 2500);
      }
    } });
  }
  // Tras la medianoche de San Juan (y tras quemar el papel, si se abrió): felicitación y postal durante medio minuto.
  var sjWish = false;
  function sjFelices() {
    sjWish = false; nyeShow('Noche de San Juan', '¡Feliz San Juan!', 'year'); $('nyeSend').hidden = false;
    setTimeout(function () { nyeBox.classList.add('quiet'); }, 30000); // se va el texto; la felicitación se queda
  }
  // Puerta del Sol (Wikipedia, «Campanadas de fin de año», y el relojero Jesús López-Terradas): a las 23:59:32 se suelta
  // la bola, que tarda 7 s en caer mientras los mazos golpean un timbre; a las :42, :46, :50 y :54, los cuatro cuartos,
  // cada uno «ding-dong» (campana menor y mayor); a las 00:00:00, la primera de las doce campanadas, cada 3 s.
  var BOLA = -28, CUARTOS = [-18, -14, -10, -6];
  function carillon() { for (var i = 0; i < 26; i++) bell(1240 + (i % 2) * 18, 1.1, .045, i * .27); }
  if (NYE) {
    // Durante los cinco minutos de «Prepara las uvas», un paisaje nuevo cada minuto (a falta de 4, 3, 2 y 1).
    // En el ensayo, el guion de ENSAYO_PLAN.
    if (ENSAYO) ENSAYO_PLAN.forEach(function (p) {
      NYE_EVENTS.push({ at: p[0], f: function (late) { var sc = byId(p[1]); if (!late && sc && sc !== cur) { sceneT = 0; showScene(sc, null); } } });
    });
    else {
      [-240, -180, -120, -60].forEach(function (at) {
        NYE_EVENTS.push({ at: at, f: function (late) { if (!late) { sceneT = 0; showScene(randomScene(), null); } } });
      });
      // Las campanadas, siempre frente a la Alhambra.
      NYE_EVENTS.push({ at: -2, f: function () { var sc = byId('la-alhambra'); if (sc && sc !== cur) { sceneT = 0; showScene(sc, null); } } });
      // Y con el «¡Feliz año!» y los fuegos artificiales, Cuenca de noche.
      NYE_EVENTS.push({ at: 36, f: function () { var sc = byId('cuenca'); if (sc && sc !== cur) { sceneT = 0; showScene(sc, null); } } });
    }
    NYE_EVENTS.push({ at: BOLA, f: function (late) { nyeShow('Baja la bola', '', 'ball'); if (!late) carillon(); } });
    CUARTOS.forEach(function (at) {
      NYE_EVENTS.push({ at: at, f: function (late) { nyeShow('Cuartos · aún no son las uvas', 'Cuartos', 'year'); nyeBox.classList.add('grapes-on'); if (!late && !(bellReal(1.5, .45) && bellReal(1.26, .5, .9))) { bell(659, 2.4, .12); bell(523, 2.8, .13, .9); } } });
    });
    for (var ci = 0; ci < 12; ci++) (function (i) {
      NYE_EVENTS.push({ at: i * 3, f: function (late) {
        nyeShow(i === 11 ? 'Última campanada' : 'Campanada', String(i + 1));
        nyeBox.classList.add('grapes-on'); [].forEach.call($('grapes').children, function (g, k) { g.classList.toggle('on', k <= i); });
        calmTo = .6; // el fuego se calma mientras se comen las uvas
        if (!late && !bellReal(1, 1.1)) bell(196, 3.4, .24);
      } });
    })(ci);
    NYE_EVENTS.push({ at: 36, f: function (late) {
      nyeShow('', '¡Feliz ' + nyeYear + '!', 'year');
      calmTo = 1;
      // Las uvas se van con un fundido y, ya fuera, aparece la felicitación en su sitio, bajo el «¡Feliz año!».
      setTimeout(function () { nyeBox.classList.remove('grapes-on'); }, late ? 0 : 1200);
      setTimeout(function () { nyeBox.classList.add('nograpes-gone'); $('nyeSend').hidden = false; if (!postal) preparePostal('nochevieja'); }, late ? 0 : 2600);
      setTimeout(burnInvite, late ? 0 : 4600); // la invitación a quemar, 2 s después de la felicitación
      // Si se llega con los fuegos ya empezados, salen las pasadas que quedan.
      if (late) { var fwk = Math.floor((-toMidnight() - 36) / 13.5); if (fwk < 6) fireworks(fwk); }
      if (!late) {
        st.boost = 1.6; whoosh(); fireworks();
        var r = $('pit').getBoundingClientRect(); sparks(40, r.left + r.width / 2, r.top + r.height * .5, r.width * .5);
        logEvent('Campanadas', { encendida: st.lit ? 'sí' : 'no' });
      }
    } });
    // «¡Feliz año!» y la felicitación se quedan diez minutos (las uvas se van al minuto y pico); luego la lumbre se apaga y se propone un leño.
    NYE_EVENTS.push({ at: AFTER, f: function () { nyeBox.classList.add('fade'); setTimeout(function () { nyeBox.hidden = true; }, 1300); } });
  }
  NYE_EVENTS.sort(function (a, b) { return a.at - b.at; });
  var nyeIdx = 0, cdOn = false;
  function nyeTick(dt) {
    if (!EVT) return;
    var s = -toMidnight();
    // Nochevieja encendida: la cuenta atrás grande sigue en el centro (sin el resto de la pantalla de inicio) hasta
    // «Prepara las uvas», que trae su propia cuenta atrás.
    var cd = NYE && st.lit && !st.embers && s < PREP;
    if (cd !== cdOn) { cdOn = cd; document.body.classList.toggle('nye-cd', cd); if (cd) { $('nyeCount').hidden = false; countLast = -1; } }
    if (cd) nyeCount();
    document.body.classList.toggle('nye-pre', NYE && st.lit && s < 0); // hasta medianoche, la cuenta atrás va en grande: sin reloj abajo
    // Nochevieja, llegando pasadas las 00:10: ya no hay campanadas ni «¡Feliz año!» que enseñar; es una lumbre normal.
    if (NYE && nyeIdx === 0 && s >= AFTER) nyeIdx = NYE_EVENTS.length;
    while (nyeIdx < NYE_EVENTS.length && s >= NYE_EVENTS[nyeIdx].at) { NYE_EVENTS[nyeIdx].f(s - NYE_EVENTS[nyeIdx].at > 1.5); nyeIdx++; }
    // Cuenta atrás en grande: en Nochevieja desde los cinco minutos hasta que baja la bola; en San Juan, el último minuto.
    var to = Math.ceil(-s);
    if (NYE ? (s >= PREP && s < BOLA) : (s >= -60 && s < -15)) nyeBig.textContent = to >= 60 ? Math.floor(to / 60) + ':' + ('0' + to % 60).slice(-2) : String(to);
    // Nochevieja: cuando quedan 12 horas, se enciende sola (también si se llega con la noche ya empezada).
    if (NYE && !st.lit && nyeCounting()) { ignite(); askSound(); }
    // En la pantalla de inicio: el aviso de cuánto queda se actualiza; si pasa la medianoche sin encender, vuelve a ser una lumbre normal.
    if (!st.lit) {
      if (NYE) nyeCount();
      nyeNoteT -= dt; if (nyeNoteT <= 0) { nyeNoteT = 20; nyeNote(); }
      if (nyeArmed !== nyeCounting()) nyeHearth();
    }
  }
  function nyeClock() { var t = toMidnight(); return EVT && (nyeArmed || st.tailMax) && t > 0 ? fmt(t) : ''; }

  /* ---------- Postal ---------- */
  // Una imagen vertical (1080×1920, para estados y stories) con el paisaje, el fuego y una frase:
  // al consumirse la lumbre, «Paré 30 minutos junto al fuego»; en Nochevieja, «¡Feliz 2027!».
  // Se dibuja de antemano para que, al pulsar, el menú de compartir se abra al momento (Safari lo exige).
  var postal = null;
  function dur(sec) {
    var m = Math.max(1, Math.round(sec / 60)), h = Math.floor(m / 60), r = m % 60;
    if (!h) return m + (m === 1 ? ' minuto' : ' minutos');
    return h + (h === 1 ? ' hora' : ' horas') + (r ? ' y ' + r + ' min' : '');
  }
  function fitFont(x, text, px, family, max) { do { x.font = px + 'px ' + family; px -= 4; } while (x.measureText(text).width > max && px > 40); }
  function drawPostal(kind) {
    var W = 1080, H = 1920, c = document.createElement('canvas'); c.width = W; c.height = H;
    var x = c.getContext('2d'), serif = '"Instrument Serif", Georgia, serif', sans = '"Figtree", system-ui, sans-serif';
    x.fillStyle = '#0a0d14'; x.fillRect(0, 0, W, H);
    if (!photo.hidden && photo.complete && photo.naturalWidth) {
      var iw = photo.naturalWidth, ih = photo.naturalHeight, k = Math.max(W / iw, H / ih), dw = iw * k, dh = ih * k;
      var pos = (photo.style.objectPosition || '50% 50%').split(' ').map(function (v) { return parseFloat(v) / 100; });
      var cf = getComputedStyle(photo).filter; x.filter = cf && cf !== 'none' ? cf : 'none';
      x.drawImage(photo, (W - dw) * pos[0], (H - dh) * (pos[1] || .5), dw, dh); x.filter = 'none';
      if (!backdrop.classList.contains('asis')) {
        var tone = { 't-noche': ['rgba(12,18,56,.72)', 'rgba(26,24,64,.55)'], 't-dia': ['rgba(30,42,96,.52)', 'rgba(58,50,96,.36)'], 't-manana': ['rgba(52,60,120,.46)', 'rgba(255,160,120,.28)'] };
        var tk = Object.keys(tone).filter(function (k) { return backdrop.classList.contains(k); })[0], tc = tone[tk] || ['rgba(24,34,84,.6)', 'rgba(46,40,86,.42)'];
        var dk = x.createLinearGradient(0, 0, 0, H); dk.addColorStop(0, tc[0]); dk.addColorStop(1, tc[1]);
        x.globalCompositeOperation = 'multiply'; x.fillStyle = dk; x.fillRect(0, 0, W, H); x.globalCompositeOperation = 'source-over';
      }
    }
    var top = x.createLinearGradient(0, 0, 0, H * .42); top.addColorStop(0, 'rgba(4,5,8,.72)'); top.addColorStop(1, 'rgba(4,5,8,0)');
    x.fillStyle = top; x.fillRect(0, 0, W, H * .42);
    var gr = x.createLinearGradient(0, H * .55, 0, H); gr.addColorStop(0, 'rgba(6,6,7,0)'); gr.addColorStop(.45, 'rgba(6,6,7,.9)'); gr.addColorStop(1, '#060607');
    x.fillStyle = gr; x.fillRect(0, H * .55, W, H * .45);
    // La hoguera: leños, resplandor y un fotograma del vídeo mezclado en modo "pantalla", como en la web.
    var fw = 920, fh = fw * 514 / 800, fx0 = (W - fw) / 2, fy0 = H - 330 - fh;
    var gl = x.createRadialGradient(W / 2, fy0 + fh * .75, 0, W / 2, fy0 + fh * .75, 620);
    gl.addColorStop(0, 'rgba(255,140,60,.34)'); gl.addColorStop(.45, 'rgba(255,120,50,.08)'); gl.addColorStop(1, 'rgba(255,120,50,0)');
    x.globalCompositeOperation = 'screen'; x.fillStyle = gl; x.fillRect(0, fy0 - 300, W, fh + 700); x.globalCompositeOperation = 'source-over';
    var lg = $('fireLogs'); if (!lg.hidden && lg.complete && lg.naturalWidth) x.drawImage(lg, fx0, fy0, fw, fh);
    if (fireVideo && fireVideo.readyState >= 2) {
      // El fotograma se desvanece por abajo antes de mezclarlo, para que no quede un borde recto.
      var off = document.createElement('canvas'); off.width = fw; off.height = fh; var o = off.getContext('2d');
      o.drawImage(fireVideo, 0, 0, fw, fh); o.globalCompositeOperation = 'destination-in';
      var fm = o.createLinearGradient(0, 0, 0, fh); fm.addColorStop(0, '#000'); fm.addColorStop(.8, '#000'); fm.addColorStop(1, 'rgba(0,0,0,0)');
      o.fillStyle = fm; o.fillRect(0, 0, fw, fh);
      x.globalCompositeOperation = 'screen'; x.drawImage(off, fx0, fy0); x.globalCompositeOperation = 'source-over';
    }
    // Textos
    x.textAlign = 'center'; x.textBaseline = 'alphabetic';
    var place = cur ? cur.name : '', region = cur ? cur.region : '';
    x.fillStyle = '#b9b0a4'; x.font = '500 34px ' + sans;
    var line = kind === 'nochevieja' ? 'Despedí ' + (nyeYear - 1) + ' junto al fuego' : kind === 'sanjuan' ? 'La noche de San Juan junto al fuego'
      : (MODE === 'concentrarte' ? 'Me concentré ' : 'Paré ') + dur(litT) + ' junto al fuego';
    x.fillText(line.toUpperCase(), W / 2, 250);
    if (kind === 'nochevieja' || kind === 'sanjuan') {
      var big = kind === 'sanjuan' ? '¡Feliz San Juan!' : '¡Feliz ' + nyeYear + '!';
      x.fillStyle = '#ffd9a0'; fitFont(x, big, 190, serif, W - 120); x.fillText(big, W / 2, 450);
      if (place) { x.fillStyle = '#f4ece2'; x.font = '48px ' + serif; x.fillText('frente a ' + place, W / 2, 540); }
    } else {
      x.fillStyle = '#f4ece2'; fitFont(x, place, 160, serif, W - 120); x.fillText(place, W / 2, 430);
      if (region) { x.fillStyle = '#b9b0a4'; x.font = '500 32px ' + sans; x.fillText(region.toUpperCase(), W / 2, 500); }
    }
    // Marca al pie: lumbr.es, con el punto en color brasa.
    x.font = '76px ' + serif; var a = 'lumbr', d = '.', e = 'es', wa = x.measureText(a).width, wd = x.measureText(d).width, we = x.measureText(e).width, sx0 = (W - wa - wd - we) / 2;
    x.textAlign = 'left'; x.fillStyle = '#f4ece2'; x.fillText(a, sx0, H - 130); x.fillStyle = '#ff8a3d'; x.fillText(d, sx0 + wa, H - 130); x.fillStyle = '#f4ece2'; x.fillText(e, sx0 + wa + wd, H - 130);
    x.textAlign = 'center'; x.fillStyle = '#b9b0a4'; x.font = '30px ' + sans; x.fillText('Una pausa junto al fuego', W / 2, H - 78);
    return c;
  }
  function preparePostal(kind) {
    postal = null;
    var fonts = document.fonts && document.fonts.load ? Promise.all([document.fonts.load('76px "Instrument Serif"'), document.fonts.load('500 34px "Figtree"')]) : Promise.resolve();
    return fonts.catch(function () {}).then(function () {
      return new Promise(function (ok) {
        drawPostal(kind).toBlob(function (b) {
          if (b) postal = { kind: kind, file: new File([b], 'lumbre-' + (kind === 'nochevieja' ? 'nochevieja-' + nyeYear : kind === 'sanjuan' ? 'san-juan' : (cur ? cur.id : 'lumbres')) + '.jpg', { type: 'image/jpeg' }) };
          ok(postal);
        }, 'image/jpeg', .9);
      });
    });
  }
  function sharePostal(kind) {
    function go(p) {
      if (!p) { say('No se ha podido preparar la postal.'); return; }
      if (navigator.canShare && navigator.canShare({ files: [p.file] })) {
        navigator.share({ files: [p.file], text: 'lumbr.es' }).then(function () { logEvent('Postal', { tipo: kind, via: 'menu' }); }).catch(function () {});
        return;
      }
      var a = document.createElement('a'); a.href = URL.createObjectURL(p.file); a.download = p.file.name; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
      say('Postal guardada en tus descargas.'); logEvent('Postal', { tipo: kind, via: 'descarga' });
    }
    if (postal && postal.kind === kind) go(postal); else preparePostal(kind).then(go);
  }
  $('postal').onclick = function () { sharePostal('fin'); };
  // Felicitación de Nochevieja (o San Juan): en el móvil, el menú de compartir del sistema con la postal y el mensaje
  // (WhatsApp, Instagram, Telegram…); donde no se puede, unos botones con WhatsApp, Telegram, X, Facebook, copiar y bajar la postal.
  function greeting(kind) {
    var url = location.origin + location.pathname;
    var text = kind === 'sanjuan' ? '¡Feliz noche de San Juan! Te mando una hoguera para celebrarla 🔥'
      : '¡Feliz ' + nyeYear + '! Te mando un poco de calor para empezar el año 🔥';
    return { text: text, url: url, msg: text + ' ' + url };
  }
  function shareMenu(kind) {
    var g = greeting(kind), e = encodeURIComponent;
    $('shWa').href = 'https://wa.me/?text=' + e(g.msg);
    $('shTg').href = 'https://t.me/share/url?url=' + e(g.url) + '&text=' + e(g.text);
    $('shX').href = 'https://x.com/intent/post?text=' + e(g.msg);
    $('shFb').href = 'https://www.facebook.com/sharer/sharer.php?u=' + e(g.url);
    $('nyePostal').hidden = true; $('nyeShare').hidden = false;
  }
  function sendGreeting(kind) {
    var g = greeting(kind);
    function done(via) { logEvent('Felicitación', { tipo: kind, via: via }); }
    function go(p) {
      if (p && navigator.canShare && navigator.canShare({ files: [p.file] })) {
        navigator.share({ files: [p.file], text: g.msg }).then(function () { done('menu'); })
          .catch(function (e) { if (!e || e.name !== 'AbortError') shareMenu(kind); });
        return;
      }
      if (navigator.share) { navigator.share({ title: 'lumbr.es', text: g.text, url: g.url }).then(function () { done('menu'); }).catch(function () {}); return; }
      shareMenu(kind);
    }
    if (postal && postal.kind === kind) go(postal); else preparePostal(kind).then(go);
  }
  $('nyeBurn').onclick = function () {
    $('burn').onclick();
    burnForm.querySelector('label').textContent = '¿Qué quieres dejar atrás?'; // la invitación se queda: se pueden quemar varias cosas
  };
  var greetKind = function () { return SJ ? 'sanjuan' : 'nochevieja'; };
  $('nyePostal').onclick = function () { sendGreeting(greetKind()); };
  // Nochevieja, diez minutos después de las uvas: la lumbre se ha apagado y se propone echar un leño (abre la propina de 1 €)
  // que la vuelve a encender media hora más.
  var nyeLog = $('nyeLog');
  if (CFG.tipUrl) nyeLog.href = CFG.tipUrl;
  function nyeDone() {
    var d = $('done');
    d.querySelector('h2').textContent = '¡Feliz ' + nyeYear + '!';
    d.querySelector('p').textContent = 'La lumbre se ha apagado. ¿Echamos un leño para seguir un rato junto al fuego?';
    ['again', 'postal', 'share'].forEach(function (id) { $(id).hidden = true; });
    nyeLog.hidden = false; $('tipLink').hidden = true;
  }
  nyeLog.onclick = function (e) {
    if (!CFG.tipUrl) e.preventDefault();
    nyeLog.hidden = true; st.total = 30 * 60; ignite(); st.boost = 1.2; whoosh();
    logEvent('Echa un leño', { via: 'nochevieja' });
  };
  $('nyeShare').onclick = function (e) { var a = e.target.closest('a'); if (a) logEvent('Felicitación', { tipo: greetKind(), via: a.textContent }); };
  $('shCopy').onclick = function () {
    var g = greeting(greetKind());
    copyText(g.msg).then(function () { say('Felicitación copiada. Pégala donde quieras.'); }, function () { say(g.msg); });
  };
  $('shPostal').onclick = function () { sharePostal(greetKind()); };

  // Velocidad de la lumbre: rápida (la de siempre), intermedia y baja. Cambia el ritmo del vídeo (rate),
  // lo viva que se ve la llama (lvl) y el sonido: más bajo (vol) y más apagado, sin agudos (cut, en Hz).
  // Se recuerda la última elegida.
  var SPEEDS = [
    { name: 'rápida', rate: 1, lvl: 1, vol: 1, cut: 18000 },
    { name: 'intermedia', rate: .75, lvl: .86, vol: .85, cut: 3200 },
    { name: 'baja', rate: .55, lvl: .72, vol: .7, cut: 1500 }
  ];
  // Por defecto, intermedia (1).
  st.speed = 1;
  try { var sv = localStorage.getItem('lumbres.speed'); if (sv !== null && SPEEDS[+sv]) st.speed = +sv; } catch (e) {}
  if (REC && SPEEDS[+RECQ.get('velocidad')]) st.speed = +RECQ.get('velocidad');
  function setSpeed(i, tell, keep) {
    st.speed = i; var sp = SPEEDS[i];
    segMark('speedSeg', i);
    if (fireVideo) { fireVideo.defaultPlaybackRate = sp.rate; fireVideo.playbackRate = sp.rate; }
    if (!keep) try { localStorage.setItem('lumbres.speed', i); } catch (e) {}
    if (tell) say('Lumbre ' + sp.name + '.');
  }
  // Ajustes (botón de la barra): velocidad y sonido, cada uno con sus tres opciones escritas.
  function segMark(id, v) { [].forEach.call($(id).children, function (b) { b.setAttribute('aria-pressed', +b.dataset.v === v); }); }
  $('speedSeg').onclick = function (e) { var b = e.target.closest('button'); if (b) setSpeed(+b.dataset.v); };
  // Menús emergentes (ajustes y ayuda): se abren con su botón y se cierran al tocar fuera, al elegir o con Escape.
  function popMenu(btnId, menuId) {
    var btn = $(btnId), m = $(menuId);
    function set(on) { m.hidden = !on; btn.setAttribute('aria-expanded', on); }
    btn.onclick = function (e) { e.stopPropagation(); set(m.hidden); };
    document.addEventListener('click', function (e) { if (!m.hidden && !m.contains(e.target)) set(false); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !m.hidden) { set(false); btn.focus(); } });
    return set;
  }
  popMenu('settings', 'settingsMenu');
  var helpSet = popMenu('helpBtn', 'helpMenu');
  // Pantalla completa: la clase "fs" esconde los controles. Si el navegador no deja usar la pantalla completa
  // real (por ejemplo, Safari en iPhone), se queda igualmente en este modo limpio dentro de la ventana.
  function setFs(on) { document.body.classList.toggle('fs', on); var b = $('full'), t = on ? 'Salir de pantalla completa' : 'Pantalla completa'; b.setAttribute('aria-label', t); b.title = t; }
  var IOS = /iPhone|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1 && !document.fullscreenEnabled);
  var STANDALONE = navigator.standalone || (window.matchMedia && matchMedia('(display-mode: standalone)').matches);
  $('full').onclick = function () {
    var on = !document.body.classList.contains('fs'); setFs(on);
    // En iPhone, Safari no deja ocupar toda la pantalla: se cuenta cómo, añadiéndola a la pantalla de inicio (una vez).
    if (on && IOS && !STANDALONE && !document.fullscreenEnabled && !document.webkitFullscreenEnabled) {
      var seen = false; try { seen = localStorage.getItem('lumbres.ios') === '1'; localStorage.setItem('lumbres.ios', '1'); } catch (e) {}
      if (!seen) say('Para verla a pantalla completa en el iPhone: pulsa Compartir y luego «Añadir a pantalla de inicio».');
    }
    try {
      if (on) { var r = document.documentElement.requestFullscreen && document.documentElement.requestFullscreen(); if (r && r.catch) r.catch(function () {}); }
      else if (document.fullscreenElement) document.exitFullscreen();
    } catch (e) {}
  };
  document.addEventListener('fullscreenchange', function () { if (!document.fullscreenElement) setFs(false); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && document.body.classList.contains('fs')) setFs(false); });

  // En pantallas táctiles no hay títulos al pasar el ratón: la primera vez que se toca cada botón se dice qué es
  // (con su estado, si es un interruptor), salvo que el propio botón ya haya dicho algo.
  if (window.matchMedia && matchMedia('(hover: none)').matches) {
    var told = {};
    try { told = JSON.parse(localStorage.getItem('lumbres.told') || '{}'); } catch (e) {}
    document.querySelector('.bar').addEventListener('click', function (e) {
      var b = e.target.closest && e.target.closest('.btn'); if (!b || told[b.id] || b.hasAttribute('aria-haspopup')) return;
      var before = sayCount;
      setTimeout(function () {
        if (sayCount !== before) return; // el botón ya ha dicho algo; se explicará otra vez
        told[b.id] = 1; try { localStorage.setItem('lumbres.told', JSON.stringify(told)); } catch (err) {}
        var t = b.getAttribute('aria-label'), p = b.getAttribute('aria-pressed');
        say(t + (p === 'false' ? ': desactivado' : p === 'true' ? ': activado' : ''));
      }, 0);
    });
  }

  /* ---------- Fuego ---------- */
  // Con site.config.json -> fireVideo (un nombre o una lista, se elige uno al azar) se usa el vídeo real;
  // si no, un fuego de partículas en canvas.
  var fireVideo = null;
  var fv = CFG.fireVideo;
  if (fv && typeof fv !== 'string') fv = fv.length ? fv[Math.floor(Math.random() * fv.length)] : null;
  if (fv) {
    fireVideo = $('fireVideo');
    // Si el archivo no existe o no se puede reproducir, vuelve al fuego dibujado.
    fireVideo.onerror = function () { this.hidden = true; fireVideo = null; $('fire').hidden = false; $('fireLogs').hidden = true; sizeFire(); };
    fireVideo.src = '/video/' + fv; fireVideo.hidden = false; $('fire').hidden = true;
    if (CFG.fireLogs) $('fireLogs').hidden = false; // la imagen se pone en loadLogs(), cuando ya se sabe si hay WebP
  }
  // Que el vídeo arranque siempre: al encender y, mientras arde, si se ha quedado parado (carga lenta, cambio de
  // pestaña, el sistema lo pausó...), se vuelve a poner en marcha. Lo comprueba el bucle de dibujo cada segundo y medio.
  var fireCheckT = 0;
  function playFire() {
    if (!fireVideo) return;
    fireVideo.preload = 'auto';
    try { var p = fireVideo.play(); if (p && p.catch) p.catch(function () {}); } catch (e) {}
  }
  function fireWatch(dt) {
    fireCheckT += dt; if (fireCheckT < 1.5) return; fireCheckT = 0;
    if (fireVideo && st.lit && !st.embers && !document.hidden && fireVideo.paused) playFire();
  }
  document.addEventListener('visibilitychange', function () { if (!document.hidden && st.lit && !st.embers) playFire(); });
  function loadLogs() {
    if (fireVideo && CFG.fireLogs) {
      var lg = $('fireLogs');
      lg.onerror = function () { if (/\.webp$/.test(this.src)) { this.src = this.src.replace(/\.webp$/, '.png'); return; } this.hidden = true; };
      lg.src = '/video/' + (WEBP ? CFG.fireLogs : CFG.fireLogs.replace(/\.webp$/, '.png'));
    }
  }
  setSpeed(MODE === 'dormir' ? 2 : st.speed, false, MODE === 'dormir'); // la velocidad recordada (en dormir, la baja)
  var fc = $('fire'), fx = fc.getContext('2d'), FW = 0, FH = 0, parts = [];
  function sizeFire() { var r = fc.getBoundingClientRect(), d = Math.min(devicePixelRatio || 1, 2); FW = r.width; FH = r.height; fc.width = FW * d; fc.height = FH * d; fx.setTransform(d, 0, 0, d, 0, 0); }
  sizeFire(); addEventListener('resize', sizeFire);
  function spawn(spark) {
    var s = FW / 560;
    if (spark) parts.push({ x: FW / 2 + (Math.random() - .5) * 120 * s, y: FH - 46, vx: (Math.random() - .5) * 70, vy: -(120 + Math.random() * 190), life: 0, max: .9 + Math.random() * 1.3, r: 1.3, spark: 1 });
    else parts.push({ x: FW / 2 + (Math.random() - .5) * 150 * s, y: FH - 40 - Math.random() * 12, vx: (Math.random() - .5) * 16, vy: -(55 + Math.random() * 120) * (.55 + st.level * .6), life: 0, max: .7 + Math.random() * 1.1, r: (26 + Math.random() * 34) * s * (.6 + st.level * .5) });
  }
  function logs() {
    var s = FW / 560, cx = FW / 2, y = FH - 34, e = st.lit ? (st.embers ? .35 : .5 + st.level * .5) : 0;
    [[-1, -9], [1, 9]].forEach(function (a) {
      fx.save(); fx.translate(cx + a[0] * 14 * s, y); fx.rotate(a[1] * Math.PI / 180);
      fx.fillStyle = '#1a110b'; fx.beginPath(); fx.ellipse(0, 0, 120 * s, 15 * s, 0, 0, 6.3); fx.fill();
      if (e) { var g = fx.createLinearGradient(0, -15 * s, 0, 15 * s); g.addColorStop(0, 'rgba(255,150,60,' + (.55 * e) + ')'); g.addColorStop(.6, 'rgba(200,50,20,' + (.3 * e) + ')'); g.addColorStop(1, 'rgba(0,0,0,0)'); fx.fillStyle = g; fx.beginPath(); fx.ellipse(0, 0, 112 * s, 12 * s, 0, 0, 6.3); fx.fill(); }
      fx.restore();
    });
    if (e) { var b = fx.createRadialGradient(cx, y + 8, 0, cx, y + 8, 150 * s); b.addColorStop(0, 'rgba(255,120,40,' + (.5 * e * (.85 + Math.random() * .15)) + ')'); b.addColorStop(1, 'rgba(255,120,40,0)'); fx.globalCompositeOperation = 'lighter'; fx.fillStyle = b; fx.fillRect(cx - 150 * s, y - 90 * s, 300 * s, 160 * s); fx.globalCompositeOperation = 'source-over'; }
  }
  function drawCanvasFire(dt, now) {
    fx.clearRect(0, 0, FW, FH); logs();
    acc += dt * st.level * 150; while (acc > 1) { spawn(); acc--; }
    if (st.level > .1 && Math.random() < dt * (3 + st.boost * 40) * st.level) spawn(1);
    fx.globalCompositeOperation = 'lighter';
    for (var i = parts.length - 1; i >= 0; i--) {
      var p = parts[i]; p.life += dt; if (p.life >= p.max) { parts.splice(i, 1); continue; }
      var k = p.life / p.max; p.x += (p.vx + Math.sin(now / 260 + p.y * .03) * 14) * dt; p.y += p.vy * dt;
      if (p.spark) { p.vy += 40 * dt; fx.fillStyle = 'rgba(255,' + Math.round(210 - k * 110) + ',120,' + (1 - k) + ')'; fx.fillRect(p.x, p.y, p.r, p.r); continue; }
      var rad = p.r * (1 - k * .75), g = fx.createRadialGradient(p.x, p.y, 0, p.x, p.y, rad), a = (1 - k) * .34;
      g.addColorStop(0, 'rgba(255,' + Math.round(235 - k * 120) + ',' + Math.round(170 - k * 160) + ',' + a + ')');
      g.addColorStop(.5, 'rgba(255,' + Math.round(130 - k * 80) + ',30,' + a * .6 + ')'); g.addColorStop(1, 'rgba(180,30,0,0)');
      fx.fillStyle = g; fx.beginPath(); fx.arc(p.x, p.y, rad, 0, 6.3); fx.fill();
    }
    fx.globalCompositeOperation = 'source-over';
  }
  var last = performance.now(), acc = 0;
  var flick = 1, flickTo = 1, flickT = 0, sparkAcc = 0, calm = 1;
  // El tiempo de la lumbre va con el reloj de verdad, no con los fotogramas: con la pestaña en segundo plano (o el portátil
  // dormido) el navegador deja de dibujar, pero la lumbre sigue consumiéndose y acaba a su hora.
  var lastReal = Date.now();
  function burnTime() {
    var n = Date.now(), d = Math.max(0, (n - lastReal) / 1000); lastReal = n; // un reloj que se atrasa no devuelve tiempo
    if (!st.lit || st.embers) return;
    st.left -= d; litT += d; if (!document.hidden && !storyId) sceneT += Math.min(d, 5);
    if (st.left > 0) return;
    litT = Math.max(0, litT + st.left); st.left = 0; // si se ha pasado de largo, cuenta solo lo que ardió
    st.embers = true; setState('lit embers'); audioEnd(); letSleep(); liveEnd(); $('clock').textContent = fmt(0);
    if (MODE === 'concentrarte') { bell(523, 3, .14); bell(659, 3.4, .1, .7); }
    setTimeout(function () { preparePostal('fin'); }, 300); logEvent('Lumbre consumida');
    if (NYE) nyeDone();
  }
  // En segundo plano no hay fotogramas: un temporizador (en un Worker, que el navegador no frena) lleva la cuenta y el volumen.
  function hiddenTick() {
    if (!document.hidden) return;
    burnTime();
    if (!st.lit || !ac) return;
    var tail = burnTail(), to = st.embers ? 0 : SPEEDS[st.speed].lvl;
    if (st.left < tail) to *= .12 + .88 * Math.max(0, st.left / tail);
    st.level += (to - st.level) * .7; audioLevel(1);
  }
  function burnTail() { return MODE === 'dormir' ? st.total * .5 : Math.min(st.tailMax || Infinity, Math.max(20, st.total * .25)); }
  try {
    var tw = new Worker(URL.createObjectURL(new Blob(['setInterval(function(){postMessage(0)},1000)'], { type: 'text/javascript' })));
    tw.onmessage = hiddenTick;
  } catch (e) { setInterval(hiddenTick, 1000); }
  function frame(now) {
    var dt = Math.min(.05, (now - last) / 1000); last = now;
    burnTime();
    // Nivel objetivo: pleno mientras arde, baja en el último cuarto y queda en brasas al final.
    var target = 0;
    if (st.lit && !st.embers) {
      target = SPEEDS[st.speed].lvl;
      var tail = burnTail();
      if (st.left < tail) target *= .12 + .88 * Math.max(0, st.left / tail);
      $('clock').textContent = nyeClock() || fmt(st.left);
      if (MODE === 'dormir') document.body.style.setProperty('--sleep', Math.max(0, Math.min(1, (1 - st.left / st.total - .15) / .85)).toFixed(3));
      // Permanencia: una señal al minuto 1 y otra al 5. Al primer minuto, además, se ofrece regalar la lumbre
      // (una vez por visita y nunca en pantalla completa, para no estorbar en la tele).
      if (!marks[1] && litT >= 60) {
        marks[1] = true; logEvent('Sigue encendida', { minuto: 1 });
        if (!giftAsked && !CONF.quiet && !document.body.classList.contains('fs')) { giftAsked = true; say('¿A quién le sentaría bien?', { text: 'Regala esta lumbre', url: '/regala/' + (cur ? '?lugar=' + cur.id : '') }); logEvent('Ofrece el regalo'); }
      }
      if (!marks[5] && litT >= 300) { marks[5] = true; logEvent('Sigue encendida', { minuto: 5 }); }
      if (SCENE_EVERY && autoScenes && !st.embers) { if (sceneT >= SCENE_EVERY && !storyId) { sceneT = 0; showScene(nextUp || randomScene(), location.pathname === '/' ? null : 'replace'); } }
    }
    nyeTick(dt); radioTick(dt); fireWatch(dt); weatherDraw(dt);
    // Alguna chispa suelta sube del fuego mientras arde (unas pocas por segundo, según lo viva que esté la llama).
    if (st.lit && !st.embers && fireVideo && !document.hidden && MODE !== 'dormir') {
      sparkAcc += dt * (.5 + st.boost) * Math.min(1, st.level);
      if (sparkAcc >= 1) { sparkAcc = 0; var pr = $('pit').getBoundingClientRect(); sparks(1, pr.left + pr.width * (.42 + Math.random() * .16), pr.top + pr.height * .5, pr.width * .18, true); }
    }
    if (EVT && !st.lit && nyeArmed) $('clock').textContent = nyeClock();
    // Campanadas: la llama baja un poco y se mueve más despacio, y el fuego suena más bajo, para oír bien las campanas.
    calm += (calmTo - calm) * Math.min(1, dt * .7);
    if (calm < 1) {
      if (calmTo === 1 && calm > .99) calm = 1;
      target *= .55 + .45 * calm;
      var rt = SPEEDS[st.speed].rate * (.4 + .6 * calm);
      if (fireVideo && (calm === 1 || Math.abs(fireVideo.playbackRate - rt) > .02)) fireVideo.playbackRate = rt;
    }
    st.boost = Math.max(0, st.boost - dt * .5); target = Math.min(1.25, target + st.boost * .3);
    st.level += (target - st.level) * Math.min(1, dt * 1.2);
    if (fireVideo) { fireVideo.style.opacity = Math.min(1, st.level + (st.embers ? .08 : 0)).toFixed(3); }
    else drawCanvasFire(dt * SPEEDS[st.speed].rate, now);
    document.documentElement.style.setProperty('--lvl', Math.min(1, st.level).toFixed(3));
    // Parpadeo suave: el objetivo cambia unas diez veces por segundo y la luz lo sigue con inercia.
    flickT -= dt; if (flickT <= 0) { flickT = .06 + Math.random() * .1; flickTo = .78 + Math.random() * .22; }
    flick += (flickTo - flick) * Math.min(1, dt * 9);
    $('glow').style.opacity = (Math.min(1, st.level) * flick).toFixed(3);
    audioLevel(dt);
    requestAnimationFrame(frame);
  }

  /* ---------- Sonido ---------- */
  // Fuego: la grabación de site.config.json -> fireAudio, en bucle exacto entre fireAudioLoop [inicio, fin] en segundos.
  // Si no hay archivo o no se puede cargar, se usa un chisporroteo sintetizado.
  // Música: solo si hay pistas en site.config.json -> music ({ file, title }). Empieza apagada; se recuerda si se enciende.
  // Las pistas se suceden, y cada una trae su propio fundido al principio y al final.
  var MUSIC = CFG.music || [], musicOn = false, track = Math.floor(Math.random() * MUSIC.length), musicVol = 0, musicEl = null, musicG = null;
  try { musicOn = MUSIC.length > 0 && localStorage.getItem('lumbres.music') === '1'; } catch (e) {}
  // En Nochevieja suena hasta «Prepara las uvas» (se apaga poco a poco) y vuelve pasados los fuegos; nunca con la radio.
  // En San Juan, sin música.
  function musicOk() { if (!EVT) return true; if (SJ || radioOn) return false; var t = toMidnight(); return t > -PREP + 4 || t < -60; }
  function musicPlay(next) {
    if (!MUSIC.length || !ac || !musicOn || !musicOk()) return;
    if (!musicEl) {
      musicEl = new Audio(); musicEl.preload = 'auto'; next = true;
      musicG = ac.createGain(); musicG.gain.value = 0; ac.createMediaElementSource(musicEl).connect(musicG); musicG.connect(ac.destination);
      musicEl.onended = function () { if (musicOn && st.lit && !st.embers) { track = (track + 1) % MUSIC.length; musicPlay(true); } };
    }
    if (next) { musicEl.src = '/audio/musica/' + MUSIC[track].file; musicMark(); }
    musicEl.play().catch(function () {});
  }

  var ac = null, fireG, fireLP, noiseBuf, crackT, fireReal = false, synthOn = false;
  function startSynthFire() {
    if (synthOn || fireReal || !ac) return; synthOn = true;
    noiseBuf = ac.createBuffer(1, ac.sampleRate * 3, ac.sampleRate); var d = noiseBuf.getChannelData(0), l = 0;
    for (var i = 0; i < d.length; i++) { var w = Math.random() * 2 - 1; l = (l + .02 * w) / 1.02; d[i] = l * 3.5; }
    var src = ac.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
    var lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 700; src.connect(lp); lp.connect(fireG); src.start();
    loopCrackle();
  }
  // El archivo se descarga en cuanto la página ha cargado (sin decodificar: eso necesita el gesto de encender),
  // para que al pulsar el botón suene ya, sin segundos de silencio.
  var fireBufP = null;
  function fetchFireAudio() {
    if (!fireBufP) fireBufP = fetch('/audio/' + CFG.fireAudio).then(function (r) { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); });
    return fireBufP;
  }
  // El vídeo del fuego y su sonido se descargan cuando la página ya ha cargado, para no competir con la foto.
  addEventListener('load', function () {
    setTimeout(function () {
      // load() reinicia el vídeo: solo si aún no ha empezado (si la lumbre ya se encendió, lo pararía en seco).
      if (fireVideo) { fireVideo.preload = 'auto'; if (fireVideo.readyState === 0 && fireVideo.paused && !st.lit) { try { fireVideo.load(); } catch (e) {} } }
      if (CFG.fireAudio) fetchFireAudio().catch(function () { fireBufP = null; });
    }, 1200);
  });
  function loadFireAudio() {
    fetchFireAudio()
      .then(function (buf) { return new Promise(function (ok, ko) { ac.decodeAudioData(buf, ok, ko); }); })
      .then(function (audio) {
        var src = ac.createBufferSource(); src.buffer = audio; src.loop = true;
        var lp = CFG.fireAudioLoop;
        if (lp && lp.length === 2 && lp[1] <= audio.duration) { src.loopStart = lp[0]; src.loopEnd = lp[1]; }
        src.connect(fireG); src.start(0, src.loopStart || 0); fireReal = true;
      })
      .catch(startSynthFire);
  }
  // Sonido del lugar (sounds.json): olas, río, viento o grillos, bajo el fuego y en bucle. Se descarga al encender
  // y, si cambia el paisaje, se funde con el nuevo. Su volumen se elige en Ajustes.
  // Volumen de cada cosa (de 0 a 1), en Ajustes. «muted» lo calla todo de golpe sin perder los volúmenes.
  // Quien venía de antes con «Solo fuego» (1) o «Silencio» (2) conserva lo que tenía.
  var vol = { fire: 1, place: 1, music: .4 }, muted = false;
  try {
    var oldMode = localStorage.getItem('lumbres.sound');
    if (oldMode !== null) {
      if (oldMode === '1') localStorage.setItem('lumbres.vol', JSON.stringify({ place: 0 }));
      if (oldMode === '2') localStorage.setItem('lumbres.muted', '1');
      localStorage.removeItem('lumbres.sound');
    }
    var sv0 = JSON.parse(localStorage.getItem('lumbres.vol') || '{}');
    for (var vk in vol) if (typeof sv0[vk] === 'number' && sv0[vk] >= 0 && sv0[vk] <= 1) vol[vk] = sv0[vk];
    muted = localStorage.getItem('lumbres.muted') === '1';
  } catch (e) {}
  var PLACE_VOL = .9, placeG = null, placeCur = null, placeWant = null, placeBufs = {};
  function placeSound(s) {
    var want = placeWant = s && s.sound ? s.sound : null;
    if (!ac || !placeG || (placeCur && want && placeCur.file === want.file)) return;
    if (placeCur) {
      var old = placeCur; placeCur = null;
      old.g.gain.setTargetAtTime(0, ac.currentTime, 1);
      setTimeout(function () { try { old.src.stop(); } catch (e) {} }, 6000);
    }
    if (!want) return;
    var p = placeBufs[want.file] || (placeBufs[want.file] = fetch('/audio/lugares/' + want.file)
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); })
      .then(function (b) { return new Promise(function (ok, ko) { ac.decodeAudioData(b, ok, ko); }); }));
    p.then(function (buf) {
      if (placeWant !== want || placeCur) return;
      var src = ac.createBufferSource(); src.buffer = buf; src.loop = true;
      // El AAC añade unas centésimas de silencio al principio o al final: el bucle va del primer sonido real a
      // la duración original exacta (sounds.json -> len), para que no haya corte al dar la vuelta.
      var ch = buf.getChannelData(0), k = 0, lim = Math.min(ch.length, Math.round(buf.sampleRate * .3));
      while (k < lim && Math.abs(ch[k]) < 1e-4) k++;
      var a = k < lim ? k / buf.sampleRate : 0, b = want.len ? Math.min(buf.duration, a + want.len) : buf.duration;
      src.loopStart = a; src.loopEnd = b;
      var g = ac.createGain(); g.gain.value = 0; g.gain.setTargetAtTime(want.vol || 1, ac.currentTime, 1.2);
      src.connect(g); g.connect(placeG); src.start(0, a + Math.random() * (b - a - 1));
      placeCur = { file: want.file, src: src, g: g };
      // Cada sonido decodificado ocupa decenas de MB: solo se guarda el que suena. Los demás siguen en la caché del navegador.
      for (var f in placeBufs) if (f !== want.file) delete placeBufs[f];
    }).catch(function () { delete placeBufs[want.file]; });
  }
  function audioInit() {
    var C = window.AudioContext || window.webkitAudioContext; if (!C) return false;
    ac = new C();
    placeG = ac.createGain(); placeG.gain.value = 0; placeG.connect(ac.destination); placeSound(cur); bellLoad();
    fireG = ac.createGain(); fireG.gain.value = 0;
    fireLP = ac.createBiquadFilter(); fireLP.type = 'lowpass'; fireLP.frequency.value = SPEEDS[st.speed].cut;
    fireG.connect(fireLP); fireLP.connect(ac.destination);
    if (CFG.fireAudio) loadFireAudio(); else startSynthFire();
    return true;
  }
  // iPhone: con el interruptor de silencio puesto, Web Audio no suena. Se evita declarando la sesión como
  // "reproducción" (Safari recientes) y, además, dejando sonar en bucle un audio mudo en un elemento <audio>,
  // que hace que el sistema trate la página como un reproductor.
  var silentEl = null;
  function unlockAudio() {
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) {}
    try {
      if (!silentEl) {
        var n = 2000, b = new Uint8Array(44 + n), v = new DataView(b.buffer), w = function (o, t) { for (var i = 0; i < t.length; i++) b[o + i] = t.charCodeAt(i); };
        w(0, 'RIFF'); v.setUint32(4, 36 + n, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
        v.setUint32(24, 8000, true); v.setUint32(28, 8000, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true); w(36, 'data'); v.setUint32(40, n, true);
        for (var i = 44; i < b.length; i++) b[i] = 128;
        silentEl = new Audio(URL.createObjectURL(new Blob([b], { type: 'audio/wav' })));
        silentEl.loop = true; silentEl.setAttribute('playsinline', ''); silentEl.setAttribute('x-webkit-airplay', 'deny');
      }
      var p = silentEl.play(); if (p && p.catch) p.catch(function () {});
    } catch (e) {}
  }
  function audioStart() {
    unlockAudio();
    try {
      if (!ac && !audioInit()) return;
      if (ac.state !== 'running') ac.resume();
      if (st.lit && !st.embers) musicPlay();
    } catch (e) { say('Este navegador no ha dejado iniciar el sonido.'); }
  }
  function audioEnd() {}
  // Al volver a la pestaña (o tras una llamada), iOS deja el audio interrumpido: se reanuda.
  document.addEventListener('visibilitychange', function () { if (!document.hidden && ac && st.lit && ac.state !== 'running') { try { ac.resume(); } catch (e) {} } });
  function audioLevel(dt) {
    var on = muted ? 0 : 1, f = Math.min(1, st.level) * on * vol.fire * (1 - .45 * storyAud);
    var sp = SPEEDS[st.speed];
    // Nochevieja: de los cuartos al «¡Feliz año!», sin el sonido del lugar; solo el fuego y las campanas.
    var hush = NYE && EVT && -toMidnight() >= CUARTOS[0] - 1.5 && -toMidnight() < 36;
    if (placeG) placeG.gain.setTargetAtTime(!hush ? Math.min(1, st.level) * PLACE_VOL * on * vol.place * (1 - radioAud) * (1 - .5 * storyAud) : 0, ac.currentTime, hush ? .5 : 1.5);
    if (ac && fireG) { fireG.gain.setTargetAtTime(f * sp.vol * (fireReal ? .95 : .55) * (1 - .45 * radioAud), ac.currentTime, .3); fireLP.frequency.setTargetAtTime(sp.cut, ac.currentTime, .4); }
    if (storyG) storyG.gain.setTargetAtTime(on, ac.currentTime, .2);
    storyAud += ((storyEl && !storyEl.paused ? 1 : 0) - storyAud) * Math.min(1, dt * 1.5);
    if (musicG) {
      var play = musicOn && musicOk() && st.lit && !st.embers;
      musicVol += ((play ? 1 : 0) - musicVol) * Math.min(1, dt * .8);
      musicG.gain.setTargetAtTime(musicVol * vol.music * on * Math.min(1, st.level + .2) * (1 - .7 * storyAud), ac.currentTime, .3);
      if (!play && musicVol < .01 && !musicEl.paused) musicEl.pause();
      else if (play && EVT && musicEl.paused && musicEl.getAttribute('src')) musicEl.play().catch(function () {}); // vuelve tras las uvas o al quitar la radio
    }
  }
  // Radio Nacional (solo Nochevieja), con el directo de RTVE. La radio por internet llega con 10 a 60 s de retraso,
  // así que se va apagando cuando baja la bola y vuelve poco a poco con el «¡Feliz año!»: las uvas, con las campanadas de la web,
  // que van a la hora exacta. Mientras suena, el sonido del lugar se quita y el del fuego baja un poco, de fondo.
  // El directo oficial de RTVE (HLS) donde el navegador lo reproduce (Safari, Chrome); si no, el MP3 que RTVE reparte por radio.de.
  var RADIO_HLS = 'https://rtvelivestream.rtve.es/rtvesec/rne/rne_r1_main.m3u8', RADIO_MP3 = 'https://dispatcher.rndfnk.com/crtve/rne1/main/mp3/high';
  var radioEl = null, radioG = null, radioOn = false, radioAud = 0, radioLv = 0;
  function radioSet(on) {
    radioOn = on; var b = $('radioBtn'); b.setAttribute('aria-pressed', on);
    b.querySelector('.radio-txt').textContent = on ? 'Radio Nacional' : 'Pon Radio Nacional';
    if (!on) { if (radioEl) { radioEl.pause(); radioEl.removeAttribute('src'); radioEl.load(); } radioLv = 0; if (radioG) radioG.gain.value = 0; return; }
    audioStart();
    if (!radioEl) {
      radioEl = new Audio(); radioEl.crossOrigin = 'anonymous'; radioEl.preload = 'none';
      radioEl.onerror = function () { if (radioOn && radioEl.getAttribute('src')) { radioSet(false); say('No se ha podido conectar con Radio Nacional. Prueba en un rato.'); } };
      try { if (ac) { radioG = ac.createGain(); radioG.gain.value = 0; ac.createMediaElementSource(radioEl).connect(radioG); radioG.connect(ac.destination); } } catch (e) { radioG = null; }
    }
    radioEl.volume = radioG ? 1 : 0;
    radioEl.src = radioEl.canPlayType('application/vnd.apple.mpegurl') ? RADIO_HLS : RADIO_MP3; // cada vez desde el directo, no desde el búfer
    radioEl.play().catch(function () {});
    logEvent('Radio', { emisora: 'Radio Nacional' });
  }
  $('radioBtn').onclick = function () { radioSet(!radioOn); };
  function radioTick(dt) {
    // Entre la bola y 6 s después del «¡Feliz año!», la radio calla y su botón no se puede tocar.
    var s = -toMidnight(), want = NYE && EVT && s >= BOLA - 1 && s < 42 ? 0 : 1;
    if (NYE) {
      $('radioBtn').disabled = !want;
      // Solo con la lumbre encendida (en Nochevieja se enciende sola 12 horas antes de medianoche).
      var lit = st.lit && !st.embers; $('radioBtn').hidden = !lit;
      if (!lit && radioOn) radioSet(false);
    }
    if (!radioOn || !radioEl) { radioAud = 0; return; }
    // Y cuando la lumbre se apaga (diez minutos después de las uvas), la radio se va con ella.
    var fade = !st.lit || st.embers ? 0 : Math.min(1, st.level / SPEEDS[st.speed].lvl);
    if (s > 60) want *= fade;
    radioAud = want;
    if (radioG) radioG.gain.setTargetAtTime(want * .9, ac.currentTime, s > 60 && fade < 1 ? .4 : want ? 4 : 1.1); // baja en unos 3 s; sube despacio, en unos 12
    else { radioLv += (want - radioLv) * Math.min(1, dt * (want ? .5 : .9)); radioEl.volume = Math.max(0, Math.min(1, radioLv * .9)); }
    $('radioBtn').classList.toggle('muted', !want);
  }
  // Fuegos artificiales: el vídeo (13 s, sin sonido) y unos estallidos sintetizados al ritmo de las palmeras.
  function fireworks(first) {
    if (reduceMotion) return;
    var v = $('fireworks');
    if (!v.src) v.src = '/video/nochevieja/fuegos.mp4';
    var n = first || 0; // seis pasadas seguidas (algo más de un minuto y cuarto)
    function go() { v.currentTime = 0; v.play().catch(function () { v.classList.remove('on'); }); }
    v.classList.add('on'); go();
    fwSound(first ? Math.max(0, -toMidnight() - 36) : 0); // si se llega tarde, el sonido por donde va
    v.onended = function () { if (++n < 6) go(); else v.classList.remove('on'); };
  }
  function burnInvite() { if (!st.lit || st.embers) return; $('nyeBurn').hidden = false; logEvent('Propone quemar', { via: 'nochevieja' }); }
  function whoosh() {
    if (!ac || !fireG) return;
    var t = ac.currentTime, n = Math.floor(ac.sampleRate * 1.6), b = ac.createBuffer(1, n, ac.sampleRate), d = b.getChannelData(0);
    for (var i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    var s = ac.createBufferSource(); s.buffer = b;
    var f = ac.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = .8; f.frequency.setValueAtTime(280, t); f.frequency.exponentialRampToValueAtTime(1500, t + .9);
    var g = ac.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.3, t + .35); g.gain.exponentialRampToValueAtTime(.001, t + 1.5);
    s.connect(f); f.connect(g); g.connect(fireG); s.start(t);
  }
  function crackle(v) {
    if (!ac || muted || fireReal || !noiseBuf) return;
    var s = ac.createBufferSource(); s.buffer = noiseBuf;
    var bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1400 + Math.random() * 3200; bp.Q.value = 1.2;
    var g = ac.createGain(), t = ac.currentTime, d = .02 + Math.random() * .07;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(5 * v * (.4 + Math.random()), t + .004); g.gain.exponentialRampToValueAtTime(.001, t + d);
    s.connect(bp); bp.connect(g); g.connect(fireG); s.start(t, Math.random() * 2, d + .05);
  }
  function loopCrackle() {
    crackT = setTimeout(function () {
      if (st.lit && st.level > .08) { crackle(st.level); if (Math.random() < .35) setTimeout(function () { crackle(st.level * .7); }, 50 + Math.random() * 90); }
      loopCrackle();
    }, (90 + Math.random() * 520 / (.3 + st.level)) / SPEEDS[st.speed].rate);
  }
  /* ---------- Ajustes: volúmenes, música y tiempo del lugar ---------- */
  function keep(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  [['volFire', 'fire'], ['volPlace', 'place'], ['volMusic', 'music']].forEach(function (p) {
    var el = $(p[0]), show = function () { el.style.setProperty('--v', el.value + '%'); el.setAttribute('aria-valuetext', el.value + ' %'); };
    el.value = Math.round(vol[p[1]] * 100); show();
    el.oninput = function () {
      vol[p[1]] = el.value / 100; show(); keep('lumbres.vol', JSON.stringify(vol));
      if (muted) setMuted(false);
      if (p[1] === 'music' && vol.music > 0 && !musicOn) setMusic(true); // subir la música la enciende
    };
  });
  function setMuted(on, tell) {
    muted = on; $('mute').setAttribute('aria-pressed', on); keep('lumbres.muted', on ? '1' : '0');
    if (tell) say(on ? 'Sin sonido.' : 'Con sonido.');
  }
  $('mute').onclick = function () { setMuted(!muted); };
  setMuted(muted);
  function musicMark() {
    segMark('musicSeg', musicOn ? 1 : 0); $('nextMusic').hidden = !musicOn || MUSIC.length < 2;
    $('musicName').textContent = musicOn && MUSIC.length ? MUSIC[track].title : '';
  }
  function setMusic(on) {
    musicOn = on; keep('lumbres.music', on ? '1' : '0'); musicMark();
    if (on && st.lit && !st.embers) { audioStart(); musicPlay(); }
    logEvent('Música', { estado: on ? 'sí' : 'no' });
  }
  $('musicSeg').onclick = function (e) { var b = e.target.closest('button'); if (b) setMusic(b.dataset.v === '1'); };
  $('nextMusic').onclick = function () { track = (track + 1) % MUSIC.length; musicMark(); if (musicEl) musicPlay(true); };
  if (MUSIC.length) musicMark(); else [].forEach.call(document.querySelectorAll('.has-music'), function (el) { el.hidden = true; });

  /* ---------- Historias ---------- */
  // Cada lugar tiene una historia breve (stories.json), narrada en public/audio/historias/<id>.m4a. Mientras suena, el fuego,
  // el lugar y la música bajan, y el paisaje no cambia solo. El texto se puede leer en el panel «Sobre…».
  // Solo se ofrece con la lumbre encendida; si se consume a media historia, el botón sigue hasta que acabe, para poder pararla.
  function storyShow() {
    var has = Boolean(cur && cur.story) && !EVT;
    if (storyId && (!cur || cur.id !== storyId)) storyStop();
    $('storyName').textContent = has ? 'Escucha «' + cur.story + '»' : '';
    storyMark(); if ($('aboutBox').open) storyText();
  }
  function storyMark() {
    var on = Boolean(storyId), b = $('storyBtn'); b.setAttribute('aria-pressed', on);
    b.hidden = !(cur && cur.story) || EVT || !(on || (st.lit && !st.embers));
    b.setAttribute('aria-label', (on ? 'Parar la historia: ' : 'Escuchar la historia: ') + (cur && cur.story || ''));
    b.title = on ? 'Parar la historia' : 'Escuchar la historia';
  }
  function storyStop() { storyId = ''; if (storyEl) storyEl.pause(); storyMark(); }
  function storyPlay() {
    if (!cur || !cur.story) return;
    audioStart(); if (!ac) return;
    if (!storyEl) {
      storyEl = new Audio(); storyG = ac.createGain(); ac.createMediaElementSource(storyEl).connect(storyG); storyG.connect(ac.destination);
      storyEl.onended = function () { if (storyId) logEvent('Historia terminada', { lugar: storyId }); storyStop(); };
      storyEl.onerror = function () { if (storyId) { storyStop(); say('No se ha podido cargar la historia. Prueba en un rato.'); } };
    }
    if (muted) setMuted(false);
    storyId = cur.id; storyEl.src = '/audio/historias/' + cur.id + '.m4a';
    storyEl.play().catch(function () { storyStop(); }); storyMark();
    logEvent('Escucha una historia', { lugar: cur.id });
  }
  $('storyBtn').onclick = function () { if (storyId) storyStop(); else storyPlay(); };
  var storyTexts = null;
  function storyText() {
    var box = $('storyText'), id = cur && cur.id; if (!cur || !cur.story) { box.hidden = true; return; }
    if (box.dataset.id === id) return;
    if (!storyTexts) storyTexts = fetch('/historias.json').then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); });
    box.hidden = true;
    storyTexts.then(function (all) {
      if (!cur || cur.id !== id || !all[id]) return;
      box.textContent = ''; var h = document.createElement('h3'); h.textContent = all[id][0]; box.appendChild(h);
      all[id][1].split('\n\n').forEach(function (t) { var p = document.createElement('p'); p.textContent = t; box.appendChild(p); });
      box.dataset.id = id; box.hidden = false;
    }).catch(function () { storyTexts = null; });
  }
  $('aboutOpen').addEventListener('click', storyText);
  storyShow();

  /* ---------- Tiempo real del lugar ---------- */
  // /api/tiempo da, para todos los lugares, la temperatura y el estado del cielo (Open-Meteo). Si llueve o nieva allí, llueve o
  // nieva aquí. Si no responde, no se muestra nada. Se puede quitar en Ajustes. En Nochevieja y San Juan no se usa.
  function wxKind(c) {
    if (c >= 95) return { t: 'tormenta', rain: 1 };
    if (c === 85 || c === 86) return { t: 'nieve', snow: c === 86 ? 1 : .6 };
    if (c >= 80) return { t: 'chubascos', rain: c === 82 ? 1 : .6 };
    if (c >= 71) return { t: 'nieve', snow: c === 71 || c === 77 ? .4 : c === 73 ? .7 : 1 };
    if (c >= 61) return { t: 'lluvia', rain: c === 61 || c === 66 ? .45 : c === 63 ? .7 : 1 };
    if (c >= 51) return { t: 'llovizna', rain: .25 };
    if (c === 45 || c === 48) return { t: 'niebla', fog: 1 };
    return { t: c === 0 ? 'despejado' : c === 1 ? 'casi despejado' : c === 2 ? 'nubes y claros' : 'nublado' };
  }
  var wxOn = true; try { wxOn = localStorage.getItem('lumbres.tiempo') !== '0'; } catch (e) {}
  var wxCv = $('weather'), wxC = wxCv.getContext('2d'), drops = [], wxSize = 0;
  function weatherShow() {
    var d = cur && WX && WX[cur.id]; wx = d && wxOn && !EVT ? wxKind(d.c) : null;
    if (wx) wx.wind = Math.max(-1, Math.min(1, (d.w || 0) / 60));
    if (REC) { var f = RECQ.get('tiempo'); wx = { nieve: { t: '', snow: .7 }, lluvia: { t: '', rain: .7 }, niebla: { t: '', fog: 1 } }[f] || null; if (wx) wx.wind = .1; }
    $('placeNow').hidden = !wx || REC; $('placeNow').textContent = wx && !REC ? 'Ahora, ' + Math.round(d.t) + '° y ' + wx.t : '';
    document.querySelector('.stage').classList.toggle('foggy', Boolean(wx && wx.fog));
    wxCv.hidden = !(wx && (wx.rain || wx.snow)); drops = [];
    rainSound();
  }
  function weatherLoad() {
    if (EVT || REC || document.hidden) return;
    fetch('/api/tiempo/').then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (j) { WX = j; weatherShow(); }).catch(function () {});
  }
  weatherLoad(); setInterval(weatherLoad, 20 * 60 * 1000);
  segMark('wxSeg', wxOn ? 1 : 0);
  $('wxSeg').onclick = function (e) { var b = e.target.closest('button'); if (!b) return; wxOn = b.dataset.v === '1'; segMark('wxSeg', wxOn ? 1 : 0); keep('lumbres.tiempo', wxOn ? '1' : '0'); weatherShow(); };
  // Lluvia de fondo: ruido filtrado, en bucle, por la misma salida que el sonido del lugar (y con su volumen).
  function rainSound() {
    if (!ac || !placeG) return;
    var want = wx && wx.rain ? wx.rain : 0;
    if (!rainG) {
      if (!want) return;
      var n = ac.sampleRate * 5, b = ac.createBuffer(1, n, ac.sampleRate), d = b.getChannelData(0), i;
      for (i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
      var src = ac.createBufferSource(), hp = ac.createBiquadFilter(), lp = ac.createBiquadFilter(); rainG = ac.createGain(); rainG.gain.value = 0;
      src.buffer = b; src.loop = true; hp.type = 'highpass'; hp.frequency.value = 500; lp.type = 'lowpass'; lp.frequency.value = 3800;
      src.connect(hp); hp.connect(lp); lp.connect(rainG); rainG.connect(placeG); src.start();
    }
    rainG.gain.setTargetAtTime(want * .035, ac.currentTime, 2);
  }
  function weatherDraw(dt) {
    if (wxCv.hidden) return;
    var w = innerWidth, h = innerHeight, i, p, snow = Boolean(wx.snow), k = wx.snow || wx.rain;
    if (wxCv.width !== w || wxCv.height !== h) { wxCv.width = w; wxCv.height = h; drops = []; }
    wxC.clearRect(0, 0, w, h);
    wxC.fillStyle = snow ? 'rgba(150,165,190,' + .1 * k + ')' : 'rgba(14,20,34,' + (.12 + .2 * k) + ')'; wxC.fillRect(0, 0, w, h);
    if (reduceMotion) return; // sin movimiento: solo el velo gris
    var want = Math.round(Math.min(420, w * h / (snow ? 5200 : 4200)) * k);
    while (drops.length < want) drops.push({ x: Math.random() * w * 1.4 - w * .2, y: Math.random() * h, z: .4 + Math.random() * .6, a: Math.random() * 6.3 });
    if (snow) {
      wxC.fillStyle = 'rgba(240,244,252,.75)'; wxC.beginPath();
      for (i = 0; i < drops.length; i++) {
        p = drops[i]; p.a += dt; p.y += (34 + 46 * p.z) * dt; p.x += (Math.sin(p.a) * 14 + wx.wind * 90) * dt * p.z;
        if (p.y > h) { p.y = -4; p.x = Math.random() * w * 1.4 - w * .2; }
        wxC.moveTo(p.x + 2 * p.z, p.y); wxC.arc(p.x, p.y, 2 * p.z, 0, 6.3);
      }
      wxC.fill(); return;
    }
    wxC.strokeStyle = 'rgba(196,210,232,.26)'; wxC.lineWidth = 1; wxC.beginPath();
    for (i = 0; i < drops.length; i++) {
      p = drops[i]; var vy = 760 * p.z + 240, vx = vy * wx.wind * .5; p.y += vy * dt; p.x += vx * dt;
      if (p.y > h) { p.y = -20; p.x = Math.random() * w * 1.4 - w * .2; }
      wxC.moveTo(p.x, p.y); wxC.lineTo(p.x - vx * .02, p.y - vy * .02);
    }
    wxC.stroke();
  }

  /* ---------- Lumbres encendidas ahora ---------- */
  // Cuántas lumbres hay encendidas en este momento, contadas de verdad (/api/encendidas). Cada lumbre se anuncia al encenderse con un
  // número al azar que solo vale para esa lumbre, da señales de vida cada dos minutos y se despide al consumirse.
  // Si el contador no está configurado o falla, no se muestra nada ni se vuelve a preguntar.
  var liveId = '', liveOff = false, liveT = null;
  function liveText(n) {
    var el = $('live'); el.hidden = !(n > 0) || EVT;
    $('liveN').textContent = n.toLocaleString('es-ES');
    el.title = n === 1 ? 'Una lumbre encendida ahora mismo' : n.toLocaleString('es-ES') + ' lumbres encendidas ahora mismo';
    el.setAttribute('aria-label', el.title);
  }
  function liveAsk(q, method) {
    if (liveOff) return Promise.resolve(null);
    return fetch('/api/encendidas/' + (q || ''), { method: method || 'GET' }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (j) { if (typeof j.n !== 'number') { liveOff = true; return null; } return j.n; }).catch(function () { return null; });
  }
  function livePing() {
    if (!liveId) return;
    liveAsk('?id=' + liveId, 'POST').then(function (n) {
      if (n !== null && liveId) liveText(n);
    });
  }
  function liveStart() {
    if (liveId || REC) return;
    var a = new Uint8Array(8); try { crypto.getRandomValues(a); } catch (e) { return; }
    liveId = [].map.call(a, function (x) { return ('0' + x.toString(16)).slice(-2); }).join('');
    livePing(); clearInterval(liveT); liveT = setInterval(livePing, 120000);
  }
  function liveEnd() {
    if (!liveId) return;
    var u = '/api/encendidas/?fin=1&id=' + liveId; liveId = ''; clearInterval(liveT);
    if (!liveOff) try { navigator.sendBeacon(u); } catch (e) {}
  }
  addEventListener('pagehide', liveEnd);
  addEventListener('pageshow', function (e) { if (e.persisted && st.lit && !st.embers) liveStart(); });
  function liveLook() { if (!st.lit && !document.hidden && !EVT) liveAsk().then(function (n) { if (n !== null) liveText(n); }); }
  liveLook(); setInterval(liveLook, 60000);

  /* ---------- Atajos de teclado ---------- */
  document.addEventListener('keydown', function (e) {
    if (e.defaultPrevented || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    var t = e.target, tag = t && t.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (t && t.isContentEditable)) return;
    if (document.querySelector('dialog[open]') || !$('placesMenu').hidden || !$('settingsMenu').hidden || !$('helpMenu').hidden) return;
    var k = e.key.toLowerCase();
    if (k === ' ') {
      if (tag === 'BUTTON' || tag === 'A') return; // el espacio pulsa el botón enfocado, como siempre
      e.preventDefault(); if (NYE) return;
      if (st.embers) { if (MODE === 'concentrarte') $('again').click(); else if (MODE !== 'dormir') $('log').click(); } else if (st.lit) $('log').click(); else if (!$('light').hidden) $('light').click();
    }
    else if (k === 'f') $('full').click();
    else if (k === 'arrowright' && !NYE) $('nextScene').click();
    else if (k === 'm') setMuted(!muted, true);
    else if (k === 'h' && !$('storyBtn').hidden) $('storyBtn').click();
    else return;
    e.preventDefault();
  });

  // El bucle de dibujo arranca al final, con todo ya definido.
  requestAnimationFrame(frame);
})();
