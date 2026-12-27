// Arka plandaki akan topografya çizgileri: hareketli bir yükseklik alanının eğrileri.
// "Hareketi azalt" açıksa durmaz, belirgin biçimde yavaşlar.
export function startBackground(cv) {
  const g = cv.getContext('2d'), still = matchMedia('(prefers-reduced-motion: reduce)'), CELL = 22, LEVELS = [-1.5, -1.1, -.7, -.35, 0, .35, .7, 1.1, 1.5];
  let w, h, nx, ny, f, t = 40, last = 0, gap = 30, on = true, raf = 0;
  const size = () => { const r = Math.min(devicePixelRatio || 1, 1.5); w = innerWidth; h = innerHeight; cv.width = w * r; cv.height = h * r; g.setTransform(r, 0, 0, r, 0, 0); nx = Math.ceil(w / CELL) + 2; ny = Math.ceil(h / CELL) + 2; f = new Float32Array(nx * ny); draw(); };
  const field = (x, y) => { const a = x + .6 * Math.sin(y * .9 + t * .05), b = y + .6 * Math.sin(x * .7 - t * .04); return Math.sin(a * 1.1 + t * .03) + Math.sin(b * 1.3 - t * .025) + .6 * Math.sin((a + b) * 1.7 + t * .04) + .3 * Math.sin((a - b) * 2.9 - t * .05); };
  function draw() {
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) f[j * nx + i] = field(i * CELL / 230, j * CELL / 230);
    g.clearRect(0, 0, w, h); g.strokeStyle = '#1A1A1A';
    LEVELS.forEach((L, q) => {
      g.lineWidth = q % 4 === 0 ? 1.8 : 1; g.beginPath();
      for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
        const k = j * nx + i, a = f[k], b = f[k + 1], c = f[k + nx + 1], d = f[k + nx], m = (a > L) | (b > L) << 1 | (c > L) << 2 | (d > L) << 3; if (!m || m === 15) continue;
        const N = [(i + (L - a) / (b - a)) * CELL, j * CELL], E = [(i + 1) * CELL, (j + (L - b) / (c - b)) * CELL], S = [(i + (L - d) / (c - d)) * CELL, (j + 1) * CELL], W = [i * CELL, (j + (L - a) / (d - a)) * CELL];
        const s = (p, r) => { g.moveTo(p[0], p[1]); g.lineTo(r[0], r[1]); };
        if (m === 1 || m === 14) s(W, N); else if (m === 2 || m === 13) s(N, E); else if (m === 4 || m === 11) s(E, S); else if (m === 8 || m === 7) s(S, W); else if (m === 3 || m === 12) s(W, E); else if (m === 6 || m === 9) s(N, S); else if (m === 5) { s(W, S); s(N, E); } else { s(W, N); s(E, S); }
      }
      g.stroke();
    });
  }
  const loop = now => {
    raf = requestAnimationFrame(loop); if (now - last < gap) return; t += Math.min(.1, (now - last) / 1000) * (still.matches ? 3 : 7); last = now;
    const s = performance.now(); draw(); gap = performance.now() - s > 9 ? 60 : 30; // yavaş cihazda kare sayısı yarıya iner
  };
  const run = () => { cancelAnimationFrame(raf); if (on && !document.hidden) { last = performance.now(); raf = requestAnimationFrame(loop); } };
  addEventListener('resize', size); document.addEventListener('visibilitychange', run);
  size(); run();
  return v => { on = v; run(); };
}
