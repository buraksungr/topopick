// Koordinatlar, yükseklik verisi, eğriler. Yerel koordinat: alan merkezine göre metre, x doğu, y kuzey.
const C = 40075016.686, R2D = 180 / Math.PI;
export const mercX = lng => lng / 360 + 0.5;
export const mercY = lat => 0.5 - Math.asinh(Math.tan(lat / R2D)) / (2 * Math.PI);
export const invLat = y => Math.atan(Math.sinh((0.5 - y) * 2 * Math.PI)) * R2D;

/** Kuzeye hizalı kare alan. west/east boylam, center enlem. */
export function makeArea(west, east, lat) {
  const x0 = mercX(west), x1 = mercX(east), cx = (x0 + x1) / 2, cy = mercY(lat), M = C * Math.cos(lat / R2D), size = (x1 - x0) * M;
  const toLL = (x, y) => [(cx + x / M - 0.5) * 360, invLat(cy - y / M)];
  return { cx, cy, M, size, half: size / 2, lng: (cx - 0.5) * 360, lat, toLL, fromMerc: (mx, my) => [(mx - cx) * M, (cy - my) * M], zone: utmZone((cx - 0.5) * 360) };
}

/** Merkezi ve kenarı (metre) bilinen alan */
export const areaAt = (lat, lng, size) => { const d = size / (C * Math.cos(lat / R2D)) * 180; return makeArea(lng - d, lng + d, lat); };
export const MIN = 300, MAX = 8000;
/** Alanın linkteki yazımı: #harita=enlem,boylam,kenar[,aralık]. Aralık varsa link hazır haritayı açar. */
export const writeLink = (a, interval) => `#harita=${[a.lat.toFixed(6), a.lng.toFixed(6), Math.round(a.size), interval].filter(v => v != null).join(',')}`;
export function readLink(hash) {
  const m = /^#harita=(-?[\d.]+),(-?[\d.]+),(\d+)(?:,(auto|\d+))?$/.exec(hash.replace(/%2C/gi, ',')); if (!m) return null;
  const [lat, lng, size] = m.slice(1, 4).map(Number); if (!(Math.abs(lat) <= 84 && Math.abs(lng) <= 180 && size >= MIN && size <= MAX)) return null;
  return { lat, lng, size, interval: !m[4] ? null : INTERVALS.includes(+m[4]) ? +m[4] : 'auto' };
}

export const utmZone = lng => Math.floor((lng + 180) / 6) + 1;
/** WGS84 -> UTM (metre) */
export function toUTM(lng, lat, zone) {
  const a = 6378137, f = 1 / 298.257223563, k0 = 0.9996, e2 = f * (2 - f), ep = e2 / (1 - e2);
  const p = lat / R2D, l = (lng - (zone * 6 - 183)) / R2D, s = Math.sin(p), c = Math.cos(p), t = Math.tan(p) ** 2, cc = ep * c * c, A = l * c, N = a / Math.sqrt(1 - e2 * s * s);
  const m = a * ((1 - e2 / 4 - 3 * e2 ** 2 / 64 - 5 * e2 ** 3 / 256) * p - (3 * e2 / 8 + 3 * e2 ** 2 / 32 + 45 * e2 ** 3 / 1024) * Math.sin(2 * p) + (15 * e2 ** 2 / 256 + 45 * e2 ** 3 / 1024) * Math.sin(4 * p) - (35 * e2 ** 3 / 3072) * Math.sin(6 * p));
  const x = k0 * N * (A + (1 - t + cc) * A ** 3 / 6 + (5 - 18 * t + t * t + 72 * cc - 58 * ep) * A ** 5 / 120) + 500000;
  const y = k0 * (m + N * Math.sqrt(t) * Math.sign(p || 1) * (A * A / 2 + (5 - t + 9 * cc + 4 * cc * cc) * A ** 4 / 24 + (61 - 58 * t + t * t + 600 * cc - 330 * ep) * A ** 6 / 720));
  return [x, lat < 0 ? y + 1e7 : y];
}
export const localToUTM = (area, x, y) => toUTM(...area.toLL(x, y), area.zone);

