// Plan düzenleyicisi: planın üstünde çizgi, bina, ağaç, yeşil alan, yol ve sınır çizimi. Tek parmak/sol tuş araç, iki parmak ya da tekerlek yakınlaştırma.
import { levels, bounds } from './planarazi.js';
import { simplify } from './plancizgi.js';
import { inRing } from './geo.js';
import { t, num } from './i18n.js';
const INK = '#1A1A1A', OR = '#E64A19', dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]), PAN = ['gez', 'bina', 'yesil', 'sinir', 'olcek', 'renk', 'dusuk'], POLY = { bina: 'build', yesil: 'green', sinir: 'bound' };
/** Noktanın çoklu çizgiye en yakın yeri: {d, i, q} (i: parçanın ilk köşesi) */
export function nearest(pts, closed, p) { let r = { d: Infinity }; const n = pts.length; if (n === 1) return { d: dist(pts[0], p), i: 0, q: pts[0] }; for (let i = 0; i < (closed ? n : n - 1); i++) { const a = pts[i], b = pts[(i + 1) % n], u = b[0] - a[0], v = b[1] - a[1], s = Math.max(0, Math.min(1, ((p[0] - a[0]) * u + (p[1] - a[1]) * v) / (u * u + v * v || 1))), q = [a[0] + u * s, a[1] + v * s], d = dist(q, p); if (d < r.d) r = { d, i, q }; } return r; }
const dense = (pts, closed, s) => { const o = [], n = pts.length; for (let i = 0; i < n; i++) { o.push(pts[i]); const b = pts[i + 1] || (closed ? pts[0] : null); if (!b) break; const k = Math.min(400, Math.ceil(dist(pts[i], b) / s)); for (let j = 1; j < k; j++) o.push([pts[i][0] + (b[0] - pts[i][0]) * j / k, pts[i][1] + (b[1] - pts[i][1]) * j / k]); } return o; };
/** Tıklanan noktalardan geçen yumuşak eğri (Catmull-Rom) */
export function smooth(P, closed) { if (P.length < 3) return P; const n = P.length, at = i => closed ? P[(i + n) % n] : P[Math.max(0, Math.min(n - 1, i))], o = []; for (let i = 0; i < (closed ? n : n - 1); i++) { const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)]; for (let k = 0; k < 8; k++) { const s = k / 8, s2 = s * s, s3 = s2 * s; o.push([0, 1].map(j => .5 * (2 * b[j] + (c[j] - a[j]) * s + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * s2 + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * s3))); } } if (!closed) o.push(P.at(-1)); return o; }
/** Çizginin daire içinde kalan bölümünü siler; kalan parçaları döndürür. Dokunmuyorsa null */
export function cutOut(l, p, r) { if (nearest(l.pts, l.closed, p).d > r) return null; let D = dense(l.pts, l.closed, r / 3); const out = q => dist(q, p) > r; if (l.closed) { const i = D.findIndex(q => !out(q)); D = [...D.slice(i), ...D.slice(0, i)]; } const parts = []; let cur = []; for (const q of D) { if (out(q)) cur.push(q); else { if (cur.length > 1) parts.push(cur); cur = []; } } if (cur.length > 1) parts.push(cur); return parts.filter(s => { let L = 0; for (let i = 1; i < s.length; i++) L += dist(s[i - 1], s[i]); return L > r; }).map(s => ({ ...l, pts: simplify(s, r / 30), closed: false })); }
/** Yeni çizgiyi açık ucu yakındaki çizgiyle birleştirir; uçları kavuşuyorsa kapatır -> yeni çizgi listesi */
export function attach(list, l, tol) {
  let me = { ...l, pts: [...l.pts] }, rest = list; for (const side of [0, 1]) { if (me.closed) break; const e = side ? me.pts.at(-1) : me.pts[0], o = rest.filter(q => !q.closed).map(q => ({ q, d: Math.min(dist(q.pts[0], e), dist(q.pts.at(-1), e)) })).filter(c => c.d < tol).sort((a, b) => a.d - b.d)[0]?.q; if (!o) continue; const A = side ? me.pts : [...me.pts].reverse(), B = dist(o.pts[0], e) <= dist(o.pts.at(-1), e) ? o.pts : [...o.pts].reverse(), P = [...A, ...B]; me = { ...o, pts: side ? P : P.reverse(), closed: false }; rest = rest.filter(q => q !== o); }
  if (!me.closed && me.pts.length > 3 && dist(me.pts[0], me.pts.at(-1)) < tol) { let L = 0; for (let i = 1; i < me.pts.length; i++) L += dist(me.pts[i - 1], me.pts[i]); if (L > tol * 4) me = { ...me, closed: true, pts: me.pts.slice(0, -1) }; } return [[...rest, me], me];
}

