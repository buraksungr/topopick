// Plandaki eş yükselti çizgilerinden arazi. Çizgilerin sırası (kaçıncı eğri) ve aradaki yüzey bir kez hesaplanır;
// iki eğri arası kaç metre olduğu değişince yalnızca yükseklik çarpılır, bu yüzden 3D anında güncellenir. DOM gerektirmez.
import { demFrom, inRing, ringArea } from './geo.js';
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const bounds = pts => { let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; for (const [x, y] of pts) { a = Math.min(a, x); b = Math.min(b, y); c = Math.max(c, x); d = Math.max(d, y); } return [a, b, c, d]; };

/** Çizgileri ızgaraya döker, aralarında kalan bölgeleri numaralar. Açık uçlar en yakın uca ya da kenara uzatılır ki bölgeler birbirine sızmasın */
function regions(lines, [x0, y0, x1, y1], N) {
  const s = (N - 1) / Math.max(x1 - x0, y1 - y0), W = Math.max(8, Math.round((x1 - x0) * s) + 1), H = Math.max(8, Math.round((y1 - y0) * s) + 1), g = new Int32Array(W * H).fill(-1), size = Math.max(x1 - x0, y1 - y0);
  const cell = p => [Math.max(0, Math.min(W - 1, Math.round((p[0] - x0) * s))), Math.max(0, Math.min(H - 1, Math.round((p[1] - y0) * s)))], put = (a, b, id) => { let [x, y] = cell(a); const [u, v] = cell(b), dx = Math.abs(u - x), dy = -Math.abs(v - y), sx = x < u ? 1 : -1, sy = y < v ? 1 : -1; let e = dx + dy; for (;;) { g[y * W + x] = id; if (x === u && y === v) break; const q = 2 * e; if (q >= dy) { e += dy; x += sx; } if (q <= dx) { e += dx; y += sy; } } };
  const back = P => P.find(q => dist(q, P[0]) > size * .02) || P.at(-1), len = l => { let L = 0; for (let k = 1; k < l.pts.length; k++) L += dist(l.pts[k - 1], l.pts[k]); return L; }; // uçtaki küçük çengel yönü bozmasın
  const ends = [], same = lines.map((_, i) => i), root = i => { while (same[i] !== i) i = same[i]; return i; }; lines.forEach((l, i) => { for (let k = 1; k < l.pts.length; k++) put(l.pts[k - 1], l.pts[k], i); if (l.closed) put(l.pts.at(-1), l.pts[0], i); else ends.push({ i, p: l.pts[0], q: back(l.pts), L: len(l) }, { i, p: l.pts.at(-1), q: back([...l.pts].reverse()), L: len(l) }); });
  /** İki uç arasındaki köprü başka bir çizgiyi kesmemeli */
  const free = (a, b, i, j) => { const n = Math.ceil(dist(a, b) * s); for (let k = 2; k < n - 1; k++) { const [x, y] = cell([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]), v = g[y * W + x]; if (v >= 0 && v !== i && v !== j) return false; } return true; }, face = (e, o, d) => ((o.p[0] - e.p[0]) * (e.p[0] - e.q[0]) + (o.p[1] - e.p[1]) * (e.p[1] - e.q[1])) / d / (dist(e.p, e.q) || 1);
  // uç eşleme: birbirine bakan, araya çizgi girmeyen en uygun çift önce bağlanır
  const cand = [], mate = new Map(); for (let a = 0; a < ends.length; a++) for (let b = a + 1; b < ends.length; b++) { const e = ends[a], o = ends[b], d = dist(e.p, o.p); if (d >= size * .12) continue; const c1 = d ? face(e, o, d) : 1, c2 = d ? face(o, e, d) : 1, c = Math.min(c1, c2); if (e.i === o.i ? d < e.L * .35 && lines[e.i].pts.length > 3 : (d < size * .01 || c > (d < size * .03 ? -.3 : d < size * .06 ? .4 : .75)) && free(e.p, o.p, e.i, o.i)) cand.push([d * (e.i === o.i ? 1.5 : 1 + 4 * (2 - c1 - c2)), e, o]); }
  cand.sort((a, b) => a[0] - b[0]); for (const [, e, o] of cand) if (!mate.has(e) && !mate.has(o)) { mate.set(e, o); mate.set(o, e); }
  const loose = []; for (const e of ends) {
    const { p, q, i } = e, L = dist(p, q) || 1, u = [(p[0] - q[0]) / L, (p[1] - q[1]) / L], side = [[p[0] - x0, [x0, p[1]], -1, 0], [x1 - p[0], [x1, p[1]], 1, 0], [p[1] - y0, [p[0], y0], 0, -1], [y1 - p[1], [p[0], y1], 0, 1]].sort((a, b) => a[0] - b[0])[0]; let best = mate.get(e), bd = best ? dist(p, best.p) : size * .06;
    if (side[0] < size * .06 && side[0] <= bd) { put(p, side[1], i); continue; } if (best) { put(p, best.p, i); same[root(i)] = root(best.i); continue; } // köprülenen parçalar aynı eğridir
     loose.push(p); let k = 1; for (; k < size * s; k++) { const x = p[0] + u[0] * k / s, y = p[1] + u[1] * k / s; if (x < x0 || y < y0 || x > x1 || y > y1) break; } if (side[0] < size * .15) put(p, [Math.max(x0, Math.min(x1, p[0] + u[0] * k / s)), Math.max(y0, Math.min(y1, p[1] + u[1] * k / s))], i);
  }
  const r = new Int32Array(W * H).fill(-1), around = [], edge = [], st = []; let n = 0; const links = lines.map(() => new Set());
  for (let i = 0; i < g.length; i++) { if (g[i] >= 0 || r[i] >= 0) continue; const A = new Set(); let border = false; r[i] = n; st.push(i); while (st.length) { const k = st.pop(), x = k % W, y = (k - x) / W; for (const [q, ok] of [[k - 1, x > 0], [k + 1, x < W - 1], [k - W, y > 0], [k + W, y < H - 1]]) { if (!ok) { border = true; continue; } if (g[q] >= 0) A.add(g[q]); else if (r[q] < 0) { r[q] = n; st.push(q); } } } around.push(A); edge.push(border); n++; }
  for (let y = 0; y < H - 1; y++) for (let x = 0; x < W - 1; x++) { const a = g[y * W + x]; if (a >= 0) for (const b of [g[y * W + x + 1], g[(y + 1) * W + x]]) if (b >= 0 && b !== a) { links[a].add(b); links[b].add(a); } } // bitişik çizgiler
  return { g, r, W, H, s, around, edge, links, loose, same: lines.map((_, i) => root(i)) };
}
/** Her çizginin kaçıncı eğri olduğu. low işaretli çizgi 0'dır; pin verilen çizgi o sırada sabittir. Komşu iki eğri en çok bir sıra ayrılır.
 * Kurulu sıradan her sabit çizgiye uzaklığın en küçüğü alınır: iki alçak nokta arasında sırt kendiliğinden oluşur. */
