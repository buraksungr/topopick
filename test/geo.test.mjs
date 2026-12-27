import test from 'node:test'; import assert from 'node:assert/strict';
import { makeArea, toUTM, demFrom, isolines, contours, slope, clipLine, clipRing, ringArea, autoInterval } from '../js/geo.js';
import { BitReader, BitWriter } from '../js/dwgbits.js'; import { writeDWG, cadText } from '../js/dwg.js';
const near = (a, b, e) => assert.ok(Math.abs(a - b) < e, `${a} ≈ ${b}`);
const cone = (n = 101, size = 1000) => { const h = new Float32Array(n * n), s = size / (n - 1); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) h[j * n + i] = 100 - Math.hypot(i * s - size / 2, j * s - size / 2) / 5; return demFrom(h, n, size); };
test('UTM bilinen nokta (Paris, 31U)', () => { const [x, y] = toUTM(2.2945, 48.8582, 31); near(x, 448251.9, 0.15); near(y, 5411932.68, 0.05); });
test('alan boyu ve geri dönüşüm', () => { const a = makeArea(29, 29.02, 41); near(a.size, 0.02 / 360 * 40075016.686 * Math.cos(41 * Math.PI / 180), 0.01); const [l, b] = a.toLL(0, 0); near(l, 29.01, 1e-9); near(b, 41, 1e-9); const [w] = a.toLL(-a.half, 0); near(w, 29, 1e-9); });
test('koni eğrisi kapalı çember verir', () => { const c = isolines(cone(), 60); assert.equal(c.length, 1); assert.ok(c[0].closed); for (const [x, y] of c[0].pts) near(Math.hypot(x, y), 200, 1); });
test('kenara taşan eğri açık, dolu bölge kapalı', () => { const d = cone(); assert.ok(isolines(d, -5).every(c => !c.closed)); const f = isolines(d, -5, true); assert.ok(f.every(c => c.closed)); const full = isolines(d, -1000, true); assert.equal(full.length, 1); near(Math.abs(ringArea(full[0].pts)), 1e6, 1500); });
test('aralık ve ana eğri', () => { assert.equal(autoInterval(100), 5); assert.equal(autoInterval(600), 25); assert.ok(contours(cone(), 5).some(c => c.index && c.z % 25 === 0)); });
test('eğim %20 koni', () => { const s = slope(cone()); assert.ok(s.share[1] + s.share[2] > 95); });
test('kırpma', () => { assert.deepEqual(clipLine([[-5, 5], [15, 5]], 0, 0, 10, 10), [[[0, 5], [10, 5]]]); near(Math.abs(ringArea(clipRing([[-5, -5], [5, -5], [5, 5], [-5, 5]], 0, 0, 10, 10))), 25, 1e-9); assert.equal(clipLine([[1, 1], [20, 1], [20, 2], [1, 2]], 0, 0, 10, 10).length, 2); });
test('DWG: bit gidiş-dönüş, başlık, harita', () => {
  const w = new BitWriter(4); w.bs(300); w.bd(2.5); w.h(5, 0x1234); w.tv('Aş'.normalize()); const r = new BitReader(w.bytes()); assert.equal(r.bs(), 300); assert.equal(r.bd(), 2.5); assert.equal(r.h().value, 0x1234);
  assert.equal(cadText('Şişli'), '\\U+015Ei\\U+015Fli');
  const d = writeDWG([{ type: 'pl', layer: 'BINA', pts: [[0, 0], [1, 1]] }, { type: 'pl', layer: 'YOL', pts: [[0, 0], [1, 2]], z: 4 }]); assert.equal(String.fromCharCode(...d.slice(0, 6)), 'AC1015');
  assert.throws(() => writeDWG([]));
});
