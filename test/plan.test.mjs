import test from 'node:test'; import assert from 'node:assert/strict';
import { buildOwn } from '../js/plansahne.js'; import { cutOut, attach } from '../js/plancizer.js';
import { levels, surface, toDEM, fitPoints, mergeDEM, outside, outerRings } from '../js/planarazi.js'; import { traceContours, length } from '../js/plancizgi.js'; import { parseDXF, decodeDXF, guessLayer, chain } from '../js/plandxf.js'; import { demFrom, contours, inRing } from '../js/geo.js'; import { writeDXF } from '../js/cad.js';
const near = (a, b, e) => assert.ok(Math.abs(a - b) <= e, `${a} ≈ ${b} (±${e})`), ring = (cx, cy, r, ry = r) => ({ closed: true, pts: Array.from({ length: 60 }, (_, i) => [cx + Math.cos(i / 30 * Math.PI) * r, cy + Math.sin(i / 30 * Math.PI) * ry]) }), box = [0, 0, 400, 400];
const run = L => { const { lv, R } = levels(L, box), s = surface(L, lv, R, box); return { lv, dem: toDEM(s, 400, 400, 2, 100) }; };
test('en alçak dıştaysa tepe, içteyse çukur olur', () => {
  const L = [180, 130, 80, 30].map(r => ring(200, 200, r)); L[0].low = true; let q = run(L); assert.deepEqual(q.lv, [0, 1, 2, 3]); near(q.dem.sample(0, 0), 106.8, .3); near(q.dem.sample(-180, 0), 100, .2); near(q.dem.sample(105, 0), 103, .3);
  delete L[0].low; L[3].low = true; q = run(L); assert.deepEqual(q.lv, [3, 2, 1, 0]); assert.ok(q.dem.sample(0, 0) < 100); near(q.dem.sample(180, 0), 106, .2);
});
test('iki tepe aynı sırada kalır; sırt, karşı yamaçtaki çizgi sabitlenince oluşur; küçük kopuk sızdırmaz', () => {
  const L = [ring(200, 200, 190), ring(110, 200, 60), ring(290, 200, 60), ring(110, 200, 25)]; L[0].low = true; assert.deepEqual(run(L).lv, [0, 1, 1, 2]);
  const V = [50, 100, 150, 250, 300, 350].map(x => ({ pts: [[x, 0], [x + 5, 200], [x, 400]] })); V[0].low = true; assert.deepEqual(run(V).lv, [0, 1, 2, 3, 4, 5]); V[5].pin = 0; assert.deepEqual(run(V).lv, [0, 1, 2, 2, 1, 0]);
  const G = [{ pts: [[60, 0], [60, 400]], low: true }, { pts: [[160, 0], [160, 190]] }, { pts: [[160, 206], [160, 400]] }, { pts: [[260, 0], [260, 400]] }]; assert.deepEqual(run(G).lv, [0, 1, 1, 2]);
});
test('gerçek araziden çıkan eğrilerden kurulan yüzey araziye yakındır', () => {
  const n = 200, h = new Float32Array(n * n); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) h[j * n + i] = 40 * Math.exp(-((i - 70) ** 2 + (j - 90) ** 2) / 1800) + 26 * Math.exp(-((i - 150) ** 2 + (j - 130) ** 2) / 900) + i * .05; const dem = demFrom(h, n, 400), C = contours(dem, 4), L = C.map(c => ({ closed: c.closed, z: c.z, pts: c.pts.map(p => [p[0] + 200, p[1] + 200]) }));
  L.reduce((a, b) => b.z < a.z ? b : a).low = true; const { lv, R } = levels(L, box), z0 = Math.min(...L.map(l => l.z)), ok = lv.filter((v, i) => z0 + v * 4 === L[i].z).length; assert.ok(ok / L.length > .95, `${ok}/${L.length}`);
  const D = toDEM(surface(L, lv, R, box), 400, 400, 4, z0); let e = 0, k = 0; for (let x = -190; x < 190; x += 7) for (let y = -190; y < 190; y += 7) { e += Math.abs(D.sample(x, y) - dem.sample(x, y)); k++; } assert.ok(e / k < 1.2, `ortalama fark ${e / k}`);
});
/** Beyaz zemine çizgi çizen küçük tuval */
const paint = (W, H, list) => { const data = new Uint8ClampedArray(W * H * 4).fill(255); for (const { pts, closed, c = [40, 40, 40], w = 1.2 } of list) { const P = closed ? [...pts, pts[0]] : pts; for (let i = 1; i < P.length; i++) { const [a, b] = [P[i - 1], P[i]], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) * 2) || 1; for (let k = 0; k <= n; k++) { const x = a[0] + (b[0] - a[0]) * k / n, y = a[1] + (b[1] - a[1]) * k / n; for (let v = Math.floor(y - w); v <= y + w; v++) for (let u = Math.floor(x - w); u <= x + w; u++) if (u >= 0 && v >= 0 && u < W && v < H && Math.hypot(u - x, v - y) <= w) data.set([...c, 255], (v * W + u) * 4); } } } return { data, width: W, height: H }; };
test('görselde iç içe eğriler bulunur; çerçeve, düz yol ve dolu bina alınmaz; renk seçilince yalnızca o renk', () => {
  const C = [240, 180, 120, 60].map(r => ({ ...ring(400, 300, r, r * .8), c: [160, 90, 40] })), frame = { closed: true, pts: [[20, 20], [780, 20], [780, 580], [20, 580]] }, road = { pts: [[30, 560], [770, 540]], w: 1.5 }, b = { closed: true, pts: [[600, 480], [660, 480], [660, 520], [600, 520]] };
  const a = traceContours(paint(800, 600, [...C, frame, road, b])); assert.equal(a.length, 4); assert.ok(a.every(l => l.closed)); for (const r of [240, 180, 120, 60]) assert.ok(a.some(l => l.pts.every(p => Math.abs(Math.hypot(p[0] - 400, (p[1] - 300) / .8) - r) < 4)), `yarıçap ${r}`);
  const wave = { pts: Array.from({ length: 80 }, (_, i) => [40 + i * 9, 300 + Math.sin(i / 8) * 90]), c: [30, 60, 200] }, only = traceContours(paint(800, 600, [...C, wave]), { color: [160, 90, 40] }); assert.equal(only.length, 4);
});
test('kot yazısı için bırakılan boşluk kapanır', () => { const c = ring(400, 300, 200), g = { pts: [...c.pts.slice(4), c.pts[0]].slice(0, -1) }, a = traceContours(paint(800, 600, [g]), { sens: .8 }); assert.equal(a.length, 1); assert.ok(a[0].closed || length(a[0].pts) > 1100); });
test('kendi DXF çıktımız ve blok, yay, tarama okunur', () => {
  const s = writeDXF([{ type: 'pl', layer: 'EGRI_ANA', pts: [[500000, 4500000], [500010, 4500005], [500020, 4500000]], z: 25 }, { type: 'pl', layer: 'BINA', closed: true, pts: [[500000, 4500000], [500010, 4500000], [500010, 4500008]] }, { type: 'text', layer: 'EGRI_YAZI', x: 0, y: 0, h: 1, text: '25' }]), r = parseDXF(s); assert.deepEqual(r.layers.map(l => [l.name, l.kind]).sort(), [['BINA', 'bina'], ['EGRI_ANA', 'egri']]); const e = r.ents.find(e => e.layer === 'EGRI_ANA'); assert.equal(e.z, 25); assert.equal(e.pts[1][0] - e.pts[0][0], 10); assert.ok(r.ents.find(e => e.layer === 'BINA').closed);
  for (const [n, k] of [['EŞ YÜKSELTİ', 'egri'], ['Yapı Adası', 'bina'], ['YEŞİL ALAN', 'yesil'], ['Contours', 'egri'], ['EGRI_YAZI', ''], ['AĞAÇ', 'agac'], ['0', '']]) assert.equal(guessLayer(n), k, n);
  assert.throws(() => parseDXF('merhaba\ndünya'), /dxfbad/); assert.throws(() => decodeDXF(new TextEncoder().encode('AC1032xxxxxxxxxxxxxxxxxxxxx')), /isdwg/); const c = chain([{ pts: [[0, 0], [1, 0]] }, { pts: [[1, 1], [1, 0]] }, { pts: [[1, 1], [0, 0]] }], .01); assert.equal(c.length, 1); assert.ok(c[0].closed && c[0].pts.length === 3);
});
test('noktayla çakıştırma, araziye yerleştirme ve altındakileri kaldırma', () => {
  const T = p => [p[0] * 2 * Math.cos(.5) - p[1] * 2 * Math.sin(.5) + 100, p[0] * 2 * Math.sin(.5) + p[1] * 2 * Math.cos(.5) - 40], A = [[0, 0], [50, 10], [20, 70]], f = fitPoints(A, A.map(T)); near(f.k, 2, 1e-9); near(f.rot, .5, 1e-9); near(f.x, 100, 1e-9); near(f.err, 0, 1e-9);
  const dem = demFrom(new Float32Array(101 * 101).fill(50), 101, 1000), sq = [[-200, -200], [200, -200], [200, 200], [-200, 200]], m = mergeDEM(dem, sq, () => 80, 40); near(m.sample(0, 0), 80, 1e-3); near(m.sample(-400, 0), 50, 1e-3); assert.ok(m.sample(-180, 0) > 55 && m.sample(-180, 0) < 75);
  const o = outside(sq), b = x => ({ rings: [[[x, 0], [x + 10, 0], [x + 10, 10]]] }); assert.deepEqual([0, 195, 300].map(x => o.building(b(x))), [false, false, true]); assert.ok(o.tree({ x: 300, y: 0 }) && !o.tree({ x: 0, y: 0 })); assert.equal(outerRings([sq, [[-10, -10], [10, -10], [10, 10]], [[300, 0], [320, 0], [320, 20]]]).length, 2); assert.ok(inRing(sq, 0, 0));
});
test('kare olmayan alanda kenardan sızmaz; bina altında kopan eğri tek eğri sayılır', () => {
  const B = [45, 45, 1510, 1455], v = x => ({ pts: [[x, 65], [x + 30, 700], [x, 1454]] }), L = [200, 400, 600, 800, 1000].map(v); L[0].low = true; assert.deepEqual(levels(L, B).lv, [0, 1, 2, 3, 4]);
  const cut = (x, a, b) => [{ pts: [[x, 45], [x, a - 60], [x, a]] }, { pts: [[x, b], [x, b + 60], [x, 1455]] }], M = [...cut(300, 600, 720), ...cut(360, 590, 730), v(700)]; M[0].low = true; const q = levels(M, B); assert.deepEqual(q.lv, [0, 0, 1, 1, 2]); assert.equal(q.R.loose.length, 0);
});
test('konumsuz model: ölçek ve kot aralığı doğru, aralık değişince çizgiler aynı kalır, sınır dışı kırpılır', () => {
  const O = { lines: [180, 130, 80].map(r => ring(200, 200, r)), build: [{ ring: [[190, 190], [210, 190], [210, 210], [190, 210]], h: 9 }], green: [], roads: [{ pts: [[-50, 300], [450, 300]] }], trees: [{ x: 60, y: 60 }, { x: 390, y: 390 }], bound: [[20, 20], [380, 20], [380, 380], [20, 380]] }; O.lines[0].low = true;
  const S = buildOwn({ O, box, scale: .5, gap: 2, z0: 100, slug: 'x', roadW: 6, treeS: 1 }); near(S.area.w, 180, 1e-6); near(S.dem.min, 100, .1); near(S.dem.sample(0, 0), 104, 2); assert.deepEqual(S.contours.map(c => c.z), [100, 102, 104]); assert.equal(S.model.trees.length, 1); near(S.osm.roads[0].pts.at(-1)[0], 90, 1e-6);
  const before = JSON.stringify(S.contours.map(c => c.pts)), top = S.dem.max; S.setGap(5); assert.equal(JSON.stringify(S.contours.map(c => c.pts)), before); near(S.dem.max - 100, (top - 100) * 2.5, .01); assert.deepEqual(S.contours.map(c => c.z), [100, 105, 110]);
});
test('çizgi düzeltme: silgi çizgiyi böler, yeni parça ucuna eklenir ve kapanır', () => {
  const l = { pts: [[0, 0], [100, 0]], closed: false }, p = cutOut(l, [50, 0], 10); assert.equal(p.length, 2); near(p[0].pts.at(-1)[0], 40, 4); near(p[1].pts[0][0], 60, 4); assert.equal(cutOut(l, [50, 40], 10), null);
  const [list, me] = attach([{ pts: p[0].pts, closed: false }, { pts: p[1].pts, closed: false }], { pts: [[42, 1], [58, 1]], closed: false }, 8); assert.equal(list.length, 1); assert.equal(me.closed, false); near(length(me.pts), 100, 6);
  const [, c] = attach([{ pts: [[0, 0], [100, 0], [100, 100]], closed: false }], { pts: [[100, 101], [0, 100], [1, 1]], closed: false }, 8); assert.equal(c.closed, true);
});
