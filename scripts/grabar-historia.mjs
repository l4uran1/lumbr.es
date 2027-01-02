// Genera el Short de la historia de un lugar: vídeo vertical (1080 × 1920) con la web en modo grabación, el título y los
// subtítulos de la narración, y la tarjeta de lumbr.es al final. Sonido: la voz delante, el fuego y el sonido del lugar detrás.
//
//   node scripts/grabar-historia.mjs valle-de-aran                 # uno (o varios, separados por espacios)
//   node scripts/grabar-historia.mjs --todas --a-la-vez 3          # todos los lugares con historia, de tres en tres
//
// Opciones: --tiempo nieve|lluvia|niebla (por defecto, el de su vídeo largo: nieve en Valle de Arán, lluvia en Ribeira Sacra)
// · --a-la-vez 1 (cuántos se graban a la vez; cada uno usa su Chrome) · --python ruta (el Python con faster-whisper)
// · --salida carpeta (videos/shorts). Cada Short tarda unos 5 minutos.
//
// Los subtítulos los prepara scripts/tiempos-historia.py (Whisper, en el propio ordenador) y se guardan en
// videos/shorts/<lugar>.frases.json: si ya existe no se repite; bórralo si cambia la narración o el texto de la historia.
import { spawn, spawnSync, execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync, rmSync, mkdtempSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { ROOT, CLOCK, abrirChrome } from './grabar-comun.mjs';

const argv = process.argv.slice(2), opt = { 'a-la-vez': 1, python: process.env.PYTHON || 'python3', salida: join(ROOT, 'videos', 'shorts') }, lugares = [];
for (let i = 0; i < argv.length; i++) {
  if (!argv[i].startsWith('--')) { lugares.push(argv[i]); continue; }
  const k = argv[i].slice(2);
  if (k === 'todas') opt.todas = true; else opt[k] = argv[++i];
}
const scenes = JSON.parse(readFileSync(join(ROOT, 'scenes.json'), 'utf8'));
const stories = JSON.parse(readFileSync(join(ROOT, 'stories.json'), 'utf8'));
const cfg = JSON.parse(readFileSync(join(ROOT, 'site.config.json'), 'utf8'));
const sounds = JSON.parse(readFileSync(join(ROOT, 'sounds.json'), 'utf8'));
const conHistoria = scenes.filter((s) => stories[s.id] && existsSync(join(ROOT, 'public/audio/historias', s.id + '.m4a'))).map((s) => s.id);
const lista = opt.todas ? conHistoria : lugares;
const malos = lista.filter((l) => !conHistoria.includes(l));
if (!lista.length || malos.length) {
  console.error(`Uso: node scripts/grabar-historia.mjs <lugar>… | --todas [opciones]${malos.length ? `\nSin historia o sin narración: ${malos.join(', ')}` : ''}\nLugares: ${conHistoria.join(', ')}`);
  process.exit(1);
}
// El tiempo de cada lugar, el mismo que su vídeo largo (con --tiempo, el que se pida para todos).
const TIEMPO = { 'valle-de-aran': 'nieve', 'ribeira-sacra': 'lluvia' };
const FPS = 30, W = 540, H = 960, SCALE = 2; // 1080 × 1920
const VOZ = 1.0, TRAS = 3.5, NEGRO = 2.5, TARJETA = 4; // la voz empieza al segundo; 3,5 s de fuego tras ella; negro; tarjeta
const salidaDir = resolve(opt.salida);
const work = mkdtempSync(join(tmpdir(), 'lumbre-historia-'));
process.on('exit', () => { try { rmSync(work, { recursive: true, force: true, maxRetries: 3 }); } catch (e) {} });
const log = (...a) => console.log(new Date().toLocaleTimeString('es-ES'), ...a);
const ff = (a) => execFileSync('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', ...a], { stdio: 'inherit' });

const FONTS = `@font-face { font-family: "Instrument Serif"; src: url("/fonts/instrument-serif-400.woff2") format("woff2"); }
  @font-face { font-family: "Figtree"; font-weight: 500; src: url("/fonts/figtree-500.woff2") format("woff2"); }
  @font-face { font-family: "Figtree"; font-weight: 600; src: url("/fonts/figtree-600.woff2") format("woff2"); }`;

