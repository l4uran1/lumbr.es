// Tiempo que hace ahora en cada lugar: { "<id>": { t: grados, c: código WMO, w: viento en km/h } }.
// Una sola petición a Open-Meteo con las coordenadas de todos los lugares (scenes.json -> at). La respuesta se guarda 15 minutos en la
// caché de Vercel, así que da igual cuánta gente haya: son unas 100 peticiones al día. Open-Meteo no recibe nada de los visitantes.
import { readFileSync } from 'node:fs';

const scenes = JSON.parse(readFileSync(new URL('../scenes.json', import.meta.url), 'utf8')).filter((s) => s.at);

export default async function handler(req, res) {
  try {
    const q = new URLSearchParams({
      latitude: scenes.map((s) => s.at[0]).join(','), longitude: scenes.map((s) => s.at[1]).join(','),
      current: 'temperature_2m,weather_code,wind_speed_10m',
    });
    const r = await fetch(`https://api.open-meteo.com/v1/forecast?${q}`, { signal: AbortSignal.timeout(6000) });
    if (!r.ok) throw new Error(`Open-Meteo: ${r.status}`);
    const list = [].concat(await r.json()), out = {};
    scenes.forEach((s, i) => {
      const c = list[i] && list[i].current;
      if (c && Number.isFinite(c.temperature_2m) && Number.isFinite(c.weather_code)) out[s.id] = { t: c.temperature_2m, c: c.weather_code, w: c.wind_speed_10m || 0 };
    });
    res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=900, stale-while-revalidate=3600');
    res.status(200).json(out);
  } catch (e) {
    console.error(e);
    res.setHeader('Cache-Control', 'no-store');
    res.status(502).json({ error: 'sin datos' });
  }
}
