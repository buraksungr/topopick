// Koordinatlar, yükseklik verisi, eğriler. Yerel koordinat: alan merkezine göre metre, x doğu, y kuzey.
import { get, firstOf } from './net.js';
const C = 40075016.686, R2D = 180 / Math.PI;
export const mercX = lng => lng / 360 + 0.5;
export const mercY = lat => 0.5 - Math.asinh(Math.tan(lat / R2D)) / (2 * Math.PI);
export const invLat = y => Math.atan(Math.sinh((0.5 - y) * 2 * Math.PI)) * R2D;

/** Kuzeye hizalı dikdörtgen alan. west/east boylam, lat orta enlem, ratio en/boy (1: kare).
 * w, h: en ve boy (metre); hw, hh: yarıları; size: uzun kenar, half: yarısı. */
export function makeArea(west, east, lat, ratio = 1) {
  const x0 = mercX(west), x1 = mercX(east), cx = (x0 + x1) / 2, cy = mercY(lat), M = C * Math.cos(lat / R2D), w = (x1 - x0) * M, h = w / ratio, size = Math.max(w, h);
  const toLL = (x, y) => [(cx + x / M - 0.5) * 360, invLat(cy - y / M)];
  return { cx, cy, M, w, h, hw: w / 2, hh: h / 2, size, half: size / 2, lng: (cx - 0.5) * 360, lat, toLL, fromMerc: (mx, my) => [(mx - cx) * M, (cy - my) * M], zone: utmZone((cx - 0.5) * 360) };
}

