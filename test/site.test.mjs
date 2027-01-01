import test from 'node:test';
import assert from 'node:assert/strict';
import fs, { readFileSync, readdirSync } from 'node:fs';
import { build, SITE, SAYAC } from '../tools/build.mjs';
import { ILLER } from '../tools/harita.mjs';
import { LANGS } from '../js/i18n.js';
import { rankPlaces } from '../js/search.js';
import { areaAt, readLink, writeLink, labelSpots } from '../js/geo.js';

const file = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const dicts = Object.fromEntries(await Promise.all(Object.keys(LANGS).map(async l => [l, (await import(`../js/lang/${l}.js`)).default])));

test('dil: bütün sözlüklerde aynı anahtarlar ve aynı yer tutucular', () => {
  const vars = s => (s.match(/\{\w+\}/g) || []).sort().join();
  for (const [l, d] of Object.entries(dicts)) {
    for (const [k, v] of Object.entries(dicts.tr)) { assert.ok(d[k], `${l}: ${k} yok`); if (k !== 'slopeof') assert.equal(vars(d[k]), vars(v), `${l}: ${k}`); }
    if (l !== 'tr') assert.deepEqual(Object.keys(d).sort(), Object.keys(dicts.en).sort(), l);
  }
});
test('dil: kullanılan her anahtar sözlükte var', () => {
  const html = file('index.html'), keys = [...html.matchAll(/data-i18n(?:-html)?="(\w+)"/g)].map(m => m[1]);
  for (const m of html.matchAll(/data-i18n-at="([^"]+)"/g)) for (const p of m[1].split(',')) keys.push(p.split(':')[1]);
  for (const k of keys) assert.ok(dicts.en[k], 'index.html: ' + k);
  for (const f of readdirSync(new URL('../js', import.meta.url)).filter(f => f.endsWith('.js'))) for (const m of file('js/' + f).matchAll(/\b(?:t|say)\('(\w+)'[,)]/g)) assert.ok(dicts.en[m[1]], `${f}: ${m[1]}`);
});
test('sayfalar: güncel, metni hazır, canonical ve hreflang karşılıklı', async () => {
  const P = await build(), homes = Object.keys(LANGS).map(l => [l, l === 'tr' ? '' : l + '/']);
  for (const [p, s] of Object.entries(P)) assert.equal(file(p).replace(/\r\n/g, '\n'), s, p + ' eski: node tools/build.mjs çalıştır');
  for (const [l, h] of homes) { const s = P[h + 'index.html']; assert.match(s, new RegExp(`<html lang="${l}">`)); assert.ok(s.includes(`rel="canonical" href="${SITE + h}"`)); assert.ok(s.includes(`hreflang="x-default" href="${SITE}en/"`)); for (const [k, v] of homes) assert.ok(s.includes(`hreflang="${k}" href="${SITE + v}"`)); if (l !== 'tr') { assert.ok(s.includes(dicts[l].h_head)); assert.ok(!s.includes('data-i18n')); }
    const ld = LD(s); for (const k of ['WebSite', 'Organization', 'WebApplication']) assert.ok(ld.some(x => x['@type'] === k)); assert.equal(ld.at(-1).inLanguage, l); assert.ok(s.includes('class="topo"')); }
  assert.ok(P['index.html'].includes('<title>Topografya Haritası İndir: DWG, PDF, SketchUp | TopoPick</title>')); for (const w of [/haritadan DWG alma/i, /eş yükselti eğrisi/i, /ücretsiz/i]) assert.match(/name="description" content="([^"]+)"/.exec(P['index.html'])[1], w);
});
const LD = s => JSON.parse(/ld\+json">([\s\S]*?)<\/script>/.exec(s)[1])['@graph'];
test('sayfalar: başlık, açıklama ve canonical her sayfada kendine ait; görseller ve iç bağlantılar var; sitemap tam', async () => {
  const P = await build(), pages = Object.entries(P).filter(([p]) => p.endsWith('.html')), seen = new Set(), has = p => p in P || fs.existsSync(new URL('../' + p, import.meta.url));
  for (const [p, s] of pages) {
    assert.equal((s.match(/<h1/g) || []).length, 1, p); assert.ok(s.includes('favicon.ico?v=') && s.includes('site.webmanifest?v='), p); if (p === '404.html') { assert.ok(s.includes('noindex')); continue; }
    const url = SITE + p.replace('index.html', ''), T = /<title>([^<]+)/.exec(s)[1], D = /name="description" content="([^"]+)/.exec(s)[1]; assert.ok(s.includes(`rel="canonical" href="${url}"`), p); for (const k of [T, D]) { assert.ok(!seen.has(k), p + ' yinelenen: ' + k); seen.add(k); } assert.ok(D.length <= 170 && T.length <= 70, `${p} ${T.length} ${D.length}`);
    assert.ok(P['sitemap.xml'].includes(`<loc>${url}</loc><lastmod>20`), p);
  }
  for (const [p, s] of pages) {
    for (const [, u] of s.matchAll(/ (?:href|src)="([^"#]*)[^"]*"/g)) { if (!u || /^(https?|mailto):/.test(u)) continue; let f = new URL(u.replace(/\?.*/, ''), 'http://x/' + p).pathname.slice(1); if (f === '' || f.endsWith('/')) f += 'index.html'; assert.ok(has(f), `${p}: kırık bağlantı ${u}`); }
    for (const [i] of s.matchAll(/<img[^>]*>/g)) assert.ok(/ alt="[^"]{15,}"/.test(i) && / width="\d+"/.test(i) && / height="\d+"/.test(i), p + i);
  }
  for (const [p, s] of pages.filter(([p]) => p.startsWith('rehber/'))) { const L = LD(s), a = L.find(x => x['@type'] === 'Article'); assert.ok(a?.headline && a.datePublished && L.some(x => x['@type'] === 'BreadcrumbList'), p); assert.ok(s.includes('assets/rehber/'), p + ' görselsiz'); assert.ok(!/aggregateRating|"Review"/.test(s)); }
  const il = ILLER.map(c => c.p.join(' ')); assert.equal(ILLER.length, 10); for (const c of ILLER) { const l = readLink('#harita=' + c.alan); assert.ok(l && l.interval === +c.alan.split(',')[3], c.slug); assert.ok(c.kot[1] > c.kot[0]); } assert.equal(new Set(il).size, 10);
});
test('metinler: ana sayfa, hakkında ve gizlilik 7 dilde aynı yapıda', async () => {
  const shape = x => Array.isArray(x) ? x.map(shape) : typeof x === 'string' ? '' : Object.fromEntries(Object.entries(x).filter(([k]) => k !== 'faq').map(([k, v]) => [k, shape(v)])), M = {}; for (const l in LANGS) M[l] = (await import(`../tools/metin/${l}.mjs`)).default;
  for (const l in LANGS) { assert.deepEqual(shape(M[l]), shape(M.tr), l); assert.equal(M[l].topo.faq.length, 5); for (const k of ['tp-konum', 'tp-stil', 'tp-pafta', 'tp-3d', 'Esri', 'EOX', 'Photon', 'Nominatim', 'Mapterhorn', 'OpenFreeMap']) assert.ok(JSON.stringify(M[l].privacy).includes(k), l + ' ' + k); }
});
test('dış kod yok: ziyaret sayacı dışında betik, stil ve font yalnızca sitenin kendisinden', async () => {
  const P = await build(); for (const [p, s] of Object.entries(P)) if (p.endsWith('.html')) assert.ok(!/<(script|link rel="(stylesheet|preload)")[^>]* (src|href)=["']https?:/.test(s.replace(SAYAC, '')), p);
  for (const f of fs.readdirSync(new URL('../js', import.meta.url)).filter(f => f.endsWith('.js'))) assert.ok(!/(from|import\()\s*['"`]https?:/.test(file('js/' + f)), f); assert.ok(!/url\(["']?https?:|@import/.test(file('css/style.css')));
});
test('ziyaret sayacı: diskteki her sayfada </body> öncesinde tam bir kez; gizlilik sayfaları 7 dilde anlatıyor', async () => {
  const pages = fs.readdirSync(new URL('../', import.meta.url), { recursive: true }).map(f => f.replaceAll('\\', '/')).filter(f => f.endsWith('.html') && !/^(tools|vendor|node_modules|\.)/.test(f)); assert.deepEqual(pages.sort(), Object.keys(await build()).filter(p => p.endsWith('.html')).sort());
  for (const p of pages) { const s = file(p).replace(/\r\n/g, '\n'); assert.equal(s.split(SAYAC + '\n</body>').length, 2, p); assert.equal(s.split('cloudflareinsights').length, 2, p); }
  for (const l in LANGS) { const x = (await import(`../tools/metin/${l}.mjs`)).default.privacy; assert.ok(JSON.stringify(x.body).includes('Cloudflare Web Analytics'), l); assert.ok(!/izleme|tracking|seguimiento|suivi|tracciamento|rastreamento/i.test(x.desc + x.lead), l); }
});
test('arama: yerler sokak ve işletmelerden önce gelir', () => {
  const f = (name, osm_key, osm_value, city) => ({ properties: { name, osm_key, osm_value, city } });
  const r = rankPlaces([f('Uludağ', 'amenity', 'restaurant', 'Ankara'), f('Uludağ Sokağı', 'highway', 'residential', 'Ankara'), f('Uludağ', 'natural', 'peak', 'Bursa'), f('Uludağ', 'natural', 'peak', 'Bursa'), f('Uludağ', 'place', 'suburb', 'Samsun')]);
  assert.deepEqual(r.map(x => x.properties.osm_value), ['peak', 'suburb', 'restaurant', 'residential']);
});
test('link: alan gidiş-dönüş, bozuk link reddedilir', () => {
  const a = areaAt(39.8622, 32.6466, 2000), l = readLink(writeLink(a, 'auto')); assert.ok(Math.abs(a.size - 2000) < 1e-6);
  assert.deepEqual(l, { lat: 39.8622, lng: 32.6466, w: 2000, h: 2000, interval: 'auto' }); assert.equal(readLink(writeLink(a)).interval, null); assert.equal(readLink(writeLink(a, 25)).interval, 25);
  for (const h of ['#harita', '#harita=', '#harita=99,10,2000', '#harita=40,30,20', '#harita=40,30,99999', '#harita=a,b,c', '#harita=40,30,2000,<b>', '#harita=40,30,2000x', '#harita=40,30,2000x50', '#harita=40,30,9000x2000', '#%']) assert.equal(readLink(h), null, h);
});
test('link: dikdörtgen alan', () => {
  const a = areaAt(41.0853, 29.0543, 1600, 900), l = readLink(writeLink(a, 10)); assert.ok(Math.abs(a.w - 1600) < 1e-6 && Math.abs(a.h - 900) < 1e-6 && a.hw === a.w / 2 && a.size === a.w); assert.deepEqual(l, { lat: 41.0853, lng: 29.0543, w: 1600, h: 900, interval: 10 });
});
test('arama: ilçe, aynı adlı köylerden önce gelir', () => {
  const f = (osm_key, osm_value, state, type) => ({ properties: { name: 'Kadıköy', osm_key, osm_value, type, state } });
  const r = rankPlaces([f('place', 'village', 'Yalova', 'district'), f('place', 'hamlet', 'Bolu', 'locality'), f('place', 'town', 'İstanbul', 'city')]); assert.equal(r[0].properties.state, 'İstanbul');
});
test('kot yazıları: sık, kenardan uzak, üst üste binmez', () => {
  const ring = r => Array.from({ length: 200 }, (_, i) => [Math.cos(i * Math.PI / 100) * r, Math.sin(i * Math.PI / 100) * r]);
  const S = labelSpots([{ index: true, z: 100, closed: true, pts: ring(400) }, { index: true, z: 150, closed: true, pts: ring(330) }, { index: false, z: 110, closed: true, pts: ring(200) }], 1000);
  assert.ok(S.filter(s => s.z === 100).length >= 10); assert.ok(S.every(s => s.z !== 110 && Math.abs(s.p[0]) < 480 && Math.abs(s.rot) <= Math.PI / 2 + 1e-9));
  for (const a of S) for (const b of S) if (a !== b) assert.ok(Math.hypot(a.p[0] - b.p[0], a.p[1] - b.p[1]) >= 1000 / 13);
});

test('alan adı: CNAME ile aynı, eski adres kalmadı, http sayfası https adresine geçer', async () => {
  const host = new URL(SITE).hostname; assert.equal(file('CNAME').trim(), host);
  for (const [p, s] of Object.entries(await build())) { assert.ok(!s.includes('github.io'), p); if (!p.endsWith('.html')) continue;
    const js = /<script>(if \(location\.protocol[^<]*)<\/script>/.exec(s)?.[1]; assert.ok(js && s.indexOf(js) < 400, p);
    const go = u => { let to = null; const l = new URL(u); new Function('location', js)({ protocol: l.protocol, hostname: l.hostname, href: l.href, replace: x => to = x }); return to; };
    assert.equal(go('http://' + host + '/en/#harita=38.6,34.8,1000x750,10'), 'https://' + host + '/en/#harita=38.6,34.8,1000x750,10'); assert.equal(go('https://' + host + '/'), null); assert.equal(go('http://localhost:4173/'), null); }
});