export function levels(lines, box, N = 900) {
  const R = regions(lines, box, N), lv = new Array(lines.length).fill(null), own = lines.map(() => []), kin = lines.map(() => []); R.around.forEach((A, r) => A.forEach(i => own[i].push(r))); R.same.forEach((c, i) => kin[c].push(i));
  const pins = lines.map((l, i) => l.low ? [i, 0] : l.pin != null ? [i, l.pin] : null).filter(Boolean);
  for (const [i, v] of pins) { const d = new Map(), Q = [], seen = new Set(), add = (b, D) => { if (!d.has(b)) for (const k of kin[R.same[b]]) { d.set(k, D); Q.push(k); } }; add(i, 0); for (let h = 0; h < Q.length; h++) { const a = Q[h], D = d.get(a) + 1, go = b => add(b, D); for (const r of own[a]) if (!seen.has(r)) { seen.add(r); R.around[r].forEach(go); } R.links[a].forEach(go); } for (const [k, D] of d) lv[k] = lv[k] == null ? v + D : Math.min(lv[k], v + D); }
  for (const [i, v] of pins) for (const k of kin[R.same[i]]) if (k === i || !pins.some(p => p[0] === k)) lv[k] = v; return { lv, R };
}
/** Yüzey: kot birimi "eğri sırası" olan ızgara. Çizgilerin üstünde sabit, arada Laplace denklemiyle (sabun köpüğü) yayılır; en içteki tepe ve çukur hafifçe bombelenir */
export function surface(lines, lv, R, [x0, y0, x1, y1]) {
  const size = Math.max(x1 - x0, y1 - y0), n0 = 260, step = size / (n0 - 1), nx = Math.max(33, Math.round((x1 - x0) / step) + 1), ny = Math.max(33, Math.round((y1 - y0) / step) + 1); let U = null, un = 0, um = 0;
  for (const q of [16, 8, 4, 2, 1]) {
    const n = Math.max(5, Math.ceil((nx - 1) / q) + 1), m = Math.max(5, Math.ceil((ny - 1) / q) + 1), sx = (x1 - x0) / (n - 1), sy = (y1 - y0) / (m - 1), sum = new Float32Array(n * m), cnt = new Float32Array(n * m);
    lines.forEach((l, i) => { if (lv[i] == null) return; const P = l.closed ? [...l.pts, l.pts[0]] : l.pts; for (let k = 1; k < P.length; k++) { const a = P[k - 1], b = P[k], c = Math.max(1, Math.ceil(dist(a, b) / Math.min(sx, sy) * 2)); for (let t = 0; t < c; t++) { const X = Math.round((a[0] + (b[0] - a[0]) * t / c - x0) / sx), Y = Math.round((a[1] + (b[1] - a[1]) * t / c - y0) / sy); if (X < 0 || Y < 0 || X >= n || Y >= m) continue; sum[Y * n + X] += lv[i]; cnt[Y * n + X]++; } } });
    let mean = 0, c = 0; for (let i = 0; i < sum.length; i++) if (cnt[i]) { mean += sum[i] / cnt[i]; c++; } mean /= c || 1; const V = new Float32Array(n * m);
    for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) { const k = j * n + i; if (cnt[k]) V[k] = sum[k] / cnt[k]; else if (!U) V[k] = mean; else { const X = Math.min(un - 1.001, i / (n - 1) * (un - 1)), Y = Math.min(um - 1.001, j / (m - 1) * (um - 1)), a = X | 0, b = Y | 0, u = X - a, v = Y - b, o = b * un + a; V[k] = (U[o] * (1 - u) + U[o + 1] * u) * (1 - v) + (U[o + un] * (1 - u) + U[o + un + 1] * u) * v; } }
    const it = q > 4 ? 300 : q > 1 ? 160 : 90, w = 1.8; for (let e = 0; e < it; e++) for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) { const k = j * n + i; if (cnt[k]) continue; const a = (V[i ? k - 1 : k + 1] + V[i < n - 1 ? k + 1 : k - 1] + V[j ? k - n : k + n] + V[j < m - 1 ? k + n : k - n]) / 4; V[k] += w * (a - V[k]); } U = V; un = n; um = m;
  }
  // tek kapalı eğriyle çevrili en iç bölge: tepe ya da çukur
  const { r, W, H, around, edge } = R, leaf = around.map((A, k) => { if (edge[k] || A.size !== 1) return 0; const i = [...A][0]; if (!lines[i].closed || lv[i] == null) return 0; const o = around.filter((B, q) => q !== k && B.has(i)).flatMap(B => [...B]).filter(b => b !== i && lv[b] != null); return o.some(b => lv[b] < lv[i]) || !o.length ? 1 : o.some(b => lv[b] > lv[i]) ? -1 : 0; });
  if (leaf.some(Boolean)) { const d = new Float32Array(un * um), id = new Int32Array(un * um).fill(-1), top = new Map(), at = (i, j) => { const x = Math.round(i / (un - 1) * (W - 1)), y = Math.round(j / (um - 1) * (H - 1)); return r[y * W + x]; }; for (let j = 0; j < um; j++) for (let i = 0; i < un; i++) { const k = at(i, j); if (k >= 0 && leaf[k]) { id[j * un + i] = k; d[j * un + i] = 1e6; } } for (const back of [0, 1]) for (let y = 0; y < um; y++) for (let x = 0; x < un; x++) { const j = back ? um - 1 - y : y, i = back ? un - 1 - x : x, k = j * un + i; if (!d[k]) continue; const s = back ? 1 : -1; if (i + s >= 0 && i + s < un) d[k] = Math.min(d[k], d[k + s] + 1); if (j + s >= 0 && j + s < um) { d[k] = Math.min(d[k], d[k + s * un] + 1); for (const q of [-1, 1]) if (i + q >= 0 && i + q < un) d[k] = Math.min(d[k], d[k + s * un + q] + 1.414); } }
    for (let k = 0; k < d.length; k++) if (id[k] >= 0) top.set(id[k], Math.max(top.get(id[k]) || 0, d[k])); for (let k = 0; k < d.length; k++) if (id[k] >= 0) { const t = 1 - d[k] / (top.get(id[k]) + .5); U[k] += leaf[id[k]] * .4 * (1 - t * t); } }
  return { U, nx: un, ny: um };
}
/** Eğri sırası yüzeyini metreye çevirir. gap: iki eğri arası (m), z0: en alçak eğrinin kotu */
export const toDEM = ({ U, nx, ny }, w, h, gap, z0 = 0) => demFrom(U.map(v => z0 + v * gap), nx, w, ny, h);
/** Site arazisinin içine planın arazisini yerleştirir. ring: projenin sınırı (metre), T: metre -> plan yüzeyinin değeri. Kenarda blend metre boyunca yumuşak geçer */
export function mergeDEM(dem, ring, value, blend) {
  const h = Float32Array.from(dem.h), { nx, ny, sx, sy, hw, hh } = dem;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const x = i * sx - hw, y = j * sy - hh; if (!inRing(ring, x, y)) continue; const d = ringDistance(ring, x, y), t = Math.min(1, d / blend), w = t * t * (3 - 2 * t), v = value(x, y); h[j * nx + i] = h[j * nx + i] * (1 - w) + v * w; } return demFrom(h, nx, dem.w, ny, dem.d);
}
export function ringDistance(r, x, y) { let m = Infinity; for (let i = 0; i < r.length; i++) { const a = r[i], b = r[(i + 1) % r.length], u = b[0] - a[0], v = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * u + (y - a[1]) * v) / (u * u + v * v || 1))); m = Math.min(m, Math.hypot(a[0] + u * t - x, a[1] + v * t - y)); } return m; }
/** Karşılıklı noktalardan en uygun taşıma, döndürme ve ölçek. A: plan, B: hedef (metre) -> {k, rot, x, y, err} ; q = k·R(rot)·p + (x,y) */
export function fitPoints(A, B) {
  const n = A.length, c = P => [P.reduce((s, p) => s + p[0], 0) / n, P.reduce((s, p) => s + p[1], 0) / n], a = c(A), b = c(B); let s = 0, t = 0, d = 0; for (let i = 0; i < n; i++) { const x = A[i][0] - a[0], y = A[i][1] - a[1], u = B[i][0] - b[0], v = B[i][1] - b[1]; s += x * u + y * v; t += x * v - y * u; d += x * x + y * y; }
  const k = Math.hypot(s, t) / d, rot = Math.atan2(t, s), C = Math.cos(rot) * k, S = Math.sin(rot) * k, x = b[0] - a[0] * C + a[1] * S, y = b[1] - a[0] * S - a[1] * C; let e = 0; for (let i = 0; i < n; i++) e += (A[i][0] * C - A[i][1] * S + x - B[i][0]) ** 2 + (A[i][0] * S + A[i][1] * C + y - B[i][1]) ** 2; return { k, rot, x, y, err: Math.sqrt(e / n) };
}
/** Sınırın içindeki mevcut binalar (merkezi ya da köşesi içeride olan) ve ağaçlar ayıklanır */
export const outside = ring => ({ building: b => { const r = b.rings[0], c = [0, 1].map(k => r.reduce((s, p) => s + p[k], 0) / r.length); return !inRing(ring, ...c) && !r.some(p => inRing(ring, ...p)); }, tree: o => !inRing(ring, o.x, o.y) });
/** Bir başka halkanın içinde kalan halkalar (çatı, aydınlık çizgisi) ayrı bina sayılmaz */
export function outerRings(rings) { const L = rings.map(r => ({ r, a: Math.abs(ringArea(r)), b: bounds(r) })).sort((p, q) => q.a - p.a), out = []; for (const o of L) { const c = [0, 1].map(k => o.r.reduce((s, p) => s + p[k], 0) / o.r.length); if (!out.some(q => c[0] >= q.b[0] && c[0] <= q.b[2] && c[1] >= q.b[1] && c[1] <= q.b[3] && inRing(q.r, ...c))) out.push(o); } return out.map(o => o.r); }