// Capa de texto que se añade a la página: el título arriba y la frase en el tercio superior, lejos de los botones de YouTube
// (abajo y a la derecha). El modo grabación oculta todo lo que no es el fuego; estas dos capas se fuerzan visibles.
// __short(s) coloca el texto del segundo s del vídeo; se llama en cada fotograma, después de avanzar el reloj.
function capa(F, scene) {
  return `(() => {
  const st = document.createElement('style');
  st.textContent = \`${FONTS}
    #short-titulo, #short-frase { display: block !important; }
    #short-titulo { position: fixed; left: 0; right: 0; top: 9.5%; text-align: center; z-index: 99; color: #f3ece2; padding: 0 36px; }
    #short-titulo .t { font: 400 46px/1.05 "Instrument Serif", serif; text-shadow: 0 2px 18px rgba(0,0,0,.65); }
    #short-titulo .l { margin-top: 12px; font: 600 13px/1 Figtree, sans-serif; letter-spacing: .2em; text-transform: uppercase; color: #ff8a3d; text-shadow: 0 1px 10px rgba(0,0,0,.6); }
    #short-frase { position: fixed; left: 34px; right: 34px; top: 27%; text-align: center; z-index: 99; color: #fbf6ee;
      font: 400 37px/1.18 "Instrument Serif", serif; text-wrap: balance;
      text-shadow: 0 2px 4px rgba(0,0,0,.55), 0 0 24px rgba(0,0,0,.75); }\`;
  document.head.appendChild(st);
  const t = document.createElement('div'); t.id = 'short-titulo';
  t.innerHTML = '<div class="t"></div><div class="l"></div>'; document.body.appendChild(t);
  const f = document.createElement('div'); f.id = 'short-frase'; document.body.appendChild(f);
  t.querySelector('.t').textContent = ${JSON.stringify(F.titulo)};
  t.querySelector('.l').textContent = ${JSON.stringify(scene.name + (scene.region ? ' · ' + scene.region : ''))};
  const C = ${JSON.stringify(F.frases)}, VOZ = ${VOZ}, TFIN = ${VOZ + F.frases[0].s + 4.5};
  const ramp = (x, a, b, d) => Math.max(0, Math.min(1, (x - a) / d, (b - x) / d));
  window.__short = (s) => {
    t.style.opacity = ramp(s, 0.2, TFIN, .6);
    const c = C.find((c) => s >= VOZ + c.s - .05 && s < VOZ + c.e);
    if (c) { if (f.textContent !== c.txt) f.textContent = c.txt; f.style.opacity = ramp(s, VOZ + c.s - .05, VOZ + c.e, .14); }
    else f.style.opacity = 0;
  };
  return document.fonts.ready.then(() => true);
})()`;
}

// La imagen: la web del lugar (noche, fuego a velocidad intermedia), con la capa de texto, fotograma a fotograma.
async function grabar(lugar, F, fin, n) {
  const scene = scenes.find((s) => s.id === lugar);
  const { c, port, stop } = await abrirChrome({ width: W, height: H, scale: SCALE, work, n, log });
  try {
    await c.send('Page.addScriptToEvaluateOnNewDocument', { source: CLOCK + 'window.__rate = .75;' });
    const q = new URLSearchParams({ hora: 'noche', velocidad: 1 }), tiempo = opt.tiempo || TIEMPO[lugar];
    if (tiempo) q.set('tiempo', tiempo);
    const loaded = new Promise((ok) => c.on('Page.loadEventFired', ok));
    await c.send('Page.navigate', { url: `http://127.0.0.1:${port}/${lugar}/?grabar&${q}` }); await loaded;
    // Calentamiento: hasta que el fuego, la foto y la luz estén a pleno.
    for (let k = 0; k < 12 * FPS || !(await c.evaluate('__rec.ready()')); k++) {
      await c.evaluate(`__rec.step(${1 / FPS})`);
      if (k > 120 * FPS) throw new Error(`${lugar}: la página no termina de cargar.`);
    }
    await c.evaluate(capa(F, scene));
    const frames = Math.round(fin * FPS), out = join(work, `${lugar}-imagen.mp4`);
    const enc = spawn('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-i', '-',
      '-c:v', 'libx264', '-preset', 'medium', '-crf', '14', '-pix_fmt', 'yuv420p', out], { stdio: ['pipe', 'inherit', 'inherit'] });
    const t0 = Date.now();
    for (let f = 0; f < frames; f++) {
      await c.evaluate(`__rec.step(${1 / FPS}).then(() => __short(${f / FPS}))`);
      const { data } = await c.send('Page.captureScreenshot', { format: 'png', optimizeForSpeed: true });
      if (!enc.stdin.write(Buffer.from(data, 'base64'))) await new Promise((r) => enc.stdin.once('drain', r));
      if (f && f % (FPS * 20) === 0) log(`${lugar}: fotograma ${f}/${frames} · quedan ${Math.round((frames - f) * (Date.now() - t0) / f / 60000)} min`);
    }
    enc.stdin.end(); await new Promise((r) => enc.on('close', r));
    return out;
  } finally { stop(); }
}

