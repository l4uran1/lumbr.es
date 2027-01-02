# lumbr.es

Una pausa junto al fuego: una chimenea frente a paisajes de España. Eliges cuánto dura la lumbre, arde con sonido y música, y se consume hasta quedar en brasas.

Sitio estático, sin dependencias, con tres funciones pequeñas en `api/` (si faltan, la lumbre funciona igual). Solo hace falta Node 18 o superior para generar las páginas.

## Uso

```bash
npm run dev     # genera dist/ y lo sirve en http://localhost:4321
npm run build   # solo genera dist/
npm test        # prueba de humo con Chrome sin ventana (unos 2 min; --rapido, menos de 1)
```

Antes de subir a main, `npm test`: construye la web, la recorre con Chrome sin ventana (el mismo que usan los
scripts de vídeo) y comprueba que las páginas cargan sin errores, que la lumbre se enciende con su reloj y su barra,
que el regalo se abre con su nombre y su duración, que los 29 lugares tienen foto, y que Nochevieja y San Juan
siguen su guion en modo ensayo. Si algo falla, dice qué y en qué página. `npm test -- --rapido` se salta los lugares
y las campanadas.

## Estructura

| Ruta | Qué es |
| --- | --- |
| `stories.json` | Historia de cada lugar. |
| `api/` | Funciones de Vercel: hora, tiempo de cada lugar y lumbres encendidas. |
| `scenes.json` | Lista de paisajes. Cada uno genera su página (`/valle-de-aran/`). |
| `site.config.json` | Dominio, enlace de propina y archivos de fuego y música. |
| `src/` | Plantilla HTML, estilos y lógica. |
| `public/img`, `public/video`, `public/audio` | Fotos, vídeo de fuego y sonido. Se copian tal cual a `dist/`. |
| `build.mjs` | Genera `dist/` con una página por paisaje, `sitemap.xml` y `robots.txt`. |

## Añadir contenido real

El sitio funciona sin ningún archivo: mientras falten, dibuja una ilustración provisional, un fuego de partículas y sonido sintetizado. Cada pieza real sustituye a su provisional.

**Fotos.** Guarda las fotos en `public/img/` (JPG o WebP, unos 2400 px de ancho, por debajo de 500 KB) y decláralas en `scenes.json`. Cada paisaje admite varias y en cada visita se muestra una al azar:

```json
{ "id": "valle-de-aran", "name": "Valle de Arán", "region": "Lleida",
  "images": [
    { "file": "valle-de-aran-1.jpg", "focus": "50% 30%", "credit": { "name": "Autor / Unsplash", "url": "https://unsplash.com/photos/..." } }
  ] }
```

`focus` indica qué parte de la foto debe quedar visible cuando se recorta (horizontal y vertical, como `object-position` en CSS). Las fotos de día se oscurecen solas hacia un tono de anochecer. Si la foto ya es de atardecer o de noche, añade `"dusk": false` a esa imagen para que no se le aplique el velo azul. Para un paisaje nuevo, copia una entrada completa (incluido `fallback`) y cambia `id`, `name` y `region`.

**Fuego.** Clips de fuego sobre fondo oscuro en `public/video/` y sus nombres en `site.config.json` → `fireVideo` (uno o una lista; se elige uno al azar). Se superponen con `mix-blend-mode: screen`, que vuelve transparente el negro. `fireLogs` es opcional: una imagen fija con la leña del clip, que se coloca detrás del vídeo en su misma caja para que los troncos sean opacos. Para dejar un clip sin audio, ligero y en bucle sin corte:

```bash
bash scripts/preparar-video.sh ~/Downloads/clip-de-mixkit.mp4 fuego-chimenea.mp4
```

**Sonido del fuego.** Una grabación en `public/audio/` y su nombre en `fireAudio`. Para que el bucle no tenga corte, `fireAudioLoop` marca en segundos el tramo que se repite: el archivo actual lleva medio segundo de margen a cada lado, de ahí `[0.5, 90.5]`. Sin `fireAudioLoop` se repite el archivo entero.

**Música.** Las pistas en `public/audio/musica/` y su ficha en `music`: `{ "file", "title", "credit", "author", "url", "license" }`. Empieza apagada; se enciende en Ajustes y se recuerda. Con la lista vacía, sus controles no aparecen.

**Historias.** `stories.json` guarda, por lugar, `["Título", "Texto"]` (los párrafos, separados por una línea en blanco), y la narración va en `public/audio/historias/<id>.m4a`. Sin audio, el lugar no muestra historia. Solo se puede escuchar con la lumbre encendida. Las voces son grabaciones propias: se guardan fuera del repositorio, con el título de la historia como nombre, y `python3 scripts/preparar-voces.py <carpeta>` las recorta, iguala el volumen y las deja en su sitio. `scripts/narrar-historias.py` genera una narración con voz sintética, por si falta alguna; en ese caso hay que decirlo en los créditos.

