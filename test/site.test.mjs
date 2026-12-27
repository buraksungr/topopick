import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { LANGS, pickLang } from '../js/i18n.js';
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
test('dil: kayıtlı seçim, tarayıcı dili, yoksa İngilizce', () => {
  assert.equal(pickLang(null, 'tr-TR'), 'tr'); assert.equal(pickLang(null, 'pt-BR'), 'pt'); assert.equal(pickLang(null, 'ja'), 'en'); assert.equal(pickLang('de', 'fr'), 'de'); assert.equal(pickLang('xx', 'fr'), 'fr'); assert.equal(pickLang(null, undefined), 'en');
});
test('arama: yerler sokak ve işletmelerden önce gelir', () => {
  const f = (name, osm_key, osm_value, city) => ({ properties: { name, osm_key, osm_value, city } });
  const r = rankPlaces([f('Uludağ', 'amenity', 'restaurant', 'Ankara'), f('Uludağ Sokağı', 'highway', 'residential', 'Ankara'), f('Uludağ', 'natural', 'peak', 'Bursa'), f('Uludağ', 'natural', 'peak', 'Bursa'), f('Uludağ', 'place', 'suburb', 'Samsun')]);
  assert.deepEqual(r.map(x => x.properties.osm_value), ['peak', 'suburb', 'restaurant', 'residential']);
});
test('link: alan gidiş-dönüş, bozuk link reddedilir', () => {
  const a = areaAt(39.8622, 32.6466, 2000), l = readLink(writeLink(a, 'auto')); assert.ok(Math.abs(a.size - 2000) < 1e-6);
  assert.deepEqual(l, { lat: 39.8622, lng: 32.6466, size: 2000, interval: 'auto' }); assert.equal(readLink(writeLink(a)).interval, null); assert.equal(readLink(writeLink(a, 25)).interval, 25);
  for (const h of ['#harita', '#harita=', '#harita=99,10,2000', '#harita=40,30,20', '#harita=40,30,99999', '#harita=a,b,c', '#harita=40,30,2000,<b>', '#%']) assert.equal(readLink(h), null, h);
});
test('kot yazıları: sık, kenardan uzak, üst üste binmez', () => {
  const ring = r => Array.from({ length: 200 }, (_, i) => [Math.cos(i * Math.PI / 100) * r, Math.sin(i * Math.PI / 100) * r]);
  const S = labelSpots([{ index: true, z: 100, closed: true, pts: ring(400) }, { index: true, z: 150, closed: true, pts: ring(330) }, { index: false, z: 110, closed: true, pts: ring(200) }], 1000);
  assert.ok(S.filter(s => s.z === 100).length >= 10); assert.ok(S.every(s => s.z !== 110 && Math.abs(s.p[0]) < 480 && Math.abs(s.rot) <= Math.PI / 2 + 1e-9));
  for (const a of S) for (const b of S) if (a !== b) assert.ok(Math.hypot(a.p[0] - b.p[0], a.p[1] - b.p[1]) >= 1000 / 13);
});
