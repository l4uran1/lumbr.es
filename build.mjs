// Genera el sitio estático en dist/: una página por paisaje (/valle-de-aran/) más la home.
// Sin dependencias: basta con Node 18 o superior.
import { readFile, writeFile, mkdir, cp, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';

const scenes = JSON.parse(await readFile('scenes.json', 'utf8'));
// Sonido de cada lugar (sounds.json): archivo en public/audio/lugares/ y su crédito, que se muestra en el panel «Sobre…».
const sounds = existsSync('sounds.json') ? JSON.parse(await readFile('sounds.json', 'utf8')) : {};
const config = JSON.parse(await readFile('site.config.json', 'utf8'));
const tpl = await readFile('src/template.html', 'utf8');
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const site = config.siteUrl.replace(/\/$/, '');
for (const s of scenes) {
  const snd = sounds[s.id]; if (!snd) continue;
  const by = snd.parts.map((p) => `«${esc(p.title)}», de <a href="${esc(p.url)}" target="_blank" rel="noopener">${esc(p.author)}</a> (${esc(p.license)})`).join(' y ');
  s.sound = { file: snd.file, len: snd.len, vol: snd.vol || 1, creditHtml: `Sonido: ${by}, en Freesound.` };
}

// Historia de cada lugar (stories.json: título y texto) y su narración, en public/audio/historias/<id>.m4a. En la página va solo
// el título; los textos de todas, en /historias.json, que se pide al abrir el panel «Sobre…».
const stories = existsSync('stories.json') ? JSON.parse(await readFile('stories.json', 'utf8')) : {};
for (const s of scenes) if (stories[s.id] && existsSync(`public/audio/historias/${s.id}.m4a`)) s.story = stories[s.id][0];
// Créditos comunes a todos los lugares: tiempo, voz y música.
const link = (url, text) => `<a href="${esc(url)}" target="_blank" rel="noopener">${esc(text)}</a>`;
const moreCredits = [
  `Tiempo: ${link('https://open-meteo.com/', 'Open-Meteo')} (CC BY 4.0).`,
  Object.keys(stories).length ? 'Historias y voz: propias.' : '',
  (config.music || []).length ? `Música: ${config.music.map((m) => `«${esc(m.credit || m.title)}», de ${link(m.url, m.author)} (${esc(m.license)})`).join('; ')}, en Freesound.` : '',
].filter(Boolean).join(' ');

// Analítica. Vercel Web Analytics (analyticsScript) cuenta visitas; sus eventos propios solo se guardan en el plan de pago.
// Umami Cloud (umamiId = "website ID") es gratuito, sin cookies, y sí guarda los eventos. Solo cuenta en el dominio de
// siteUrl (data-domains): las pruebas en local o en otras direcciones no entran en las estadísticas. Cada uno se incluye solo si está configurado.
// Todas las páginas envían sus eventos con window.lumbreEvent(nombre, datos), que reparte a lo que haya.
const umamiId = config.umamiId || '';
const analytics = (config.analyticsScript || umamiId) ? [
  '<script>',
  config.analyticsScript ? 'window.va = window.va || function () { (window.vaq = window.vaq || []).push(arguments); };' : '',
  'window.lumbreEvent = function (n, d) {',
  config.analyticsScript ? "  try { window.va('event', d ? { name: n, data: d } : { name: n }); } catch (e) {}" : '',
  // Umami carga en diferido: si el evento llega antes que el script, se reintenta durante unos segundos.
  umamiId ? '  (function send(k) { if (window.umami) { try { window.umami.track(n, d || undefined); } catch (e) {} } else if (k < 20) setTimeout(function () { send(k + 1); }, 500); })(0);' : '',
  '};',
  '</script>',
  config.analyticsScript ? `<script defer src="${esc(config.analyticsScript)}"></script>` : '',
  umamiId ? `<script defer src="https://cloud.umami.is/script.js" data-website-id="${esc(umamiId)}" data-domains="${esc(new URL(site).hostname)}" data-exclude-hash="true" data-exclude-search="true"></script>` : '',
].filter(Boolean).join('\n') : '';
// Páginas legales: solo se generan (y se enlazan) cuando site.config.json -> legal trae titular y correo.
const legal = config.legal || {};
const hasLegal = Boolean(legal.owner && legal.email);
const legalLinks = hasLegal ? '    <p class="legal"><a href="/aviso-legal/">Aviso legal</a> · <a href="/privacidad/">Privacidad</a></p>\n' : '';

// Plantilla de las páginas de texto, con los enlaces legales al pie.
const legalTpl = (await readFile('src/legal.html', 'utf8')).split('{{LEGAL_LINKS}}').join(legalLinks);

// Bajo el botón de la portada, un único enlace: regalar una lumbre. La lista de lugares se abre desde el nombre del lugar.
const propose = legal.email ? `mailto:${legal.email}?subject=${encodeURIComponent('Propongo un lugar para Lumbr.es')}` : '';
// Con suggestKey (clave pública de Web3Forms) en site.config.json, las propuestas van por formulario en /lugares/; sin ella, por correo.
const suggestKey = config.suggestKey || '';
const moreLinks = '  <a class="gift-link" href="/regala/"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="10" width="16" height="10" rx="1.5"/><path d="M3 7h18v3H3z"/><path d="M12 7v13"/><path d="M12 7c-1.200-3-5-3.500-5-1.200C7 7 10 7 12 7zm0 0c1.200-3 5-3.500 5-1.200C17 7 14 7 12 7z"/></svg>Regala una lumbre</a>\n';

// Formulario para preparar un regalo: el mismo en el panel de la portada y en /regala/.
const giftOptions = [...scenes].sort((a, b) => a.name.localeCompare(b.name, 'es')).map((s) => `      <option value="${esc(s.id)}" data-name="${esc(s.name)}">${esc(s.name)} · ${esc(s.region)}</option>`).join('\n');
const giftFormHtml = (await readFile('src/regalo-form.html', 'utf8')).split('{{OPTIONS}}').join(giftOptions);

function page(scene, special) {
  if (special) return pageFrom(special);
  const title = scene ? `Lumbre en ${scene.name} (${scene.region}) · Lumbr.es` : 'Lumbr.es · Una pausa junto al fuego';
  const desc = scene
    ? `Enciende una lumbre frente a ${scene.name}, ${scene.region}${scene.story ? `, y escucha «${scene.story}», una historia del lugar` : ''}. Fuego, sonido de leña y un temporizador para parar un rato.`
    : `Una chimenea virtual frente a ${scenes.length} paisajes de España, con su sonido y sus historias. Gratis y sin registro: enciende la lumbre, elige cuánto dura y para un rato.`;
  return pageFrom({ scene, title, desc, path: scene ? `/${scene.id}/` : '/' });
}
// Página a partir de sus datos: un paisaje, la portada o una página especial (como /nochevieja/, con su propio modo).
// Botones de duración: en minutos, con uno elegido de entrada.
const minLabel = (m) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60}` : ''}`);
const timesHtml = (list, def) => list.map((m) => `    <button class="chip" data-min="${m}" aria-pressed="${m === def}">${minLabel(m)}</button>\n`).join('');
// Datos estructurados (schema.org, JSON-LD): qué es la web y, en cada lugar, de qué sitio real se trata y su historia.
// No se ven; los leen los buscadores y los asistentes que buscan en la web. config.youtube (la URL del canal) va en sameAs.
const youtube = config.youtube || '';
const webApp = {
  '@type': 'WebApplication', '@id': `${site}/#app`, name: 'Lumbr.es', url: `${site}/`, inLanguage: 'es',
  description: `Chimenea virtual gratuita frente a ${scenes.length} paisajes de España, con el sonido de cada lugar, historias narradas y temporizador. Sin registro ni anuncios.`,
  applicationCategory: 'LifestyleApplication', operatingSystem: 'Web', isAccessibleForFree: true,
  offers: { '@type': 'Offer', price: '0', priceCurrency: 'EUR' },
  ...(youtube ? { sameAs: [youtube] } : {}),
};
function ldjson(scene, title, desc, path) {
  const graph = [{ '@type': 'WebSite', '@id': `${site}/#web`, name: 'Lumbr.es', url: `${site}/`, inLanguage: 'es' }];
  if (path === '/') graph.push(webApp);
  else {
    const pg = { '@type': 'WebPage', name: title, url: site + path, description: desc, inLanguage: 'es', isPartOf: { '@id': `${site}/#web` } };
    if (scene) {
      pg.about = { '@type': 'Place', name: scene.name,
        address: { '@type': 'PostalAddress', addressRegion: scene.region, addressCountry: 'ES' },
        ...(scene.at ? { geo: { '@type': 'GeoCoordinates', latitude: scene.at[0], longitude: scene.at[1] } } : {}) };
      if (scene.story) pg.hasPart = { '@type': 'CreativeWork', name: scene.story, inLanguage: 'es', genre: 'Historia narrada',
        audio: { '@type': 'AudioObject', contentUrl: `${site}/audio/historias/${scene.id}.m4a`, encodingFormat: 'audio/mp4' } };
    }
    graph.push(pg);
  }
  return `<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@graph': graph }).replace(/</g, '\\u003c')}</script>\n`;
}
function pageFrom({ scene = null, title, desc, path, mode = null, hearth = 'Una pausa junto al fuego', note = '', times = [10, 30], def = 10 }) {
  const data = JSON.stringify({ scenes, config, initial: scene ? scene.id : null, mode }).replace(/</g, '\\u003c');
  const vars = {
    TITLE: esc(title),
    DESC: esc(desc),
    CANONICAL: esc(site + path),
    HEARTH_TITLE: esc(hearth),
    HEARTH_NOTE: esc(note),
    HEARTH_NOTE_HIDDEN: note ? '' : ' hidden',
    HEARTH_NOTE_CLASS: mode ? 'nye-note' : 'gift-note',
    TIMES: timesHtml(times, def),
    PLACE: esc(scene ? scene.name : ''),
    REGION: esc(scene ? scene.region : ''),
    DATA: data,
    SITE: esc(site),
    // Imagen al compartir: la del paisaje (public/og/<id>.jpg) si existe; si no, la general.
    OGIMG: esc(site + (scene && existsSync(`public/og/${scene.id}.jpg`) ? `/og/${scene.id}.jpg` : '/og.jpg')),
    // Texto propio del lugar (scenes.json -> about): en el HTML, para que lo lean los buscadores; se abre en un panel.
    ABOUT: scene && scene.about ? scene.about.map((p) => `<p>${esc(p)}</p>`).join('') : '',
    STORY_ID: esc(scene && scene.story ? scene.id : ''),
    STORY_HIDDEN: scene && scene.story ? '' : ' hidden',
    STORY: scene && scene.story ? `<h3>${esc(scene.story)}</h3>${stories[scene.id][1].split('\n\n').map((p) => `<p>${esc(p)}</p>`).join('')}` : '',
    MORE_CREDITS: moreCredits,
    SOUND_CREDIT: scene && scene.sound ? scene.sound.creditHtml : '',
    // En Nochevieja, las fotos de la bola y de la uva (Wikimedia Commons) también se acreditan en el panel «Sobre…».
    NYE_CREDIT: mode === 'nochevieja' ? '<p>Bola de la Puerta del Sol: foto de <a href="https://commons.wikimedia.org/wiki/File:Reloj_de_la_Puerta_del_Sol.JPG" rel="noopener" target="_blank">Albeins</a> (CC BY-SA 4.0). Uva: foto de <a href="https://commons.wikimedia.org/wiki/File:Grapes_with_a_double_grape.jpg" rel="noopener" target="_blank">W.carter</a> (CC BY 4.0). En Wikimedia Commons.</p><p>Campana: grabación de la iglesia de Sainte-Geneviève de Marolles, de <a href="https://commons.wikimedia.org/wiki/File:Marolles_-_Cloche_de_l%27%C3%A9glise_Sainte-Genevi%C3%A8ve.ogg" rel="noopener" target="_blank">Litlok</a> (CC BY-SA 4.0), en Wikimedia Commons.</p><p>Sonido de los fuegos artificiales: grabaciones de <a href="https://freesound.org/people/Posples/sounds/861406/" rel="noopener" target="_blank">Posples</a> y <a href="https://freesound.org/people/Archos/sounds/456201/" rel="noopener" target="_blank">Archos</a> (CC0), en Freesound.</p><p>Radio: directo de <a href="https://www.rtve.es/play/radio/radio-nacional/" rel="noopener" target="_blank">Radio Nacional de España</a> (RTVE).</p>' : '',
    HELP_LEGAL: hasLegal ? '    <a href="/aviso-legal/">Aviso legal</a>\n    <a href="/privacidad/">Privacidad</a>\n' : '',
    ABOUT_HIDDEN: scene && scene.about ? '' : ' hidden',
    MORE_LINKS: moreLinks,
    GIFT_FORM: giftFormHtml,
    LEGAL_LINKS: legalLinks,
    ANALYTICS: analytics,
    LDJSON: ldjson(scene, title, desc, path),
  };
  return Object.entries(vars).reduce((html, [k, v]) => html.split(`{{${k}}}`).join(v), tpl);
}

