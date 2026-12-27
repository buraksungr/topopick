import test from 'node:test'; import assert from 'node:assert/strict';
import { noiseData, obb, roofKind, plantTrees } from '../js/scenery.js';
const rect = (w, h, a = 0) => [[-w, -h], [w, -h], [w, h], [-w, h]].map(([x, y]) => [x / 2 * Math.cos(a) - y / 2 * Math.sin(a) + 40, x / 2 * Math.sin(a) + y / 2 * Math.cos(a) + 9]);
const near = (a, b, e) => assert.ok(Math.abs(a - b) < e, `${a} ≈ ${b}`);
test('çevreleyen dikdörtgen döndürülmüş tabanı bulur', () => { const b = obb(rect(20, 8, .6)); near(b.hl, 10, 1e-6); near(b.hw, 4, 1e-6); near(b.x, 40, 1e-6); near(b.y, 9, 1e-6); near(Math.abs(b.ux), Math.cos(.6), 1e-6); });
test('çatı: yüksek, büyük ve girintili binalar düz', () => {
  const k = (r, h) => roofKind({ rings: [r], h }, obb(r)); assert.equal(k(rect(20, 10), 40), 'duz'); assert.equal(k(rect(60, 40), 6), 'duz'); assert.equal(k([[0, 0], [20, 0], [20, 5], [5, 5], [5, 20], [0, 20]], 6), 'duz');
  const s = new Set(); for (let i = 0; i < 60; i++) s.add(k(rect(14, 9).map(([x, y]) => [x + i * 17, y]), 6)); assert.ok(s.has('kirma') && s.has('besik'));
});
test('gürültü dokusu tam aralıkta ve kenarda döşenir', () => {
  const N = 64, d = noiseData(N); let lo = 255, hi = 0, edge = 0, inner = 0; for (let i = 0; i < N * N; i++) { lo = Math.min(lo, d[i * 4]); hi = Math.max(hi, d[i * 4]); } assert.equal(lo, 0); assert.equal(hi, 255);
  for (let y = 0; y < N; y++) { edge += Math.abs(d[(y * N + N - 1) * 4] - d[y * N * 4]); inner += Math.abs(d[(y * N + 31) * 4] - d[(y * N + 32) * 4]); } assert.ok(edge < inner * 3 + N * 4);
});
test('orman ağaçları çoğalır, sınırı ve bütçeyi aşmaz, her seferinde aynıdır', () => {
  const N = 64, mask = new Uint8Array(N * N); for (let y = 0; y < N; y++) for (let x = 0; x < N / 2; x++) mask[y * N + x] = 255;
  const trees = [{ x: -100, y: 0, s: 5, k: 1 }, { x: -10, y: 50, s: 5, k: 1 }, { x: 100, y: 0, s: 5, k: 3 }], S = { area: { size: 400, half: 200 }, forest: { mask, N, gap: 40 }, model: { trees } };
  const a = plantTrees(S, 1000); assert.ok(a.length > 30); assert.ok(a.every(t => t.ti === 2 || t.x < 0 || t.x === trees[t.ti].x)); assert.equal(a.filter(t => t.ti === 2).length, 1); assert.deepEqual(a, plantTrees(S, 1000)); assert.ok(plantTrees(S, 20).length <= 20);
});
