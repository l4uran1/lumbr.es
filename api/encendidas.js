// Cuántas lumbres hay encendidas ahora mismo. Necesita una base de datos Redis de Upstash (Vercel -> Storage), que deja sus claves
// en las variables de entorno. Sin ellas responde { n: null } y la web no muestra el contador.
//   GET                       -> { n }  cuántas hay (se guarda 30 s en la caché de Vercel)
//   POST ?id=<16 hex>         -> { n }  esta lumbre sigue encendida (la web lo repite cada 2 minutos)
//   POST ?id=<16 hex>&fin=1   -> se ha consumido
// El id es un número al azar que la web inventa en cada encendido: no identifica a nadie. No se guarda la IP ni ningún otro dato.
const URL_ = process.env.REDIS_KV_REST_API_URL || process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const TOKEN = process.env.REDIS_KV_REST_API_TOKEN || process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
const KEY = 'lumbres', ALIVE = 270; // una lumbre sin señales de vida en 4 minutos y medio deja de contar

async function redis(...commands) {
  const r = await fetch(`${URL_}/pipeline`, {
    method: 'POST', headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(commands), signal: AbortSignal.timeout(4000),
  });
  if (!r.ok) throw new Error(`Redis: ${r.status}`);
  return (await r.json()).map((x) => { if (x.error) throw new Error(x.error); return x.result; });
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (!URL_ || !TOKEN) return res.status(200).json({ n: null });
  const now = Math.floor(Date.now() / 1000), count = ['ZCOUNT', KEY, now - ALIVE, '+inf'];
  try {
    if (req.method === 'GET') {
      const [n] = await redis(count);
      res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=30, stale-while-revalidate=60');
      return res.status(200).json({ n });
    }
    if (req.method !== 'POST') return res.status(405).json({ error: 'método' });
    const { id, fin } = req.query;
    if (typeof id !== 'string' || !/^[0-9a-f]{16}$/.test(id)) return res.status(400).json({ error: 'id' });
    if (fin) { await redis(['ZREM', KEY, id]); return res.status(200).json({ n: 0 }); }
    const cmds = [['ZADD', KEY, now, id], count];
    if (Math.random() < .05) cmds.push(['ZREMRANGEBYSCORE', KEY, '-inf', now - ALIVE]); // limpieza de vez en cuando
    const [, n] = await redis(...cmds);
    return res.status(200).json({ n });
  } catch (e) {
    console.error(e);
    return res.status(502).json({ error: 'contador' });
  }
}