await rm('dist', { recursive: true, force: true });
await mkdir('dist', { recursive: true });
await cp('public', 'dist', { recursive: true });
await cp('src/app.js', 'dist/app.js');
await cp('src/regalo.js', 'dist/regalo.js');
await cp('src/styles.css', 'dist/styles.css');
await writeFile('dist/historias.json', JSON.stringify(stories));
await writeFile('dist/index.html', page(null));
for (const s of scenes) {
  await mkdir(`dist/${s.id}`, { recursive: true });
  await writeFile(`dist/${s.id}/index.html`, page(s));
}
// Regalos: los enlaces van a /regalo/<lugar>/ (el nombre, tras la almohadilla, no llega al servidor): una copia de la página
// con otro título y otra descripción al compartir, para que en WhatsApp se vea «Te han regalado una lumbre» con la foto del
// lugar. Al abrirla, la web quita /regalo de la dirección. Sin indexar: los buscadores siguen viendo solo la página normal.
function giftPage(scene) {
  const t = esc('Te han regalado una lumbre' + (scene ? ` · ${scene.name} (${scene.region})` : ''));
  const d = esc('Alguien ha pensado en ti: una lumbre con el sonido de la leña' + (scene ? ' frente a este paisaje' : '') + ', para parar un rato. Ábrela cuando la necesites.');
  return page(scene)
    .replace(/<meta property="og:title" content="[^"]*">/, `<meta property="og:title" content="${t}">`)
    .replace(/<meta property="og:description" content="[^"]*">/, `<meta property="og:description" content="${d}">`)
    .replace('<meta name="viewport"', '<meta name="robots" content="noindex">\n<meta name="viewport"');
}
await mkdir('dist/regalo', { recursive: true });
await writeFile('dist/regalo/index.html', giftPage(null));
for (const s of scenes) {
  await mkdir(`dist/regalo/${s.id}`, { recursive: true });
  await writeFile(`dist/regalo/${s.id}/index.html`, giftPage(s));
}
// Nochevieja: la lumbre arde hasta medianoche y da los cuartos y las doce campanadas con la hora del dispositivo.
await mkdir('dist/nochevieja', { recursive: true });
await writeFile('dist/nochevieja/index.html', page(null, {
  title: 'Nochevieja junto al fuego, con campanadas · Lumbr.es',
  desc: 'Cuenta atrás para Nochevieja junto al fuego: la lumbre se enciende sola, arde hasta medianoche y da las doce campanadas como en la Puerta del Sol. Ponla en la tele y despide el año.',
  path: '/nochevieja/', mode: 'nochevieja', hearth: 'Nochevieja junto al fuego',
  note: 'Cuando queden 12 horas para las campanadas, la lumbre se encenderá sola, arderá hasta medianoche y dará las doce campanadas.',
}));
// Otras lumbres con intención: para dormir, para concentrarse y la noche de San Juan.
const specials = [
  { path: 'dormir', mode: 'dormir', title: 'Chimenea para dormir · Lumbr.es', hearth: 'Una lumbre para dormir',
    desc: 'Una chimenea frente a paisajes de España para quedarte dormido: el fuego, su sonido y la pantalla se van apagando poco a poco.',
    note: 'El fuego, su sonido y la pantalla se van apagando poco a poco.', times: [30, 60, 120], def: 60 },
  { path: 'concentrarte', mode: 'concentrarte', title: 'Chimenea para concentrarte y estudiar · Lumbr.es', hearth: 'Una lumbre para concentrarte',
    desc: 'Sesiones de 25 o 50 minutos con una chimenea y su sonido de fondo, frente a paisajes de España. Al terminar, una campana suave.',
    note: 'Sesiones de 25 o 50 minutos con el fuego de fondo. Al terminar, una campana suave.', times: [25, 50], def: 25 },
  { path: 'san-juan', mode: 'sanjuan', title: 'Noche de San Juan junto al fuego · Lumbr.es', hearth: 'La noche de San Juan',
    desc: 'Una hoguera frente a paisajes de España que arde hasta la medianoche del 23 de junio. A las doce, escribe lo que quieres dejar atrás y quémalo.',
    note: 'Arde hasta medianoche. A las doce, quema lo que quieras dejar atrás.' },
];
for (const sp of specials) {
  await mkdir(`dist/${sp.path}`, { recursive: true });
  await writeFile(`dist/${sp.path}/index.html`, page(null, { ...sp, path: `/${sp.path}/` }));
}
if (hasLegal) {
  const doc = legalTpl;
  const today = new Date().toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' });
  const who = [legal.owner, legal.nif && `NIF ${legal.nif}`, legal.address].filter(Boolean).map(esc).join(', ');
  const mail = `<a href="mailto:${esc(legal.email)}">${esc(legal.email)}</a>`;
  for (const [slug, title] of [['aviso-legal', 'Aviso legal'], ['privacidad', 'Política de privacidad']]) {
    const body = (await readFile(`src/${slug}.html`, 'utf8')).split('{{WHO}}').join(who).split('{{OWNER}}').join(esc(legal.owner)).split('{{MAIL}}').join(mail).split('{{DATE}}').join(today).split('{{UMAMI_NOTE}}').join(umamiId ? ' Para lo mismo se usa también Umami, otro servicio de estadísticas sin cookies.' : '').split('{{FORM_NOTE}}').join(suggestKey ? ' Si propones un lugar con el formulario, el texto que escribas nos llega por correo a través del servicio Web3Forms; no pedimos tu nombre ni tu correo, así que no escribas datos personales en él.' : '');
    await mkdir(`dist/${slug}`, { recursive: true });
    await writeFile(`dist/${slug}/index.html`, doc.split('{{TITLE}}').join(title).split('{{CANONICAL}}').join(esc(`${site}/${slug}/`)).split('{{BODY}}').join(body));
  }
}
// Lista de lugares, ordenada por nombre. Reutiliza la plantilla de las páginas de texto, pero sí se indexa.
{
  const doc = legalTpl.replace('<meta name="robots" content="noindex">\n', '<meta name="description" content="Todos los paisajes de España donde encender una lumbre en Lumbr.es.">\n');
  const items = [...scenes].sort((a, b) => a.name.localeCompare(b.name, 'es')).map((s) => `    <li><a href="/${s.id}/">${esc(s.name)}</a><span>${esc(s.region)}</span></li>`).join('\n');
  const mailLine = propose ? `  <p>Dinos cuál y por qué es especial para ti: <a href="${esc(propose)}">${esc(legal.email)}</a>.</p>\n` : '';
  const form = suggestKey ? `  <form class="suggest" id="suggest" novalidate>
    <label for="sgPlace">¿Qué lugar?</label>
    <input id="sgPlace" name="lugar" type="text" maxlength="80" required placeholder="Un pueblo, una playa, un monte…">
    <label for="sgWhy">¿Por qué es especial para ti? <span>(opcional)</span></label>
    <textarea id="sgWhy" name="motivo" rows="3" maxlength="500"></textarea>
    <input type="checkbox" name="botcheck" tabindex="-1" autocomplete="off" hidden>
    <button class="chip" type="submit">Enviar propuesta</button>
    <p class="suggest-note" id="sgNote" role="status"></p>
  </form>
  <script>
  (function () {
    var f = document.getElementById('suggest'), note = document.getElementById('sgNote'), btn = f.querySelector('button');
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      var place = f.lugar.value.trim(), why = f.motivo.value.trim();
      if (!place) { note.textContent = 'Escribe el lugar que echas de menos.'; f.lugar.focus(); return; }
      if (f.botcheck.checked) return;
      btn.disabled = true; note.textContent = 'Enviando…';
      fetch('https://api.web3forms.com/submit', {
        method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ access_key: ${JSON.stringify(suggestKey)}, subject: 'Lugar propuesto para Lumbr.es: ' + place, from_name: 'Lumbr.es', lugar: place, motivo: why || '(sin motivo)' })
      }).then(function (r) { return r.json().then(function (j) { if (!r.ok || !j.success) throw new Error(); }); })
        .then(function () { f.reset(); note.textContent = 'Recibido. Gracias por proponerlo.'; if (window.lumbreEvent) window.lumbreEvent('Propone un lugar'); })
        .catch(function () { note.textContent = 'No se ha podido enviar. Prueba otra vez en un rato${legal.email ? ` o escríbenos a ${esc(legal.email)}` : ''}.'; })
        .then(function () { btn.disabled = false; });
    });
  })();
  </script>
` : mailLine;
  const others = '  <h2 id="otras">Otras lumbres</h2>\n  <p class="others"><a href="/dormir/">Para dormir</a> · <a href="/concentrarte/">Para concentrarte</a> · <a href="/nochevieja/">Nochevieja</a> · <a href="/san-juan/">San Juan</a> · <a href="/regala/">Para regalar</a></p>\n  <p class="others"><a href="/que-es/">Qué es lumbr.es</a></p>\n';
  const body = `  <p>Elige dónde quieres encender la lumbre.</p>\n  <ul class="places">\n${items}\n  </ul>\n` + others + (form ? `  <h2 id="proponer">¿Echas de menos un lugar?</h2>\n${form}` : '');
  await mkdir('dist/lugares', { recursive: true });
  await writeFile('dist/lugares/index.html', doc.replace('</body>', `${analytics}\n</body>`).split('{{TITLE}}').join('Lugares').split('{{CANONICAL}}').join(esc(`${site}/lugares/`)).split('{{BODY}}').join(body));
}
// Página para preparar un regalo: se indexa y lleva su propia imagen al compartir.
{
  const title = 'Regala una lumbre', desc = 'Regala una lumbre frente a un paisaje de España: elige el lugar, escribe unas palabras y envía el enlace. Un rato de calma para alguien a quien quieres.';
  const img = existsSync('public/og-regala.jpg') ? '/og-regala.jpg' : '/og.jpg';
  const head = `<meta name="description" content="${esc(desc)}">
<meta property="og:title" content="${esc(title)} · Lumbr.es">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:type" content="website">
<meta property="og:url" content="${esc(site)}/regala/">
<meta property="og:image" content="${esc(site + img)}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:site_name" content="Lumbr.es">
<meta property="og:locale" content="es_ES">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:image" content="${esc(site + img)}">
`;
  const doc = legalTpl.replace('<meta name="robots" content="noindex">\n', head).replace('</body>', `${analytics}\n</body>`);
  const body = (await readFile('src/regala.html', 'utf8')).split('{{GIFT_FORM}}').join(giftFormHtml);
  await mkdir('dist/regala', { recursive: true });
  await writeFile('dist/regala/index.html', doc.split('{{TITLE}}').join(title).split('{{CANONICAL}}').join(esc(`${site}/regala/`)).split('{{BODY}}').join(body));
}
// «Qué es lumbr.es»: la explicación y las preguntas frecuentes, en una página aparte para no añadir texto a la portada.
// Se indexa y la leen buscadores y asistentes. El texto está en src/que-es.html.
{
  const desc = `Qué es Lumbr.es: una chimenea virtual gratuita frente a ${scenes.length} paisajes de España, con su sonido y una historia de cada lugar. Para parar un rato, dormir, concentrarte o regalar.`;
  const doc = legalTpl.replace('<meta name="robots" content="noindex">\n', `<meta name="description" content="${esc(desc)}">\n${ldjson(null, 'Qué es lumbr.es', desc, '/que-es/').replace('"@graph":[', `"@graph":[${JSON.stringify(webApp).replace(/</g, '\\u003c')},`)}`).replace('</body>', `${analytics}\n</body>`);
  const yt = youtube ? `  <h2>En YouTube</h2>\n  <p>En el <a href="${esc(youtube)}" rel="noopener">canal de Lumbr.es</a> hay vídeos de una hora con el fuego y el sonido de algunos lugares, y sus historias en vídeos cortos.</p>\n` : '';
  const body = (await readFile('src/que-es.html', 'utf8')).split('{{N}}').join(String(scenes.length)).split('{{YOUTUBE}}').join(yt);
  await mkdir('dist/que-es', { recursive: true });
  await writeFile('dist/que-es/index.html', doc.split('{{TITLE}}').join('Qué es lumbr.es').split('{{CANONICAL}}').join(esc(`${site}/que-es/`)).split('{{BODY}}').join(body));
}
// llms.txt: resumen de la web para asistentes de IA (formato propuesto en llmstxt.org), con un enlace por lugar.
await writeFile('dist/llms.txt', [
  '# Lumbr.es', '',
  `> Chimenea virtual gratuita en español: una lumbre frente a ${scenes.length} paisajes de España, con el sonido de cada lugar, una historia narrada y un temporizador. Sin registro, sin anuncios y sin cookies propias. Funciona en el móvil, el ordenador y la tele.`, '',
  'Sirve para parar un rato, para dormir, para concentrarse con sesiones de 25 o 50 minutos y para regalar una lumbre a alguien con un mensaje. También tiene lumbres especiales para Nochevieja (con las campanadas) y la noche de San Juan.', '',
  '## Páginas', '',
  `- [Portada](${site}/): enciende una lumbre de 10 o 30 minutos frente a un paisaje al azar.`,
  `- [Qué es lumbr.es](${site}/que-es/): explicación y preguntas frecuentes.`,
  `- [Todos los lugares](${site}/lugares/)`,
  `- [Regala una lumbre](${site}/regala/): elige lugar y duración, escribe unas palabras y envía el enlace.`,
  `- [Para dormir](${site}/dormir/)`, `- [Para concentrarte](${site}/concentrarte/)`,
  `- [Nochevieja junto al fuego](${site}/nochevieja/)`, `- [Noche de San Juan](${site}/san-juan/)`, '',
  '## Lugares', '',
  ...[...scenes].sort((a, b) => a.name.localeCompare(b.name, 'es')).map((s) => `- [${s.name} (${s.region})](${site}/${s.id}/)${s.story ? `: historia «${s.story}»` : ''}`),
  ...(youtube ? ['', '## Vídeos', '', `- [Canal de YouTube](${youtube}): vídeos de una hora con el fuego y el sonido de cada lugar, e historias en vídeos cortos.`] : []),
  '',
].join('\n'));
// Las páginas legales llevan noindex: no van en el sitemap (Google lo marca como error).
const urls = ['/', '/regala/', '/nochevieja/', '/dormir/', '/concentrarte/', '/san-juan/', '/lugares/', '/que-es/', ...scenes.map((s) => `/${s.id}/`)].map((u) => `  <url><loc>${site}${u}</loc></url>`).join('\n');
await writeFile('dist/sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`);
await writeFile('dist/robots.txt', `User-agent: *\nAllow: /\nSitemap: ${site}/sitemap.xml\n`);
console.log(`dist/ listo: ${scenes.length} paisajes.`);
