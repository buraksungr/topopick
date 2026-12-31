// index.html (Türkçe) ve js/lang sözlüklerinden dil sayfalarını, rehberleri, sitemap.xml ve robots.txt'yi üretir: node tools/build.mjs
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath, pathToFileURL } from 'node:url';
import { LANGS } from '../js/i18n.js';

// Alan adı değişince yalnızca burası değişir (sonra node tools/build.mjs)
export const SITE = 'https://topopick.com/';
// Eski github.io linkleri http adresine düşer; uydu anahtarı ve "Linki kopyala" https ister
const HTTPS = `<script>if (location.protocol === 'http:' && location.hostname === '${new URL(SITE).hostname}') location.replace('https:' + location.href.slice(5));</script>`;
export const root = fileURLToPath(new URL('..', import.meta.url));
const read = p => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
const OG = { tr: 'tr_TR', en: 'en_GB', es: 'es_ES', de: 'de_DE', fr: 'fr_FR', it: 'it_IT', pt: 'pt_BR' };
const GUIDES = [
  { slug: 'haritadan-dwg-nasil-alinir', h: 'Haritadan DWG nasıl alınır', title: 'Haritadan DWG Nasıl Alınır? Ücretsiz Yöntem | TopoPick', desc: 'Haritadan alan seçip eş yükselti eğrilerini, binaları ve yolları ücretsiz DWG olarak indirme. Koordinat, ölçek ve AutoCAD ayarları adım adım.' },
  { slug: 'topografya-maketi-nasil-yapilir', h: 'Topografya maketi nasıl yapılır', title: 'Topografya Maketi Nasıl Yapılır? Ölçek ve Kesim | TopoPick', desc: 'Topografya maketi için ölçek, karton kalınlığı ve katman hesabı. Eğrileri lazer kesime hazırlama, numaralama ve yapıştırma sırası.' },
  { slug: 'sketchup-topografya-nasil-yapilir', h: 'SketchUp’ta topografya nasıl yapılır', title: 'SketchUp’ta Topografya Nasıl Yapılır? 2 Yöntem | TopoPick', desc: 'SketchUp’ta arazi oluşturmanın iki yolu: hazır .dae modelini içe aktarmak ya da eş yükselti eğrilerinden From Contours ile yüzey kurmak.' }
].map(g => ({ ...g, path: `rehber/${g.slug}/` }));
const home = l => l === 'tr' ? '' : l + '/', text = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;'), attr = s => text(s).replace(/"/g, '&quot;');
const alternates = tag => [...Object.keys(LANGS).map(l => [l, home(l)]), ['x-default', home('en')]].map(([l, p]) => `<${tag} rel="alternate" hreflang="${l}" href="${SITE + p}"${tag === 'link' ? '' : '/'}>`);
const between = (s, name, body) => { const re = new RegExp(`(<!-- ${name} -->)[\\s\\S]*?(<!-- /${name} -->)`); if (!re.test(s)) throw Error('işaret yok: ' + name); return s.replace(re, (_, a, b) => a + body + b); };

const seo = ({ lang, title, desc, url, type, extra = [] }) => '\n' + [
  `<title>${text(title)}</title>`, `<meta name="description" content="${attr(desc)}">`, `<link rel="canonical" href="${url}">`,
  `<meta property="og:type" content="${type}">`, `<meta property="og:site_name" content="TopoPick">`, `<meta property="og:locale" content="${OG[lang]}">`, `<meta property="og:url" content="${url}">`, `<meta property="og:title" content="${attr(title)}">`, `<meta property="og:description" content="${attr(desc)}">`,
  `<meta property="og:image" content="${SITE}assets/paylasim.jpg">`, `<meta property="og:image:type" content="image/jpeg">`, `<meta property="og:image:width" content="1200">`, `<meta property="og:image:height" content="630">`,
  `<meta name="twitter:card" content="summary_large_image">`, `<meta name="twitter:title" content="${attr(title)}">`, `<meta name="twitter:description" content="${attr(desc)}">`, `<meta name="twitter:image" content="${SITE}assets/paylasim.jpg">`, ...extra].join('\n') + '\n';
const homeSeo = (lang, d) => { const url = SITE + home(lang); return seo({ lang, title: d.h_title, desc: d.h_desc, url, type: 'website', extra: [...alternates('link'),
  `<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@type': 'WebApplication', name: 'TopoPick', url, description: d.h_desc, inLanguage: lang, applicationCategory: 'DesignApplication', operatingSystem: 'Any', browserRequirements: 'JavaScript, WebGL', isAccessibleForFree: true, offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' }, image: SITE + 'assets/paylasim.jpg' }).replace(/</g, '\\u003c')}</script>`] }); };

