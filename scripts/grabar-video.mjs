// Genera un vídeo largo de un lugar para YouTube: la web en modo grabación (?grabar), fotograma a fotograma, y el sonido
// mezclado aparte con ffmpeg a partir de los mismos archivos que usa la web (fuego, sonido del lugar y, si se pide, música).
//
//   node scripts/grabar-video.mjs valle-de-aran --tiempo nieve --horas 1
//
// Opciones: --horas 1 (duración final) · --bucle 168 (segundos de imagen distinta; se repite con un fundido que no se nota)
// · --tiempo nieve|lluvia|niebla · --hora noche|tarde|dia|manana · --musica (añade la música de la web, en orden aleatorio)
// · --velocidad 0|1|2 (todo el vídeo a una velocidad: rápida, intermedia o baja; sin ella, el fuego empieza lento y va
//   cambiando, con el sonido a la par) · --reusar (usa los bucles ya grabados en videos/: otra duración o mezcla en minutos)
// · --fps 30 · --salida archivo.mp4
//
// Al final, el sonido se apaga poco a poco durante 20 s, la imagen funde a negro y aparece «lumbr.es» unos segundos.
//
// Necesita ffmpeg y un Chrome: el de Playwright (npx playwright install chromium), Google Chrome o la ruta en CHROME.
// El reloj de la página es virtual: cada fotograma avanza exactamente 1/fps s aunque la captura tarde más, así que el
// resultado es fluido sea cual sea la velocidad del ordenador.
import { spawn, spawnSync, execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir, homedir } from 'node:os';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2), opt = { horas: 1, bucle: 168, hora: 'noche', fps: 30, cruce: 3 };
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (!a.startsWith('--')) { opt.lugar = a; continue; }
  const k = a.slice(2), v = argv[i + 1];
  if (k === 'musica' || k === 'reusar') opt[k] = true;
  else { opt[k] = isNaN(+v) ? v : +v; i++; }
}
const scenes = JSON.parse(readFileSync(join(ROOT, 'scenes.json'), 'utf8'));
const cfg = JSON.parse(readFileSync(join(ROOT, 'site.config.json'), 'utf8'));
const sounds = JSON.parse(readFileSync(join(ROOT, 'sounds.json'), 'utf8'));
const scene = scenes.find((s) => s.id === opt.lugar);
if (!scene) { console.error('Uso: node scripts/grabar-video.mjs <lugar> [opciones]. Lugares: ' + scenes.map((s) => s.id).join(', ')); process.exit(1); }

// El vídeo del fuego dura 7 s y el paisaje se desplaza despacio (ida y vuelta): para que el bucle cierre, el desplazamiento
// dura medio bucle y el bucle es múltiplo de la duración del fuego a la velocidad elegida.
// Velocidades de la web (SPEEDS en app.js): el vídeo del fuego va más despacio y el sonido más bajo y más apagado (sin agudos).
const VEL = [{ nombre: 'rápida', rate: 1, cut: 18000, vol: 1 }, { nombre: 'intermedia', rate: .75, cut: 3200, vol: .85 }, { nombre: 'baja', rate: .55, cut: 1500, vol: .7 }];
const W = 1280, H = 720, SCALE = 1.5; // 1920 × 1080; el fuego queda casi a su tamaño original (800 px)
const L = opt.bucle, X = opt.cruce, FPS = opt.fps, TOTAL = Math.round(opt.horas * 3600);
// Final: los últimos segundos del fuego funden a negro (con la música apagándose poco a poco) y aparece «lumbr.es».
// El vídeo dura un número entero de bucles más ese cierre, así que puede pasarse un par de minutos de lo pedido.
const COLA = 12, NEGRO = 8, TARJETA = 10, APAGADO = 20;
const N = Math.max(1, Math.ceil((TOTAL - COLA - TARJETA) / L)), DUR = N * L + COLA + TARJETA, FIN_IMAGEN = N * L + COLA;
// Plan de velocidades, un valor por bucle: empieza lenta, se aviva, se calma y vuelve a arder, y acaba lenta antes del final.
// Con --velocidad, todo el vídeo a esa velocidad.
const TRANS = Math.min(30, L / 2); // segundos que dura el paso de una velocidad a otra (los dos bucles se funden; el sonido cambia a la vez)
const PLAN = (() => {
  if (opt.velocidad !== undefined) return Array(N).fill(opt.velocidad);
  const bloques = [[2, 3], [1, 3], [0, 4], [1, 2], [2, 2], [1, 2], [0, 3], [1, 2]], plan = [];
  for (let i = 0; plan.length < N - 1; i = (i + 1) % bloques.length) for (let j = 0; j < bloques[i][1] && plan.length < N - 1; j++) plan.push(bloques[i][0]);
  plan.push(2);
  return plan.slice(0, N);
})();
const USADAS = [...new Set(PLAN)];
const crudoDe = (v) => join(ROOT, 'videos', `${scene.id}.bucle-crudo-v${v}.mp4`);
const salida = resolve(opt.salida || join(ROOT, 'videos', `${scene.id}-${opt.horas}h${opt.musica ? '-musica' : ''}.mp4`));
const work = mkdtempSync(join(tmpdir(), 'lumbre-video-'));
process.on('exit', () => rmSync(work, { recursive: true, force: true }));
const log = (...a) => console.log(new Date().toLocaleTimeString('es-ES'), ...a);
const ff = (args) => execFileSync('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', ...args], { stdio: 'inherit' });

