// Katmanlı maket: her katman, kotu taban + k·adım ve üstünde olan bölgedir. Çıktı birimi mm.
import { isolines, ringArea, inRing } from './geo.js';
import { t as say } from './i18n.js';
export const SHEETS = { '50 × 70 cm': [700, 500], '70 × 100 cm': [1000, 700], '60 × 90 cm': [900, 600], '100 × 140 cm': [1400, 1000] };
const MARGIN = 5, MINA = 30; // tabaka payı (mm), mm² altı parça kesilmez

export function makeLayers(dem, scale, thick) {
  const step = thick * scale / 1000, k = 1000 / scale, count = Math.floor((dem.max - dem.min) / step - 1e-6) + 1, W = dem.w * k, H = dem.d * k, side = Math.max(W, H), out = [];
  if (count > 250) return { step, count, side, W, H, layers: [] };
  for (let i = 0; i < count; i++) {
    const z = dem.min + i * step, rings = i === 0 ? [[[0, 0], [W, 0], [W, H], [0, H]]] : isolines(dem, z, true).map(c => c.pts.map(p => [(p[0] + dem.hw) * k, (p[1] + dem.hh) * k]));
    const keep = rings.filter(r => r.length > 2 && Math.abs(ringArea(r)) >= MINA); if (keep.length) out.push({ no: i + 1, z, rings: keep });
  }
  return { step, count: out.length, side, W, H, layers: out };
}
const box = rs => { let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; for (const r of rs) for (const [x, y] of r) { a = Math.min(a, x); b = Math.min(b, y); c = Math.max(c, x); d = Math.max(d, y); } return [a, b, c, d]; };

const cross = (rings, v, ax) => { const o = 1 - ax, xs = []; for (const r of rings) for (let q = 0, p = r.length - 1; q < r.length; p = q++) if (r[q][o] > v !== r[p][o] > v) xs.push(r[q][ax] + (v - r[q][o]) * (r[p][ax] - r[q][ax]) / (r[p][o] - r[q][o])); return xs.sort((m, n) => m - n); };
/** Numaranın sığacağı nokta: eni ve boyu birlikte en geniş olan yer. w en, v en yakın üst/alt kenara uzaklık */
export function labelSpot(outer, rings) {
  const [, b, , d] = box([outer]); let best = null;
  for (let i = 1; i < 32; i++) {
    const y = b + (d - b) * i / 32 + 1e-5, xs = cross(rings, y, 0);
    for (let q = 0; q + 1 < xs.length; q += 2) { const w = xs[q + 1] - xs[q], x = (xs[q] + xs[q + 1]) / 2 + 1e-5; if (!inRing(outer, x, y)) continue; const v = Math.min(...cross(rings, x, 1).map(t => Math.abs(t - y))), score = Math.min(w, v * 4); if (!best || score > best.score) best = { x, y, w, v, score }; }
  }
  return best;
}
/** Hiza çizgisinden arazi kenarına denk gelen parçaları atar: orası zaten kesiliyor, lazer iki kez geçmesin */
export function openMarks(ring, w, h = w) {
  const on = (p, q) => [0, 1].some(a => [0, a ? h : w].some(v => Math.abs(p[a] - v) < .01 && Math.abs(q[a] - v) < .01)), n = ring.length, out = []; let start = ring.findIndex((p, i) => on(p, ring[(i + 1) % n])); if (start < 0) return [[...ring, ring[0]]];
  let cur = []; for (let k = 1; k <= n; k++) { const p = ring[(start + k) % n], q = ring[(start + k + 1) % n]; if (on(p, q)) { if (cur.length) out.push(cur); cur = []; } else { if (!cur.length) cur.push(p); cur.push(q); } } if (cur.length) out.push(cur); return out;
}

