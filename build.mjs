// Genera el sitio estático en dist/: una página por paisaje (/valle-de-aran/) más la home.
// Sin dependencias: basta con Node 18 o superior.
import { readFile, writeFile, mkdir, cp, rm } from 'node:fs/promises';

const scenes = JSON.parse(await readFile('scenes.json', 'utf8'));
const config = JSON.parse(await readFile('site.config.json', 'utf8'));
const tpl = await readFile('src/template.html', 'utf8');
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const site = config.siteUrl.replace(/\/$/, '');

function page(scene) {
  const title = scene ? `Lumbre en ${scene.name} (${scene.region}) · Lumbr.es` : 'Lumbr.es · Una pausa junto al fuego';
  const desc = scene
    ? `Enciende una lumbre frente a ${scene.name}, ${scene.region}. Fuego, música tranquila y un temporizador para parar un rato.`
    : 'Una chimenea frente a paisajes de España. Enciende la lumbre, elige cuánto dura y para un rato.';
  const data = JSON.stringify({ scenes, config, initial: scene ? scene.id : null }).replace(/</g, '\\u003c');
  const vars = {
    TITLE: esc(title),
    DESC: esc(desc),
    CANONICAL: esc(site + (scene ? `/${scene.id}/` : '/')),
    PLACE: esc(scene ? scene.name : ''),
    REGION: esc(scene ? scene.region : ''),
    DATA: data,
  };
  return Object.entries(vars).reduce((html, [k, v]) => html.split(`{{${k}}}`).join(v), tpl);
}

await rm('dist', { recursive: true, force: true });
await mkdir('dist', { recursive: true });
await cp('public', 'dist', { recursive: true });
await cp('src/app.js', 'dist/app.js');
await cp('src/styles.css', 'dist/styles.css');
await writeFile('dist/index.html', page(null));
for (const s of scenes) {
  await mkdir(`dist/${s.id}`, { recursive: true });
  await writeFile(`dist/${s.id}/index.html`, page(s));
}
const urls = ['/', ...scenes.map((s) => `/${s.id}/`)].map((u) => `  <url><loc>${site}${u}</loc></url>`).join('\n');
await writeFile('dist/sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`);
await writeFile('dist/robots.txt', `User-agent: *\nAllow: /\nSitemap: ${site}/sitemap.xml\n`);
console.log(`dist/ listo: ${scenes.length} paisajes.`);