/** Türkçe sayfanın işaretli metinlerini çevirir ve bir klasör aşağı taşır */
function translate(src, lang, d) {
  const T = k => { if (!d[k]) throw Error(`${lang}: ${k} yok`); return d[k]; };
  let s = src.replace(/<!-- tr -->[\s\S]*?<!-- \/tr -->\n?/g, '').replace('<html lang="tr">', `<html lang="${lang}">`).replace('<span aria-hidden="true">TR</span>', `<span aria-hidden="true">${lang.toUpperCase()}</span>`);
  s = s.replace(/(<(\w+)[^>]*?) data-i18n-html="(\w+)">[\s\S]*?<\/\2>/g, (_, a, tag, k) => `${a}>${T(k)}</${tag}>`);
  s = s.replace(/<\w+[^>]*? data-i18n-at="[^"]+"[^>]*>/g, tag => { for (const p of tag.match(/data-i18n-at="([^"]+)"/)[1].split(',')) { const [a, k] = p.split(':'); tag = tag.replace(new RegExp(` ${a}="[^"]*"`), () => ` ${a}="${attr(T(k))}"`); } return tag.replace(/ data-i18n-at="[^"]+"/, ''); });
  s = s.replace(/(<\w+[^>]*?) data-i18n="(\w+)"([^>]*>)[^<]*/g, (_, a, k, b) => a + b + text(T(k)));
  return s.replace(/ (href|src)="(assets|css|js)\//g, ' $1="../$2/').replaceAll('"./vendor/', '"../vendor/');
}
const guidePage = g => `<!doctype html>
<html lang="tr">
<head>
<meta charset="utf-8">
${HTTPS}
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">${seo({ lang: 'tr', title: g.title, desc: g.desc, url: SITE + g.path, type: 'article' })}<meta name="theme-color" content="#F7F5F0">
<link rel="icon" href="../../assets/icon.svg" type="image/svg+xml">
<link rel="icon" href="../../assets/icon-192.png" type="image/png" sizes="192x192">
<link rel="apple-touch-icon" href="../../assets/icon-192.png">
<link rel="stylesheet" href="../../css/style.css">
<script type="module">import { startBackground } from '../../js/bg.js'; startBackground(document.querySelector('#bg'));</script>
</head>
<body>
<canvas id="bg" aria-hidden="true"></canvas>
<header class="g-top"><a href="../../" lang="en">TOPOPICK</a><a class="btn" href="../../#harita">Haritayı aç <span class="arrow" aria-hidden="true">→</span></a></header>
<main class="frame">
  <article>
    <header class="g-head"><span class="tag">[ Rehber ]</span><h1>${g.h}</h1><p>${/<!-- giriş: ([\s\S]*?) -->/.exec(read(`tools/rehber/${g.slug}.html`))[1]}</p></header>
    <div class="prose">
${read(`tools/rehber/${g.slug}.html`).replace(/<!-- giriş:[\s\S]*?-->\n/, '').trimEnd()}
    </div>
  </article>
  <section class="cta"><h2>Alanını seç, dosyanı indir.</h2><a class="btn btn-dark" href="../../#harita">Topografyanı oluştur <span class="arrow" aria-hidden="true">→</span></a></section>
  <nav class="guides" aria-labelledby="rehber"><span class="tag" id="rehber">[ Öbür rehberler ]</span><ul>${GUIDES.filter(x => x !== g).map(x => `<li><a href="../${x.slug}/">${x.h}</a></li>`).join('')}</ul></nav>
</main>
</body>
</html>
`;

/** {dosya yolu: içerik} */
export async function build() {
  const out = {}, dict = {}; for (const l in LANGS) dict[l] = (await import(`../js/lang/${l}.js`)).default;
  const src = between(between(read('index.html'), 'https', HTTPS), 'guides', GUIDES.map(g => `<li><a href="${g.path}">${g.h}</a></li>`).join(''));
  for (const l in LANGS) { const s = between(src, 'seo', homeSeo(l, dict[l])); out[home(l) + 'index.html'] = l === 'tr' ? s : translate(s, l, dict[l]); }
  for (const g of GUIDES) out[g.path + 'index.html'] = guidePage(g);
  const alt = alternates('xhtml:link').join('');
  out['sitemap.xml'] = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${[...Object.keys(LANGS).map(l => `<url><loc>${SITE + home(l)}</loc>${alt}</url>`), ...GUIDES.map(g => `<url><loc>${SITE + g.path}</loc></url>`)].join('\n')}\n</urlset>\n`;
  out['robots.txt'] = `User-agent: *\nAllow: /\n\nSitemap: ${SITE}sitemap.xml\n`;
  return out;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) for (const [p, s] of Object.entries(await build())) { const f = path.join(root, p); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, s); console.log(p); }
