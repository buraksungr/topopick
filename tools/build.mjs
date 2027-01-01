// index.html (Türkçe), js/lang, tools/metin, tools/rehber ve tools/harita.mjs'ten bütün sayfaları, sitemap.xml ve robots.txt'yi üretir: node tools/build.mjs
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath, pathToFileURL } from 'node:url';
import { LANGS } from '../js/i18n.js';
import { ILLER } from './harita.mjs';

// Alan adı değişince yalnızca burası değişir (sonra node tools/build.mjs)
export const SITE = 'https://topopick.com/';
const REPO = 'https://github.com/buraksungr/topopick', ISSUES = REPO + '/issues';
// Sayfaların son içerik değişikliği (sitemap'te lastmod): metin değişince elle güncelle
const MOD = '2026-12-31', MOD_GIZLILIK = '2027-01-01';
// Ziyaret sayacı: build() her sayfaya </body> öncesinde bir kez koyar. Token gizli değildir. spa: false, harita adresi güncellerken yeniden sayılmasın diye
export const SAYAC = `<!-- Cloudflare Web Analytics --><script type='module' src='https://static.cloudflareinsights.com/beacon.min.js' data-cf-beacon='{"token": "be21fde8aa0f4d2ca25d3e5cf47b4907", "spa": false}'></script><!-- End Cloudflare Web Analytics -->`;
const sayac = s => s.replace(/(<!-- Cloudflare Web Analytics -->.*\n)*<\/body>/, () => SAYAC + '\n</body>');
// Eski github.io linkleri http adresine düşer; uydu anahtarı ve "Linki kopyala" https ister
const HTTPS = `<script>if (location.protocol === 'http:' && location.hostname === '${new URL(SITE).hostname}') location.replace('https:' + location.href.slice(5));</script>`;
// İkon değişince sürümü artır: tarayıcı eski ikonu önbellekten göstermesin
const ICON = 2, icons = b => `\n<link rel="icon" href="${b}favicon.ico?v=${ICON}" sizes="16x16 32x32 48x48">\n<link rel="icon" href="${b}assets/icon.svg?v=${ICON}" type="image/svg+xml">\n<link rel="icon" href="${b}assets/icon-192.png?v=${ICON}" type="image/png" sizes="192x192">\n<link rel="apple-touch-icon" href="${b}assets/apple-touch-icon.png?v=${ICON}" sizes="180x180">\n<link rel="manifest" href="${b}site.webmanifest?v=${ICON}">\n`;
export const root = fileURLToPath(new URL('..', import.meta.url));
const read = p => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
const OG = { tr: 'tr_TR', en: 'en_GB', es: 'es_ES', de: 'de_DE', fr: 'fr_FR', it: 'it_IT', pt: 'pt_BR' };
const GUIDES = [
  { slug: 'haritadan-dwg-nasil-alinir', h: 'Haritadan DWG nasıl alınır', title: 'Haritadan DWG Nasıl Alınır? Ücretsiz Yöntem | TopoPick', desc: 'Haritadan alan seçip eş yükselti eğrilerini, binaları ve yolları ücretsiz DWG olarak indirme. Koordinat, ölçek ve AutoCAD ayarları adım adım.' },
  { slug: 'topografya-maketi-nasil-yapilir', h: 'Topografya maketi nasıl yapılır', title: 'Topografya Maketi Nasıl Yapılır? Ölçek ve Kesim | TopoPick', desc: 'Topografya maketi için ölçek, karton kalınlığı ve katman hesabı. Eğrileri lazer kesime hazırlama, numaralama ve yapıştırma sırası.' },
  { slug: 'sketchup-topografya-nasil-yapilir', h: 'SketchUp’ta topografya nasıl yapılır', title: 'SketchUp’ta Topografya Nasıl Yapılır? 2 Yöntem | TopoPick', desc: 'SketchUp’ta arazi oluşturmanın iki yolu: hazır .dae modelini içe aktarmak ya da eş yükselti eğrilerinden From Contours ile yüzey kurmak.' },
  { slug: 'topografya-haritasi-nasil-okunur', h: 'Topografya haritası nedir, nasıl okunur?', title: 'Topografya Haritası Nedir, Nasıl Okunur? | TopoPick', desc: 'Eş yükselti eğrisi, eğri aralığı, ana eğri ve kot nasıl okunur? Tepe, vadi, sırt ve eğimi haritadan ayırt etme, örnek harita ve kesitle.', img: 'egriler' },
  { slug: 'topografya-haritasi-renkleri', h: 'Topografya haritası renkleri ne anlama gelir?', title: 'Topografya Haritası Renkleri Ne Anlama Gelir? | TopoPick', desc: 'Yükselti, topografik pafta ve eğim haritasında yeşil, sarı, kahverengi ve mavinin anlamı. Neden her yeşil orman değildir, lejand nasıl okunur?', img: 'egim' },
  { slug: 'yukselti-haritasi-nasil-cikarilir', h: 'Yükselti haritası nasıl çıkarılır?', title: 'Yükselti Haritası Nasıl Çıkarılır? 3 Yöntem | TopoPick', desc: 'Bir alanın yükselti haritasını ücretsiz çıkarmanın üç yolu: TopoPick ile eğrili harita, QGIS ile renk basamakları, eğrilerin arasını boyamak.', img: 'sonuc-paneli' },
  { slug: 'autocad-es-yukselti-egrisi-aktarma', h: 'AutoCAD’e eş yükselti eğrisi nasıl aktarılır?', title: 'AutoCAD’e Eş Yükselti Eğrisi Nasıl Aktarılır? | TopoPick', desc: 'Kotlu eğrileri DWG olarak alıp AutoCAD projesine ekleme: birim, XREF, koordinat, kot kontrolü, katman düzeni ve Civil 3D’de yüzey.', img: 'dwg-onizleme' }
].map(g => ({ ...g, path: `rehber/${g.slug}/`, img: g.img || { 'haritadan-dwg-nasil-alinir': 'dwg-onizleme', 'topografya-maketi-nasil-yapilir': 'maket', 'sketchup-topografya-nasil-yapilir': 'uc-boyut' }[g.slug] }));
const dict = {}, metin = {}; for (const l in LANGS) { dict[l] = (await import(`../js/lang/${l}.js`)).default; metin[l] = (await import(`./metin/${l}.mjs`)).default; }
// Hakkında ve Gizlilik adresleri
const INFO = { about: l => l === 'tr' ? 'hakkinda/' : l + '/about/', privacy: l => l === 'tr' ? 'gizlilik/' : l + '/privacy/' };
const home = l => l === 'tr' ? '' : l + '/', text = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;'), attr = s => text(s).replace(/"/g, '&quot;');
const alternates = (tag, at = home) => [...Object.keys(LANGS).map(l => [l, at(l)]), ['x-default', at('en')]].map(([l, p]) => `<${tag} rel="alternate" hreflang="${l}" href="${SITE + p}"${tag === 'link' ? '' : '/'}>`);
const between = (s, name, body) => { const re = new RegExp(`(<!-- ${name} -->)[\\s\\S]*?(<!-- /${name} -->)`); if (!re.test(s)) throw Error('işaret yok: ' + name); return s.replace(re, (_, a, b) => a + body + b); };