function findChrome() {
  if (process.env.CHROME) return process.env.CHROME;
  const pw = join(homedir(), 'Library/Caches/ms-playwright');
  if (existsSync(pw)) for (const d of readdirSync(pw).filter((d) => /^chromium-\d+$/.test(d)).sort().reverse()) {
    for (const p of ['chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing',
      'chrome-mac/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing', 'chrome-linux64/chrome', 'chrome-linux/chrome']) {
      if (existsSync(join(pw, d, p))) return join(pw, d, p);
    }
  }
  for (const p of ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium']) if (existsSync(p)) return p;
  throw new Error('No encuentro Chrome: instala el de Playwright (npx playwright install chromium) o pon su ruta en CHROME.');
}

// Reloj virtual, inyectado antes que cualquier script de la página: Date.now, performance.now, requestAnimationFrame y los
// temporizadores solo avanzan con __rec.step(dt). Las animaciones CSS se pausan y se colocan a mano, y el vídeo del fuego
// se busca en su fotograma exacto.
const CLOCK = `(() => {
  const realNow = Date.now.bind(Date), t0 = realNow(), realST = setTimeout.bind(window);
  let vt = 0, raf = [], timers = new Map(), tid = 1, fireT0 = null;
  Date.now = () => t0 + vt;
  performance.now = () => vt;
  window.requestAnimationFrame = (cb) => { raf.push(cb); return raf.length; };
  window.cancelAnimationFrame = () => {};
  window.setTimeout = (fn, ms, ...a) => { const id = tid++; timers.set(id, { at: vt + (+ms || 0), fn, a }); return id; };
  window.setInterval = (fn, ms, ...a) => { const id = tid++; timers.set(id, { at: vt + Math.max(1, +ms || 0), fn, a, every: Math.max(1, +ms || 0) }); return id; };
  window.clearTimeout = window.clearInterval = (id) => timers.delete(id);
  HTMLMediaElement.prototype.play = function () { return Promise.resolve(); };
  const born = new WeakMap();
  window.__rec = {
    get t() { return vt; },
    ready() {
      const v = document.getElementById('fireVideo'), p = document.getElementById('photo');
      return Boolean(document.body.classList.contains('lit') && v && v.readyState >= 2 && p && p.complete && p.naturalWidth);
    },
    // Al empezar a capturar, las animaciones (el paisaje que se desplaza, la bruma) vuelven a su principio: así todas las
    // grabaciones de un lugar empiezan con el paisaje en el mismo sitio y se pueden fundir entre sí sin que se vea doble.
    zero() { for (const a of document.getAnimations()) born.set(a, vt); },
    async step(dt) {
      vt += dt * 1000;
      for (const [id, t] of [...timers].sort((a, b) => a[1].at - b[1].at)) {
        if (t.at > vt || !timers.has(id)) continue;
        if (t.every) t.at += t.every; else timers.delete(id);
        try { typeof t.fn === 'function' ? t.fn(...t.a) : 0; } catch (e) {}
      }
      const cbs = raf; raf = [];
      for (const cb of cbs) try { cb(vt); } catch (e) { console.error(e); }
      for (const a of document.getAnimations()) {
        if (!born.has(a)) born.set(a, vt - (a.currentTime || 0));
        a.pause(); a.currentTime = vt - born.get(a);
      }
      const v = document.getElementById('fireVideo');
      if (v && v.readyState >= 1 && v.duration) {
        if (!v.paused) v.pause();
        if (fireT0 === null && document.body.classList.contains('lit')) fireT0 = vt;
        const want = fireT0 === null ? 0 : (((vt - fireT0) / 1000) * (window.__rate || 1)) % v.duration;
        if (Math.abs(v.currentTime - want) > 1e-3) {
          await new Promise((ok) => { v.addEventListener('seeked', ok, { once: true }); v.currentTime = want; realST(ok, 500); });
        }
      }
      await new Promise((ok) => realST(ok, 0));
    }
  };
})();`;

async function cdp(wsUrl) {
  const ws = new WebSocket(wsUrl); let id = 0; const wait = new Map(), on = new Map();
  await new Promise((ok, ko) => { ws.onopen = ok; ws.onerror = ko; });
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data);
    if (d.id && wait.has(d.id)) { const [ok, ko] = wait.get(d.id); wait.delete(d.id); d.error ? ko(new Error(d.error.message)) : ok(d.result); }
    else if (d.method && on.has(d.method)) on.get(d.method)(d.params);
  };
  const send = (method, params = {}) => new Promise((ok, ko) => { const i = ++id; wait.set(i, [ok, ko]); ws.send(JSON.stringify({ id: i, method, params })); });
  const evaluate = async (expr) => {
    const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };
  return { send, evaluate, on: (m, f) => on.set(m, f), close: () => ws.close() };
}