const TERRAIN = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium';
/** Alan için n×n yükseklik ızgarası. satır 0 = güney, sütun 0 = batı. */
export async function loadDEM(area, signal) {
  const n = Math.max(96, Math.min(320, Math.round(area.size / 10))), step = area.size / (n - 1);
  const z = Math.max(8, Math.min(14, Math.ceil(Math.log2(area.M / 256 / Math.max(step, 7)))));
  const W = 2 ** z * 256, px = x => (area.cx + x / area.M) * W - 0.5, py = y => (area.cy - y / area.M) * W - 0.5;
  const tx0 = Math.floor(px(-area.half) / 256), tx1 = Math.floor((px(area.half) + 1) / 256), ty0 = Math.floor(py(area.half) / 256), ty1 = Math.floor((py(-area.half) + 1) / 256);
  const cw = (tx1 - tx0 + 1) * 256, ch = (ty1 - ty0 + 1) * 256;
  const cv = document.createElement('canvas'); cv.width = cw; cv.height = ch;
  const g = cv.getContext('2d', { willReadFrequently: true }); const jobs = [];
  for (let ty = ty0; ty <= ty1; ty++) for (let tx = tx0; tx <= tx1; tx++) jobs.push((async () => {
    const m = 2 ** z, r = await fetch(`${TERRAIN}/${z}/${((tx % m) + m) % m}/${ty}.png`, { signal });
    if (!r.ok) throw Error('Yükseklik verisi alınamadı (' + r.status + ')');
    const bmp = await createImageBitmap(await r.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
    g.drawImage(bmp, (tx - tx0) * 256, (ty - ty0) * 256);
  })());
  await Promise.all(jobs);
  const d = g.getImageData(0, 0, cw, ch).data;
  const at = (x, y) => { const i = (Math.min(ch - 1, y) * cw + Math.min(cw - 1, x)) * 4; return d[i] * 256 + d[i + 1] + d[i + 2] / 256 - 32768; };
  let h = new Float32Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const X = px(-area.half + i * step) - tx0 * 256, Y = py(-area.half + j * step) - ty0 * 256, x = Math.max(0, Math.floor(X)), y = Math.max(0, Math.floor(Y)), u = X - x, v = Y - y;
    h[j * n + i] = (at(x, y) * (1 - u) + at(x + 1, y) * u) * (1 - v) + (at(x, y + 1) * (1 - u) + at(x + 1, y + 1) * u) * v;
  }
  // Kaynak ~30 m; daha sık örneklenince oluşan basamakları yumuşat
  const r = Math.round(14 / step); if (r > 0) { h = blur(h, n, r); h = blur(h, n, r); }
  return demFrom(h, n, area.size);
}
export function demFrom(h, n, size) {
  let min = Infinity, max = -Infinity; for (const v of h) { if (v < min) min = v; if (v > max) max = v; }
  const step = size / (n - 1), half = size / 2;
  const sample = (x, y) => {
    const X = Math.max(0, Math.min(n - 1.0001, (x + half) / step)), Y = Math.max(0, Math.min(n - 1.0001, (y + half) / step)), i = X | 0, j = Y | 0, u = X - i, v = Y - j, k = j * n + i;
    return (h[k] * (1 - u) + h[k + 1] * u) * (1 - v) + (h[k + n] * (1 - u) + h[k + n + 1] * u) * v;
  };
  return { h, n, step, half, size, min, max, sample };
}
function blur(a, n, r) {
  const t = new Float32Array(n * n), o = new Float32Array(n * n), w = 2 * r + 1, c = v => v < 0 ? 0 : v >= n ? n - 1 : v;
  for (let j = 0; j < n; j++) { let s = 0; for (let k = -r; k <= r; k++) s += a[j * n + c(k)]; for (let i = 0; i < n; i++) { t[j * n + i] = s / w; s += a[j * n + c(i + r + 1)] - a[j * n + c(i - r)]; } }
  for (let i = 0; i < n; i++) { let s = 0; for (let k = -r; k <= r; k++) s += t[c(k) * n + i]; for (let j = 0; j < n; j++) { o[j * n + i] = s / w; s += t[c(j + r + 1) * n + i] - t[c(j - r) * n + i]; } }
  return o;
}

