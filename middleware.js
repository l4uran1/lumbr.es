// Nochevieja ya pasada: quien abre (o recarga) /nochevieja/ después de las uvas va a la lumbre normal.
// Desde el 1 de enero a las 00:01 (hora de la península; en Canarias, una hora después) hasta el 1 de diciembre.
// Con ?ensayo no redirige, para poder ensayar y grabar en cualquier momento.
export const config = { matcher: ['/nochevieja', '/nochevieja/'], runtime: 'nodejs' };

export default function middleware(request) {
  const url = new URL(request.url);
  if (url.searchParams.has('ensayo')) return;
  // Canarias: lo que eligió la persona en la web (cookie) o, si no eligió, la zona horaria de su IP.
  const pick = /(?:^|;\s*)lumbres_canary=([01])/.exec(request.headers.get('cookie') || '');
  const canary = pick ? pick[1] === '1' : request.headers.get('x-vercel-ip-timezone') === 'Atlantic/Canary';
  // ?prueba-fecha=2027-01-01T00:05+01:00 simula ese momento: para comprobar en la web publicada que la redirección funciona.
  const fake = Date.parse(url.searchParams.get('prueba-fecha') || '');
  const now = isNaN(fake) ? Date.now() : fake, H = 3600000;
  const y = new Date(now + H).getUTCFullYear(); // año en hora de España (UTC+1 en invierno)
  const from = Date.UTC(y, 0, 1, 0, 1) - (canary ? 0 : H);
  const to = Date.UTC(y, 11, 1) - H;
  if (now >= from && now < to) {
    return new Response(null, { status: 307, headers: { Location: new URL('/', url).toString(), 'Cache-Control': 'no-store' } });
  }
}