// Construye la web, la sirve en local y abre Chrome sin ventana, con la página lista para recibir órdenes.
async function abrirChrome(build = true, n = 0) {
  if (build || !existsSync(join(ROOT, 'dist', 'index.html'))) execFileSync('node', ['build.mjs'], { cwd: ROOT, stdio: 'ignore' });
  const port = 4400 + Math.floor(Math.random() * 100) * 4 + n, dbg = port + 1000;
  const server = spawn('node', ['serve.mjs'], { cwd: ROOT, env: { ...process.env, PORT: port }, stdio: 'ignore' });
  const chrome = spawn(findChrome(), ['--headless=new', `--remote-debugging-port=${dbg}`, `--user-data-dir=${join(work, 'perfil-' + port)}`,
    '--hide-scrollbars', '--mute-audio', '--autoplay-policy=no-user-gesture-required', '--force-color-profile=srgb',
    '--no-first-run', '--no-default-browser-check', `--window-size=${W},${H}`, 'about:blank'], { stdio: 'ignore' });
  const stop = () => { try { chrome.kill(); } catch (e) {} try { server.kill(); } catch (e) {} };
  process.on('exit', stop);
  try {
    let page;
    for (let i = 0; i < 100 && !page; i++) {
      try { page = (await (await fetch(`http://127.0.0.1:${dbg}/json/list`)).json()).find((t) => t.type === 'page'); } catch (e) {}
      if (!page) await new Promise((r) => setTimeout(r, 150));
    }
    if (!page) throw new Error('Chrome no ha arrancado.');
    for (let i = 0; i < 50; i++) { try { await fetch(`http://127.0.0.1:${port}/`); break; } catch (e) { await new Promise((r) => setTimeout(r, 100)); } }
    const c = await cdp(page.webSocketDebuggerUrl);
    c.on('Runtime.exceptionThrown', (e) => log('Error en la página:', e.exceptionDetails.exception?.description || e.exceptionDetails.text));
    await c.send('Page.enable'); await c.send('Runtime.enable');
    await c.send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: SCALE, mobile: false });
    return { c, port, stop: () => { c.close(); stop(); } };
  } catch (e) { stop(); throw e; }
}

