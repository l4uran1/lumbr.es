// Preparar un regalo. Lo usan el panel de la portada (window.lumbreGift.open) y la página /regala/, con el mismo formulario.
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var min = 10, url = '', text = '', VIA = $('giftBox') ? 'panel' : 'página';
  function clean(v, n) { return v.replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, n); }
  function giftPart(t) { return t.replace(/[^\p{L}\p{N} .-]/gu, function (c) { return encodeURIComponent(c).replace(/[!'()*_~]/g, function (x) { return '%' + x.charCodeAt(0).toString(16).toUpperCase(); }); }).replace(/ /g, '_').replace(/\.$/, '%2E'); }
  function giftHash(who, note, min) { var p = [giftPart(who)]; if (note || min !== 120) p.push(giftPart(note || '')); if (min !== 120) p.push(String(min)); return '#' + p.join(':'); }
  function ev(name, data) { try { if (window.lumbreEvent) window.lumbreEvent(name, data); } catch (e) {} }
  try { $('gmName').value = localStorage.getItem('lumbres.name') || ''; } catch (e) {}
  $('gmTimes').onclick = function (e) {
    var b = e.target.closest('button'); if (!b) return;
    [].forEach.call(this.children, function (c) { c.setAttribute('aria-pressed', c === b); });
    min = +b.dataset.min;
  };
  $('maker').addEventListener('submit', function (e) {
    e.preventDefault();
    var who = clean($('gmName').value, 30), note = clean($('gmNote').value, 80), sel = $('gmPlace'), place = sel.value;
    if (!who) { $('gmMsg').textContent = 'Escribe tu nombre para firmar el regalo.'; $('gmName').focus(); return; }
    $('gmMsg').textContent = '';
    try { localStorage.setItem('lumbres.name', who); } catch (err) {}
    url = location.origin + '/' + (place ? place + '/' : '') + '?regalo' + giftHash(who, note, min); // ?regalo: título de regalo al compartir
    text = 'Te regalo una lumbre' + (place ? ' en ' + sel.options[sel.selectedIndex].dataset.name : '') + '. Ábrela cuando necesites un rato de calma.';
    $('gmLink').value = url; $('gmOpen').href = url;
    $('gmWa').href = 'https://wa.me/?text=' + encodeURIComponent(text + ' ' + url);
    $('gmMail').href = 'mailto:?subject=' + encodeURIComponent(who + ' te regala una lumbre') + '&body=' + encodeURIComponent(text + '\n\n' + url);
    $('gmShare').hidden = !navigator.share;
    $('maker').hidden = true; $('gmOut').hidden = false; $('gmReady').focus();
    ev('Crea un regalo', { minutos: min, lugar: place || 'sorpresa', dedicatoria: note ? 'sí' : 'no' });
  });
  $('gmShare').onclick = function () {
    navigator.share({ title: 'Lumbr.es', text: text, url: url }).then(function () { ev('Comparte', { via: 'menu', regalo: VIA }); }).catch(function () {});
  };
  $('gmWa').onclick = function () { ev('Comparte', { via: 'whatsapp', regalo: VIA }); };
  $('gmMail').onclick = function () { ev('Comparte', { via: 'correo', regalo: VIA }); };
  // Copia solo el enlace, para que se pueda pegar tal cual en un navegador.
  $('gmCopy').onclick = function () {
    var b = this, msg = $('gmCopied');
    function ok() { b.classList.add('copied'); msg.textContent = 'Enlace copiado.'; setTimeout(function () { b.classList.remove('copied'); msg.textContent = ''; }, 2200); ev('Comparte', { via: 'copia', regalo: VIA }); }
    function old() { var i = $('gmLink'); i.focus(); i.select(); var done = false; try { done = document.execCommand('copy'); } catch (e) {} if (done) ok(); else msg.textContent = 'Selecciona el enlace y cópialo a mano.'; }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(ok, old); else old();
  };
  $('gmOpen').onclick = function () { ev('Ve cómo queda el regalo'); };
  function back() { $('gmOut').hidden = true; $('maker').hidden = false; $('gmMsg').textContent = ''; }
  $('gmBack').onclick = function () { back(); $('gmName').focus(); };
  function pick(id) { if ([].some.call($('gmPlace').options, function (o) { return o.value === id; })) $('gmPlace').value = id; }
  // El panel empieza siempre por el formulario, con el lugar que se está viendo ya elegido.
  window.lumbreGift = { open: function (id) {
    back(); if (id) pick(id);
    $('giftBox').showModal(); $('giftBox').querySelector('.gift-scroll').scrollTop = 0;
  } };
  // En la página, el lugar puede venir en el enlace (?lugar=zumaia).
  try { var pre = new URLSearchParams(location.search).get('lugar'); if (pre) pick(pre); } catch (e) {}
})();

