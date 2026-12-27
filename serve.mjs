// Servidor local mínimo para probar dist/ (npm run dev).
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';

const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.mp4': 'video/mp4', '.webm': 'video/webm',
  '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.xml': 'application/xml', '.txt': 'text/plain' };
const port = process.env.PORT || 4321;

// En local, /api/<nombre> ejecuta api/<nombre>.js como haría Vercel (lo justo para probar: consulta, status y json).
async function api(name, url, req, res) {
  req.query = Object.fromEntries(url.searchParams);
  res.status = (c) => { res.statusCode = c; return res; };
  res.json = (o) => { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(o)); };
  try { await (await import(`./api/${name}.js`)).default(req, res); } catch (e) { console.error(e); res.statusCode = 500; res.end(); }
}

createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x'), call = /^\/api\/([a-z]+)\/?$/.exec(url.pathname);
  if (call) return api(call[1], url, req, res);
  let p = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '');
  if (p.endsWith('/')) p += 'index.html';
  else if (!extname(p)) p += '/index.html';
  try {
    const body = await readFile(join('dist', p));
    const type = types[extname(p)] || 'application/octet-stream';
    res.setHeader('cache-control', 'no-store'); // en local, nunca servir una versión antigua desde la caché
    // Safari solo reproduce vídeo y audio si el servidor atiende peticiones por rangos.
    const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
    if (m && (m[1] || m[2])) {
      const start = m[1] ? Number(m[1]) : Math.max(0, body.length - Number(m[2]));
      const end = m[1] && m[2] ? Math.min(Number(m[2]), body.length - 1) : body.length - 1;
      if (start > end || start >= body.length) { res.writeHead(416, { 'content-range': `bytes */${body.length}` }); res.end(); return; }
      res.writeHead(206, { 'content-type': type, 'accept-ranges': 'bytes', 'content-range': `bytes ${start}-${end}/${body.length}`, 'content-length': end - start + 1 });
      res.end(body.subarray(start, end + 1));
      return;
    }
    res.writeHead(200, { 'content-type': type, 'accept-ranges': 'bytes', 'content-length': body.length });
    res.end(body);
  } catch {
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('No encontrado');
  }
}).listen(port, () => console.log(`http://localhost:${port}`));
