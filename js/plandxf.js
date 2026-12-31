// Yüklenen DXF'i okur: çizgiler katmanlarıyla birlikte düz çoklu çizgiye iner (yay, eğri, blok ve tarama dahil). Tarayıcıda çalışır, DOM gerektirmez.
const TAU = Math.PI * 2, R = Math.PI / 180;
/** Çizim biriminin metre karşılığı ($INSUNITS) */
export const UNITS = { 1: .0254, 2: .3048, 4: .001, 5: .01, 6: 1, 7: 1000, 14: .1 };
/** Dosya baytlarını metne çevirir. Eski DXF'ler Windows kod sayfasıyla, 2007 sonrası UTF-8 ile yazılır */
export function decodeDXF(b) {
  const head = String.fromCharCode(...b.subarray(0, 22)); if (head.startsWith('AutoCAD Binary DXF')) throw Error('dxfbin'); if (/^AC1\d\d\d/.test(head)) throw Error('isdwg');
  try { return new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { /* UTF-8 değil */ }
  let s = ''; for (let i = 0; i < Math.min(b.length, 60000); i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); const cp = /\$DWGCODEPAGE\s+3\s+ANSI_(\d+)/i.exec(s)?.[1] || '1254';
  try { return new TextDecoder('windows-' + cp).decode(b); } catch { return new TextDecoder('windows-1254').decode(b); }
}
const FOLD = { ı: 'i', İ: 'i', ş: 's', ğ: 'g', ü: 'u', ö: 'o', ç: 'c', ß: 'ss' }, fold = s => s.toLocaleLowerCase('tr').replace(/[ıİşğüöçß]/g, c => FOLD[c]).normalize('NFD').replace(/[\u0300-\u036f]/g, '');
/** Katman adından türünü kestirir: egri, bina, yol, yesil, agac ya da '' */
export function guessLayer(name) {
  const s = fold(name); for (const [k, re] of [['', /yazi|text|kot_?yaz|label|dim|olcu|defpoints/], ['agac', /agac|tree|arbol|baum|arbre|alber|arvore/], ['egri', /egri|esyuk|es.?yuk|yukselti|contour|kontur|isolin|curva|courbe|hohenlin|isoips|nivel|livell|topograf/], ['bina', /bina|yapi|build|edific|gebaud|batiment|house|konut/], ['yesil', /yesil|green|park|cim|grun|vert|verde|grass|peyzaj/], ['yol', /yol|road|street|strass|calle|strada|\brua\b|\brue\b|kaldirim/]]) if (re.test(s)) return k; return '';
}
const arc = (cx, cy, r, a0, a1) => { let d = a1 - a0; while (d <= 1e-9) d += TAU; const n = Math.max(4, Math.ceil(d / (TAU / 48))); return Array.from({ length: n + 1 }, (_, i) => [cx + Math.cos(a0 + d * i / n) * r, cy + Math.sin(a0 + d * i / n) * r]); };
/** Köşeler arasındaki şişkinliği (bulge) yaya açar. v: [x, y, bulge] */
function bulged(v, closed) {
  const out = []; for (let i = 0; i < v.length; i++) {
    const a = v[i], b = v[(i + 1) % v.length]; out.push([a[0], a[1]]); if (!a[2] || (!closed && i === v.length - 1)) continue;
    const t = 4 * Math.atan(a[2]), L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (!(L > 1e-12)) continue; const r = L / 2 / Math.sin(t / 2), m = r * Math.cos(t / 2), cx = (a[0] + b[0]) / 2 - (b[1] - a[1]) / L * m, cy = (a[1] + b[1]) / 2 + (b[0] - a[0]) / L * m, a0 = Math.atan2(a[1] - cy, a[0] - cx), n = Math.max(2, Math.ceil(Math.abs(t) / (TAU / 48))); for (let k = 1; k < n; k++) out.push([cx + Math.cos(a0 + t * k / n) * Math.abs(r), cy + Math.sin(a0 + t * k / n) * Math.abs(r)]);
  } return out;
}
function ellipse(cx, cy, mx, my, ratio, t0, t1) { let d = t1 - t0; while (d <= 1e-9) d += TAU; const n = Math.max(8, Math.ceil(d / (TAU / 60))); return Array.from({ length: n + 1 }, (_, i) => { const t = t0 + d * i / n, c = Math.cos(t), s = Math.sin(t) * ratio; return [cx + mx * c - my * s, cy + my * c + mx * s]; }); }
function spline(ctrl, knots, deg, w) {
  if (ctrl.length < 2 || knots.length !== ctrl.length + deg + 1) return ctrl.map(p => [p[0], p[1]]); const n = Math.min(400, ctrl.length * 6), a = knots[deg], b = knots[ctrl.length], out = [];
  for (let q = 0; q <= n; q++) { const u = Math.min(b - 1e-9 * (b - a), a + (b - a) * q / n); let k = deg; while (k < ctrl.length - 1 && knots[k + 1] <= u) k++; const d = []; for (let j = 0; j <= deg; j++) { const i = j + k - deg, g = w[i] ?? 1; d.push([ctrl[i][0] * g, ctrl[i][1] * g, g]); } for (let r = 1; r <= deg; r++) for (let j = deg; j >= r; j--) { const i = j + k - deg, den = knots[i + deg - r + 1] - knots[i], al = den ? (u - knots[i]) / den : 0; d[j] = d[j].map((v, c) => d[j - 1][c] * (1 - al) + v * al); } out.push([d[deg][0] / d[deg][2], d[deg][1] / d[deg][2]]); } return out;
}

/** -> {units: metre/birim ya da null, layers: [{name, color, n}], ents: [{layer, pts, closed, z, dot?}], origin}. dot: daire ya da blok merkezi. Koordinatlar origin'e göredir */
export function parseDXF(text) {
  const L = text.split(/\r\n|\r|\n/), G = []; for (let i = 0; i + 1 < L.length; i += 2) { const c = parseInt(L[i], 10); if (Number.isNaN(c)) { if (!L[i].trim() && i > L.length - 4) break; throw Error('dxfbad'); } G.push([c, L[i + 1].trim()]); }
  if (!G.some(g => g[0] === 0 && g[1] === 'SECTION')) throw Error('dxfbad');
  let units = null, i = 0; const colors = new Map(), blocks = new Map(), main = [];
  const entity = () => { const e = { type: G[i][1], g: [] }; i++; while (i < G.length && G[i][0] !== 0) e.g.push(G[i++]); if (e.type === 'POLYLINE' || e.type === 'INSERT') { e.v = []; if (e.type === 'POLYLINE' || e.g.some(g => g[0] === 66 && +g[1] === 1)) while (i < G.length && ['VERTEX', 'ATTRIB', 'SEQEND'].includes(G[i][1])) { const v = { type: G[i][1], g: [] }; i++; while (i < G.length && G[i][0] !== 0) v.g.push(G[i++]); if (v.type === 'SEQEND') break; if (v.type === 'VERTEX') e.v.push(v); } } return e; };
  while (i < G.length) {
    const [c, v] = G[i]; if (!(c === 0 && v === 'SECTION')) { i++; continue; } const name = G[i + 1]?.[1]; i += 2;
    while (i < G.length && !(G[i][0] === 0 && G[i][1] === 'ENDSEC')) {
      if (name === 'HEADER') { if (G[i][1] === '$INSUNITS') units = UNITS[+G[i + 1]?.[1]] || null; i++; }
      else if (name === 'TABLES') { if (G[i][0] === 0 && G[i][1] === 'LAYER') { const e = entity(), n = e.g.find(g => g[0] === 2)?.[1]; if (n) colors.set(n, Math.abs(+e.g.find(g => g[0] === 62)?.[1] || 7)); } else i++; }
      else if (name === 'BLOCKS') { if (G[i][0] === 0 && G[i][1] === 'BLOCK') { const b = entity(), num = k => +(b.g.find(g => g[0] === k)?.[1] || 0), list = []; while (i < G.length && !(G[i][0] === 0 && (G[i][1] === 'ENDBLK' || G[i][1] === 'ENDSEC'))) list.push(entity()); blocks.set(b.g.find(g => g[0] === 2)?.[1], { x: num(10), y: num(20), list }); } else i++; }
      else if (name === 'ENTITIES' && G[i][0] === 0) main.push(entity()); else i++;
    }
  }
  const ents = [], id = p => p; let total = 0;
  const run = (list, T, inherit, depth) => { for (const e of list) { if (total > 400000) return; one(e, T, inherit, depth); } };
  function one(e, T, inherit, depth) {
    const all = k => e.g.filter(g => g[0] === k).map(g => +g[1]), n = (k, d = 0) => { const g = e.g.find(g => g[0] === k); return g ? +g[1] : d; }, raw = e.g.find(g => g[0] === 8)?.[1] || '0', layer = raw === '0' && inherit ? inherit : raw; if (n(67) === 1 && !depth) return;
    const flip = n(230, 1) < 0 && e.type !== 'LINE' ? p => [-p[0], p[1]] : id, add = (pts, closed, z = 0, dot) => { const q = pts.filter(p => Number.isFinite(p[0]) && Number.isFinite(p[1])).map(p => T(flip(p))); if (q.length < 2 && !dot) return; total += q.length; if (closed && q.length > 2 && Math.hypot(q[0][0] - q.at(-1)[0], q[0][1] - q.at(-1)[1]) < 1e-9) q.pop(); ents.push({ layer, pts: q, closed: !!closed && q.length > 2, z, ...(dot && { dot: T(flip(dot)) }) }); };
    const xy = (a, b) => { const X = all(a), Y = all(b); return X.map((x, k) => [x, Y[k]]); };
    switch (e.type) {
      case 'LINE': add([[n(10), n(20)], [n(11), n(21)]], false, n(30)); break;
      case 'LWPOLYLINE': { const v = []; for (const [c, s] of e.g) { if (c === 10) v.push([+s, 0, 0]); else if (c === 20 && v.length) v.at(-1)[1] = +s; else if (c === 42 && v.length) v.at(-1)[2] = +s; } const cl = n(70) & 1; add(bulged(v, cl), cl, n(38)); break; }
      case 'POLYLINE': { const f = n(70); if (f & 80) break; const v = e.v.map(q => { const m = k => +(q.g.find(g => g[0] === k)?.[1] || 0); return [m(10), m(20), m(42), m(30), m(70)]; }).filter(q => !(q[4] & 16)); if (v.length) add(bulged(v, f & 1), f & 1, v[0][3] || n(30)); break; }
      case 'CIRCLE': add(arc(n(10), n(20), n(40), 0, TAU), true, n(30), [n(10), n(20)]); break;
      case 'ARC': add(arc(n(10), n(20), n(40), n(50) * R, n(51) * R), false, n(30)); break;
      case 'ELLIPSE': { const t0 = n(41), t1 = n(42, TAU), full = Math.abs(t1 - t0 - TAU) < 1e-3; add(ellipse(n(10), n(20), n(11), n(21), n(40), t0, t1), full, n(30), full && [n(10), n(20)]); break; }
      case 'SPLINE': { const fit = xy(11, 21), c = xy(10, 20), f = n(70), p = c.length ? spline(c, all(40), n(71, 3), all(41)) : fit; add(p, f & 1 || (p.length > 3 && Math.hypot(p[0][0] - p.at(-1)[0], p[0][1] - p.at(-1)[1]) < 1e-6), n(30)); break; }
      case 'SOLID': case 'TRACE': case '3DFACE': { const p = [10, 11, 12, 13].filter(k => e.g.some(g => g[0] === k)).map(k => [n(k), n(k + 10)]); if (e.type !== '3DFACE' && p.length === 4) [p[2], p[3]] = [p[3], p[2]]; add(p, true, n(30)); break; }
      case 'HATCH': hatch(e.g, add); break;
      case 'INSERT': {
        const at = [n(10), n(20)], name = e.g.find(g => g[0] === 2)?.[1], b = blocks.get(name); add([], false, n(30), at); if (!b || depth > 6) break;
        const sx = n(41, 1), sy = n(42, 1), a = n(50) * R, c = Math.cos(a), s = Math.sin(a), nc = Math.min(200, Math.max(1, n(70, 1))), nr = Math.min(200, Math.max(1, n(71, 1)));
        for (let r = 0; r < nr; r++) for (let k = 0; k < nc; k++) { const ox = k * n(44), oy = r * n(45); run(b.list, p => { const x = (p[0] - b.x) * sx + ox, y = (p[1] - b.y) * sy + oy; return T(flip([at[0] + x * c - y * s, at[1] + x * s + y * c])); }, layer, depth + 1); }
      }
    }
  }
  run(main, id, null, 0);
  // büyük (ülke koordinatlı) sayılar ortaya çekilir; tek tük uzak nesne ortayı kaydırmasın diye ortanca alınır
  const X = [], Y = []; for (const e of ents) for (const p of e.pts.length ? e.pts : [e.dot]) { X.push(p[0]); Y.push(p[1]); } if (!X.length) throw Error('dxfempty'); X.sort((a, b) => a - b); Y.sort((a, b) => a - b); const o = [Math.round(X[X.length >> 1]), Math.round(Y[Y.length >> 1])], mv = p => [p[0] - o[0], p[1] - o[1]];
  for (const e of ents) { e.pts = e.pts.map(mv); if (e.dot) e.dot = mv(e.dot); }
  const count = new Map(); for (const e of ents) count.set(e.layer, (count.get(e.layer) || 0) + 1);
  return { units, origin: o, ents, layers: [...count].map(([name, n]) => ({ name, n, color: colors.get(name) || 7, kind: guessLayer(name) })).sort((a, b) => !a.kind - !b.kind || a.name.localeCompare(b.name)) };
}
function hatch(g, add) {
  let i = g.findIndex(x => x[0] === 91); if (i < 0) return; const paths = +g[i++][1], z = +(g.find(x => x[0] === 30)?.[1] || 0), next = c => { while (i < g.length && g[i][0] !== c) { if ([92, 75, 98].includes(g[i][0]) && c !== g[i][0]) return NaN; i++; } return i < g.length ? +g[i++][1] : NaN; };
  for (let p = 0; p < paths; p++) {
    const flag = next(92); if (Number.isNaN(flag)) return;
    if (flag & 2) { const bul = next(72); next(73); const n = next(93), v = []; for (let k = 0; k < n; k++) { const q = [next(10), next(20), 0]; if (bul && g[i]?.[0] === 42) q[2] = +g[i++][1]; v.push(q); } add(bulged(v, true), true, z); continue; }
    const n = next(93); let pts = []; for (let k = 0; k < n; k++) { const t = next(72); if (t === 1) pts.push([next(10), next(20)], [next(11), next(21)]); else if (t === 2) { const c = [next(10), next(20)], r = next(40), a = next(50) * R, b = next(51) * R, ccw = next(73); pts.push(...(ccw ? arc(...c, r, a, b) : arc(...c, r, -b, -a).reverse())); } else if (t === 3) { const c = [next(10), next(20)], m = [next(11), next(21)], q = next(40), a = next(50) * R, b = next(51) * R, ccw = next(73), e = ccw ? ellipse(...c, ...m, q, a, b) : ellipse(...c, ...m, q, -b, -a).reverse(); pts.push(...e); } else { const deg = next(94); next(73); next(74); const nk = next(95), nc = next(96), K = [], C = []; for (let q = 0; q < nk; q++) K.push(next(40)); for (let q = 0; q < nc; q++) C.push([next(10), next(20)]); pts.push(...spline(C, K, deg, [])); } }
    pts = pts.filter((q, k) => !k || Math.hypot(q[0] - pts[k - 1][0], q[1] - pts[k - 1][1]) > 1e-9); if (pts.length > 2) add(pts, true, z);
  }
}
/** Uçları çakışan parçaları birleştirir. tol: çizim biriminde */
export function chain(list, tol) {
  const open = list.filter(l => !l.closed && l.pts.length > 1).map(l => ({ ...l, pts: [...l.pts] })), out = list.filter(l => l.closed), key = p => Math.round(p[0] / tol) + ':' + Math.round(p[1] / tol), ends = new Map(), put = l => { for (const e of [l.pts[0], l.pts.at(-1)]) { const k = key(e); (ends.get(k) || ends.set(k, new Set()).get(k)).add(l); } }, drop = l => { for (const e of [l.pts[0], l.pts.at(-1)]) ends.get(key(e))?.delete(l); };
  open.forEach(put); const near = (p, l) => { const x = Math.round(p[0] / tol), y = Math.round(p[1] / tol); for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const o of ends.get(x + i + ':' + (y + j)) || []) if (o !== l && (o.z || 0) === (l.z || 0) && [o.pts[0], o.pts.at(-1)].some(q => Math.hypot(q[0] - p[0], q[1] - p[1]) <= tol)) return o; };
  const d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]), done = new Set();
  for (const l of open) { if (done.has(l)) continue; done.add(l); drop(l); for (let side = 0; side < 2; side++) { for (let o; (o = near(l.pts.at(-1), l));) { drop(o); done.add(o); const q = d(o.pts[0], l.pts.at(-1)) <= d(o.pts.at(-1), l.pts.at(-1)) ? o.pts : [...o.pts].reverse(); l.pts.push(...q.slice(1)); } l.pts.reverse(); } if (l.pts.length > 3 && d(l.pts[0], l.pts.at(-1)) <= tol) { l.pts.pop(); l.closed = true; } out.push(l); }
  return out;
}
const box = pts => { let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; for (const [x, y] of pts) { if (x < a) a = x; if (y < b) b = y; if (x > c) c = x; if (y > d) d = y; } return [a, b, c, d]; }, middle = P => [P.reduce((s, p) => s + p[0], 0) / P.length, P.reduce((s, p) => s + p[1], 0) / P.length];
/** Çizimin sınırları. Çok uzakta kalmış tek tük nesne (başıboş nokta) sınırı büyütmez */
export function extent(ents) {
  const P = ents.flatMap(e => e.pts.length ? e.pts : [e.dot]), all = box(P), q = k => { const v = P.map(p => p[k]).sort((a, b) => a - b), at = f => v[Math.min(v.length - 1, Math.floor(v.length * f))]; return [at(.01), at(.99)]; }, [x0, x1] = q(0), [y0, y1] = q(1), w = x1 - x0, h = y1 - y0, s = Math.max(w, h), size = Math.max(all[2] - all[0], all[3] - all[1]);
  if (s > 0 && size > s * 6) return [x0 - s * .1, y0 - s * .1, x1 + s * .1, y1 + s * .1]; return all;
}
/** Katman eşlemesini ({katman: tür}) plan nesnelerine çevirir. outer: iç içe halkalardan dıştakileri seçen işlev */
export function fromLayers({ ents }, kind, size, outer) {
  const by = k => ents.filter(e => kind[e.layer] === k), join = k => chain(by(k).filter(e => e.pts.length > 1), size / 20000), d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]), rings = k => join(k).filter(l => l.pts.length > 2 && (l.closed || d(l.pts[0], l.pts.at(-1)) < size / 400)).map(l => l.pts), seen = new Set(), trees = [], g = size / 800;
  const tree = p => { const k = Math.round(p[0] / g) + ':' + Math.round(p[1] / g); if (seen.has(k)) return; seen.add(k); trees.push({ x: p[0], y: p[1], auto: true }); }, T = by('agac'); for (const e of T) if (e.dot) tree(e.dot); if (!trees.length) for (const e of T) if (e.closed) tree(middle(e.pts));
  return { lines: join('egri').map(l => ({ pts: l.pts, closed: !!l.closed, z: l.z, auto: true })), build: outer(rings('bina')).map(ring => ({ ring, h: 9, auto: true })), green: rings('yesil').map(ring => ({ ring, auto: true })), roads: join('yol').map(l => ({ pts: l.pts, closed: !!l.closed, auto: true })), trees };
}
/** Çizgilerin gerçek kotu varsa en alçağı ve en sık rastlanan kot farkı */
export function elevations(lines) { const z = [...new Set(lines.map(l => l.z).filter(v => v != null).map(v => +v.toFixed(3)))].sort((a, b) => a - b); if (z.length < 2) return null; const n = new Map(); for (let i = 1; i < z.length; i++) { const d = +(z[i] - z[i - 1]).toFixed(3); n.set(d, (n.get(d) || 0) + 1); } return { z0: z[0], z1: z.at(-1), gap: [...n].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0][0] }; }
