// Hora del servidor (para corregir relojes desajustados) y zona horaria según la IP del visitante, que Vercel
// añade en la cabecera x-vercel-ip-timezone. Sirve a /nochevieja/ y /san-juan/ para saber si la medianoche es
// la de la península o la de Canarias. No se guarda nada.
export default function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({ t: Date.now(), tz: req.headers['x-vercel-ip-timezone'] || '' });
}
