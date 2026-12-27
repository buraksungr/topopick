import test from 'node:test'; import assert from 'node:assert/strict';
import { demFrom, ringArea } from '../js/geo.js'; import { makeLayers, nest, openMarks, laserSVG, laserEntities, SHEETS } from '../js/maketgeo.js'; import { writeDXF } from '../js/cad.js'; import { profile } from '../js/section.js';
const n = 101, h = new Float32Array(n * n); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) h[j * n + i] = 100 - Math.hypot(i - 50, j - 50) * 2; const dem = demFrom(h, n, 1000);
test('katman sayısı, adım ve alan küçülmesi', () => { const m = makeLayers(dem, 5000, 2); assert.equal(m.step, 10); assert.equal(m.side, 200); assert.ok(Math.abs(m.count - (dem.max - dem.min) / 10) <= 1); // en tepedeki çok küçük parça elenebilir
  const a = m.layers.map(l => l.rings.reduce((s, r) => s + Math.abs(ringArea(r)), 0)); assert.ok(a.every((v, i) => !i || v <= a[i - 1] + 1e-3)); });
test('yerleşim: her katman bir kez, tabaka içinde, üst üste binmez', () => {
  const m = makeLayers(dem, 5000, 2), N = nest(m, SHEETS['50 × 70 cm']); assert.deepEqual([...new Set(N.sheets.flatMap(s => s.items.map(i => i.no)))].sort((a, b) => a - b), m.layers.map(l => l.no));
  for (const s of N.sheets) { const B = s.items.map(i => { const p = i.cut.flat(); return [Math.min(...p.map(q => q[0])), Math.min(...p.map(q => q[1])), Math.max(...p.map(q => q[0])), Math.max(...p.map(q => q[1]))]; }); B.forEach((a, i) => { assert.ok(a[0] >= 4.99 && a[1] >= 4.99 && a[2] <= 695.01 && a[3] <= 495.01); B.forEach((b, j) => { if (j > i) assert.ok(a[2] < b[0] || b[2] < a[0] || a[3] < b[1] || b[3] < a[1]); }); }); assert.ok(s.items.every(i => i.labels.length)); }
  assert.match(laserSVG(N), /width="\d+mm"/); const d = writeDXF(laserEntities(N)); for (const l of ['KES', 'HIZA', 'NUMARA']) assert.ok(d.includes(l));
});
test('büyük maket sığmaz uyarısı', () => assert.ok(nest(makeLayers(dem, 500, 5), SHEETS['50 × 70 cm']).over));
test('kesit profili', () => { const p = profile(dem, [-400, 0], [400, 0]); assert.equal(Math.round(p.L), 800); assert.ok(Math.abs(p.max - 100) < 1); assert.ok(p.lo < p.min && p.hi >= p.max); assert.ok(p.g >= 800 / 60); });
test('hiza çizgisi arazi kenarında tekrarlanmaz', () => { const r = openMarks([[0, 0], [40, 0], [30, 20], [0, 30]], 100); assert.equal(r.length, 1); assert.deepEqual(r[0], [[40, 0], [30, 20], [0, 30]]); assert.equal(openMarks([[10, 10], [40, 10], [30, 20]], 100)[0].length, 4); });