**Tiempo real.** Cada lugar lleva sus coordenadas en `scenes.json` → `at` (`[latitud, longitud]`). `api/tiempo.js` pregunta a Open-Meteo por todos a la vez y la respuesta se guarda 15 minutos en la caché de Vercel. Si en el lugar llueve, nieva o hay niebla, se ve (y la lluvia se oye). Se quita en Ajustes. No se usa en Nochevieja ni en San Juan.

**Lumbres encendidas ahora.** `api/encendidas.js` cuenta las lumbres encendidas de verdad. Necesita una base de datos Redis de Upstash conectada al proyecto (Vercel → Storage → Upstash → Redis), que crea sola las variables `REDIS_KV_REST_API_URL` y `REDIS_KV_REST_API_TOKEN` (también valen sin el prefijo `REDIS_`). Sin ella, el contador no aparece y todo lo demás funciona igual.

**Atajos de teclado.** Espacio (encender o echar un leño), → (otro paisaje), H (historia, con la lumbre encendida), M (silenciar) y F (pantalla completa). Están también en el menú «?».

**Propina.** El enlace de Ko-fi o de Stripe en `tipUrl`. El botón de la llama aviva el fuego y suma 5 minutos, y el aviso que muestra incluye el enlace de propina; también aparece al consumirse la lumbre.

Guarda junto a cada archivo de terceros su origen y su licencia (ver `CREDITOS.md`).

**Analítica.** `analyticsScript` es la ruta del script de Vercel Web Analytics (hay que activarla en el panel de Vercel, pestaña Analytics). Vacío o ausente, no se carga nada. Se envían cinco eventos: encender, lumbre consumida, echar un leño, abrir la propina y cambiar de paisaje.

**Aviso legal y privacidad.** Rellena `legal` con `owner` (titular) y `email`; `nif` y `address` son opcionales. Mientras falten titular o correo, las páginas `/aviso-legal/` y `/privacidad/` no se generan ni se enlazan. Los textos están en `src/aviso-legal.html` y `src/privacidad.html`.

**Permanencia y regalo mientras arde.** Con la lumbre encendida se envía «Sigue encendida» al minuto 1 y al 5. Al primer minuto aparece una vez, salvo en pantalla completa, el aviso «Regala esta lumbre», que abre el panel de regalo con ese lugar ya elegido.

**Analítica y eventos.** `analyticsScript` activa Vercel Web Analytics (visitas; sus eventos propios requieren plan de pago). `umamiId` (el «website ID» de Umami Cloud) añade Umami, que sí guarda los eventos en su plan gratuito. Todas las páginas envían eventos con `window.lumbreEvent(nombre, datos)`.

**Cambio de paisaje.** Mientras la lumbre arde, el paisaje cambia solo cada `sceneMinutes` minutos (`site.config.json`; `0` lo desactiva). El botón de otro paisaje reinicia la cuenta.

**Regalar una lumbre.** Al consumirse, «Regala esta lumbre» pide un nombre opcional y comparte el enlace del paisaje con `#Nombre`. Quien lo abre ve «Nombre te regala una lumbre», con el botón «Enciéndela», y la duración ya elegida. Esa parte del enlace no llega al servidor y se quita de la barra de direcciones al cargar.

**Enlace de regalo.** `lumbr.es/regalo/<lugar>/#Nombre:Dedicatoria:minutos`: los espacios van como `_`, la dedicatoria y los minutos son opcionales (sin minutos son 2 horas; el formulario propone 10 min). Los enlaces antiguos (`lumbr.es/<lugar>/#…`, o con `#de=…&min=…`) siguen funcionando. `dist/regalo/<lugar>/` es la misma página, sin indexar, con el título al compartir «Te han regalado una lumbre · Lugar» (así se ve en WhatsApp); al abrirla, la web quita `/regalo` de la dirección. El nombre va tras la almohadilla y nunca llega al servidor.

**Devolver el regalo y fechas de regalar.** Cuando se consume una lumbre regalada, el final dice «Te la regaló Ana. ¿Le devuelves el gesto?» y «Regálale tú una lumbre» abre el panel del regalo. En la portada y los lugares, el enlace dice «Regala una lumbre por Reyes» (2–6 de enero), «por San Valentín» (7–14 de febrero), «por el Día del Padre» (12–19 de marzo) y «por el Día de la Madre» (la semana antes del primer domingo de mayo).

**Preparar un regalo.** «Regala una lumbre» abre un panel sobre la portada: nombre, dedicatoria opcional, lugar (el que se está viendo) o sorpresa, y duración. El mismo formulario (`src/regalo-form.html`, con `src/regalo.js`) está en la página `/regala/`, para compartirla y para los buscadores. Quien recibe el regalo ve «Verla en la tele» bajo el botón de encender; esa ayuda también se abre desde el menú «?». Su imagen al compartir es `public/og-regala.jpg`.

