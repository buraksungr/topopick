import test from 'node:test'; import assert from 'node:assert/strict';
import { crc32 as crc } from 'node:zlib'; import { areaAt, demFrom, contours } from '../js/geo.js'; import { sheet, setDpi, paperDpi, PAPERS } from '../js/sheet.js'; import { defaults } from '../js/stil.js';
const scene = (w, h) => { const area = areaAt(41, 29, w, h), dem = demFrom(Float32Array.from({ length: 100 }, (_, i) => i), 10, w, 10, h); return { area, dem, contours: contours(dem, 10), interval: 10, osm: null }; };
/** Çizimi kaydeder: haritanın çerçevesi, ölçek yazısı ve çubuğun boyu */
const run = (S, o) => { const T = [], F = [], L = [], p = sheet(S, o); p.draw({ line: q => L.push(q), fill: r => F.push(r[0]), text: (s, x, y) => { T.push([s, x, y]); return 5; }, clip() { }, unclip() { }, image() { }, alpha() { }, layer() { } }); return { p, T, F, L }; };
test('ölçek ve ölçek çubuğu her kâğıtta haritayla tutar', () => {
  for (const [w, h] of [[1414, 1000], [1000, 1414], [2000, 2000]]) for (const paper in PAPERS) for (const layout of ['map', 'pafta']) {
    const S = scene(w, h), { p, T, F } = run(S, { paper, layout, st: defaults() }), mm = F[0][1][0] - F[0][0][0], sc = +T.find(q => /^1:/.test(q[0]))[0].slice(2).replace(/\D/g, ''); // ilk dolgu harita zeminidir
    assert.ok(Math.abs(mm * sc / 1000 - w) < .5, `${paper} ${layout}: 1:${sc}`); const end = T.find(q => /^[\d.]+ m$/.test(q[0]) && T.some(o => o[0] === '0' && o[2] === q[2])), zero = T.find(q => q[0] === '0' && q[2] === end[2]); assert.ok(Math.abs((end[1] - zero[1]) * sc / 1000 - +end[0].replace(/\D/g, '')) < .5, `${paper} ${layout}: çubuk ${end[0]}`);
    if (layout === 'map') assert.equal(p.W > p.H, w > h);
  }
});
test('görselin kâğıt boyu dosyaya yazılır', () => {
  assert.equal(paperDpi(...PAPERS.A4), 300); for (const [W, H] of Object.values(PAPERS)) { const d = paperDpi(W, H); assert.ok(W * H * (d / 25.4) ** 2 <= 16.1e6 && d >= 140); }
  const j = setDpi(Uint8Array.from([0xFF, 0xD8, 0xFF, 0xE0, 0, 16, 74, 70, 73, 70, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0]), 289); assert.deepEqual([...j.slice(13, 18)], [1, 1, 33, 1, 33]);
  const p = setDpi(new Uint8Array(60), 300), v = new DataView(p.buffer); assert.equal(p.length, 81); assert.equal(v.getUint32(41), 11811); assert.equal(v.getUint32(50), crc(p.slice(37, 50)));
});