async function grabarBucle(v) {
  const { c, port, stop } = await abrirChrome(false, v);
  try {
    await c.send('Page.addScriptToEvaluateOnNewDocument', { source: CLOCK + `window.__rate = ${VEL[v].rate};` });
    const q = new URLSearchParams({ hora: opt.hora, velocidad: v }); if (opt.tiempo) q.set('tiempo', opt.tiempo);
    const url = `http://127.0.0.1:${port}/${scene.id}/?grabar&${q}`;
    const loaded = new Promise((ok) => c.on('Page.loadEventFired', ok));
    await c.send('Page.navigate', { url }); await loaded;
    // El desplazamiento del paisaje dura medio bucle (va y vuelve), para que cierre con él.
    await c.evaluate(`(() => { const s = document.createElement('style'); s.textContent = '.backdrop, .mist { animation-duration: ${L / 2}s !important; }'; document.head.appendChild(s); })()`);
    // Calentamiento: hasta que el fuego, la foto y la luz estén a pleno (la llama tarda unos segundos en subir).
    let warm = 0;
    while (warm < 12 * FPS || !(await c.evaluate('__rec.ready()'))) {
      await c.evaluate(`__rec.step(${1 / FPS})`); warm++;
      if (warm > 120 * FPS) {
        const why = await c.evaluate(`(() => { const v = document.getElementById('fireVideo'), p = document.getElementById('photo');
          return JSON.stringify({ lit: document.body.className, video: v && [v.hidden, v.readyState, v.networkState, v.error && v.error.code, v.currentSrc, v.canPlayType('video/mp4; codecs="avc1.42E01E"')], foto: p && [p.hidden, p.complete, p.naturalWidth, p.currentSrc] }); })()`);
        throw new Error('La página no termina de cargar (¿falta la foto o el vídeo del fuego?): ' + why);
      }
    }
    await c.evaluate('__rec.zero()');
    const frames = (L + X) * FPS, crudo = join(work, `crudo-v${v}.mp4`);
    const enc = spawn('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-i', '-',
      '-c:v', 'libx264', '-preset', 'medium', '-crf', '12', '-pix_fmt', 'yuv420p', crudo], { stdio: ['pipe', 'inherit', 'inherit'] });
    const t0 = Date.now();
    for (let f = 0; f < frames; f++) {
      await c.evaluate(`__rec.step(${1 / FPS})`);
      const { data } = await c.send('Page.captureScreenshot', { format: 'png', optimizeForSpeed: true });
      if (!enc.stdin.write(Buffer.from(data, 'base64'))) await new Promise((r) => enc.stdin.once('drain', r));
      if (f % (FPS * 10) === 0 && f) {
        const per = (Date.now() - t0) / f; log(`${VEL[v].nombre}: fotograma ${f}/${frames} · quedan ${Math.round((frames - f) * per / 60000)} min`);
      }
    }
    enc.stdin.end(); await new Promise((r) => enc.on('close', r));
    return crudo;
  } finally { stop(); }
}

// Bucle sin costura: los X primeros segundos son un fundido entre el final de la grabación (L…L+X) y su principio (0…X).
// El fuego y el desplazamiento son idénticos en ambos tramos; solo cambian las chispas, la nieve y el parpadeo de la luz.
// Todo se codifica con los mismos ajustes (X264) para poder pegar las piezas sin volver a codificar.
const X264 = ['-c:v', 'libx264', '-preset', 'slow', '-crf', '19', '-tune', 'film', '-g', String(FPS * 2), '-r', String(FPS), '-pix_fmt', 'yuv420p'];
function cerrarBucle(crudo, v) {
  const bucle = join(work, `bucle-v${v}.mp4`);
  // Cada tramo se lee como una entrada aparte: con un solo «split» ffmpeg guardaría en memoria todo el bucle.
  ff(['-t', String(X), '-i', crudo, '-ss', String(L), '-t', String(X), '-i', crudo, '-ss', String(X), '-t', String(L - X), '-i', crudo,
    '-filter_complex',
    `[0:v]setpts=PTS-STARTPTS[ini];[1:v]setpts=PTS-STARTPTS[fin];[2:v]setpts=PTS-STARTPTS[medio];` +
    `[fin][ini]blend=all_expr='A*(1-T/${X})+B*(T/${X})'[cruce];[cruce][medio]concat=n=2:v=1:a=0,format=yuv420p[v]`,
    '-map', '[v]', ...X264, bucle]);
  return bucle;
}