// Tarjeta final, vertical: «lumbr.es» como en la cabecera de la web y una línea que invita a escuchar las demás historias.
async function tarjeta() {
  const png = join(work, 'tarjeta.png');
  if (existsSync(png)) return png;
  const html = `<!DOCTYPE html><meta charset="utf-8"><style>${FONTS}
    html, body { margin: 0; height: 100%; }
    body { display: grid; place-content: center; text-align: center; color: #f3ece2;
      background: radial-gradient(ellipse 60% 30% at 50% 50%, rgba(255, 138, 61, .11), transparent 70%), #000; }
    .marca { font: 400 92px/1 "Instrument Serif", serif; } .marca span { color: #ff8a3d; }
    .lema { margin-top: 18px; font: 500 17px/1.45 Figtree, sans-serif; color: #b9b0a4; letter-spacing: .03em; }
  </style><div class="marca">lumbr<span>.</span>es</div><div class="lema">Enciende una lumbre<br>y escucha la historia de cada lugar</div>`;
  const nombre = `_tarjeta-historia-${process.pid}.html`;
  writeFileSync(join(ROOT, 'dist', nombre), html);
  const { c, port, stop } = await abrirChrome({ width: W, height: H, scale: SCALE, work, n: 3, log });
  try {
    const loaded = new Promise((ok) => c.on('Page.loadEventFired', ok));
    await c.send('Page.navigate', { url: `http://127.0.0.1:${port}/${nombre}` }); await loaded;
    await c.evaluate('document.fonts.ready.then(() => true)');
    const { data } = await c.send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(png, Buffer.from(data, 'base64'));
    return png;
  } finally { stop(); rmSync(join(ROOT, 'dist', nombre), { force: true }); }
}

// Sonido: la voz (desde el segundo VOZ), el fuego de la velocidad intermedia y el sonido del lugar, bajos. Nivel final
// -16 LUFS, lo habitual en Shorts, con un limitador; entra con un fundido y se apaga con la imagen.
function sonido(lugar, voz, fin, dur) {
  const lp = cfg.fireAudioLoop, snd = sounds[lugar], w = (n) => join(work, `${lugar}-${n}.wav`), out = w('sonido');
  ff(['-i', join(ROOT, 'public/audio', cfg.fireAudio), ...(lp ? ['-ss', String(lp[0]), '-t', String(lp[1] - lp[0])] : []), '-ar', '48000', '-ac', '2', w('fuego')]);
  const ins = ['-i', voz, '-stream_loop', '-1', '-i', w('fuego')];
  let fc = `[0:a]aresample=48000,pan=stereo|c0=c0|c1=c0,adelay=${VOZ * 1000}:all=1,apad[v];[1:a]lowpass=f=3200,volume=0.30[f]`, mix = '[v][f]', n = 2;
  if (snd) {
    ff(['-i', join(ROOT, 'public/audio/lugares', snd.file), '-af', `silenceremove=start_periods=1:start_threshold=-90dB,atrim=0:${snd.len}`, '-ar', '48000', '-ac', '2', w('lugar')]);
    ins.push('-stream_loop', '-1', '-i', w('lugar'));
    fc += `;[2:a]volume=${(.22 * (snd.vol || 1)).toFixed(3)}[l]`; mix += '[l]'; n = 3;
  }
  const base = `${fc};${mix}amix=inputs=${n}:normalize=0:duration=first,atrim=0:${dur}`;
  const m = spawnSync('ffmpeg', ['-hide_banner', '-nostats', ...ins, '-filter_complex', base + ',ebur128[a]', '-map', '[a]', '-f', 'null', '-'], { encoding: 'utf8' }).stderr;
  const lufs = +[...m.matchAll(/I:\s+(-?[\d.]+) LUFS/g)].pop()[1];
  ff([...ins, '-filter_complex', base + `,volume=${(-16 - lufs).toFixed(1)}dB,alimiter=limit=0.84:level=false,afade=t=in:d=1,afade=t=out:st=${fin - NEGRO}:d=${NEGRO + .5}[a]`,
    '-map', '[a]', '-t', String(dur), out]);
  return out;
}

