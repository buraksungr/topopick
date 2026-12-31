// Görseldeki eş yükselti çizgilerini bulur: ikili maske -> inceltme -> çizgi izleme -> kopukları birleştirme -> eğri olmayanları ayıklama.
// Sonuç kesin değildir; kullanıcı düzenleyicide düzeltir. DOM gerektirmez.
const D8 = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]], dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const length = P => { let s = 0; for (let i = 1; i < P.length; i++) s += dist(P[i - 1], P[i]); return s; };
/** Ramer-Douglas-Peucker sadeleştirme */
export function simplify(P, eps) {
  if (P.length < 3) return P; const keep = new Uint8Array(P.length); keep[0] = keep[P.length - 1] = 1; const st = [[0, P.length - 1]];
  while (st.length) { const [a, b] = st.pop(), A = P[a], B = P[b], L = dist(A, B); let m = 0, k = -1; for (let i = a + 1; i < b; i++) { const d = L ? Math.abs((B[0] - A[0]) * (A[1] - P[i][1]) - (A[0] - P[i][0]) * (B[1] - A[1])) / L : dist(P[i], A); if (d > m) { m = d; k = i; } } if (m > eps) { keep[k] = 1; st.push([a, k], [k, b]); } } return P.filter((_, i) => keep[i]);
}
function mask({ data: d, width: W, height: H }, color, sens) {
  const N = W * H, m = new Uint8Array(N), hist = [0, 1, 2].map(() => new Uint32Array(256)); for (let i = 0; i < N; i += 7) for (let c = 0; c < 3; c++) hist[c][d[i * 4 + c]]++;
  const bg = hist.map(h => { let best = 0, b = 0; for (let v = 0; v < 256; v++) { let s = 0; for (let k = -3; k <= 3; k++) s += h[v + k] || 0; if (s > best) { best = s; b = v; } } return b; }); // zemin: en sık renk
  if (color) { // çizgi rengi seçildi: zeminle o rengin karışımı olan pikseller
    const c = color.map((v, i) => v - bg[i]), L = c[0] ** 2 + c[1] ** 2 + c[2] ** 2; if (L < 300) return { m, bg }; const near = .12 + sens * .1, len = Math.sqrt(L), min = .62 - sens * .3;
    for (let i = 0; i < N; i++) { const p = [0, 1, 2].map(k => d[i * 4 + k] - bg[k]), a = (p[0] * c[0] + p[1] * c[1] + p[2] * c[2]) / L; if (a < min) continue; const e = Math.hypot(...p.map((v, k) => v - c[k] * a)); if (a < 1.5 && e < near * len * a + 16) m[i] = 1; } return { m, bg };
  }
  // renk yoksa: çevresine göre zeminden belirgin uzaklaşan pikseller (yerel eşik, gölgeli taramalarda da çalışır)
  const v = new Uint8Array(N); for (let i = 0; i < N; i++) v[i] = Math.max(Math.abs(d[i * 4] - bg[0]), Math.abs(d[i * 4 + 1] - bg[1]), Math.abs(d[i * 4 + 2] - bg[2]));
  const S = new Float64Array((W + 1) * (H + 1)); for (let y = 0; y < H; y++) { let r = 0; for (let x = 0; x < W; x++) { r += v[y * W + x]; S[(y + 1) * (W + 1) + x + 1] = S[y * (W + 1) + x + 1] + r; } }
  const R = Math.max(8, Math.round(Math.max(W, H) / 90)), t = 62 - sens * 48; for (let y = 0; y < H; y++) { const y0 = Math.max(0, y - R), y1 = Math.min(H, y + R + 1); for (let x = 0; x < W; x++) { const x0 = Math.max(0, x - R), x1 = Math.min(W, x + R + 1), q = (S[y1 * (W + 1) + x1] - S[y0 * (W + 1) + x1] - S[y1 * (W + 1) + x0] + S[y0 * (W + 1) + x0]) / ((x1 - x0) * (y1 - y0)); if (v[y * W + x] > q + t) m[y * W + x] = 1; } } return { m, bg };
}
/** Kalın lekeler (dolu bina, tarama) çizgi değildir: içine r yarıçaplı daire sığan yerler çevresiyle silinir */
function thin1(m, W, H, r) {
  const N = W * H, dt = (inv) => { const o = new Float32Array(N).fill(1e6); for (let i = 0; i < N; i++) if (inv(i)) o[i] = 0; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; if (x) o[i] = Math.min(o[i], o[i - 1] + 1); if (y) { o[i] = Math.min(o[i], o[i - W] + 1); if (x) o[i] = Math.min(o[i], o[i - W - 1] + 1.414); if (x < W - 1) o[i] = Math.min(o[i], o[i - W + 1] + 1.414); } } for (let y = H - 1; y >= 0; y--) for (let x = W - 1; x >= 0; x--) { const i = y * W + x; if (x < W - 1) o[i] = Math.min(o[i], o[i + 1] + 1); if (y < H - 1) { o[i] = Math.min(o[i], o[i + W] + 1); if (x < W - 1) o[i] = Math.min(o[i], o[i + W + 1] + 1.414); if (x) o[i] = Math.min(o[i], o[i + W - 1] + 1.414); } } return o; };
  const a = dt(i => !m[i]); if (!a.some(v => v > r)) return; const b = dt(i => a[i] > r); for (let i = 0; i < N; i++) if (b[i] <= r + 2) m[i] = 0;
}
/** Zhang-Suen inceltmesi: çizgi bir piksel kalır */
function skeleton(m, W, H) {
  for (let x = 0; x < W; x++) m[x] = m[(H - 1) * W + x] = 0; for (let y = 0; y < H; y++) m[y * W] = m[y * W + W - 1] = 0;
  let on = []; for (let i = 0; i < m.length; i++) if (m[i]) on.push(i); const O = [-W, -W + 1, 1, W + 1, W, W - 1, -1, -W - 1];
  for (let go = true, n = 0; go && n < 60; n++) { go = false; for (const s of [0, 1]) { const del = []; for (const i of on) { const p = O.map(o => m[i + o]), b = p[0] + p[1] + p[2] + p[3] + p[4] + p[5] + p[6] + p[7]; if (b < 2 || b > 6) continue; let a = 0; for (let k = 0; k < 8; k++) if (!p[k] && p[(k + 1) % 8]) a++; if (a !== 1) continue; if (s ? p[0] * p[2] * p[6] || p[0] * p[4] * p[6] : p[0] * p[2] * p[4] || p[2] * p[4] * p[6]) continue; del.push(i); } if (del.length) { go = true; for (const i of del) m[i] = 0; on = on.filter(i => m[i]); } } }
  for (const i of on) { const p = O.map(o => m[i + o]); for (const [a, b, c, d, e] of [[0, 2, 5, 4, 6], [2, 4, 7, 6, 0], [4, 6, 1, 0, 2], [6, 0, 3, 2, 4]]) if (p[a] && p[b] && !p[c] && !p[d] && !p[e]) { m[i] = 0; break; } } return on.filter(i => m[i]); // merdiven köşeleri atılır
}
/** İskeleti düğümler arasında çizgilere ayırır; kavşakta en düz devam eden çift tek çizgi olur */
function graph(m, on, W) {
  const O = D8.map(([x, y]) => y * W + x), nb = i => O.filter(o => m[i + o]).map(o => i + o), J = new Map(), XY = i => [i % W + .5, Math.floor(i / W) + .5]; let n = 0;
  for (const i of on) if (nb(i).length > 2 && !J.has(i)) { const st = [i]; J.set(i, n); while (st.length) for (const k of nb(st.pop())) if (!J.has(k) && nb(k).length > 2) { J.set(k, n); st.push(k); } n++; }
  const C = Array.from({ length: n }, () => [0, 0, 0]); for (const [i, k] of J) { const p = XY(i); C[k][0] += p[0]; C[k][1] += p[1]; C[k][2]++; } const seen = new Set(), edges = [];
  const walk = (from, i, node) => { const P = node != null ? [[C[node][0] / C[node][2], C[node][1] / C[node][2]]] : []; let prev = from, end = null; for (;;) { seen.add(i); P.push(XY(i)); const q = nb(i).filter(k => k !== prev && !(node != null && P.length < 3 && J.get(k) === node)), j = q.find(k => J.has(k)); if (j != null) { end = J.get(j); P.push([C[end][0] / C[end][2], C[end][1] / C[end][2]]); break; } const k = q.find(k => !seen.has(k)); if (k == null) break; prev = i; i = k; } return { P, a: node, b: end }; };
  for (const [i, k] of J) for (const q of nb(i)) if (!J.has(q) && !seen.has(q)) edges.push(walk(i, q, k)); for (const i of on) if (!J.has(i) && !seen.has(i) && nb(i).length === 1) edges.push(walk(-1, i, null)); for (const i of on) if (!J.has(i) && !seen.has(i)) { const e = walk(-1, i, null); if (e.P.length > 2 && dist(e.P[0], e.P.at(-1)) < 2) e.closed = true; edges.push(e); }
  return { edges, n };
}
const dirAt = (P, end, k = 9) => { const Q = end ? [...P].reverse() : P, a = Q[0], b = Q[Math.min(Q.length - 1, k)], L = dist(a, b) || 1; return [(a[0] - b[0]) / L, (a[1] - b[1]) / L]; }; // uçtan dışarı doğru
/** img: {data, width, height}. opt: {color: [r,g,b] | null, sens: 0..1, box: [x0,y0,x1,y1]} -> [{pts: [[x,y]...], closed}] (piksel, y aşağı) */
export function traceContours(img, { color = null, sens = .5, box } = {}) {
  const { width: W, height: H } = img, M = Math.max(W, H), { m } = mask(img, color, sens); if (box) for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (x < box[0] || x > box[2] || y < box[1] || y > box[3]) m[y * W + x] = 0;
  thin1(m, W, H, Math.max(3, M / 380)); const on = skeleton(m, W, H); let { edges, n } = graph(m, on, W); const spur = Math.max(6, M / 200);
  const deg = () => { const at = Array.from({ length: n }, () => []); edges.forEach((e, i) => { if (e.a != null) at[e.a].push([i, 0]); if (e.b != null) at[e.b].push([i, 1]); }); return at; };
  { const at = deg(), bad = new Set(); for (const l of at) if (l.length > 2) for (const [i, s] of l) { const e = edges[i]; if ((s ? e.a : e.b) == null && length(e.P) < spur) bad.add(i); } edges = edges.filter((_, i) => !bad.has(i)); }
  // kavşaklarda eşleme: en küçük dönüş açısı önce
  const mate = new Map(), K = (i, s) => i * 2 + s; for (const l of deg()) { const c = []; for (let x = 0; x < l.length; x++) for (let y = x + 1; y < l.length; y++) { const a = dirAt(edges[l[x][0]].P, l[x][1]), b = dirAt(edges[l[y][0]].P, l[y][1]); c.push([-(a[0] * b[0] + a[1] * b[1]), l[x], l[y]]); } c.sort((a, b) => b[0] - a[0]); for (const [q, a, b] of c) if ((q > .72 || l.length === 2) && !mate.has(K(...a)) && !mate.has(K(...b))) { mate.set(K(...a), K(...b)); mate.set(K(...b), K(...a)); } }
  let lines = []; const used = new Set(); edges.forEach((e, i) => { if (used.has(i)) return; if (e.closed) { used.add(i); lines.push({ pts: e.P, closed: true }); return; } let s = K(i, 0), closed = false; for (let g = 0; mate.has(s) && g < edges.length; g++) { const o = mate.get(s); s = o ^ 1; if (s >> 1 === i) { closed = true; break; } } const start = closed ? K(i, 0) : s, P = []; let c = start; for (;;) { const q = c >> 1; if (used.has(q)) break; used.add(q); const E = c & 1 ? [...edges[q].P].reverse() : edges[q].P; P.push(...(P.length ? E.slice(1) : E)); const o = mate.get(c ^ 1); if (o == null) break; c = o; } if (closed) P.pop(); lines.push({ pts: P, closed }); });
  // kopuk uçlar (kot yazısı, kesikli çizgi) yön ve uzaklığa göre birleşir
  const min = M * (.055 - sens * .025), gap = M * (.012 + sens * .028); lines = lines.filter(l => { const L = length(l.pts); return L >= min * .5 || (L > M / 220 && dist(l.pts[0], l.pts.at(-1)) / L > .92); });
  for (let round = 0; round < 3; round++) {
    const E = []; lines.forEach((l, i) => { if (!l.closed) for (const s of [0, 1]) E.push({ i, s, p: s ? l.pts.at(-1) : l.pts[0], d: dirAt(l.pts, s, 14), L: length(l.pts) }); }); const c = [];
    for (let a = 0; a < E.length; a++) for (let b = a + 1; b < E.length; b++) { const A = E[a], B = E[b], v = [B.p[0] - A.p[0], B.p[1] - A.p[1]], g = Math.hypot(...v), small = Math.min(A.L, B.L) < min * .5; if (g > (small ? gap * .55 : gap) || (A.i === B.i && A.L < g * 4)) continue; const u = g > 1.5 ? [v[0] / g, v[1] / g] : A.d, x = A.d[0] * u[0] + A.d[1] * u[1], y = -(B.d[0] * u[0] + B.d[1] * u[1]), lim = g < 5 ? .2 : .72; if (x < lim || y < lim) continue; c.push([g * (3 - x - y), A, B]); }
    if (!c.length) break; c.sort((p, q) => p[0] - q[0]); const busy = new Set(), next = [...lines]; for (const [, A, B] of c) { if (busy.has(A.i) || busy.has(B.i)) continue; busy.add(A.i); busy.add(B.i); if (A.i === B.i) { next[A.i] = { pts: lines[A.i].pts, closed: true }; continue; } const P = A.s ? lines[A.i].pts : [...lines[A.i].pts].reverse(), Q = B.s ? [...lines[B.i].pts].reverse() : lines[B.i].pts; next[A.i] = { pts: [...P, ...Q], closed: false }; next[B.i] = null; } lines = next.filter(Boolean);
  }
  return lines.filter(l => {
    const L = length(l.pts); if (L < min) return false; let a = 1e9, b = 1e9, c = -1e9, d = -1e9; for (const [x, y] of l.pts) { a = Math.min(a, x); b = Math.min(b, y); c = Math.max(c, x); d = Math.max(d, y); } if (Math.max(c - a, d - b) < min * .45) return false;
    if (!l.closed && simplify(l.pts, 1.6 + M / 1500).length === 2) return false; // cetvelle çizilmiş gibi düz: yol, çerçeve, ızgara
    if (!color) { const Q = simplify(l.closed ? [...l.pts, l.pts[0]] : l.pts, .8 + M / 2500); let s = 0; for (let i = 1; i < Q.length; i++) if (dist(Q[i - 1], Q[i]) > M * .13) s += dist(Q[i - 1], Q[i]); if (s / L > .8) return false; } // uzun düz parçalardan oluşan kırık çizgi: yol, kanal, parsel
    const Q = simplify(l.closed ? [...l.pts, l.pts[0]] : l.pts, 2 + M / 900); let sharp = 0, flat = 0; for (let i = 1; i < Q.length; i++) if (dist(Q[i - 1], Q[i]) > M * .035) flat += dist(Q[i - 1], Q[i]); for (let i = 1; i < Q.length - 1; i++) { const u = [Q[i][0] - Q[i - 1][0], Q[i][1] - Q[i - 1][1]], v = [Q[i + 1][0] - Q[i][0], Q[i + 1][1] - Q[i][1]], t = Math.abs(Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1])); if (t > 1.05) sharp++; }
    return !(sharp >= 2 && (sharp / (Q.length - 2) > .55 || (sharp >= 3 && flat / L > .75))); // köşeli kapalı biçimler: bina, parsel, pafta çerçevesi
  }).map(l => { const P = l.pts, n = P.length, S = P.map((p, i) => { if (!l.closed && (i < 2 || i > n - 3)) return p; let x = 0, y = 0; for (let k = -2; k <= 2; k++) { const q = P[(i + k + n) % n]; x += q[0]; y += q[1]; } return [x / 5, y / 5]; }); return { pts: simplify(l.closed ? [...S, S[0]] : S, .6).slice(0, l.closed ? -1 : undefined), closed: l.closed }; }).filter(l => l.pts.length > (l.closed ? 3 : 1));
}