// Tarjeta final: «lumbr.es» como en la cabecera de la web (Instrument Serif, el punto en color brasa) sobre negro.
async function tarjeta() {
  const png = join(work, 'tarjeta.png');
  const html = `<!DOCTYPE html><meta charset="utf-8"><style>
    @font-face { font-family: "Instrument Serif"; src: url("/fonts/instrument-serif-400.woff2") format("woff2"); }
    @font-face { font-family: "Figtree"; src: url("/fonts/figtree-400.woff2") format("woff2"); }
    html, body { margin: 0; height: 100%; background: #000; }
    body { display: grid; place-content: center; text-align: center; color: #f3ece2;
      background: radial-gradient(ellipse 38% 34% at 50% 54%, rgba(255, 138, 61, .1), transparent 70%), #000; }
    .marca { font: 400 132px/1 "Instrument Serif", serif; letter-spacing: .01em; }
    .marca span { color: #ff8a3d; }
    .lema { margin-top: 22px; font: 400 21px/1.4 "Figtree", sans-serif; color: #b9b0a4; letter-spacing: .04em; }
  </style><div class="marca">lumbr<span>.</span>es</div><div class="lema">Una pausa junto al fuego</div>`;
  const { c, port, stop } = await abrirChrome(false, 3); // dist/ ya está: no se reconstruye (otra grabación podría estar usándolo)
  writeFileSync(join(ROOT, 'dist', '_tarjeta-video.html'), html);
  try {
    const loaded = new Promise((ok) => c.on('Page.loadEventFired', ok));
    await c.send('Page.navigate', { url: `http://127.0.0.1:${port}/_tarjeta-video.html` }); await loaded;
    await c.evaluate('document.fonts.ready.then(() => true)');
    const { data } = await c.send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(png, Buffer.from(data, 'base64'));
    return png;
  } finally { stop(); rmSync(join(ROOT, 'dist', '_tarjeta-video.html'), { force: true }); }
}

// Cierre: los primeros segundos del bucle (siguen sin corte al último) fundiendo a negro, y la tarjeta, que aparece y se va.
function cola(bucle, png) {
  const out = join(work, 'cola.mp4');
  ff(['-t', String(COLA), '-i', bucle, '-loop', '1', '-framerate', String(FPS), '-t', String(TARJETA), '-i', png, '-filter_complex',
    `[0:v]fade=t=out:st=${COLA - NEGRO}:d=${NEGRO},setpts=PTS-STARTPTS[a];` +
    `[1:v]scale=1920:1080,format=yuv420p,fade=t=in:st=1:d=1.5,fade=t=out:st=${TARJETA - 2.5}:d=1.5[b];[a][b]concat=n=2:v=1:a=0,format=yuv420p[v]`,
    '-map', '[v]', ...X264, out]);
  return out;
}

// Paso de una velocidad a otra: un bucle cuyos primeros TRANS segundos funden el bucle de la velocidad anterior con el de la
// nueva. Los dos empiezan con el paisaje en el mismo sitio, así que solo cambia el fuego (y las chispas, la nieve o la lluvia).
function transicion(bucles, a, b) {
  const out = join(work, `paso-${a}-${b}.mp4`);
  if (existsSync(out)) return out;
  ff(['-t', String(TRANS), '-i', bucles[a], '-t', String(TRANS), '-i', bucles[b], '-ss', String(TRANS), '-i', bucles[b], '-filter_complex',
    `[0:v]setpts=PTS-STARTPTS[x];[1:v]setpts=PTS-STARTPTS[y];[2:v]setpts=PTS-STARTPTS[z];` +
    `[x][y]blend=all_expr='A*(1-T/${TRANS})+B*(T/${TRANS})'[c];[c][z]concat=n=2:v=1:a=0,format=yuv420p[v]`,
    '-map', '[v]', ...X264, out]);
  return out;
}