**Lugares.** `/lugares/` lista todos los paisajes e invita a proponer uno nuevo: con `suggestKey` (clave pública de Web3Forms) en `site.config.json` hay un formulario que llega por correo; sin ella, un enlace de correo a `legal.email`. Se llega pulsando el nombre del lugar, arriba a la derecha.

**Icono e imagen al compartir.** `public/favicon.svg` es el original; de él salen los PNG (`rsvg-convert -w 180 -h 180 public/favicon.svg -o public/apple-touch-icon.png`, y lo mismo para 32, 192 y 512). `public/og.jpg` (1200×630) es la imagen que aparece al compartir la portada. Cada paisaje tiene la suya en `public/og/<id>.jpg` (misma medida: la foto con el tono de anochecer, la hoguera, el nombre del lugar y la marca); si a un paisaje nuevo le falta, su página usa la general.

## Despliegue

Comando de build `node build.mjs`, carpeta de salida `dist`.

- **Vercel:** importa el repositorio; `vercel.json` ya lo configura.
- **Cloudflare Pages:** conecta el repositorio e indica ese comando y esa carpeta.

**Vídeos para YouTube.** Con `?grabar` (por ejemplo `/valle-de-aran/?grabar&tiempo=nieve&hora=noche`) la página queda solo con el paisaje y el fuego: se enciende sola, no se consume, no cambia de paisaje, no muestra avisos ni el contador y no cuenta en la analítica. Opciones: `tiempo=nieve|lluvia|niebla`, `hora=noche|tarde|dia|manana` y `velocidad=0|1|2`. Sirve para grabar la pantalla a mano (OBS), pero lo cómodo es el script, que graba un bucle fotograma a fotograma con Chrome sin abrir ventana, lo cierra con un fundido que no se nota, mezcla el sonido con ffmpeg a partir de los mismos archivos de la web y lo alarga hasta la duración pedida. Al final, el sonido se apaga poco a poco, la imagen funde a negro y aparece «lumbr.es»:

```bash
node scripts/grabar-video.mjs valle-de-aran --tiempo nieve --horas 1                 # videos/valle-de-aran-1h.mp4
node scripts/grabar-video.mjs valle-de-aran --tiempo nieve --horas 3 --musica --reusar  # otra versión sin volver a grabar
```

El fuego empieza lento y va cambiando de velocidad (lenta, intermedia y rápida, como en la web), con el sonido a la par: cada velocidad es un bucle grabado aparte y, al pasar de una a otra, se funden durante 30 s. Con `--velocidad 0|1|2` todo el vídeo va a una sola velocidad.

Necesita ffmpeg y Chrome (el de Playwright, `npx playwright install chromium`, Google Chrome o la ruta en `CHROME`). Grabar los tres bucles de 168 s (a la vez) lleva unos 15 minutos; se guardan en `videos/` y `--reusar` los aprovecha. Con `--tiempo lluvia` el sonido lleva también la lluvia. La carpeta `videos/` no se sube al repositorio. En la descripción del vídeo hay que citar lo que tenga licencia CC BY (el sonido del lugar y, con `--musica`, las pistas de Akkaittou y NomisYlad). Los vídeos no usan el tiempo real (Open-Meteo no permite el uso comercial gratis).

La música que Content ID reclama en YouTube (porque alguien la usó dentro de una canción registrada, aunque su licencia permita usarla) se marca en `site.config.json` con `"youtube": false`: sigue sonando en la web, pero el script no la usa.

**Shorts de las historias.** `scripts/grabar-historia.mjs` hace un vídeo vertical (1080 × 1920) por historia: el lugar de noche con el fuego, el título y los subtítulos de la narración frase a frase, la voz delante con el fuego y el sonido del lugar detrás (-16 LUFS), y la tarjeta de lumbr.es al final:

```sh
node scripts/grabar-historia.mjs valle-de-aran                       # videos/shorts/valle-de-aran.mp4
node scripts/grabar-historia.mjs --todas --a-la-vez 3 --python .venv/bin/python
```

Los subtítulos usan el texto de `stories.json`; para saber cuándo suena cada frase, `scripts/tiempos-historia.py` escucha la narración con Whisper en el propio ordenador (`pip install faster-whisper`, mejor en un entorno virtual; la primera vez descarga el modelo, unos 460 MB). El resultado se guarda en `videos/shorts/<lugar>.frases.json` y no se repite: bórralo si cambia la narración o el texto. Cada Short tarda unos 5 minutos. El tiempo es el de su vídeo largo (nieve en Valle de Arán, lluvia en Ribeira Sacra) salvo que se pida otro con `--tiempo`.