/** Tek seviye için birleştirilmiş eğriler. closed=true: ">= seviye" bölgesinin kapalı sınırları. */
export function isolines(dem, level, closed = false) {
  const { step, half } = dem, p = closed ? 1 : 0, n = dem.n + 2 * p; level += 1e-4;
  const val = (i, j) => { i -= p; j -= p; return i < 0 || j < 0 || i >= dem.n || j >= dem.n ? -1e9 : dem.h[j * dem.n + i]; };
  const link = new Map(), join = (a, b) => { (link.get(a) || link.set(a, []).get(a)).push(b); (link.get(b) || link.set(b, []).get(b)).push(a); };
  for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) {
    const a = val(i, j), b = val(i + 1, j), c = val(i + 1, j + 1), d = val(i, j + 1), k = (a >= level ? 1 : 0) | (b >= level ? 2 : 0) | (c >= level ? 4 : 0) | (d >= level ? 8 : 0);
    if (k === 0 || k === 15) continue;
    const S = 2 * (j * n + i), E = 2 * (j * n + i + 1) + 1, N = 2 * ((j + 1) * n + i), W = 2 * (j * n + i) + 1, hi = (a + b + c + d) / 4 >= level;
    switch (k) {
      case 1: case 14: join(W, S); break; case 2: case 13: join(S, E); break; case 4: case 11: join(E, N); break; case 8: case 7: join(N, W); break;
      case 3: case 12: join(W, E); break; case 6: case 9: join(S, N); break;
      case 5: if (hi) { join(W, N); join(S, E); } else { join(W, S); join(E, N); } break;
      case 10: if (hi) { join(W, S); join(E, N); } else { join(W, N); join(S, E); } break;
    }
  }
  const pt = e => {
    const v = e & 1, q = e >> 1, i = q % n, j = (q - i) / n, a = val(i, j), b = v ? val(i, j + 1) : val(i + 1, j), t = (level - a) / (b - a);
    const c = u => Math.max(-half, Math.min(half, (u - p) * step - half));
    return [c(i + (v ? 0 : t)), c(j + (v ? t : 0))];
  };
  const out = [];
  const walk = s => {
    const pts = [pt(s)]; let cur = s;
    for (;;) { const nx = link.get(cur); if (!nx || !nx.length) break; const b = nx.pop(), back = link.get(b); back.splice(back.indexOf(cur), 1); cur = b; if (cur === s) return out.push({ pts, closed: true }); pts.push(pt(cur)); }
    if (pts.length > 1) out.push({ pts, closed: false });
  };
  for (const [e, l] of link) if (l.length === 1) walk(e);
  for (const [e, l] of link) if (l.length) walk(e);
  return out;
}

export const INTERVALS = [5, 10, 25, 50, 100];
export const autoInterval = range => INTERVALS.find(i => range / i <= 24) || 100;
// 0 m eğrisi 0,6 m'den geçirilir: deniz yüzeyindeki gürültü kıyıda çift çizgi oluşturuyor
export function contours(dem, interval) {
  const out = [];
  for (let l = Math.ceil(dem.min / interval) * interval + 0; l <= dem.max; l += interval)
    for (const c of isolines(dem, l === 0 ? .6 : l)) if (c.pts.length > 3) out.push({ z: l, index: Math.round(l / interval) % 5 === 0, ...c });
  return out;
}

