// Yüklenen plandan 3D sahne: arazi, eğriler, bina, ağaç, yeşil alan ve yol. Sonuç, haritadan gelen sahneyle aynı biçimdedir;
// render, kesit, pafta, SketchUp ve DWG kodu fark görmeden çalışır.
import { areaAt, localArea, loadDEM, demFrom, contours, autoInterval, clipLine, clipRing, ringArea, inRing, MIN, MAX, SIDE } from './geo.js';
import { levels, surface, toDEM, mergeDEM, outside, bounds } from './planarazi.js';
const EMPTY = () => ({ buildings: [], roads: [], water: [], waterways: [], green: [], ground: [], names: [] }), grow = ([a, b, c, d], k) => { const m = Math.max(c - a, d - b) * k; return [a - m, b - m, c + m, d + m]; };
export const allPoints = O => [...O.lines.flatMap(l => l.pts), ...O.build.flatMap(b => b.ring), ...O.green.flatMap(g => g.ring), ...O.roads.flatMap(r => r.pts), ...O.trees.map(t => [t.x, t.y])];
/** Projenin kapladığı yer: çizildiyse sınır, yoksa nesnelerin dikdörtgeni, o da yoksa bütün plan (plan biriminde halka) */
export function footprint(P) { if (P.O.bound) return P.O.bound; const p = allPoints(P.O), [a, b, c, d] = p.length > 1 ? bounds(p) : P.box; return [[a, b], [c, b], [c, d], [a, d]]; }
/** Çizgilerin kaçıncı eğri olduğu ve yüzeyi. DXF'te gerçek kot varsa o kullanılır */
export function relief(P, box, N) {
  const L = P.O.lines, zs = [...new Set(L.map(l => l.z).filter(z => z != null))]; if (zs.length > 1 && P.useZ) { const z0 = Math.min(...zs), R = levels(L, box, N).R, lv = L.map(l => l.pin ?? (l.z == null ? null : (l.z - z0) / P.gap0)); return { lv, R }; } return levels(L, box, N);
}
const inside = (ring, w, h, T) => clipRing(ring.map(T), -w, -h, w, h);
/** Nesneleri T ile metreye çevirip alana kırpar */
function objects(P, T, { hw, hh }) {
  const ring = r => inside(r, hw, hh, T), buildings = P.O.build.map(b => ({ rings: [ring(b.ring)], h: b.h, base: 0 })).filter(b => b.rings[0].length > 2 && Math.abs(ringArea(b.rings[0])) > .5), green = P.O.green.map(g => ({ rings: [ring(g.ring)], kind: 'cim' })).filter(g => g.rings[0].length > 2);
  const roads = P.O.roads.flatMap(r => clipLine((r.closed ? [...r.pts, r.pts[0]] : r.pts).map(T), -hw, -hh, hw, hh).map(pts => ({ pts, cls: 'minor', w: P.roadW }))), trees = P.O.trees.map(t => { const [x, y] = T([t.x, t.y]); return { x, y, s: P.treeS * (t.k || 1) }; }).filter(t => Math.abs(t.x) < hw && Math.abs(t.y) < hh); return { buildings, green, roads, trees };
}
/** Konumsuz plan: ölçek ve eğri aralığı kullanıcıdan gelir */
export function buildOwn(P) {
  const s = P.scale, box = P.O.bound ? bounds(P.O.bound) : (p => p.length > 1 ? grow(bounds(p), .015) : P.box)(allPoints(P.O)), w = (box[2] - box[0]) * s, h = (box[3] - box[1]) * s; if (!(Math.min(w, h) >= 5 && Math.max(w, h) <= 20000)) throw Error('p_badscale');
  const cx = (box[0] + box[2]) / 2, cy = (box[1] + box[3]) / 2, T = p => [(p[0] - cx) * s, (p[1] - cy) * s], area = localArea(w, h, P.slug), { hw, hh } = area; let surf = null, lines = [];
  if (P.O.lines.length) { const { lv, R } = relief(P, box); surf = surface(P.O.lines, lv, R, box); lines = P.O.lines.flatMap((l, i) => { if (lv[i] == null) return []; const pts = l.pts.map(T), all = pts.every(p => Math.abs(p[0]) <= hw && Math.abs(p[1]) <= hh), k = { lv: lv[i], own: true }; return all ? [{ ...k, pts, closed: !!l.closed }] : clipLine(l.closed ? [...pts, pts[0]] : pts, -hw, -hh, hw, hh).map(pts => ({ ...k, pts, closed: false })); }); }
  const o = objects(P, T, area), S = { area, plan: true, osm: { ...EMPTY(), buildings: o.buildings, green: o.green, roads: o.roads }, model: { buildings: [...o.buildings], trees: o.trees } };
  const set = gap => { S.interval = gap; S.dem = surf ? toDEM(surf, w, h, gap, P.z0 || 0) : demFrom(new Float32Array(64 * 64).fill(P.z0 || 0), 64, w, 64, h); const q = (P.z0 || 0) / gap, r = Math.abs(q - Math.round(q)) < 1e-6 ? q : 0; S.contours = lines.map(l => ({ ...l, z: +((P.z0 || 0) + l.lv * gap).toFixed(3), index: Math.abs((r + l.lv) / 5 - Math.round((r + l.lv) / 5)) < 1e-6 })); S.slope = null; }; set(P.gap); if (surf) S.setGap = v => { P.gap = v; set(v); }; return S;
}
/** Plan biriminden, planın merkezine göre metreye (x doğu, y kuzey) ve tersi */
export const placer = P => { const { rot, mpu } = P.place, cx = (P.box[0] + P.box[2]) / 2, cy = (P.box[1] + P.box[3]) / 2, c = Math.cos(rot) * mpu, s = Math.sin(rot) * mpu, q = mpu * mpu; return { to: p => [(p[0] - cx) * c - (p[1] - cy) * s, (p[0] - cx) * s + (p[1] - cy) * c], from: ([x, y]) => [cx + (x * c + y * s) / q, cy + (-x * s + y * c) / q] }; };
/** Projenin çevresiyle birlikte alanı: {area, T, back} */
export function siteArea(P) {
  const { to, from } = placer(P), [a, b, c, d] = bounds(footprint(P).map(to)), m = 2 * P.margin, w = Math.max(c - a + m, SIDE), h = Math.max(d - b + m, SIDE), k = Math.max(1, MIN / Math.max(w, h)), ox = (a + c) / 2, oy = (b + d) / 2, L = areaAt(P.place.lat, P.place.lng, 1000).toLL(ox, oy);
  if (Math.max(w, h) > MAX) throw Error('p_toobig'); return { area: areaAt(L[1], L[0], w * k, h * k), T: p => { const q = to(p); return [q[0] - ox, q[1] - oy]; }, back: (x, y) => from([x + ox, y + oy]) };
}
/** Gerçek konumdaki plan: arazi siteden, istenirse sınırın içi plandaki eğrilerden */
export async function buildReal(P, { signal, loadOSM, seedTrees }) {
  const { area, T, back } = siteArea(P), ring = footprint(P).map(T), [site, osm0] = await Promise.all([loadDEM(area, signal), loadOSM(area, signal).catch(e => { if (e.name === 'AbortError') throw e; console.warn(e); return null; })]), osm = osm0 || EMPTY(), o = objects(P, T, area), out = outside(ring);
  const S = { area, plan: true, dem: site, osm, noosm: !osm0 }, trees = seedTrees({ area, osm }), F = {}; seedTrees(Object.assign(F, { area, osm })); // ağaç tohumu, planın yolları ve binaları eklenmeden: mevcut ağaçlar yerinde kalır
  S.forest = F.forest; if (P.rmT && S.forest) { const { mask, N } = S.forest, k = area.size / N; for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) if (mask[j * N + i] && inRing(ring, (i + .5) * k - area.half, area.half - (j + .5) * k)) mask[j * N + i] = 0; }
  const kept = P.rmB ? osm.buildings.filter(out.building) : osm.buildings, solid = o.buildings.map(b => b.rings[0]); S.osm = { ...osm, buildings: [...kept, ...o.buildings], green: [...osm.green, ...o.green], roads: [...osm.roads, ...o.roads] };
  S.planObj = { ...o, clear: P.rmB ? ring : null };
  S.model = { buildings: [...S.osm.buildings], trees: [...(P.rmT ? trees.filter(out.tree) : trees).filter(t => !solid.some(r => inRing(r, t.x, t.y))), ...o.trees] };
  if (P.src === 'plan' && P.O.lines.length) {
    const box = grow(bounds([...P.O.lines.flatMap(l => l.pts), ...footprint(P)]), .01), { lv, R } = relief(P, box), { U, nx, ny } = surface(P.O.lines, lv, R, box), i = lv.reduce((a, v, k) => v != null && (a < 0 || v < lv[a]) ? k : a, 0), low = P.O.lines[i].pts.map(T); if (P.z0 == null) P.z0site = low.reduce((s, p) => s + site.sample(...p), 0) / low.length;
    const u = (x, y) => { const p = back(x, y), X = Math.max(0, Math.min(nx - 1.001, (p[0] - box[0]) / (box[2] - box[0]) * (nx - 1))), Y = Math.max(0, Math.min(ny - 1.001, (p[1] - box[1]) / (box[3] - box[1]) * (ny - 1))), a = X | 0, b = Y | 0, s = X - a, t = Y - b, k = b * nx + a; return (U[k] * (1 - s) + U[k + 1] * s) * (1 - t) + (U[k + nx] * (1 - s) + U[k + nx + 1] * s) * t; }, B = bounds(ring), blend = Math.max(6, Math.min(B[2] - B[0], B[3] - B[1]) * .06);
    const set = gap => { const z0 = P.z0 ?? P.z0site; S.dem = mergeDEM(site, ring, (x, y) => z0 + u(x, y) * gap, blend); S.interval = (S.dem.max - S.dem.min) / gap <= 60 ? gap : autoInterval(S.dem.max - S.dem.min); S.contours = contours(S.dem, S.interval); S.slope = null; }; set(P.gap); S.setGap = v => { P.gap = v; set(v); };
  } else { S.interval = autoInterval(site.max - site.min); S.contours = contours(site, S.interval); }
  return S;
}
