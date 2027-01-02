// Piezas comunes de los scripts que graban la web para vídeos (grabar-video.mjs y grabar-historia.mjs): encontrar Chrome,
// el reloj virtual que se inyecta en la página y el control de Chrome sin ventana por el protocolo de depuración (CDP).
import { spawn, execFileSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

export function findChrome() {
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
export const CLOCK = `(() => {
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

export async function cdp(wsUrl) {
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

// Construye la web (si se pide o falta), la sirve en local y abre Chrome sin ventana, con la página lista para recibir órdenes.
// width × height en píxeles CSS; scale multiplica la resolución de las capturas. work: carpeta para el perfil de Chrome.
export async function abrirChrome({ width, height, scale = 1, work, n = 0, build = false, log = console.log }) {
  if (build || !existsSync(join(ROOT, 'dist', 'index.html'))) execFileSync('node', ['build.mjs'], { cwd: ROOT, stdio: 'ignore' });
  const port = 4400 + Math.floor(Math.random() * 150) * 4 + n, dbg = port + 1000;
  const server = spawn('node', ['serve.mjs'], { cwd: ROOT, env: { ...process.env, PORT: port }, stdio: 'ignore' });
  const chrome = spawn(findChrome(), ['--headless=new', `--remote-debugging-port=${dbg}`, `--user-data-dir=${join(work, 'perfil-' + port)}`,
    '--hide-scrollbars', '--mute-audio', '--autoplay-policy=no-user-gesture-required', '--force-color-profile=srgb',
    '--no-first-run', '--no-default-browser-check', `--window-size=${width},${height}`, 'about:blank'], { stdio: 'ignore' });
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
    await c.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile: false });
    return { c, port, stop: () => { c.close(); stop(); } };
  } catch (e) { stop(); throw e; }
}