/** Ana eğrilerdeki kot yazılarının yerleri: eğri boyunca sık, birbirinden en az gap metre uzak */
export function labelSpots(list, size) {
  const every = size / 6, gap = size / 13, edge = size / 2 - size / 40, out = [];
  for (const c of list) if (c.index) {
    const P = c.closed ? [...c.pts, c.pts[0]] : c.pts, D = [0]; for (let i = 1; i < P.length; i++) D.push(D[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
    const len = D.at(-1), w = size / 34; if (len < size / 9) continue; const n = Math.max(1, Math.round(len / every));
    const at = s => { let i = 1; while (i < P.length - 1 && D[i] < s) i++; const t = (s - D[i - 1]) / (D[i] - D[i - 1] || 1); return [P[i - 1][0] + (P[i][0] - P[i - 1][0]) * t, P[i - 1][1] + (P[i][1] - P[i - 1][1]) * t]; };
    for (let k = 0; k < n; k++) for (const o of [0, .15, -.15, .3, -.3]) {
      const s = (k + .5 + o) * len / n, p = at(s), a = at(Math.max(0, s - w / 2)), b = at(Math.min(len, s + w / 2)), d = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (Math.abs(p[0]) > edge || Math.abs(p[1]) > edge || d < w * .85 || out.some(q => Math.hypot(q.p[0] - p[0], q.p[1] - p[1]) < gap)) continue; // kenar, keskin dönüş, komşu yazı
      let r = Math.atan2(b[1] - a[1], b[0] - a[0]); if (r > Math.PI / 2) r -= Math.PI; if (r < -Math.PI / 2) r += Math.PI; out.push({ p, rot: r, z: c.z }); break;
    }
  }
  return out;
}

/** Eğim yüzdesi (Horn) ve sınıf dağılımı. Renkler: %0-10, %10-20, %20-30, %30 üstü */
export const SLOPES = ['#F7F5F0', '#F4BBA5', '#E64A19', '#1A1A1A'];
export function slope(dem) {
  const { h, n, step } = dem, cls = new Uint8Array(n * n), share = [0, 0, 0, 0], c = v => v < 0 ? 0 : v >= n ? n - 1 : v;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const q = (a, b) => h[c(j + b) * n + c(i + a)], ex = i === 0 || i === n - 1 ? 2 : 1, ey = j === 0 || j === n - 1 ? 2 : 1;
    const dx = (q(1, -1) + 2 * q(1, 0) + q(1, 1) - q(-1, -1) - 2 * q(-1, 0) - q(-1, 1)) / (8 * step) * ex, dy = (q(-1, 1) + 2 * q(0, 1) + q(1, 1) - q(-1, -1) - 2 * q(0, -1) - q(1, -1)) / (8 * step) * ey;
    const s = Math.hypot(dx, dy) * 100, k = s < 10 ? 0 : s < 20 ? 1 : s < 30 ? 2 : 3; cls[j * n + i] = k; share[k]++;
  }
  return { cls, n, share: share.map(v => v / (n * n) * 100) };
}

// ---- kırpma ----
export function clipRing(ring, x0, y0, x1, y1) {
  const cut = (pts, ins, hit) => { const o = []; for (let i = 0; i < pts.length; i++) { const a = pts[(i + pts.length - 1) % pts.length], b = pts[i], ia = ins(a), ib = ins(b); if (ia !== ib) o.push(hit(a, b)); if (ib) o.push(b); } return o; };
  const X = v => (a, b) => [v, a[1] + (b[1] - a[1]) * (v - a[0]) / (b[0] - a[0])], Y = v => (a, b) => [a[0] + (b[0] - a[0]) * (v - a[1]) / (b[1] - a[1]), v];
  let p = ring; p = cut(p, q => q[0] >= x0, X(x0)); p = cut(p, q => q[0] <= x1, X(x1)); p = cut(p, q => q[1] >= y0, Y(y0)); return cut(p, q => q[1] <= y1, Y(y1));
}
export function clipLine(pts, x0, y0, x1, y1) {
  const out = []; let cur = null;
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1], [bx, by] = pts[i], dx = bx - ax, dy = by - ay; let t0 = 0, t1 = 1, ok = true;
    for (const [p, q] of [[-dx, ax - x0], [dx, x1 - ax], [-dy, ay - y0], [dy, y1 - ay]]) { if (p === 0) { if (q < 0) ok = false; } else { const r = q / p; if (p < 0) t0 = Math.max(t0, r); else t1 = Math.min(t1, r); } }
    if (!ok || t0 >= t1) { cur = null; continue; }
    const a = [ax + dx * t0, ay + dy * t0], b = [ax + dx * t1, ay + dy * t1];
    if (!cur || t0 > 0) out.push(cur = [a]); cur.push(b); if (t1 < 1) cur = null;
  }
  return out;
}
export const ringArea = r => { let s = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) s += r[j][0] * r[i][1] - r[i][0] * r[j][1]; return s / 2; };
export const inRing = (r, x, y) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if (r[i][1] > y !== r[j][1] > y && x < (r[j][0] - r[i][0]) * (y - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) c = !c; return c; };