async function short(lugar, n) {
  const t0 = Date.now(), voz = join(ROOT, 'public/audio/historias', lugar + '.m4a');
  const frasesF = join(salidaDir, `${lugar}.frases.json`);
  if (!existsSync(frasesF)) {
    const r = spawnSync(opt.python, [join(ROOT, 'scripts/tiempos-historia.py'), lugar, frasesF, '40'], { encoding: 'utf8' });
    if (r.status !== 0) throw new Error(`${lugar}: no se han podido preparar los subtítulos (¿está instalado faster-whisper en ${opt.python}?)\n${r.stderr.trim().split('\n').slice(-3).join('\n')}`);
    log(r.stdout.trim());
  }
  const F = JSON.parse(readFileSync(frasesF, 'utf8'));
  const dvoz = +execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', voz]).toString();
  const fin = VOZ + dvoz + TRAS, dur = fin + TARJETA;
  log(`${lugar}: «${F.titulo}», ${dur.toFixed(0)} s`);
  const [img, png] = await Promise.all([grabar(lugar, F, fin, n), tarjeta()]);
  const aud = sonido(lugar, voz, fin, dur), salida = join(salidaDir, `${lugar}.mp4`);
  ff(['-i', img, '-loop', '1', '-framerate', String(FPS), '-t', String(TARJETA), '-i', png, '-i', aud, '-filter_complex',
    `[0:v]fade=t=out:st=${fin - NEGRO}:d=${NEGRO}[a];[1:v]format=yuv420p,fade=t=in:st=0.3:d=0.8[b];[a][b]concat=n=2:v=1:a=0,format=yuv420p[v]`,
    '-map', '[v]', '-map', '2:a', '-c:v', 'libx264', '-preset', 'slow', '-crf', '18', '-r', String(FPS), '-pix_fmt', 'yuv420p',
    '-c:a', 'aac', '-b:a', '192k', '-shortest', '-movflags', '+faststart', salida]);
  rmSync(img, { force: true });
  log(`${lugar}: listo en ${Math.round((Date.now() - t0) / 1000)} s → ${salida}`);
}

mkdirSync(salidaDir, { recursive: true });
execFileSync('node', ['build.mjs'], { cwd: ROOT, stdio: 'ignore' }); // una vez: las grabaciones a la vez comparten dist/
await tarjeta();
const cola = [...lista], fallos = [], aLaVez = Math.max(1, Math.min(4, +opt['a-la-vez'] || 1));
await Promise.all(Array.from({ length: aLaVez }, async (_, n) => {
  while (cola.length) {
    const l = cola.shift();
    try { await short(l, n); } catch (e) { fallos.push(l); log(e.message); }
  }
}));
if (fallos.length) { log(`Han fallado: ${fallos.join(', ')}`); process.exit(1); }
log(`Hecho: ${lista.length} Short${lista.length > 1 ? 's' : ''} en ${salidaDir}`);
process.exit(0);