/** on: {change(), select(), ruler(uzunluk), color([r,g,b]), tool()} */
export function openEditor(cv, P, on) {
  const g = cv.getContext('2d'); let W = 0, H = 0, dpr = 1, V = null, tool = 'gez', sel = null, draft = [], hover = null, raf = 0, lv = new Map(), loose = [], lvT = 0, undo = [], brush = 12, floors = 9, tree = { x: 0, y: 0 };
  const X = p => [(p[0] - V.x) * V.k + W / 2, H / 2 - (p[1] - V.y) * V.k], U = (x, y) => [(x - W / 2) / V.k + V.x, (H / 2 - y) / V.k + V.y], at = e => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }, px = n => n / V.k;
  const fit = (b = P.box) => { const w = b[2] - b[0], h = b[3] - b[1]; V = { x: (b[0] + b[2]) / 2, y: (b[1] + b[3]) / 2, k: Math.min((W - 40) / (w || 1), (H - 90) / (h || 1)) }; draw(); };
  const size = () => { const r = cv.getBoundingClientRect(); if (!r.width || !r.height) return; const first = !W; W = r.width; H = r.height; dpr = Math.min(2, devicePixelRatio || 1); cv.width = W * dpr; cv.height = H * dpr; first ? fit() : draw(); }, ro = new ResizeObserver(size); ro.observe(cv);
  const draw = () => { if (!raf) raf = requestAnimationFrame(paint); };
  const trace = (pts, closed) => { g.beginPath(); pts.forEach((p, i) => { const [x, y] = X(p); i ? g.lineTo(x, y) : g.moveTo(x, y); }); if (closed) g.closePath(); };
  function paint() {
    raf = 0; if (!V || !W) return; const O = P.O; g.setTransform(dpr, 0, 0, dpr, 0, 0); g.fillStyle = '#E9E6DE'; g.fillRect(0, 0, W, H); const [x0, y0] = X([P.box[0], P.box[3]]), w = (P.box[2] - P.box[0]) * V.k, h = (P.box[3] - P.box[1]) * V.k; g.fillStyle = '#FFFFFF'; g.fillRect(x0, y0, w, h); g.globalAlpha = tool === 'renk' ? 1 : P.op;
    if (P.img) g.drawImage(P.img, x0, y0, w, h); else { g.save(); g.setTransform(V.k * dpr, 0, 0, -V.k * dpr, (W / 2 - V.x * V.k) * dpr, (H / 2 + V.y * V.k) * dpr); g.lineWidth = 1 / V.k; g.strokeStyle = '#7A766D'; g.stroke(P.path); g.restore(); } g.globalAlpha = 1; g.lineJoin = g.lineCap = 'round';
    for (const o of O.green) { trace(o.ring, true); g.fillStyle = 'rgba(122,140,92,.4)'; g.fill(); g.lineWidth = sel?.o === o ? 3 : 1.2; g.strokeStyle = sel?.o === o ? OR : '#5E6E45'; g.stroke(); }
    for (const o of O.roads) { trace(o.pts, o.closed); g.lineWidth = sel?.o === o ? 6 : 4; g.strokeStyle = sel?.o === o ? OR : 'rgba(122,118,109,.75)'; g.stroke(); }
    for (const o of O.build) { trace(o.ring, true); g.fillStyle = 'rgba(26,26,26,.28)'; g.fill(); g.lineWidth = sel?.o === o ? 3 : 1.5; g.strokeStyle = sel?.o === o ? OR : INK; g.stroke(); }
    for (const l of O.lines) { const on = sel?.o === l, v = lv.get(l), lost = lv.size && v == null; trace(l.pts, l.closed); g.setLineDash(lost ? [6, 5] : []); if (on) { g.lineWidth = 6; g.strokeStyle = 'rgba(230,74,25,.35)'; g.stroke(); } g.lineWidth = l.low ? 3.5 : on ? 2.4 : 1.7; g.strokeStyle = l.low ? INK : lost ? '#8A867D' : OR; g.stroke(); } g.setLineDash([]);
    g.font = '600 12px "Instrument Sans",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; const spots = []; const tag = (s, x, y, ink) => { const w = g.measureText(s).width + 8; g.fillStyle = ink ? INK : '#FDFCFA'; g.fillRect(x - w / 2, y - 9, w, 18); g.fillStyle = ink ? '#F7F5F0' : INK; g.fillText(s, x, y); };
    for (const l of O.lines) { const v = lv.get(l); if (v == null && !l.low) continue; const n = l.pts.length, s = [.5, .25, .75, .1, .9].map(f => X(l.pts[Math.floor((n - 1) * f)])).find(q => q[0] > 14 && q[1] > 14 && q[0] < W - 14 && q[1] < H - 14 && !spots.some(o => dist(o, q) < 30)); if (!s) continue; spots.push(s); tag(l.low ? t('p_low') : P.useZ ? num(l.z, 2) : String(num(v, 1)), ...s, l.low); }
    for (const o of O.trees) { const [x, y] = X([o.x, o.y]); if (x < -9 || y < -9 || x > W + 9 || y > H + 9) continue; g.beginPath(); g.arc(x, y, 5, 0, 7); g.fillStyle = sel?.o === o ? OR : '#5E6E45'; g.fill(); g.strokeStyle = '#FDFCFA'; g.lineWidth = 1; g.stroke(); }
    if (O.bound) { trace(O.bound, true); g.setLineDash([10, 6]); g.lineWidth = sel?.kind === 'bound' ? 3.5 : 2; g.strokeStyle = INK; g.stroke(); g.setLineDash([]); }
    if (tool === 'egri' || tool === 'sil') for (const p of loose) { const [x, y] = X(p); g.beginPath(); g.arc(x, y, 7, 0, 7); g.strokeStyle = OR; g.lineWidth = 2; g.stroke(); }
    if (sel && sel.kind !== 'trees') { const v = sel.o.ring || sel.o.pts || sel.o; if (sel.kind !== 'lines') for (const p of v) knob(X(p)); }
    if (draft.length) { const p = hover && PAN.concat('yol', 'egri').includes(tool) ? [...draft, hover] : draft; trace(p); g.lineWidth = 2; g.strokeStyle = OR; g.stroke(); if (draft.length < 60) draft.forEach(p => knob(X(p))); }
    if (P.ruler?.length === 2 && tool === 'olcek' && !draft.length) { trace(P.ruler); g.lineWidth = 3; g.strokeStyle = OR; g.stroke(); P.ruler.forEach(p => knob(X(p))); }
    if (tool === 'sil' && hover) { const [x, y] = X(hover); g.beginPath(); g.arc(x, y, brush, 0, 7); g.lineWidth = 1.5; g.strokeStyle = INK; g.stroke(); }
  }
  const knob = ([x, y]) => { g.fillStyle = '#FDFCFA'; g.strokeStyle = OR; g.lineWidth = 2; g.fillRect(x - 4, y - 4, 8, 8); g.strokeRect(x - 4, y - 4, 8, 8); };
  /** Değişiklik: önce geri alma kopyası (nesneler değişmez, dizi kopyası yeter) */
  const snap = () => { undo.push({ ...P.O }); if (undo.length > 80) undo.shift(); }, put = O => { P.O = { ...P.O, ...O }; }, changed = () => { clearTimeout(lvT); lvT = setTimeout(level, 180); draw(); on.change(); }, choose = s => { sel = s; draw(); on.select(sel); };
  function level() { lv = new Map(); loose = []; const L = P.O.lines; if (L.length) { const b = bounds(L.flatMap(l => l.pts)), m = Math.max(b[2] - b[0], b[3] - b[1]) * .01 || 1, r = levels(L, P.O.bound ? bounds(P.O.bound) : [b[0] - m, b[1] - m, b[2] + m, b[3] + m], 500); loose = r.R.loose; if (P.useZ) L.forEach(l => { if (l.z != null) lv.set(l, l.z); }); else L.forEach((l, i) => { if (r.lv[i] != null) lv.set(l, r.lv[i]); }); } draw(); on.change(); }
  function pick(p, kinds = ['trees', 'lines', 'roads', 'build', 'green', 'bound']) {
    const r = px(14); for (const k of kinds) { if (k === 'bound') { if (P.O.bound && nearest(P.O.bound, true, p).d < r) return { kind: k, o: P.O.bound }; continue; } let best = null, bd = r; for (const o of P.O[k]) { const d = k === 'trees' ? dist([o.x, o.y], p) : o.ring ? (inRing(o.ring, ...p) ? 0 : nearest(o.ring, true, p).d) : nearest(o.pts, o.closed, p).d; if (d < bd || (d === 0 && best == null)) { bd = d; best = o; } } if (best) return { kind: k, o: best }; } return null;
  }
  const swap = (s, n) => { if (s.kind === 'bound') put({ bound: n }); else put({ [s.kind]: P.O[s.kind].map(o => o === s.o ? n : o) }); lv.has(s.o) && lv.set(n, lv.get(s.o)); sel = { kind: s.kind, o: n }; };
  const remove = s => { if (!s) return; snap(); put(s.kind === 'bound' ? { bound: null } : { [s.kind]: P.O[s.kind].filter(o => o !== s.o) }); choose(null); changed(); };
  function finish(closed, free) {
    const d = draft, k = POLY[tool]; draft = []; hover = null; if (tool === 'olcek') return draw(); if (k ? d.length < 3 : d.length < 2) { draw(); return; } snap();
    if (k === 'bound') { put({ bound: d }); setTool('gez'); choose({ kind: 'bound', o: P.O.bound }); } else if (k) { const o = k === 'build' ? { ring: d, h: floors } : { ring: d }; put({ [k]: [...P.O[k], o] }); choose({ kind: k, o }); }
    else if (tool === 'yol') { const o = { pts: free ? simplify(d, px(1.2)) : d, closed: !!closed }; put({ roads: [...P.O.roads, o] }); choose({ kind: 'roads', o }); }
    else { const pts = free ? simplify(d, px(.8)) : smooth(d, closed), [lines, o] = attach(P.O.lines, { pts, closed: !!closed }, px(16)); put({ lines }); choose({ kind: 'lines', o }); } changed();
  }
  function erase(p) { const r = px(brush); let hit = false; const lines = []; for (const l of P.O.lines) { const c = cutOut(l, p, r); if (c) { hit = true; lines.push(...c); } else lines.push(l); } const trees = P.O.trees.filter(o => dist([o.x, o.y], p) > r); if (hit || trees.length < P.O.trees.length) { put({ lines, trees }); draw(); } }
  const plant = p => { const gap = px(16); if (dist([tree.x, tree.y], p) < gap) return; tree = { x: p[0], y: p[1] }; put({ trees: [...P.O.trees, { x: p[0], y: p[1], k: .8 + Math.random() * .4 }] }); draw(); };
  function tap(p) {
    if (tool === 'gez') return choose(pick(p));
    if (tool === 'dusuk') { const s = pick(p, ['lines']); if (!s) return; snap(); put({ lines: P.O.lines.map(l => l === s.o ? { ...l, low: true, pin: null } : l.low ? { ...l, low: false } : l) }); setTool('gez'); choose(null); return changed(); }
    if (tool === 'sil') { const s = pick(p); return remove(s); } if (tool === 'agac') { snap(); tree = { x: 1e9, y: 0 }; plant(p); return changed(); }
    if (tool === 'renk') { if (!P.img) return; const c = P.img.getContext('2d'), x = Math.round(p[0]), y = Math.round(P.img.height - p[1]), R = 4, d = c.getImageData(x - R, y - R, 2 * R + 1, 2 * R + 1).data; let best = [255, 255, 255], m = -1; for (let i = 0; i < d.length; i += 4) { const v = 765 - d[i] - d[i + 1] - d[i + 2] + 1.5 * (Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2])); if (v > m) { m = v; best = [d[i], d[i + 1], d[i + 2]]; } } setTool('gez'); return on.color(m > 60 ? best : null); }
    if (tool === 'olcek') { if (draft.length) { P.ruler = [draft[0], p]; draft = []; draw(); on.ruler(dist(...P.ruler)); } else { draft = [p]; P.ruler = null; draw(); } return; }
    if (draft.length > 2 && dist(p, draft[0]) < px(16)) return finish(true); if (draft.length && dist(p, draft.at(-1)) < px(5)) return; draft.push(p); if (!POLY[tool] && draft.length === 1) { const e = P.O.lines.filter(l => !l.closed).flatMap(l => [l.pts[0], l.pts.at(-1)]).find(q => tool === 'egri' && dist(q, p) < px(16)); if (e) draft[0] = e; } draw(); on.tool();
  }
  // ---- dokunma ve fare
  const ptr = new Map(); let st = null, pinch = null, last = 0;
  cv.onpointerdown = e => {
    if (!V) return; e.preventDefault(); const s = at(e); ptr.set(e.pointerId, s); try { cv.setPointerCapture(e.pointerId); } catch { /* sentetik olay */ } if (ptr.size === 2) { if (st?.edit || st?.brush) { changed(); } if (st?.free) draft = []; st = null; const [a, b] = [...ptr.values()]; pinch = { d: dist(a, b) || 1, u: U((a[0] + b[0]) / 2, (a[1] + b[1]) / 2), k: V.k }; return; } if (ptr.size > 2) return;
    const p = U(...s); st = { s, p, pan: e.button === 1 || e.button === 2 || PAN.includes(tool), v: { ...V } }; if (e.button) { st.only = true; return; }
    if (tool === 'gez' && sel) { const v = sel.o.ring || sel.o.pts || (sel.kind === 'bound' ? sel.o : null); if (sel.kind === 'trees') { if (dist([sel.o.x, sel.o.y], p) < px(14)) st.edit = { tree: true, s0: sel }; } else { const c = sel.kind !== 'roads' || sel.o.closed, n = nearest(v, sel.kind === 'lines' ? sel.o.closed : c, p); if (n.d < px(14)) st.edit = { n, v, s0: sel }; } }
    if (tool === 'sil' || tool === 'agac') st.wait = true;
  };
  cv.onpointermove = e => {
    if (!V) return; const s = at(e); if (ptr.has(e.pointerId)) ptr.set(e.pointerId, s); if (pinch && ptr.size === 2) { const [a, b] = [...ptr.values()], m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; V.k = clampK(pinch.k * dist(a, b) / pinch.d); V.x = pinch.u[0] - (m[0] - W / 2) / V.k; V.y = pinch.u[1] - (H / 2 - m[1]) / V.k; return draw(); }
    const p = U(...s); if (!st) { if (draft.length || tool === 'sil') { hover = p; draw(); } return; } if (!st.moved && dist(s, st.s) < (e.pointerType === 'touch' ? 9 : 5)) return; const first = !st.moved; st.moved = true;
    if (st.edit) { if (first) { snap(); begin(st.edit); } return edit(st.edit, p); }
    if (st.wait && !st.only) { if (first) { snap(); st.brush = true; tree = { x: 1e9, y: 0 }; } hover = p; return tool === 'sil' ? erase(p) : plant(p); }
    if (st.pan || st.only) { V.x = st.v.x - (s[0] - st.s[0]) / V.k; V.y = st.v.y + (s[1] - st.s[1]) / V.k; return draw(); }
    if (first) { st.free = true; const e0 = tool === 'egri' && P.O.lines.filter(l => !l.closed).flatMap(l => [l.pts[0], l.pts.at(-1)]).find(q => dist(q, st.p) < px(16)); draft.push(e0 || st.p); hover = null; } if (dist(draft.at(-1), p) > px(3)) { draft.push(p); draw(); }
  };
  const up = e => {
    const had = ptr.delete(e.pointerId); if (pinch) { if (!ptr.size) pinch = null; st = null; return; } if (!had || !st) return; const s = st; st = null; if (e.type === 'pointercancel') { if (s.free) draft = []; if (s.edit || s.brush) changed(); return draw(); }
    if (s.edit && s.moved) { const { kind, o } = sel; if (kind === 'lines') swap(sel, { ...o, pts: simplify(o.pts, px(.35)) }); choose(sel); return changed(); } if (s.brush) return changed(); if (s.free) { const c = draft.length > 8 && dist(draft[0], draft.at(-1)) < px(18); if (c) draft.pop(); return finish(c, true); }
    if (s.moved || s.only) return; const now = performance.now(), dbl = now - last < 320; last = now; if (dbl && (tool === 'egri' || tool === 'yol') && draft.length > 1) return finish(false); tap(s.p);
  }; cv.onpointerup = cv.onpointercancel = up; cv.oncontextmenu = e => e.preventDefault(); cv.onpointerleave = () => { if (hover && !st) { hover = null; draw(); } };
  const clampK = k => { const m = Math.max(P.box[2] - P.box[0], P.box[3] - P.box[1]); return Math.max(60 / m, Math.min(60000 / m, k)); }, zoom = (f, x = W / 2, y = H / 2) => { const u = U(x, y); V.k = clampK(V.k * f); V.x = u[0] - (x - W / 2) / V.k; V.y = u[1] - (H / 2 - y) / V.k; draw(); };
  cv.addEventListener('wheel', e => { e.preventDefault(); if (V) zoom(Math.exp(-e.deltaY * (e.ctrlKey ? .01 : .0016)), ...at(e)); }, { passive: false });
  /** Eş yükselti çizgisi yumuşak çekilir: tutulan yerin çevresi de birlikte kayar. Köşeli nesnede tek köşe taşınır, kenardan tutulursa köşe eklenir */
  function begin(E) { if (E.tree) return; const { v, n } = E, k = sel.kind; if (k === 'lines') { E.base = dense(v, sel.o.closed, px(6)); let b = 0; E.base.forEach((q, i) => { if (dist(q, n.q) < dist(E.base[b], n.q)) b = i; }); E.i = b; const m = E.base.length, acc = [0]; for (let i = 1; i <= m; i++) acc.push(acc[i - 1] + dist(E.base[i - 1], E.base[i % m])); E.w = E.base.map((_, i) => { let d = Math.abs(acc[i] - acc[b]); if (sel.o.closed) d = Math.min(d, acc[m] - d); const u = Math.min(1, d / px(70)); return (1 - u * u) ** 2; }); } else { let b = v.findIndex(q => dist(q, st.p) < px(14)); E.base = [...v]; if (b < 0) { b = n.i + 1; E.base.splice(b, 0, n.q); } E.i = b; } }
  function edit(E, p) { if (E.tree) return swap(sel, { ...sel.o, x: p[0], y: p[1] }), draw(); const o = E.base[E.i], dx = p[0] - o[0], dy = p[1] - o[1], pts = sel.kind === 'lines' ? E.base.map((q, i) => E.w[i] ? [q[0] + dx * E.w[i], q[1] + dy * E.w[i]] : q) : E.base.map((q, i) => i === E.i ? p : q); swap(sel, sel.kind === 'bound' ? pts : sel.o.ring ? { ...sel.o, ring: pts } : { ...sel.o, pts }); draw(); }
  function setTool(n) { tool = n; draft = []; hover = null; if (n !== 'gez') choose(null); cv.style.cursor = n === 'gez' ? 'grab' : n === 'sil' ? 'none' : 'crosshair'; draw(); on.tool(); }
  const back = () => { if (draft.length) { draft.pop(); draw(); return on.tool(); } const u = undo.pop(); if (!u) return; P.O = u; choose(null); changed(); };
  size(); changed(); setTool('gez');
  return { fit, zoom, draw, undo: back, finish: () => finish(false), cancel: () => { draft = []; draw(); on.tool(); }, remove: () => remove(sel), choose, setTool, snap, put, changed, level, screen: p => X(p), get tool() { return tool; }, get sel() { return sel; }, get draft() { return draft.length; }, get canUndo() { return undo.length > 0 || draft.length > 0; }, get stats() { return { n: P.O.lines.length, lost: lv.size ? P.O.lines.filter(l => lv.get(l) == null).length : 0, loose: loose.length, low: P.O.lines.some(l => l.low || l.pin != null) }; }, set floors(h) { floors = h; }, get floors() { return floors; },
    patch(o) { if (!sel) return; snap(); swap(sel, { ...sel.o, ...o }); on.select(sel); changed(); }, close() { ro.disconnect(); clearTimeout(lvT); cancelAnimationFrame(raf); } };
}