// Cuánto suena el fuego de cada velocidad en el segundo t (de 0 a 1): sigue el plan y, en cada cambio, pasa de una a otra
// durante los mismos TRANS segundos que la imagen.
function peso(v, t) {
  const i = Math.min(N - 1, Math.floor(t / L)), local = t - i * L, s = PLAN[i], p = i > 0 ? PLAN[i - 1] : s;
  if (p !== s && local < TRANS) { const f = local / TRANS; return v === s ? f : v === p ? 1 - f : 0; }
  return v === s ? 1 : 0;
}
// El mismo peso como expresión de ffmpeg: tramos rectos entre los inicios de bucle y los finales de cada cambio.
function pesoExpr(v) {
  const b = [...new Set([0, ...PLAN.flatMap((_, i) => [i * L, i * L + TRANS]), DUR])].filter((t) => t <= DUR).sort((x, y) => x - y);
  let e = String(peso(v, DUR));
  for (let k = b.length - 2; k >= 0; k--) {
    const w0 = peso(v, b[k]), w1 = peso(v, b[k + 1] - 1e-6);
    const tramo = Math.abs(w0 - w1) < 1e-4 ? String(w0) : `${w0}+${(w1 - w0).toFixed(6)}*(t-${b[k]})/${b[k + 1] - b[k]}`;
    e = `if(lt(t,${b[k + 1]}),${tramo},${e})`;
  }
  return e;
}

// Sonido: los mismos archivos y proporciones que la web. Cada capa se deja como WAV de duración exacta para que el bucle no
// tenga corte, y se repite hasta la duración final. Al final se nivela a -22 LUFS, lo normal en vídeos de ambiente.
function sonido() {
  const wav = (name) => join(work, name + '.wav'), lp = cfg.fireAudioLoop || null;
  ff(['-i', join(ROOT, 'public/audio', cfg.fireAudio), ...(lp ? ['-ss', String(lp[0]), '-t', String(lp[1] - lp[0])] : []), '-ar', '48000', '-ac', '2', wav('fuego')]);
  const loop = (n) => ['-stream_loop', '-1', '-i', wav(n)];
  // Fuego: una capa por velocidad del plan, con su volumen y su filtro; el plan decide cuál suena en cada momento.
  // Para medir el nivel se usa la intermedia (o la única), para que el volumen general no dependa de cómo empiece el vídeo.
  const ref = USADAS.includes(1) ? 1 : USADAS[0];
  const capas = USADAS.map((v) => [loop('fuego'), `volume=${(VEL[v].vol * .95).toFixed(3)}${VEL[v].cut < 18000 ? `,lowpass=f=${VEL[v].cut}` : ''}`,
    1, USADAS.length > 1 ? (medir) => (medir ? (v === ref ? '' : ',volume=0') : `,volume='${pesoExpr(v)}':eval=frame`) : null]);
  const snd = sounds[scene.id];
  if (snd) {
    ff(['-i', join(ROOT, 'public/audio/lugares', snd.file), '-af', `silenceremove=start_periods=1:start_threshold=-90dB,atrim=0:${snd.len}`, '-ar', '48000', '-ac', '2', wav('lugar')]);
    capas.push([loop('lugar'), `volume=${(.9 * (snd.vol || 1)).toFixed(3)}`]);
  }
  // Música: la de la web, menos las pistas marcadas con "youtube": false en site.config.json (Content ID las reclama en
  // YouTube porque alguien las usó dentro de una canción registrada, aunque su licencia permita usarlas).
  const pistas = (cfg.music || []).filter((m) => m.youtube !== false);
  if (opt.musica && pistas.length) {
    const orden = pistas.map((m) => m.file).sort(() => Math.random() - .5);
    log('Música, en este orden: ' + orden.map((f) => f.replace(/\.m4a$/, '')).join(', '));
    writeFileSync(join(work, 'musica.txt'), orden.map((f) => `file '${join(ROOT, 'public/audio/musica', f).replace(/'/g, "'\\''")}'`).join('\n'));
    ff(['-f', 'concat', '-safe', '0', '-i', join(work, 'musica.txt'), '-ar', '48000', '-ac', '2', wav('musica')]);
    capas.push([loop('musica'), 'volume=0.4']);
  }
  // Lluvia: como en la web, ruido filtrado, pero rosa y en estéreo (dos ruidos distintos). Suave y sin agudos, de fondo:
  // más alta o más brillante tapa el fuego y suena a ruido.
  if (opt.tiempo === 'lluvia') {
    capas.push([['-f', 'lavfi', '-i', 'anoisesrc=color=pink:amplitude=1:sample_rate=48000:seed=7', '-f', 'lavfi', '-i', 'anoisesrc=color=pink:amplitude=1:sample_rate=48000:seed=11'],
      'highpass=f=400,lowpass=f=2200,volume=0.1', 2]);
  }
  const ins = capas.flatMap(([a]) => a);
  const mezcla = (medir) => {
    let k = 0;
    return capas.map(([, af, n = 1, extra], i) => {
      const src = n === 2 ? `[${k}:a][${k + 1}:a]amerge=inputs=2,` : `[${k}:a]`; k += n;
      return `${src}${af}${extra ? extra(medir) : ''}[a${i}]`;
    }).join(';') + ';' + capas.map((_, i) => `[a${i}]`).join('') + `amix=inputs=${capas.length}:normalize=0:duration=longest`;
  };
  // Nivel: se mide con tres minutos de mezcla (el sonido se repite, así que vale para todo) y se aplica una ganancia fija con
  // un limitador para los chasquidos. loudnorm sobre la hora entera daría lo mismo, pero tarda veinte minutos.
  const medida = spawnSync('ffmpeg', ['-hide_banner', '-nostats', ...ins, '-filter_complex', mezcla(true) + ',ebur128[a]', '-map', '[a]', '-t', '180', '-f', 'null', '-'],
    { encoding: 'utf8' }).stderr;
  const lufs = +[...String(medida).matchAll(/I:\s+(-?[\d.]+) LUFS/g)].pop()?.[1];
  const gain = Number.isFinite(lufs) ? Math.min(20, -22 - lufs) : 0;
  const out = join(work, 'sonido.m4a');
  ff([...ins, '-filter_complex', mezcla(false) + `,volume=${gain.toFixed(1)}dB,alimiter=limit=0.7:level=false,afade=t=in:d=4,afade=t=out:st=${FIN_IMAGEN - APAGADO}:d=${APAGADO}:curve=qsin[a]`,
    '-map', '[a]', '-t', String(DUR), '-c:a', 'aac', '-b:a', '256k', out]);
  return out;
}

