// Gerçekçi modun çizimden bağımsız hesapları: gürültü dokusu, çatı seçimi, ağaç dağılımı.
import { ringArea } from './geo.js';
export const hash = (x, y) => { const s = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453; return s - Math.floor(s); };
export const rng = seed => () => (seed = seed * 16807 % 2147483647) / 2147483647;

/** Döşenebilir gürültü: her kanal ayrı ölçekte. Uzakta mipmap ile kendiliğinden yumuşar. */
export function noiseData(N = 256) {
  const out = new Uint8Array(N * N * 4);
  [[4, 6], [8, 5], [24, 3], [80, 1]].forEach(([base, oct], ch) => {
    const v = new Float32Array(N * N), r = rng(91 + ch * 577);
    for (let o = 0, P = base, a = 1; o < oct && P <= N; o++, P *= 2, a *= .55) {
      const g = Float32Array.from({ length: P * P }, r);
      for (let y = 0, i = 0; y < N; y++) for (let x = 0; x < N; x++, i++) {
        const fx = x / N * P, fy = y / N * P, x0 = fx | 0, y0 = fy | 0, x1 = (x0 + 1) % P, y1 = (y0 + 1) % P; let u = fx - x0, w = fy - y0; u = u * u * (3 - 2 * u); w = w * w * (3 - 2 * w);
        v[i] += a * ((g[y0 * P + x0] * (1 - u) + g[y0 * P + x1] * u) * (1 - w) + (g[y1 * P + x0] * (1 - u) + g[y1 * P + x1] * u) * w);
      }
    }
    let lo = Infinity, hi = -Infinity; for (const q of v) { lo = Math.min(lo, q); hi = Math.max(hi, q); }
    for (let i = 0; i < v.length; i++) out[i * 4 + ch] = (v[i] - lo) / (hi - lo) * 255;
  });
  return out;
}

/** En küçük çevreleyen dikdörtgen: merkez, uzun eksen, yarı boylar */
export function obb(ring) {
  let best = null;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l < .3) continue;
    const ux = (b[0] - a[0]) / l, uy = (b[1] - a[1]) / l; let p0 = Infinity, p1 = -Infinity, q0 = Infinity, q1 = -Infinity;
    for (const [x, y] of ring) { const p = x * ux + y * uy, q = -x * uy + y * ux; p0 = Math.min(p0, p); p1 = Math.max(p1, p); q0 = Math.min(q0, q); q1 = Math.max(q1, q); }
    const A = (p1 - p0) * (q1 - q0); if (best && A >= best.A) continue; const p = (p0 + p1) / 2, q = (q0 + q1) / 2;
    best = { A, x: p * ux - q * uy, y: p * uy + q * ux, ux, uy, hl: (p1 - p0) / 2, hw: (q1 - q0) / 2 };
  }
  if (best && best.hw > best.hl) best = { ...best, ux: -best.uy, uy: best.ux, hl: best.hw, hw: best.hl };
  return best;
}
/** Çatı seçimi: küçük, dörtgene yakın ve alçak binalar kiremitli; kalanı düz */
export function roofKind(b, box) {
  const a = Math.abs(ringArea(b.rings[0])), r = hash(box?.x ?? 0, box?.y ?? 0);
  if (!box || b.base || b.rings.length > 1 || b.h > 16 || a > 750 || a / box.A < .78 || box.hw < 1.8 || r > .93) return 'duz';
  return r < .62 ? 'kirma' : 'besik';
}

/** Ağaç kayıtlarını örneklere açar: orman hücresi birden çok ağaçla dolar. limit: en çok örnek */
export function plantTrees(S, limit) {
  const T = S.model.trees, F = S.forest, out = [], nf = T.reduce((a, t) => a + (t.k === 1), 0), gap = F?.gap || 20, H = S.area.half, { hw = H, hh = H } = S.area;
  const n = nf ? Math.max(1, Math.min(Math.ceil((gap / 5.2) ** 2), Math.floor((limit - (T.length - nf)) / nf))) : 1, crown = Math.max(2.3, Math.min(9, gap / Math.sqrt(n) * .92));
  const inside = (x, y) => { if (Math.abs(x) >= hw || Math.abs(y) >= hh) return false; const N = F.N, k = N / S.area.size; return F.mask[Math.min(N - 1, (H - y) * k | 0) * N + Math.min(N - 1, (x + H) * k | 0)] > 200; };
  T.forEach((t, ti) => {
    const wood = t.k === 1, m = wood ? n : 1, grove = (Math.sin(t.x / 170) + Math.sin(t.y / 130 + 1.7) + Math.sin((t.x + t.y) / 310)) / 6 + .5;
    for (let j = 0; j < m; j++) {
      const a = hash(t.x + j * 3.7, t.y), b = hash(t.y - j * 5.3, t.x), c = hash(a * 97 + j, b * 53); let x = t.x, y = t.y; if (j) { x += (a - .5) * gap * 1.6; y += (b - .5) * gap * 1.6; if (!inside(x, y)) continue; }
      const sp = wood ? (c < grove * .95 ? 'cam' : c < .97 ? 'genis' : 'cali') : c < .5 ? 'genis' : c < .6 ? 'cam' : c < .68 ? 'kavak' : 'cali';
      const s = (wood ? crown : Math.max(Math.min(t.s, 3.4), Math.min(t.s * .62, 5.4))) * (.68 + a * .62); out.push({ x, y, s, sp, ti, r: b, c });
    }
  });
  return out;
}
