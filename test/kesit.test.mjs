import test from 'node:test'; import assert from 'node:assert/strict';
import { makeArea, demFrom, contours } from '../js/geo.js'; import { cutSection, cutPolygon, sectionSheet, recorder, insideCut } from '../js/kesit3d.js'; import { zip, crc32 } from '../js/zip.js';
import { mapEntities, writeDXF } from '../js/cad.js'; import { writeDWG } from '../js/dwg.js'; import { defaults, readStyle } from '../js/stil.js';
const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) < e, `${a} ≈ ${b}`), box = (x0, y0, x1, y1, h, o = {}) => ({ rings: [[[x0, y0], [x1, y0], [x1, y1], [x0, y1]]], h, ...o });
const area = makeArea(29, 29.012, 41, .5); // yatay dikdörtgen
/** eğim: x yönünde %10 */
const scene = (buildings, trees = [], z = x => 100 + x / 10) => { const nx = 101, ny = 51, h = new Float32Array(nx * ny); for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const x = i / (nx - 1) * area.w - area.hw, y = area.hh - j / (ny - 1) * area.h; h[j * nx + i] = z(x, y); } const dem = demFrom(h, nx, area.w, ny, area.h); return { area, dem, contours: contours(dem, 5), interval: 5, model: { buildings, trees }, osm: { buildings, roads: [], water: [], green: [], names: [], waterways: [] } }; };
test('arazi profili gerçek kottur, yön değişince ters döner', () => {
  const S = scene([]), a = [-300, 0], b = [300, 0], P = cutSection(S, { a, b, dir: 1 }), Q = cutSection(S, { a, b, dir: -1 }); near(P.L, 600); near(P.prof[0][1], 70, .1); near(P.prof.at(-1)[1], 130, .1); near(Q.prof[0][1], 130, .1); assert.deepEqual([P.left, P.right, Q.left, Q.right], ['A', 'A’', 'A’', 'A']);
});
test('kesilen bina doğru yerde ve yükseklikte; avlu boş kalır', () => {
  const o = box(-50, -20, 50, 20, 12); o.rings.push([[-10, -5], [10, -5], [10, 5], [-10, 5]]); const P = cutSection(scene([o], [], () => 80), { a: [-200, 0], b: [200, 0] });
  assert.equal(P.cuts.length, 2); near(P.cuts[0].s0, 150); near(P.cuts[0].s1, 190); near(P.cuts[1].s0, 210); near(P.cuts[0].top, 92, .01); const g = cutPolygon(P.cuts[0], P); near(Math.min(...g.map(p => p[1])), 80, .01);
});
test('arkadaki bina çizilir, öndeki alçak binanın arkasında yalnızca üstü görünür, bakılmayan taraf çizilmez', () => {
  const front = box(-40, 20, 40, 40, 10), tall = box(-20, 60, 20, 80, 30), low = box(-20, 60, 20, 80, 6), z = P => P.lines.flat().map(p => p[1]), at = { a: [-200, 0], b: [200, 0] };
  const P = cutSection(scene([front, tall], [], () => 0), at); near(Math.max(...z(P)), 30, .01); const wall = P.lines.filter(l => l[0][0] === l[1][0] && Math.max(l[0][1], l[1][1]) > 25); assert.ok(wall.length >= 2 && wall.every(l => Math.min(l[0][1], l[1][1]) > 9.9));
  near(Math.max(...z(cutSection(scene([front, low], [], () => 0), at))), 10, .01); assert.equal(cutSection(scene([tall], [], () => 0), { ...at, dir: -1 }).lines.length, 0); assert.equal(cutSection(scene([tall], [], () => 0), { ...at, depth: 30 }).lines.length, 0);
});
test('pafta: ölçek aynı, abartı yazılır, DWG üretilir', () => {
  const S = scene([box(-50, -20, 50, 20, 12)], [{ x: 100, y: 10, s: 5 }]), P = cutSection(S, { a: [-300, 0], b: [300, 0] }), run = ex => { const p = sectionSheet(S, P, { ex }), g = recorder(p.sc, 'arial', r => [r[0].slice(0, 3)]); p.draw(g); return { p, e: g.list }; };
  const A = run(1), B = run(3), txt = r => r.e.filter(e => e.type === 'text').map(e => e.text).join('|'); assert.ok(txt(A).includes('Yatay ve düşey ölçek aynı')); assert.ok(txt(B).includes('Düşey abartı 3×')); assert.ok(!txt(B).includes('ölçek aynı')); assert.ok(txt(A).includes('A’'));
  const T = A.e.filter(e => e.layer === 'ARAZI')[0].pts, xs = T.map(p => p[0]), ys = T.map(p => p[1]); near(Math.max(...xs) - Math.min(...xs), 600, .01); near(Math.max(...ys) - Math.min(...ys), 60, .1); // 1 birim = 1 m
  const d = writeDWG(A.e); assert.equal(String.fromCharCode(...d.slice(0, 6)), 'AC1015');
});
test('kapalı katman CAD dosyasına girmez, bozuk ayar varsayılana döner', () => {
  const S = scene([box(-50, -20, 50, 20, 12)]), st = defaults(), L = s => new Set(mapEntities(S, s).map(e => e.layer)); assert.ok(L(st).has('BINA') && L(st).has('EGRI_ANA'));
  const c = L({ ...st, base: { ...st.base, on: false } }), e = L({ ...st, lines: { ...st.lines, on: false } }); assert.ok(!c.has('BINA') && c.has('EGRI_ANA')); assert.ok(e.has('BINA') && !e.has('EGRI_ANA') && !e.has('EGRI_ARA') && !e.has('EGRI_YAZI')); const off = mapEntities(S, { ...st, labels: { ...st.labels, on: false } }); assert.ok(!off.some(x => x.type === 'text' && x.layer !== 'KAYNAK')); assert.ok(off.some(x => x.layer === 'KAYNAK' && x.text.includes('OpenStreetMap'))); assert.equal(writeDXF(off).split('\nTEXT\r').length - 1, off.filter(x => x.type === 'text').length);
  assert.deepEqual(readStyle('{bozuk'), st); assert.deepEqual(readStyle(JSON.stringify({ labels: { font: 'yok', color: 'red' } })).labels, st.labels);
});
test('alan dışından başlayan kesit alana kırpılır, uzunluğu gerçek kalır; dışarıda kalan çizgi çizilmez', () => {
  const c = insideCut(area, [-9000, 0], [9000, 0]); near(c.a[0], -area.hw); near(c.b[0], area.hw); const P = cutSection(scene([]), { ...c, dir: 1 }); near(P.L, area.w); near(P.prof[0][1], 100 - area.hw / 10, .1);
  const d = insideCut(area, [-100, 0], [9000, 0]); assert.deepEqual(d.a, [-100, 0]); near(d.b[0], area.hw); assert.equal(insideCut(area, [-9000, area.hh + 50], [9000, area.hh + 50]), null);
});
test('toplu indirme zip dosyası geçerlidir', async () => {
  const e = new TextEncoder(), b = new Uint8Array(await zip([{ name: 'kesit-A.dwg', data: e.encode('abc') }, { name: 'çizim.dwg', data: e.encode('123456789') }]).arrayBuffer()), v = new DataView(b.buffer); assert.equal(crc32(e.encode('123456789')), 0xcbf43926); assert.equal(v.getUint32(0, true), 0x04034b50); const at = b.length - 22; assert.equal(v.getUint32(at, true), 0x06054b50); assert.equal(v.getUint16(at + 10, true), 2); assert.equal(v.getUint32(v.getUint32(at + 16, true), true), 0x02014b50);
});
