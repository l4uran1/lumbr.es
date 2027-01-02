// Prueba de humo de la web antes de subirla (npm test): construye dist/, la sirve en local y la recorre con Chrome sin
// ventana. Comprueba que cada página carga sin errores de JavaScript ni archivos que falten, que la lumbre se enciende con
// su reloj y su barra, que el regalo se abre con su nombre y su duración, y que Nochevieja y San Juan siguen su guion
// (en modo ensayo, que adelanta la medianoche a unos segundos). Tarda alrededor de un minuto.
//
//   npm test                 todo
//   npm test -- --rapido     sin el recorrido de los 29 lugares ni las campanadas
//
// Si falla algo, termina con código 1 y dice qué, y en qué página.
import { abrirChrome, ROOT } from './grabar-comun.mjs';
import { mkdtempSync, readFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const RAPIDO = process.argv.includes('--rapido');
const work = mkdtempSync(join(tmpdir(), 'lumbres-prueba-'));
const scenes = JSON.parse(readFileSync(join(ROOT, 'scenes.json'), 'utf8'));
const fallos = [], avisos = [];
let pagina = '', errores = [];
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const mal = (msg) => { fallos.push(`${pagina}: ${msg}`); console.log(`  ✗ ${msg}`); };
const bien = (msg) => console.log(`  ✓ ${msg}`);
const comprueba = (ok, msg) => (ok ? bien(msg) : mal(msg));

const { c, port, stop } = await abrirChrome({ width: 1280, height: 800, work, build: true, log: (...a) => errores.push(a.join(' ')) });
const base = `http://127.0.0.1:${port}`;
const limpiar = () => { try { stop(); } catch (e) {} try { rmSync(work, { recursive: true, force: true, maxRetries: 5 }); } catch (e) {} };

// Errores de la consola y archivos propios que no llegan (las APIs dependen de servicios de fuera: solo avisan).
await c.send('Network.enable');
c.on('Runtime.consoleAPICalled', (e) => { if (e.type === 'error') errores.push('consola: ' + e.args.map((a) => a.value ?? a.description).join(' ')); });
const reqs = new Map();
c.on('Network.requestWillBeSent', (e) => reqs.set(e.requestId, e.request.url));
c.on('Network.responseReceived', (e) => {
  const u = e.response.url; if (!u.startsWith(base) || u.includes('/_vercel/') || e.response.status < 400) return; // /_vercel/: solo existe en Vercel
  (u.includes('/api/') ? avisos : errores).push(`${e.response.status} ${u.slice(base.length)}`);
});
c.on('Network.loadingFailed', (e) => {
  const u = reqs.get(e.requestId) || ''; if (!u.startsWith(base) || u.includes('/_vercel/') || e.canceled || /ERR_ABORTED/.test(e.errorText)) return;
  (u.includes('/api/') ? avisos : errores).push(`${e.errorText} ${u.slice(base.length)}`);
});

const ev = (expr) => c.evaluate(expr);
// Lo que se ve de la página, en un objeto: clases del body, textos y qué controles están a la vista.
const estado = () => ev(`(() => {
  const v = (s) => { const e = document.querySelector(s); if (!e || e.hidden) return false; const cs = getComputedStyle(e);
    return cs.display !== 'none' && cs.visibility !== 'hidden' && e.getClientRects().length > 0; };
  const t = (id) => (document.getElementById(id) || {}).textContent || '';
  return { body: document.body.className, titulo: t('hearthTitle'),     reloj: t('clock'), luz: v('#light'), barra: v('.bar'), relojVisto: v('.bar .timer'), leno: v('#log'), otro: v('#nextScene'),
    ajustes: v('#settings'), completa: v('#full'), inicio: getComputedStyle(document.getElementById('hearth')).visibility !== 'hidden',
    cuenta: v('#nyeCount'), grande: v('#nye') ? (t('nyeLabel') + ' ' + t('nyeBig')).trim() : '',
    ancho: document.documentElement.scrollWidth <= innerWidth + 1 };
})()`);
async function abre(ruta, ms = 2500) {
  pagina = ruta; errores = [];
  console.log(`\n${ruta}`);
  await c.send('Page.navigate', { url: base + ruta });
  await espera(ms);
}
function sinErrores() {
  if (errores.length) mal('errores: ' + [...new Set(errores)].join(' | '));
  else bien('sin errores de JavaScript ni archivos que falten');
}
// Una lumbre normal: pantalla de inicio con botón, y al encender, reloj en marcha y la barra completa.
async function lumbre(ruta, { minutos, fijo = false } = {}) {
  await abre(ruta);
  let s = await estado();
  comprueba(s.luz && s.inicio, 'pantalla de inicio con «Enciende la lumbre»');
  await ev(`document.getElementById('light').click()`);
  await espera(2200);
  s = await estado();
  comprueba(/\blit\b/.test(s.body) && !s.inicio, 'se enciende');
  comprueba(s.barra && s.relojVisto && s.leno && s.otro && s.ajustes && s.completa, 'barra con reloj, +5 min, otro paisaje, ajustes y pantalla completa');
  const m = /^(\d+):(\d\d)$/.exec(s.reloj);
  comprueba(m && (!minutos || +m[1] === minutos - 1), `el reloj corre (${s.reloj})`);
  const lugar = () => ev(`document.getElementById('placeName').textContent.trim()`);
  const antes = await lugar();
  await ev(`document.getElementById('nextScene').click()`);
  await espera(1500);
  const despues = await lugar();
  comprueba(antes && antes !== despues, `«Otro paisaje» cambia el lugar (${antes} → ${despues})`);
  if (fijo) bien('modo con paisaje fijo');
  sinErrores();
}

try {
  // Archivos que tienen que salir del build.
  pagina = 'dist'; console.log('\ndist/');
  for (const f of ['index.html', 'sitemap.xml', 'robots.txt', 'llms.txt', 'site.webmanifest', 'app.js', 'styles.css', 'og.jpg'])
    comprueba(existsSync(join(ROOT, 'dist', f)), f);

  await lumbre('/', { minutos: 10 });
  await lumbre('/zumaia/', { minutos: 10 });
  await lumbre('/dormir/', { fijo: true });
  await lumbre('/concentrarte/', { fijo: true });

  // Regalo: el nombre en el titular, la dedicatoria y la duración elegida.
  await abre('/teide/#Ana:Para_ti:30');
  let s = await estado();
  comprueba(s.titulo === 'Ana te regala una lumbre', `titular del regalo («${s.titulo}»)`);
  comprueba(await ev(`(document.getElementById('hearthNote').textContent || '').includes('Para ti')`), 'dedicatoria');
  comprueba(await ev(`(document.querySelector('#times [aria-pressed="true"]') || {}).dataset?.min === '30'`), '30 min elegidos');
  comprueba(s.reloj === '30:00', `reloj a 30:00 (${s.reloj})`);
  comprueba(await ev(`document.querySelector('#done p').textContent.includes('Te la regaló Ana')`), 'al consumirse, propone devolver el regalo');
  sinErrores();

  // Un regalo por /regalo/<lugar>/: el mismo regalo, y la dirección se queda en /<lugar>/.
  await abre('/regalo/zumaia/#Ana:Para_ti:10');
  s = await estado();
  comprueba(s.titulo === 'Ana te regala una lumbre' && await ev(`location.pathname`) === '/zumaia/', `por /regalo/zumaia/: regalo abierto y dirección /zumaia/ («${s.titulo}»)`);
  comprueba(s.reloj === '10:00', `reloj a 10:00 (${s.reloj})`);
  sinErrores();

  // Preparar un regalo: el enlace va a /regalo/ (para el título al compartir), con el nombre tras la almohadilla.
  await abre('/regala/', 1500);
  const enlace = await ev(`(() => { document.getElementById('gmName').value = 'Ana'; document.getElementById('maker').requestSubmit(); return document.getElementById('gmLink').value; })()`);
  comprueba(/\/regalo\/#Ana::10$/.test(enlace), `enlace de regalo, 10 min por defecto (${enlace.replace(base, '')})`);
  comprueba(/Te han regalado una lumbre · Teide/.test(readFileSync(join(ROOT, 'dist/regalo/teide/index.html'), 'utf8')), 'página de regalo con su título al compartir (dist/regalo/teide/)');
  comprueba(await ev(`fetch('/').then((r) => r.text()).then((h) => /Regala una lumbre/.test(h))`), 'botón «Regala una lumbre» en la portada');
  sinErrores();

  // Nochevieja, a 5 min y 8 s de la medianoche: encendida sola, cuenta atrás grande en el centro y barra sin reloj ni +5 min;
  // a los 5 minutos, «Prepara las uvas».
  await abre('/nochevieja/?ensayo=308', 3000);
  s = await estado();
  comprueba(/\blit\b/.test(s.body), 'se enciende sola');
  comprueba(s.cuenta && s.inicio, 'cuenta atrás grande en el centro');
  comprueba(s.barra && s.otro && s.completa && !s.leno && !s.relojVisto, 'barra sin +5 min ni reloj');
  await espera(9000);
  s = await estado();
  comprueba(/Prepara las uvas/.test(s.grande) && !s.cuenta, `a las 23:55, «Prepara las uvas» (${s.grande || 'nada'})`);
  sinErrores();
  if (!RAPIDO) {
    await abre('/nochevieja/?ensayo=20&fin=100', 4000);
    s = await estado();
    comprueba(/Cuartos|bola/i.test(s.grande), `baja la bola y suenan los cuartos (${s.grande || 'nada'})`);
    await espera(23000);
    s = await estado();
    comprueba(/Campanada|Última/.test(s.grande), `campanadas (${s.grande || 'nada'})`);
    comprueba(s.relojVisto, 'pasada la medianoche, vuelve el reloj de la barra');
    sinErrores();
  }

  // San Juan: lumbre normal que se enciende a mano; a un minuto de la medianoche, «Prepara lo que quieres quemar».
  await lumbre('/san-juan/');
  await abre('/san-juan/?ensayo=63', 2000);
  await ev(`document.getElementById('light') && !document.getElementById('light').hidden && document.getElementById('light').click()`);
  await espera(5000);
  s = await estado();
  comprueba(/Prepara lo que quieres quemar/.test(s.grande), `a un minuto, «Prepara lo que quieres quemar» (${s.grande || 'nada'})`);
  sinErrores();

  // Páginas de texto.
  for (const r of ['/lugares/', '/que-es/', '/regala/', '/aviso-legal/', '/privacidad/']) {
    await abre(r, 1500);
    comprueba(await ev(`document.querySelector('h1') !== null`), 'tiene titular');
    sinErrores();
  }

  // En el móvil, la lumbre encendida sin desbordar el ancho.
  await c.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await lumbre('/', { minutos: 10 });
  s = await estado();
  comprueba(s.ancho, 'en el móvil, nada se sale por los lados');
  await c.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });

  // Cada lugar: la página carga con su nombre y su foto, sin errores.
  if (!RAPIDO) {
    pagina = 'lugares'; console.log(`\nLos ${scenes.length} lugares`);
    const malos = [];
    for (const sc of scenes) {
      pagina = `/${sc.id}/`; errores = [];
      await c.send('Page.navigate', { url: `${base}/${sc.id}/` });
      await espera(900);
      const r = await ev(`(() => { const im = [...document.querySelectorAll('.stage img')].find((i) => i.currentSrc);
        return { nombre: document.title.includes(${JSON.stringify(sc.name)}), foto: !!im && im.complete && im.naturalWidth > 0 } })()`);
      if (!r.nombre || !r.foto || errores.length) malos.push(`${sc.id}${!r.nombre ? ' (sin nombre)' : ''}${!r.foto ? ' (sin foto)' : ''}${errores.length ? ' (' + errores.join(' | ') + ')' : ''}`);
    }
    pagina = 'lugares';
    comprueba(!malos.length, malos.length ? 'fallan: ' + malos.join(', ') : `los ${scenes.length} cargan con nombre y foto`);
  }
} catch (e) {
  mal('la prueba se ha interrumpido: ' + (e.stack || e.message));
} finally {
  limpiar();
}

if (avisos.length) console.log(`\nAvisos (APIs que en local dependen de servicios de fuera): ${[...new Set(avisos)].join(', ')}`);
console.log(fallos.length ? `\n✗ ${fallos.length} fallo(s):\n  ${fallos.join('\n  ')}` : '\n✓ Todo bien.');
process.exit(fallos.length ? 1 : 0);