/** Merkezi, eni ve boyu (metre) bilinen alan */
export const areaAt = (lat, lng, w, h = w) => { const d = w / (C * Math.cos(lat / R2D)) * 180; return makeArea(lng - d, lng + d, lat, w / h); };
/** Konumu olmayan alan (yüklenen plan): koordinatlar yereldir, sol alt köşe 0,0. name: dosya adında kullanılır */
export const localArea = (w, h, name) => ({ ...areaAt(0, 0, w, h), local: name || 'plan' });
export const MIN = 300, MAX = 8000, SIDE = 200; // uzun kenarın sınırları, SIDE kısa kenarın alt sınırı (metre)
/** Alanın linkteki yazımı: #harita=enlem,boylam,kenar[,aralık]; kare değilse kenar yerine enxboy. Aralık varsa link hazır haritayı açar. */
export const writeLink = (a, interval) => `#harita=${[a.lat.toFixed(6), a.lng.toFixed(6), Math.round(a.w) === Math.round(a.h) ? Math.round(a.w) : `${Math.round(a.w)}x${Math.round(a.h)}`, interval].filter(v => v != null).join(',')}`;
export function readLink(hash) {
  const m = /^#harita=(-?[\d.]+),(-?[\d.]+),(\d+)(?:x(\d+))?(?:,(auto|\d+))?$/.exec(hash.replace(/%2C/gi, ',')); if (!m) return null;
  const [lat, lng, w] = m.slice(1, 4).map(Number), h = m[4] ? +m[4] : w, size = Math.max(w, h), side = Math.min(w, h); if (!(Math.abs(lat) <= 84 && Math.abs(lng) <= 180 && size >= MIN && size <= MAX && side >= SIDE)) return null;
  return { lat, lng, w, h, interval: !m[5] ? null : INTERVALS.includes(+m[5]) ? +m[5] : 'auto' };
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
export const localToUTM = (area, x, y) => area.local ? [x + area.hw, y + area.hh] : toUTM(...area.toLL(x, y), area.zone);

/** Yükseklik karoları. İlki yanıt vermezse ikincisi kullanılır; ikisi de terrarium kodlu ve anahtarsızdır */
const DEMS = [{ url: (z, x, y) => `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${x}/${y}.png`, size: 256, max: 14 }, { src: 'mapterhorn', url: (z, x, y) => `https://tiles.mapterhorn.com/${z}/${x}/${y}.webp`, size: 512, max: 12 }], fromDEM = firstOf(DEMS);
/** Alan için nx×ny yükseklik ızgarası. satır 0 = güney, sütun 0 = batı. */
export const loadDEM = (area, signal) => fromDEM(src => demTiles(src, area, signal), signal);
async function demTiles({ src, url, size: Q, max }, area, signal) {
  const n = Math.max(96, Math.min(320, Math.round(area.size / 10))), step = area.size / (n - 1), cells = v => Math.max(32, Math.round(v / step) + 1), nx = cells(area.w), ny = cells(area.h), sx = area.w / (nx - 1), sy = area.h / (ny - 1);
  const z = Math.min(max, Math.max(8, Math.min(14, Math.ceil(Math.log2(area.M / 256 / Math.max(step, 7))))) - Math.log2(Q / 256));
  const W = 2 ** z * Q, px = x => (area.cx + x / area.M) * W - 0.5, py = y => (area.cy - y / area.M) * W - 0.5;
  const tx0 = Math.floor(px(-area.hw) / Q), tx1 = Math.floor((px(area.hw) + 1) / Q), ty0 = Math.floor(py(area.hh) / Q), ty1 = Math.floor((py(-area.hh) + 1) / Q);
  const cw = (tx1 - tx0 + 1) * Q, ch = (ty1 - ty0 + 1) * Q;
  const cv = document.createElement('canvas'); cv.width = cw; cv.height = ch;
  const g = cv.getContext('2d', { willReadFrequently: true }); const jobs = [];
  for (let ty = ty0; ty <= ty1; ty++) for (let tx = tx0; tx <= tx1; tx++) jobs.push((async () => {
    const m = 2 ** z, b = await get(url(z, ((tx % m) + m) % m, ty), { signal });
    if (!b) throw Error('Yükseklik karosu yok');
    const bmp = await createImageBitmap(new Blob([b]), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
    g.drawImage(bmp, (tx - tx0) * Q, (ty - ty0) * Q);
  })());
  await Promise.all(jobs);
  const d = g.getImageData(0, 0, cw, ch).data;
  const at = (x, y) => { const i = (Math.min(ch - 1, y) * cw + Math.min(cw - 1, x)) * 4; return d[i] * 256 + d[i + 1] + d[i + 2] / 256 - 32768; };
  let h = new Float32Array(nx * ny);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const X = px(-area.hw + i * sx) - tx0 * Q, Y = py(-area.hh + j * sy) - ty0 * Q, x = Math.max(0, Math.floor(X)), y = Math.max(0, Math.floor(Y)), u = X - x, v = Y - y;
    h[j * nx + i] = (at(x, y) * (1 - u) + at(x + 1, y) * u) * (1 - v) + (at(x, y + 1) * (1 - u) + at(x + 1, y + 1) * u) * v;
  }
  // Kaynak ~30 m; daha sık örneklenince oluşan basamakları yumuşat
  const rx = Math.round(14 / sx), ry = Math.round(14 / sy); if (rx || ry) { h = blur(h, nx, ny, rx, ry); h = blur(h, nx, ny, rx, ry); }
  return Object.assign(demFrom(h, nx, area.w, ny, area.h), { src });
}
/** h: satır satır kotlar (nx×ny), w×d: metre olarak en ve boy */
export function demFrom(h, nx, w, ny = nx, d = w) {
  let min = Infinity, max = -Infinity; for (const v of h) { if (v < min) min = v; if (v > max) max = v; }
  const sx = w / (nx - 1), sy = d / (ny - 1), hw = w / 2, hh = d / 2;
  const sample = (x, y) => {
    const X = Math.max(0, Math.min(nx - 1.0001, (x + hw) / sx)), Y = Math.max(0, Math.min(ny - 1.0001, (y + hh) / sy)), i = X | 0, j = Y | 0, u = X - i, v = Y - j, k = j * nx + i;
    return (h[k] * (1 - u) + h[k + 1] * u) * (1 - v) + (h[k + nx] * (1 - u) + h[k + nx + 1] * u) * v;
  };
  return { h, nx, ny, sx, sy, hw, hh, w, d, step: Math.max(sx, sy), min, max, sample };
}
function blur(a, n, m, r, q) {
  const t = new Float32Array(n * m), o = new Float32Array(n * m), clamp = l => v => v < 0 ? 0 : v >= l ? l - 1 : v, c = clamp(n), e = clamp(m);
  for (let j = 0; j < m; j++) { let s = 0; for (let k = -r; k <= r; k++) s += a[j * n + c(k)]; for (let i = 0; i < n; i++) { t[j * n + i] = s / (2 * r + 1); s += a[j * n + c(i + r + 1)] - a[j * n + c(i - r)]; } }
  for (let i = 0; i < n; i++) { let s = 0; for (let k = -q; k <= q; k++) s += t[e(k) * n + i]; for (let j = 0; j < m; j++) { o[j * n + i] = s / (2 * q + 1); s += t[e(j + q + 1) * n + i] - t[e(j - q) * n + i]; } }
  return o;
}

/** Tek seviye için birleştirilmiş eğriler. closed=true: ">= seviye" bölgesinin kapalı sınırları. */
export function isolines(dem, level, closed = false) {
  const { sx, sy, hw, hh, nx, ny } = dem, p = closed ? 1 : 0, n = nx + 2 * p, m = ny + 2 * p; level += 1e-4;
  const val = (i, j) => { i -= p; j -= p; return i < 0 || j < 0 || i >= nx || j >= ny ? -1e9 : dem.h[j * nx + i]; };
  const link = new Map(), join = (a, b) => { (link.get(a) || link.set(a, []).get(a)).push(b); (link.get(b) || link.set(b, []).get(b)).push(a); };
  for (let j = 0; j < m - 1; j++) for (let i = 0; i < n - 1; i++) {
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
    const c = (u, s, l) => Math.max(-l, Math.min(l, (u - p) * s - l));
    return [c(i + (v ? 0 : t), sx, hw), c(j + (v ? t : 0), sy, hh)];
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

/** Ana eğrilerdeki kot yazılarının yerleri: eğri boyunca sık, birbirinden en az gap metre uzak. w×h: alanın eni ve boyu */
export function labelSpots(list, w0, h0 = w0) {
  const size = Math.max(w0, h0), every = size / 6, gap = size / 13, ex = w0 / 2 - size / 40, ey = h0 / 2 - size / 40, out = [];
  for (const c of list) if (c.index) {
    const P = c.closed ? [...c.pts, c.pts[0]] : c.pts, D = [0]; for (let i = 1; i < P.length; i++) D.push(D[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
    const len = D.at(-1), w = size / 34; if (len < size / 9) continue; const n = Math.max(1, Math.round(len / every));
    const at = s => { let i = 1; while (i < P.length - 1 && D[i] < s) i++; const t = (s - D[i - 1]) / (D[i] - D[i - 1] || 1); return [P[i - 1][0] + (P[i][0] - P[i - 1][0]) * t, P[i - 1][1] + (P[i][1] - P[i - 1][1]) * t]; };
    for (let k = 0; k < n; k++) for (const o of [0, .15, -.15, .3, -.3]) {
      const s = (k + .5 + o) * len / n, p = at(s), a = at(Math.max(0, s - w / 2)), b = at(Math.min(len, s + w / 2)), d = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (Math.abs(p[0]) > ex || Math.abs(p[1]) > ey || d < w * .85 || out.some(q => Math.hypot(q.p[0] - p[0], q.p[1] - p[1]) < gap)) continue; // kenar, keskin dönüş, komşu yazı
      let r = Math.atan2(b[1] - a[1], b[0] - a[0]); if (r > Math.PI / 2) r -= Math.PI; if (r < -Math.PI / 2) r += Math.PI; out.push({ p, rot: r, z: c.z }); break;
    }
  }
  return out;
}

/** Eğim yüzdesi (Horn) ve sınıf dağılımı. Renkler: %0-10, %10-20, %20-30, %30 üstü */
export const SLOPES = ['#F7F5F0', '#F4BBA5', '#E64A19', '#1A1A1A'];
export function slope(dem) {
  const { h, nx, ny, sx, sy } = dem, cls = new Uint8Array(nx * ny), share = [0, 0, 0, 0], c = (v, n) => v < 0 ? 0 : v >= n ? n - 1 : v;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const q = (a, b) => h[c(j + b, ny) * nx + c(i + a, nx)], ex = i === 0 || i === nx - 1 ? 2 : 1, ey = j === 0 || j === ny - 1 ? 2 : 1;
    const dx = (q(1, -1) + 2 * q(1, 0) + q(1, 1) - q(-1, -1) - 2 * q(-1, 0) - q(-1, 1)) / (8 * sx) * ex, dy = (q(-1, 1) + 2 * q(0, 1) + q(1, 1) - q(-1, -1) - 2 * q(0, -1) - q(1, -1)) / (8 * sy) * ey;
    const s = Math.hypot(dx, dy) * 100, k = s < 10 ? 0 : s < 20 ? 1 : s < 30 ? 2 : 3; cls[j * nx + i] = k; share[k]++;
  }
  return { cls, nx, ny, share: share.map(v => v / (nx * ny) * 100) };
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
