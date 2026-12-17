# lumbr.es

Una pausa junto al fuego: una chimenea frente a paisajes de España. Eliges cuánto dura la lumbre, arde con sonido y música, y se consume hasta quedar en brasas.

Sitio estático, sin dependencias ni backend. Solo hace falta Node 18 o superior para generar las páginas.

## Uso

```bash
npm run dev     # genera dist/ y lo sirve en http://localhost:4321
npm run build   # solo genera dist/
```

## Estructura

| Ruta | Qué es |
| --- | --- |
| `scenes.json` | Lista de paisajes. Cada uno genera su página (`/valle-de-aran/`). |
| `site.config.json` | Dominio, enlace de propina y archivos de fuego y música. |
| `src/` | Plantilla HTML, estilos y lógica. |
| `public/img`, `public/video`, `public/audio` | Fotos, vídeo de fuego y sonido. Se copian tal cual a `dist/`. |
| `build.mjs` | Genera `dist/` con una página por paisaje, `sitemap.xml` y `robots.txt`. |

## Añadir contenido real

El sitio funciona sin ningún archivo: mientras falten, dibuja una ilustración provisional, un fuego de partículas y sonido sintetizado. Cada pieza real sustituye a su provisional.

**Fotos.** Guarda la foto en `public/img/` (JPG o WebP, unos 2400 px de ancho, por debajo de 500 KB) y rellena el paisaje en `scenes.json`:

```json
{ "id": "valle-de-aran", "name": "Valle de Arán", "region": "Lleida",
  "image": "valle-de-aran.jpg",
  "credit": { "name": "Nombre del fotógrafo", "url": "https://unsplash.com/..." } }
```

Para un paisaje nuevo, copia una entrada completa (incluido `fallback`) y cambia `id`, `name` y `region`.

**Fuego.** Un clip de fuego sobre fondo negro en `public/video/` y su nombre en `site.config.json` → `fireVideo`. Se superpone con `mix-blend-mode: screen`, que vuelve transparente el negro. Para que el bucle no tenga corte, funde el final con el principio (clip de 16 s, fundido de 1 s):

```bash
ffmpeg -i fuego.mp4 -filter_complex \
  "[0]split[a][b];[a]trim=1:16,setpts=PTS-STARTPTS[main];[b]trim=0:1,setpts=PTS-STARTPTS[head];[main][head]xfade=transition=fade:duration=1:offset=14" \
  -an -c:v libx264 -crf 24 -pix_fmt yuv420p -movflags +faststart public/video/fuego.mp4
```

**Sonido del fuego.** Una grabación en bucle (MP3) en `public/audio/` y su nombre en `fireAudio`.

**Música.** Las pistas (MP3) en `public/audio/` y sus nombres en `music`, por ejemplo `["calma-1.mp3", "calma-2.mp3"]`.

**Propina.** El enlace de Ko-fi o de Stripe en `tipUrl`. El botón "Echa un leño" aviva el fuego, suma 5 minutos y abre ese enlace.

Guarda junto a cada archivo de terceros su origen y su licencia (ver `CREDITOS.md`).

## Despliegue

Comando de build `node build.mjs`, carpeta de salida `dist`.

- **Vercel:** importa el repositorio; `vercel.json` ya lo configura.
- **Cloudflare Pages:** conecta el repositorio e indica ese comando y esa carpeta.
