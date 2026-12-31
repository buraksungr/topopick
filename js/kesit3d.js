// 3D modelden A-A' kesiti: kesilen arazi ve binalar, arkada kalanların görünen çizgileri (paralel izdüşüm) ve paftası.
import { t, num, lang } from './i18n.js';
import { INK, ORANGE, GREY, PAPERS, credits, fitScale, drawMap, scaleBar, north } from './sheet.js';
import { textWidth, defaults } from './stil.js';
import { clipLine } from './geo.js';

const nice = (r, n) => [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000].find(s => r / s <= n) || 5000;
/** Çizginin alanın içinde kalan parçası: {a, b}. Alandan geçmiyorsa null */
export function insideCut({ hw, hh, size }, a, b) { const c = clipLine([a, b], -hw, -hh, hw, hh)[0]; return c && Math.hypot(c.at(-1)[0] - c[0][0], c.at(-1)[1] - c[0][1]) > size / 200 ? { a: c[0], b: c.at(-1) } : null; }
/** Kesitlerin harfi: silinen harf yeniden kullanılır */
export const freeName = cuts => { const L = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'; return [...L].find(c => !cuts.some(q => q.name === c)) || 'A' + (cuts.length + 1); };
/** Çizgi alanın dışına taşıyorsa yalnızca içeride kalan parçası kesilir.
 * a, b: A ve A' noktaları (metre). dir: 1 ise A solda kalacak yöne, -1 ise tersine bakılır. depth: arkada görünen derinlik (metre).
 * u: sağa doğru uzaklık, d: bakış yönünde derinlik, z: gerçek kot. */
export function cutSection(S, { a: a0, b: b0, dir = 1, depth = Infinity, name = 'A' }, cols = 1400) {
  const { dem, area } = S, { a, b } = insideCut(area, a0, b0) || { a: a0, b: b0 }, [p, q] = dir > 0 ? [a, b] : [b, a], L = Math.hypot(q[0] - p[0], q[1] - p[1]), r = [(q[0] - p[0]) / L, (q[1] - p[1]) / L], f = [-r[1], r[0]]; // r: sağ, f: bakış yönü
  const at = (u, d) => [p[0] + r[0] * u + f[0] * d, p[1] + r[1] * u + f[1] * d], loc = ([x, y]) => [(x - p[0]) * r[0] + (y - p[1]) * r[1], (x - p[0]) * f[0] + (y - p[1]) * f[1]], Z = (u, d) => dem.sample(...at(u, d));
  const n = Math.max(200, Math.min(cols, Math.round(L / .2))), du = L / n, prof = []; for (let i = 0; i <= n; i++) prof.push([i * du, Z(i * du, 0)]);
  // binalar yerel eksende; tepe kotu 3D modeldekiyle aynı: tabandaki ortalama kot + yükseklik
  const B = S.model.buildings.map(o => { let g = 0; for (const v of o.rings[0]) g += dem.sample(...v); g /= o.rings[0].length; const rings = o.rings.map(s => s.map(loc)), us = rings[0].map(v => v[0]), ds = rings[0].map(v => v[1]); return { rings, top: g + o.h, base: o.base ? g + o.base : -Infinity, u0: Math.min(...us), u1: Math.max(...us), d0: Math.min(...ds), d1: Math.max(...ds) }; }).filter(o => o.u1 > 0 && o.u0 < L && o.d1 > 0 && o.d0 < depth);
  const cuts = []; // kesilen parçalar: çizginin bina halkalarıyla çift-tek kesişimi
  for (const o of B) if (o.d0 < 0) {
    const X = []; for (const g of o.rings) g.forEach((v, i) => { const w = g[(i + 1) % g.length]; if ((v[1] > 0) !== (w[1] > 0)) X.push(v[0] + (w[0] - v[0]) * v[1] / (v[1] - w[1])); });
    X.sort((x, y) => x - y); for (let i = 0; i + 1 < X.length; i += 2) { const s0 = Math.max(0, X[i]), s1 = Math.min(L, X[i + 1]); if (s1 - s0 > .05) cuts.push({ s0, s1, top: o.top, base: o.base }); }
  }
  cuts.sort((x, y) => x.s0 - y.s0);
  // her düşey sütunda öne en yakından arkaya yürünür; bir nokta, önündeki her şeyden yüksekse görünür
  const walls = new Map(), sky = new Array(n).fill(null), step = Math.max(dem.step / 2, 2), far = new Float64Array(n), hor = [];
  for (let i = 0; i < n; i++) {
    const u = (i + .5) * du, ground = Z(u, 0); let H = ground, D = 0; for (const c of cuts) if (u > c.s0 && u < c.s1) H = Math.max(H, c.top);
    { const [x, y] = at(u, 0), lim = (v, w, h) => w > 1e-9 ? (h - v) / w : w < -1e-9 ? (-h - v) / w : Infinity; far[i] = Math.max(0, Math.min(depth, lim(x, f[0], area.hw), lim(y, f[1], area.hh))); }
    const E = []; B.forEach((o, k) => { if (u <= o.u0 || u >= o.u1) return; o.rings.forEach((g, j) => g.forEach((v, e) => { const w = g[(e + 1) % g.length]; if ((v[0] > u) !== (w[0] > u)) { const d = v[1] + (w[1] - v[1]) * (u - v[0]) / (w[0] - v[0]); if (d > .01 && d < far[i]) E.push([d, k, j * 10000 + e]); } })); }); E.sort((x, y) => x[0] - y[0]);
    const inside = new Set(B.flatMap((o, k) => { let c = 0; if (u > o.u0 && u < o.u1) for (const g of o.rings) g.forEach((v, e) => { const w = g[(e + 1) % g.length]; if ((v[0] > u) !== (w[0] > u) && v[1] + (w[1] - v[1]) * (u - v[0]) / (w[0] - v[0]) <= .01) c++; }); return c % 2 ? [k] : []; }));
    const col = [[0, H]], walk = to => { for (; D < to; D += step) { const z = Z(u, D); if (z > H + .02) { H = z; sky[i] = z; col.push([D, H]); } } };
    for (const [d, k, id] of E) { if (inside.delete(k)) continue; inside.add(k); walk(d); const o = B[k], g = Math.max(Z(u, d), o.base); if (o.top > H + .02) { const key = k + ':' + id; (walls.get(key) || walls.set(key, []).get(key)).push([i, o.top, Math.max(H, g), g > H + .02]); H = o.top; col.push([d, H]); } }
    walk(far[i]); hor.push(col);
  }
  const lines = [], ticks = new Set(), U = i => i * du, vert = (u, z0, z1) => { const key = u.toFixed(1) + ':' + z1.toFixed(1); if (z1 - z0 > .05 && !ticks.has(key)) { ticks.add(key); lines.push([[u, z0], [u, z1]]); } };
  for (const W of walls.values()) for (let i = 0; i < W.length;) { let j = i; while (j + 1 < W.length && W[j + 1][0] === W[j][0] + 1) j++; const a = W[i], b = W[j], u0 = U(a[0]), u1 = U(b[0] + 1); lines.push([[u0, a[1]], [u1, a[1]]]); vert(u0, a[2], a[1]); vert(u1, b[2], b[1]); i = j + 1; }
  const back = []; for (let i = 0; i < n;) { if (sky[i] == null) { i++; continue; } const run = []; while (i < n && sky[i] != null && (!run.length || Math.abs(sky[i] - run.at(-1)[1]) < Math.max(3, du * 4))) { run.push([U(i + .5), sky[i]]); i++; } if (run.length > 3) back.push(run); else if (!run.length) i++; }
  // ağaçlar: düzleme yakın olanlar, sade daire ve gövde; önünde kalan yükseltilerin altı çizilmez
  const trees = [], hAt = (u, d) => { const c = hor[Math.max(0, Math.min(n - 1, Math.floor(u / du)))]; let h = c[0][1]; for (const e of c) if (e[0] < d) h = e[1]; return h; };
  const near = S.model.trees.map(o => ({ o, v: loc([o.x, o.y]) })).filter(({ v, o }) => v[0] > o.s && v[0] < L - o.s && v[1] > -o.s / 2 && v[1] < Math.min(depth, Math.max(40, L / 6))).sort((x, y) => x.v[1] - y.v[1]).slice(0, 260);
  for (const { o, v } of near) { const g = Z(v[0], Math.max(0, v[1])), c = g + o.s * 1.75, pts = []; let run = []; for (let k = 0; k <= 20; k++) { const w = k / 20 * 2 * Math.PI - Math.PI / 2, x = v[0] + Math.cos(w) * o.s, z = c + Math.sin(w) * o.s * 1.12; if (z > hAt(x, v[1])) run.push([x, z]); else { if (run.length > 1) pts.push(run); run = []; } } if (run.length > 1) pts.push(run); if (!pts.length) continue; const h = Math.max(g, hAt(v[0], v[1])), b = c - o.s * 1.12; if (b > h + .1) pts.push([[v[0], h], [v[0], b]]); trees.push(pts); }
  let min = Infinity, max = -Infinity, all = -Infinity; for (const [, z] of prof) { min = Math.min(min, z); max = Math.max(max, z); } all = max; for (const c of cuts) all = Math.max(all, c.top); for (const l of [...lines, ...back, ...trees.flat()]) for (const v of l) all = Math.max(all, v[1]);
  return { L, prof, cuts, lines, back, trees, min, max, all, name, left: name + (dir > 0 ? '' : '’'), right: name + (dir > 0 ? '’' : ''), a, b, dir, f, du };
}
/** Binanın kesilen parçası: altı arazi çizgisini izler */
export function cutPolygon(c, { prof, du }) { const z = s => { const i = Math.min(prof.length - 2, Math.floor(s / du)), k = s / du - i; return prof[i][1] * (1 - k) + prof[i + 1][1] * k; }, B = [[c.s0, z(c.s0)], ...prof.filter(p => p[0] > c.s0 && p[0] < c.s1), [c.s1, z(c.s1)]].map(p => [p[0], Math.min(c.top - .1, Math.max(p[1], c.base))]); return [[c.s0, c.top], ...B, [c.s1, c.top]]; }

/** Kesit paftası. opt: {paper, ex: düşey abartı, st, cuts: vaziyet planında görünecek bütün kesitler} -> {W,H,draw,sc} */
export function sectionSheet(S, P, { paper = 'A3', ex = 1, st = defaults(), title, cuts = [] } = {}) {
  const [W, H] = PAPERS[paper], u = H / 297, m = 10 * u, plan = 74 * u, g0 = nice((P.all - P.min) || 1, Math.max(4, Math.min(9, 40 * (P.all - P.min) * ex / P.L))), lo = Math.floor((P.min - g0 * .4) / g0) * g0, hi = Math.ceil((P.all + g0 * .1) / g0) * g0;
  const top = m + plan + 16 * u, foot = 38 * u, bw = W - 2 * m - 46 * u, bh = H - top - foot, sc = Math.max(fitScale(P.L, bw), fitScale((hi - lo) * ex, bh)), k = 1000 / sc, w = P.L * k, h = (hi - lo) * ex * k, x = (W - w) / 2 + 4 * u, y = top + (bh - h) / 2 + h, X = v => x + v * k, Y = z => y - (z - lo) * ex * k, G = '#D5D1C7';
  const draw = g => {
    g.layer('PAFTA'); g.line([[m, m], [W - m, m], [W - m, H - m], [m, H - m]], { w: .35 * u, close: true });
    g.text((title || t('sec3', { n: P.name })).toLocaleUpperCase(lang), m + 8 * u, m + 15 * u, { size: 24 * u, bold: true, fit: W - 2 * m - plan - 30 * u });
    const s1 = ex === 1 ? [`${t('scale')} 1:${num(sc)}`, t('samescale')] : [`${t('hor')} 1:${num(sc)}   ${t('ver')} 1:${num(sc / ex, 1)}`, `${t('vex')} ${num(ex, 1)}×`]; s1.forEach((s, i) => g.text(s, m + 8 * u, m + (25 + i * 6.5) * u, { size: 11 * u, bold: ex !== 1 && i === 1, color: ex !== 1 && i === 1 ? ORANGE : INK }));
    [`${t('length')} ${num(P.L)} m`, `${t('elev')} ${num(P.min, 1)} – ${num(P.max, 1)} m`, ...(S.area.local ? [] : [`${num(S.area.lat, 5)}° ${t('N')}  ${num(S.area.lng, 5)}° ${t('E')}`])].forEach((s, i) => g.text(s, m + 8 * u, m + (41 + i * 5) * u, { size: 8.5 * u }));
    // kot ızgarası
    g.layer('IZGARA'); for (let z = lo; z <= hi + 1e-6; z += g0) { g.line([[x, Y(z)], [x + w, Y(z)]], { w: .1 * u, color: G }); g.text(num(z), x - 2.5 * u, Y(z) + 1 * u, { size: 7.5 * u, align: 'right', color: GREY }); }
    const s = nice(P.L, 10); for (let v = 0; v <= P.L + 1e-6; v += s) { g.line([[X(v), y], [X(v), y + 1.6 * u]], { w: .15 * u }); g.text(num(v), X(v), y + 5 * u, { size: 7.5 * u, align: 'center', color: GREY }); } g.text('m', x + w + 6 * u, y + 5 * u, { size: 7.5 * u, color: GREY });
    // arkada kalanlar, sonra kesilenler
    const pt = p => [X(p[0]), Y(p[1])]; g.layer('GORUNUS'); for (const l of P.back) g.line(l.map(pt), { w: .13 * u, color: '#A8A49A' }); for (const l of P.lines) g.line(l.map(pt), { w: .13 * u, color: '#77736B' });
    g.layer('AGAC'); for (const o of P.trees) for (const l of o) g.line(l.map(pt), { w: .13 * u, color: '#7F8F55' });
    g.layer('ARAZI'); const T = P.prof.map(pt); g.fill([[[x, y], ...T, [x + w, y]]], '#EAE7DD');
    g.layer('KESIT_BINA'); for (const c of P.cuts) g.fill([cutPolygon(c, P).map(pt)], INK);
    g.layer('ARAZI'); g.line(T, { w: .7 * u }); g.line([[x, Y(P.prof[0][1])], [x, y], [x + w, y], [x + w, Y(P.prof.at(-1)[1])]], { w: .25 * u });
    // kot işaretleri: uçlar, en alçak ve en yüksek zemin, kesilen binaların tepesi
    g.layer('YAZI'); const used = [], mark = (v, z, gap = 0) => { const q = num(z, 1), s = q === '0' ? '±0' : z > 0 ? '+' + q : q, px = X(v), wd = textWidth(s, 7.5 * u, st.labels.font, true) + 4 * u, py = Y(z) - gap * u; if (used.some(q => Math.abs(q[0] - px) < (q[2] + wd) / 2 && Math.abs(q[1] - py) < 4.5 * u)) return; used.push([px, py, wd]); const r = 1.1 * u; g.fill([[[px, py], [px - r, py - r * 1.5], [px + r, py - r * 1.5]]], ORANGE); g.text(s, px, py - 2.6 * u, { size: 7.5 * u, bold: true, align: 'center', halo: .8 * u }); };
    const ends = [P.prof[0], P.prof.at(-1)], by = f => P.prof.reduce((a, b) => f(b[1], a[1]) ? b : a); for (const p of [...ends, by((a, b) => a > b), by((a, b) => a < b)]) mark(p[0], p[1]); for (const c of [...P.cuts].sort((a, b) => b.top - a.top)) mark((c.s0 + c.s1) / 2, c.top); for (let i = 1; i < 6; i++) { const p = P.prof[Math.round(i / 6 * (P.prof.length - 1))]; if (!P.cuts.some(c => p[0] > c.s0 - 1 && p[0] < c.s1 + 1)) mark(p[0], p[1]); }
    g.layer('KESIT_CIZGI'); for (const [v, n] of [[0, P.left], [P.L, P.right]]) g.text(n, X(v), Math.min(Y(hi), y) - 4 * u, { size: 14 * u, bold: true, color: ORANGE, align: 'center' });
    // ölçek çubuğu ve kaynak
    g.layer('PAFTA'); scaleBar(g, m + 8 * u, H - m - 18 * u, sc / 1000, 110 * u, u, false); g.text(credits(S), m + 8 * u, H - m - 7 * u, { size: 5.6 * u, color: GREY, max: W - 2 * m - 16 * u });
    // vaziyet planı: sağ üst köşe
    const pk = (plan - 8 * u) / S.area.size, pw = S.area.w * pk, ph = S.area.h * pk, px = W - m - 5 * u - pw, py = m + 5 * u, q = p => [px + (p[0] + S.area.hw) * pk, py + (S.area.hh - p[1]) * pk]; g.layer('VAZIYET'); drawMap(g, S, px, py, pk, { st: { ...st, labels: { ...st.labels, on: false } }, names: false, u: u * .32 });
    g.layer('KESIT_CIZGI'); const all = cuts.filter(c => c.name !== P.name).map(c => { const i = insideCut(S.area, c.a, c.b), L = i && Math.hypot(i.b[0] - i.a[0], i.b[1] - i.a[1]); return i && { ...i, name: c.name, f: [-(i.b[1] - i.a[1]) / L * c.dir, (i.b[0] - i.a[0]) / L * c.dir], u: u * .62 }; }).filter(Boolean);
    for (const c of [...all, { ...P, u }]) cutMark(c, c.u); function cutMark(P, u) { const A = q(P.a), B = q(P.b); g.line([A, B], { w: .55 * u, color: ORANGE }); for (const [e, n, o] of [[A, P.name, B], [B, P.name + '’', A]]) { const v = [P.f[0], -P.f[1]], tip = [e[0] + v[0] * 5 * u, e[1] + v[1] * 5 * u], c = [-v[1], v[0]], l = Math.hypot(e[0] - o[0], e[1] - o[1]) || 1, out = [(e[0] - o[0]) / l, (e[1] - o[1]) / l]; g.line([e, tip], { w: .55 * u, color: ORANGE }); g.fill([[[tip[0] + v[0] * 2.2 * u, tip[1] + v[1] * 2.2 * u], [tip[0] + c[0] * 1.3 * u, tip[1] + c[1] * 1.3 * u], [tip[0] - c[0] * 1.3 * u, tip[1] - c[1] * 1.3 * u]]], ORANGE);
      g.text(n, Math.max(px + 3 * u, Math.min(px + pw - 3 * u, e[0] + out[0] * 3 * u - v[0] * 3 * u)), Math.max(py + 4.5 * u, Math.min(py + ph - 1.5 * u, e[1] + out[1] * 3 * u - v[1] * 3 * u + 1.4 * u)), { size: 11 * u, bold: true, color: ORANGE, align: 'center', halo: .9 * u }); } }
    g.layer('PAFTA'); g.text(t('siteplan'), px, py + ph + 4.5 * u, { size: 8 * u, bold: true }); if (!S.area.local) north(g, px + pw - 9 * u, py + 9 * u, 7 * u, .9 * u);
  };
  return { W, H, draw, sc, ex };
}

/** Çizimi CAD varlıklarına çeviren arka uç: 1 birim = 1 metre, pafta ölçeğindeki yerleşim korunur. triangulate(halkalar) -> üçgenler */
export function recorder(sc, font, triangulate) {
  const k = sc / 1000, out = [], P = p => [p[0] * k, -p[1] * k]; let layer = 'PAFTA'; const col = c => c && c !== INK ? { color: c } : {};
  return {
    list: out, layer(l) { layer = l; }, alpha() { }, clip() { }, unclip() { }, image() { },
    line(pts, { w, color, close } = {}) { if (pts.length > 1 && color !== '#FFFFFF') out.push({ type: 'pl', layer, pts: pts.map(P), closed: !!close, lw: w, ...(layer === 'VAZIYET' || layer === 'KESIT_CIZGI' ? col(color) : {}) }); },
    fill(rs, color) { if (layer === 'ARAZI') return; if (layer === 'VAZIYET') { if (color !== '#FFFFFF') for (const r of rs) out.push({ type: 'pl', layer, closed: true, pts: r.map(P), lw: .05, ...col(color) }); return; } for (const q of triangulate(rs)) out.push({ type: 'solid', layer, pts: q.map(P), ...(layer === 'KESIT_BINA' ? {} : col(color)) }); },
    text(s, x, y, { size = 8, bold, color, align = 'left', rot = 0, max, fit } = {}) {
      let w = textWidth(s, size, font, bold); if (fit && w > fit) { size *= fit / w; w = fit; } let L = [s]; if (max && w > max) { L = []; let l = ''; for (const q of s.split(' ')) { if (l && textWidth(l + ' ' + q, size, font, bold) > max) { L.push(l); l = q; } else l = l ? l + ' ' + q : q; } L.push(l); }
      L.forEach((q, i) => { const o = align === 'left' ? 0 : textWidth(q, size, font, bold) * (align === 'center' ? .5 : 1), p = P([x - o, y + i * size * .46]); out.push({ type: 'text', layer, x: p[0], y: p[1], h: size * .3528 * .7 * k, rot: rot * Math.PI / 180, text: q, ...col(color) }); }); return L.length * size * .46;
    }
  };
}