/** Katmanları tabakalara raf yöntemiyle yerleştirir. Sığmazsa sheets boş döner. */
export function nest(m, [W, H]) {
  const items = m.layers.flatMap((l, i) => {
    const next = (m.layers[i + 1]?.rings || []).map(r => ({ r, s: labelSpot(r, [r]) })), depth = r => l.rings.reduce((n, q) => n + (q !== r && inRing(q, ...r[0]) ? 1 : 0), 0), solid = l.rings.filter(r => depth(r) % 2 === 0);
    return solid.map((r, q) => {
      const cut = [r, ...l.rings.filter(h => h !== r && depth(h) % 2 === 1 && inRing(r, ...h[0]))], b = box([r]), t = solid.length > 1 ? `${l.no}-${q + 1}` : String(l.no), s = labelSpot(r, cut);
      return { no: l.no, z: l.z, cut, mark: next.filter(k => k.s && inRing(r, k.s.x, k.s.y)).flatMap(k => openMarks(k.r, m.W, m.H)), labels: s ? [{ x: s.x, y: s.y, h: Math.max(1.5, Math.min(8, s.w / t.length, s.v)), t }] : [], b, w: b[2] - b[0], h: b[3] - b[1] };
    });
  });
  const uw = W - 2 * MARGIN, uh = H - 2 * MARGIN; for (const t of items) { t.rot = !(t.w <= uw && t.h <= uh) && t.h <= uw && t.w <= uh; if (!t.rot && (t.w > uw || t.h > uh)) return { sheets: [], over: true }; }
  const sheets = []; items.sort((a, b) => (b.rot ? b.w : b.h) - (a.rot ? a.w : a.h));
  for (const t of items) {
    const w = t.rot ? t.h : t.w, h = t.rot ? t.w : t.h; let put = null;
    for (const s of sheets) { for (const r of s.rows) if (h <= r.h + 1e-6 && r.x + w <= W - MARGIN + 1e-6) { put = [s, r]; break; } if (put) break; if (s.y + h <= H - MARGIN + 1e-6) { const r = { x: MARGIN, y: s.y, h }; s.rows.push(r); s.y += h + MARGIN; put = [s, r]; break; } }
    if (!put) { const s = { rows: [{ x: MARGIN, y: MARGIN, h }], y: MARGIN + h + MARGIN, items: [] }; sheets.push(s); put = [s, s.rows[0]]; }
    const [s, r] = put, ox = r.x, oy = r.y, f = t.rot ? ([x, y]) => [ox + (t.b[3] - y), oy + (x - t.b[0])] : ([x, y]) => [ox + x - t.b[0], oy + y - t.b[1]];
    s.items.push({ no: t.no, z: t.z, cut: t.cut.map(q => q.map(f)), mark: t.mark.map(q => q.map(f)), labels: t.labels.map(l => { const [x, y] = f([l.x, l.y]); return { ...l, x, y }; }) }); r.x += w + MARGIN;
  }
  return { sheets, W, H };
}
const GAP = 40;
export function laserEntities({ sheets, W, H }) {
  const e = []; sheets.forEach((s, i) => { const dx = i * (W + GAP), T = p => [p[0] + dx, p[1]];
    e.push({ type: 'pl', layer: 'TABAKA', closed: true, pts: [[0, 0], [W, 0], [W, H], [0, H]].map(T) }, { type: 'text', layer: 'TABAKA', x: dx, y: H + 6, h: 10, text: say('boardn', { n: i + 1 }) });
    for (const t of s.items) { for (const r of t.mark) e.push({ type: 'pl', layer: 'HIZA', pts: r.map(T) }); for (const l of t.labels) e.push({ type: 'text', layer: 'NUMARA', x: l.x + dx - l.t.length * l.h * .4, y: l.y - l.h / 2, h: l.h, text: l.t }); for (const r of t.cut) e.push({ type: 'pl', layer: 'KES', closed: true, pts: r.map(T) }); } }); return e;
}
/** preview: ekranda görünmesi için çizgiler kalınlaştırılır, renk site paletine çekilir */
export function laserSVG({ sheets, W, H }, preview = false) {
  const n = sheets.length, cols = preview ? 1 : n, TW = cols * W + (cols - 1) * GAP, TH = preview ? n * H + (n - 1) * GAP : H, c = preview ? ['#E64A19', '#8A867D', '#1A1A1A'] : ['#FF0000', '#0000FF', '#00AA00'], d = (rs, z = 'Z') => rs.map(r => 'M' + r.map(p => `${p[0].toFixed(2)} ${(H - p[1]).toFixed(2)}`).join('L') + z).join(''), lw = preview ? W / 420 : .1;
  return `<svg xmlns="http://www.w3.org/2000/svg" ${preview ? '' : `width="${TW}mm" height="${TH}mm" `}viewBox="0 0 ${TW} ${TH}" fill="none" stroke-width="${lw}">` + sheets.map((s, i) => `<g id="tabaka-${i + 1}" transform="translate(${preview ? 0 : i * (W + GAP)} ${preview ? i * (H + GAP) : 0})"><path data-katman="TABAKA" stroke="#999999" d="M0 0H${W}V${H}H0Z"/>` + s.items.map(t => `<g id="katman-${t.labels[0]?.t || t.no}"><path data-katman="HIZA" stroke="${c[1]}" d="${d(t.mark, '')}"/><path data-katman="KES" stroke="${c[0]}" d="${d(t.cut)}"/>${t.labels.map(l => `<text x="${l.x.toFixed(2)}" y="${(H - l.y + l.h * .36).toFixed(2)}" font-family="Arial,sans-serif" font-size="${(l.h * (preview ? 2 : 1.3)).toFixed(2)}" text-anchor="middle" fill="${c[2]}" stroke="none">${l.t}</text>`).join('')}</g>`).join('') + '</g>').join('') + '</svg>';
}