const t0 = Date.now();
const resumen = PLAN.reduce((a, v) => { const u = a[a.length - 1]; if (u && u[0] === v) u[1]++; else a.push([v, 1]); return a; }, [])
  .map(([v, n]) => `${VEL[v].nombre} ×${n}`).join(' → ');
log(`${scene.name}: ${N} bucles de ${L} s (${resumen}) y el final: ${Math.floor(DUR / 60)} min ${DUR % 60} s.`);
execFileSync('mkdir', ['-p', dirname(salida), join(ROOT, 'videos')]);
// Un bucle grabado por velocidad, todas a la vez (cada una en su Chrome). Se guardan en videos/ para poder rehacer el vídeo
// con otra duración o mezcla en un par de minutos con --reusar.
const grabar = USADAS.filter((v) => !(opt.reusar && existsSync(crudoDe(v))));
if (grabar.length) {
  execFileSync('node', ['build.mjs'], { cwd: ROOT, stdio: 'ignore' });
  log(`Grabando ${grabar.map((v) => VEL[v].nombre).join(', ')}: ${(L + X) * FPS} fotogramas cada una…`);
  await Promise.all(grabar.map(async (v) => { const c = await grabarBucle(v); execFileSync('cp', [c, crudoDe(v)]); }));
}
log('Cerrando los bucles…'); const bucles = Object.fromEntries(USADAS.map((v) => [v, cerrarBucle(crudoDe(v), v)]));
log('Mezclando el sonido…'); const audio = sonido();
log('Preparando los cambios de velocidad y el final…');
const partes = PLAN.map((v, i) => (i > 0 && PLAN[i - 1] !== v ? transicion(bucles, PLAN[i - 1], v) : bucles[v]));
const fin = cola(bucles[PLAN[N - 1]], await tarjeta());
log('Montando el vídeo final…');
// Los bucles ya están codificados: se pegan tal cual, sin volver a codificar (segundos en vez de una hora).
writeFileSync(join(work, 'partes.txt'), [...partes, fin].map((f) => `file '${f}'`).join('\n'));
ff(['-f', 'concat', '-safe', '0', '-i', join(work, 'partes.txt'), '-i', audio, '-map', '0:v', '-map', '1:a', '-t', String(DUR),
  '-c', 'copy', '-movflags', '+faststart', salida]);
log(`Listo en ${Math.round((Date.now() - t0) / 60000)} min: ${salida}`);
