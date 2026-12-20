// Genera el sitio estático en dist/: una página por paisaje (/valle-de-aran/) más la home.
// Sin dependencias: basta con Node 18 o superior.
import { readFile, writeFile, mkdir, cp, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';

const scenes = JSON.parse(await readFile('scenes.json', 'utf8'));
const config = JSON.parse(await readFile('site.config.json', 'utf8'));
const tpl = await readFile('src/template.html', 'utf8');
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const site = config.siteUrl.replace(/\/$/, '');

// Analítica: solo se incluye si site.config.json -> analyticsScript tiene la ruta del script.
const analytics = config.analyticsScript
  ? `<script>window.va = window.va || function () { (window.vaq = window.vaq || []).push(arguments); };</script>\n<script defer src="${esc(config.analyticsScript)}"></script>`
  : '';
// Páginas legales: solo se generan (y se enlazan) cuando site.config.json -> legal trae titular y correo.
const legal = config.legal || {};
const hasLegal = Boolean(legal.owner && legal.email);
const legalLinks = hasLegal ? '  <p class="legal"><a href="/aviso-legal/">Aviso legal</a> · <a href="/privacidad/">Privacidad</a></p>\n' : '';

// Enlaces de la portada: la lista de lugares y, si hay correo de contacto, proponer uno nuevo.
const propose = legal.email ? `mailto:${legal.email}?subject=${encodeURIComponent('Propongo un lugar para Lumbr.es')}` : '';
const moreLinks = `  <p class="more"><a href="/lugares/">Elige lugar</a>${propose ? ` · <a href="${esc(propose)}">Propón el tuyo</a>` : ''}</p>\n`;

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
    SITE: esc(site),
    // Imagen al compartir: la del paisaje (public/og/<id>.jpg) si existe; si no, la general.
    OGIMG: esc(site + (scene && existsSync(`public/og/${scene.id}.jpg`) ? `/og/${scene.id}.jpg` : '/og.jpg')),
    MORE_LINKS: moreLinks,
    LEGAL_LINKS: legalLinks,
    ANALYTICS: analytics,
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
if (hasLegal) {
  const doc = await readFile('src/legal.html', 'utf8');
  const today = new Date().toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' });
  const who = [legal.owner, legal.nif && `NIF ${legal.nif}`, legal.address].filter(Boolean).map(esc).join(', ');
  const mail = `<a href="mailto:${esc(legal.email)}">${esc(legal.email)}</a>`;
  for (const [slug, title] of [['aviso-legal', 'Aviso legal'], ['privacidad', 'Política de privacidad']]) {
    const body = (await readFile(`src/${slug}.html`, 'utf8')).split('{{WHO}}').join(who).split('{{OWNER}}').join(esc(legal.owner)).split('{{MAIL}}').join(mail).split('{{DATE}}').join(today);
    await mkdir(`dist/${slug}`, { recursive: true });
    await writeFile(`dist/${slug}/index.html`, doc.split('{{TITLE}}').join(title).split('{{CANONICAL}}').join(esc(`${site}/${slug}/`)).split('{{BODY}}').join(body));
  }
}
// Lista de lugares, ordenada por nombre. Reutiliza la plantilla de las páginas de texto, pero sí se indexa.
{
  const doc = (await readFile('src/legal.html', 'utf8')).replace('<meta name="robots" content="noindex">\n', '<meta name="description" content="Todos los paisajes de España donde encender una lumbre en Lumbr.es.">\n');
  const items = [...scenes].sort((a, b) => a.name.localeCompare(b.name, 'es')).map((s) => `    <li><a href="/${s.id}/">${esc(s.name)}</a><span>${esc(s.region)}</span></li>`).join('\n');
  const body = `  <p>Elige dónde quieres encender la lumbre.</p>\n  <ul class="places">\n${items}\n  </ul>\n` + (propose ? `  <h2>¿Echas de menos un lugar?</h2>\n  <p>Dinos cuál y por qué es especial para ti: <a href="${esc(propose)}">${esc(legal.email)}</a>.</p>\n` : '');
  await mkdir('dist/lugares', { recursive: true });
  await writeFile('dist/lugares/index.html', doc.split('{{TITLE}}').join('Lugares').split('{{CANONICAL}}').join(esc(`${site}/lugares/`)).split('{{BODY}}').join(body));
}
const legalUrls = hasLegal ? ['/aviso-legal/', '/privacidad/'] : [];
const urls = ['/', '/lugares/', ...scenes.map((s) => `/${s.id}/`), ...legalUrls].map((u) => `  <url><loc>${site}${u}</loc></url>`).join('\n');
await writeFile('dist/sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`);
await writeFile('dist/robots.txt', `User-agent: *\nAllow: /\nSitemap: ${site}/sitemap.xml\n`);
console.log(`dist/ listo: ${scenes.length} paisajes.`);