const jsonld = o => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, '\\u003c')}</script>`, ORG = { '@type': 'Organization', '@id': SITE + '#org', name: 'TopoPick', url: SITE, logo: { '@type': 'ImageObject', url: SITE + 'assets/icon-512.png', width: 512, height: 512 }, sameAs: [REPO] };
const crumbs = (...L) => ({ '@type': 'BreadcrumbList', itemListElement: L.map(([name, p], i) => ({ '@type': 'ListItem', position: i + 1, name, item: SITE + p })) });
const seo = ({ lang, title, desc, url, type, img, extra = [] }) => '\n' + [
  `<title>${text(title)}</title>`, `<meta name="description" content="${attr(desc)}">`, `<link rel="canonical" href="${url}">`,
  `<meta property="og:type" content="${type}">`, `<meta property="og:site_name" content="TopoPick">`, `<meta property="og:locale" content="${OG[lang]}">`, `<meta property="og:url" content="${url}">`, `<meta property="og:title" content="${attr(title)}">`, `<meta property="og:description" content="${attr(desc)}">`,
  ...(img ? [`<meta property="og:image" content="${SITE + img}">`] : [`<meta property="og:image" content="${SITE}assets/paylasim.jpg">`, `<meta property="og:image:type" content="image/jpeg">`, `<meta property="og:image:width" content="1200">`, `<meta property="og:image:height" content="630">`]),
  `<meta name="twitter:card" content="summary_large_image">`, `<meta name="twitter:title" content="${attr(title)}">`, `<meta name="twitter:description" content="${attr(desc)}">`, `<meta name="twitter:image" content="${SITE + (img || 'assets/paylasim.jpg')}">`, ...extra].join('\n') + '\n';
const homeSeo = (lang, d) => { const url = SITE + home(lang); return seo({ lang, title: d.h_title, desc: d.h_desc, url, type: 'website', extra: [...alternates('link'),
  jsonld({ '@context': 'https://schema.org', '@graph': [{ '@type': 'WebSite', '@id': SITE + '#site', name: 'TopoPick', url: SITE, inLanguage: Object.keys(LANGS), publisher: { '@id': ORG['@id'] } }, ORG,
    { '@type': 'WebApplication', name: 'TopoPick', url, description: d.h_desc, inLanguage: lang, applicationCategory: 'DesignApplication', operatingSystem: 'Any', browserRequirements: 'JavaScript, WebGL', isAccessibleForFree: true, offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' }, image: SITE + 'assets/paylasim.jpg', publisher: { '@id': ORG['@id'] } }] })] }); };

/** Türkçe sayfanın işaretli metinlerini çevirir ve bir klasör aşağı taşır */
function translate(src, lang, d) {
  const T = k => { if (!d[k]) throw Error(`${lang}: ${k} yok`); return d[k]; };
  let s = src.replace(/<!-- tr -->[\s\S]*?<!-- \/tr -->\n?/g, '').replace('<html lang="tr">', `<html lang="${lang}">`).replace('<span aria-hidden="true">TR</span>', `<span aria-hidden="true">${lang.toUpperCase()}</span>`);
  s = s.replace(/(<(\w+)[^>]*?) data-i18n-html="(\w+)">[\s\S]*?<\/\2>/g, (_, a, tag, k) => `${a}>${T(k)}</${tag}>`);
  s = s.replace(/<\w+[^>]*? data-i18n-at="[^"]+"[^>]*>/g, tag => { for (const p of tag.match(/data-i18n-at="([^"]+)"/)[1].split(',')) { const [a, k] = p.split(':'); tag = tag.replace(new RegExp(` ${a}="[^"]*"`), () => ` ${a}="${attr(T(k))}"`); } return tag.replace(/ data-i18n-at="[^"]+"/, ''); });
  s = s.replace(/(<\w+[^>]*?) data-i18n="(\w+)"([^>]*>)[^<]*/g, (_, a, k, b) => a + b + text(T(k)));
  return s.replace(/ (href|src)="(assets\/|css\/|js\/|favicon|site\.|[a-z]{2}\/(?:about|privacy)\/)/g, ' $1="../$2').replaceAll('"./vendor/', '"../vendor/');
}
const li = (up, L, cur) => L.filter(x => x !== cur).map(x => `<li><a href="${up + x.path}">${x.h}</a></li>`).join('');
const CITIES = ILLER.map(c => ({ ...c, path: `harita/${c.slug}/`, h: `${c.ad} topografya haritası` }));
const footNav = (l, up) => { const n = metin[l].nav; return `<p class="f-nav"><a href="${up + INFO.about(l)}">${n.about}</a> <a href="${up + INFO.privacy(l)}">${n.privacy}</a> <a href="${ISSUES}">${n.contact}</a></p>`; };
const KAYNAK = 'Harita verisi: © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> katkıcıları, © OpenMapTiles; yükseklik: Terrain Tiles, USGS, NOAA.';
const figure = (src, w, h, alt, cap, eager) => `<figure><img src="${src}" width="${w}" height="${h}" alt="${attr(alt)}"${eager ? ' fetchpriority="high"' : ' loading="lazy"'} decoding="async"><figcaption>${cap}</figcaption></figure>`;
/** Ana sayfa dışındaki bütün sayfaların kabuğu */
function shell({ lang = 'tr', path: p, title, desc, h, lead, body, tag, type = 'website', img, ld, extra = [], nav = '', cta = true, robots }) {
  const up = '../'.repeat(p.split('/').length - 1) || '/', n = metin[lang].nav, d = dict[lang], H = up + home(lang), [ct, cb] = lang === 'tr' ? ['Alanını seç, dosyanı indir.', 'Topografyanı oluştur'] : [d.h_cta, d.h_create];
  return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
${HTTPS}
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">${robots ? `\n<title>${text(title)}</title>\n<meta name="robots" content="${robots}">\n` : seo({ lang, title, desc, url: SITE + p, type, img, extra: [...extra, ...(ld ? [jsonld({ '@context': 'https://schema.org', '@graph': ld })] : [])] })}<meta name="theme-color" content="#F7F5F0">
${icons(up)}
<link rel="stylesheet" href="${up}css/style.css">
<script type="module">import { startBackground } from '${up}js/bg.js'; startBackground(document.querySelector('#bg'));</script>
</head>
<body>
<canvas id="bg" aria-hidden="true"></canvas>
<header class="g-top"><a href="${H}" lang="en">TOPOPICK</a><a class="btn" href="${H}#harita">${n.open} <span class="arrow" aria-hidden="true">→</span></a></header>
<main class="frame">
  <article>
    <header class="g-head"><span class="tag">[ ${tag} ]</span><h1>${h}</h1><p>${lead}</p></header>
    <div class="prose">
${body}
    </div>
  </article>${cta ? `
  <section class="cta"><h2>${ct}</h2><a class="btn btn-dark" href="${H}#harita">${cb} <span class="arrow" aria-hidden="true">→</span></a></section>` : ''}${nav}
  <footer>${footNav(lang, up)}<p>${lang === 'tr' ? KAYNAK : ''}</p></footer>
</main>
</body>
</html>
`.replace('<p></p></footer>', '</footer>');
}
const navs = (up, g, c) => `
  <nav class="guides" aria-labelledby="rehber"><span class="tag" id="rehber">[ ${g ? 'Öbür rehberler' : 'Rehberler'} ]</span><ul>${li(up, GUIDES, g)}</ul></nav>
  <nav class="guides iller" aria-labelledby="iller"><span class="tag" id="iller">[ ${c ? 'Öbür iller' : 'İllerin topografya haritaları'} ]</span><ul>${CITIES.filter(x => x !== c).map(x => `<li><a href="${up + x.path}">${x.ad}</a></li>`).join('')}</ul></nav>`;
const article = (g, img) => ({ '@type': 'Article', headline: g.h, description: g.desc, inLanguage: 'tr', mainEntityOfPage: SITE + g.path, image: SITE + img, datePublished: MOD, dateModified: MOD, author: ORG, publisher: ORG });
function guidePage(g) {
  const src = read(`tools/rehber/${g.slug}.html`), img = `assets/rehber/${g.img}.webp`;
  const body = src.replace(/<!-- giriş:[\s\S]*?-->\n/, '').trimEnd().replace(/\{\{([\w-]+)\|([^|]+)\|([^}]+)\}\}/g, (_, f, alt, cap) => figure(`../../assets/rehber/${f}.webp`, 1200, 750, alt, cap));
  return shell({ ...g, type: 'article', tag: 'Rehber', lead: /<!-- giriş: ([\s\S]*?) -->/.exec(src)[1], body, img, ld: [article(g, img), crumbs(['TopoPick', ''], [g.h, g.path])], nav: navs('../../', g) });
}
function cityPage(c) {
  const [lat, lng, wh, iv] = c.alan.split(','), [w, h] = wh.split('x').map(v => (v / 1000).toLocaleString('tr')), n = v => v.toLocaleString('tr'), img = `assets/harita/${c.slug}.webp`, row = (a, b) => `<tr><th scope="row">${a}</th><td>${b}</td></tr>`;
  const open = `<p><a class="btn" href="../../#harita=${c.alan}">Bu alanı haritada aç <span class="arrow" aria-hidden="true">→</span></a></p>`;
  const body = `      ${figure('../../' + img, 1200, 800, c.alt, `${c.ad}, ${c.yer}. Turuncu çerçeve ${w} × ${h} km, eğri aralığı ${iv} m. ${KAYNAK}`, true)}
      ${open}
      <h2>${c.yer}</h2>
      <table class="kot">${row('En düşük kot', `${n(c.kot[0])} m`)}${row('En yüksek kot', `${n(c.kot[1])} m`)}${row('Kot farkı', `${n(c.kot[1] - c.kot[0])} m`)}${row('Gösterilen alan', `${w} × ${h} km`)}${row('Eğri aralığı', `${iv} m`)}${row('Alanın merkezi', `${lat}, ${lng}`)}</table>
${c.p.map(p => `      <p>${p}</p>`).join('\n')}
      <h2>Bu alanda ne denemeli?</h2>
      <p>${c.ipucu}</p>
      <p>Düğme aynı çerçeveyi eğrileriyle açar. Oradan ölçekli PDF, katmanlı DWG, SketchUp modeli ya da 3D görsel indirebilir, çerçeveyi kaydırıp kendi proje alanına geçebilirsin. Eğrilere yeni başlıyorsan önce <a href="../../rehber/topografya-haritasi-nasil-okunur/">topografya haritası nasıl okunur</a> rehberine bak.</p>
      <p class="note">Kotlar, seçilen çerçevenin içindeki yükseklik verisinden Aralık 2026’da ölçüldü; ilin en düşük ya da en yüksek noktası değildir. Veri yaklaşık 30 m hassasiyetlidir ve resmî ölçüm yerine geçmez.</p>`;
  return shell({ ...c, tag: 'İl haritaları', body, img, ld: [crumbs(['TopoPick', ''], [c.h, c.path])], nav: navs('../../', null, c) });
}
function infoPage(kind, l) {
  const m = metin[l], x = m[kind], up = '../'.repeat(INFO[kind](l).split('/').length - 1), fill = s => s.replace('{repo}', REPO).replace('{issues}', ISSUES).replace('{privacy}', up + INFO.privacy(l));
  const body = x.body.map(([h, L]) => `      <h2>${h}</h2>\n` + L.map(p => Array.isArray(p) ? `      <ul>${p.map(q => `<li>${fill(q)}</li>`).join('')}</ul>` : `      <p>${fill(p)}</p>`).join('\n')).join('\n') + `\n      <p class="langs">${Object.entries(LANGS).filter(([k]) => k !== l).map(([k, n]) => `<a href="${up + INFO[kind](k)}" lang="${k}" hreflang="${k}">${n}</a>`).join(' ')}</p>`;
  return shell({ lang: l, path: INFO[kind](l), title: x.title, desc: x.desc, h: x.h, lead: x.lead, tag: m.nav[kind], body, extra: alternates('link', INFO[kind]), nav: l === 'tr' ? navs(up) : '' });
}
/** Bulunamayan her adreste bu sayfa açılır; yollar kökten başlar */
const notFound = () => shell({ path: '404.html', title: 'Sayfa bulunamadı | TopoPick', robots: 'noindex', h: 'Sayfa bulunamadı', tag: '404', lead: 'Aradığın adres yok ya da taşınmış. Haritaya buradan geçebilirsin.', body: `      <p><a class="btn" href="/#harita">Haritayı aç <span class="arrow" aria-hidden="true">→</span></a></p>
      <p lang="en">This page does not exist. <a href="/en/">Go to the English home page</a>.</p>
      <p class="langs">${Object.entries(LANGS).map(([k, n]) => `<a href="/${home(k)}" lang="${k}" hreflang="${k}">${n}</a>`).join(' ')}</p>`, nav: navs('/'), cta: false });
const topo = l => { const m = metin[l].topo; return `<section class="topo"><div><span class="tag">[ 05 / ${m.tag} ]</span><h2>${m.h}</h2>${m.p.map(p => `<p>${p}</p>`).join('')}</div><div><h3>${m.faqh}</h3><dl>${m.faq.map(([q, a]) => `<dt>${q}</dt><dd>${a}</dd>`).join('')}</dl></div></section>`; };

/** {dosya yolu: içerik} */
export async function build() {
  const out = {}, src = between(between(between(between(read('index.html'), 'https', HTTPS), 'icons', icons('')), 'guides', li('', GUIDES)), 'iller', CITIES.map(c => `<li><a href="${c.path}">${c.ad}</a></li>`).join(''));
  for (const l in LANGS) { const s = between(between(between(src, 'seo', homeSeo(l, dict[l])), 'topo', topo(l)), 'fnav', footNav(l, '')); out[home(l) + 'index.html'] = l === 'tr' ? s : translate(s, l, dict[l]); }
  for (const g of GUIDES) out[g.path + 'index.html'] = guidePage(g);
  for (const c of CITIES) out[c.path + 'index.html'] = cityPage(c);
  for (const k in INFO) for (const l in LANGS) out[INFO[k](l) + 'index.html'] = infoPage(k, l);
  out['404.html'] = notFound();
  for (const p in out) out[p] = sayac(out[p]);
  const url = (p, alt = '', mod = MOD) => `<url><loc>${SITE + p}</loc><lastmod>${mod}</lastmod>${alt}</url>`, all = (at, mod) => { const alt = alternates('xhtml:link', at).join(''); return Object.keys(LANGS).map(l => url(at(l), alt, mod)); };
  out['sitemap.xml'] = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${[...all(home), ...GUIDES.map(g => url(g.path)), ...CITIES.map(c => url(c.path)), ...all(INFO.about), ...all(INFO.privacy, MOD_GIZLILIK)].join('\n')}\n</urlset>\n`;
  out['robots.txt'] = `User-agent: *\nAllow: /\n\nSitemap: ${SITE}sitemap.xml\n`;
  return out;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) for (const [p, s] of Object.entries(await build())) { const f = path.join(root, p); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, s); console.log(p); }
