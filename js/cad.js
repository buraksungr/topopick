// CAD varlıkları ve DXF (R12) çıktısı. DWG aynı varlık listesini kullanır.
import { localToUTM } from './geo.js';
import { cadText } from './dwg.js';
import { LAYER_COLORS, aciOf, aciRGB, lineweight } from './caddata.js';
import { credits } from './sheet.js';
import { mix, mapTexts, defaults, fontCSS } from './stil.js';

const COLORS = { ...LAYER_COLORS, KES: 1, HIZA: 5, NUMARA: 3, TABAKA: 8 };

/** Su ve yeşil alan sınırları karo karo gelir. Karo sınırındaki yapay kenarları atar, komşu karolardaki parçaları uç uca ekler.
 * Dönen: {pts, closed} */
export function outlines(area, list) {
  const T = area.M / 2 ** 14, tol = T / 4096 * 5, near = (v, o) => { const k = (v - o) / T; return Math.abs(k - Math.round(k)) * T < tol ? Math.round(k) : null; }, ox = -area.cx * area.M, oy = area.cy * area.M;
  const seam = (a, b) => { const x = near(a[0], ox), y = near(a[1], oy); return (x !== null && x === near(b[0], ox) && Math.abs(a[0] - b[0]) < tol) || (y !== null && y === near(b[1], oy) && Math.abs(a[1] - b[1]) < tol); };
  const out = [], open = [];
  for (const f of list) for (const r of f.rings) {
    const n = r.length, cut = r.map((p, i) => seam(p, r[(i + 1) % n])), at = cut.indexOf(true); if (at < 0) { out.push({ pts: r, closed: true }); continue; }
    let c = null; for (let k = 1; k <= n; k++) { const i = (at + k) % n; if (cut[i]) { if (c) { c.push(r[i]); open.push(c); c = null; } } else (c ||= []).push(r[i]); }
  }
  while (open.length) { // parçaların yönü aynıdır: bir parçanın sonu, komşusunun başına bağlanır
    let c = open.pop(); for (;;) {
      const [x, y] = c.at(-1), d = q => Math.hypot(q[0][0] - x, q[0][1] - y); let best = d(c), k = -1; if (c.length < 3) best = Infinity; open.forEach((q, i) => { if (d(q) < best) { best = d(q); k = i; } });
      if (best > tol * 2) { const back = open.findIndex(q => Math.hypot(q.at(-1)[0] - c[0][0], q.at(-1)[1] - c[0][1]) <= tol * 2); if (back < 0) { out.push({ pts: c, closed: false }); break; } c = [...open.splice(back, 1)[0], ...c]; continue; }
      if (k < 0) { out.push({ pts: c, closed: true }); break; } c = [...c, ...open.splice(k, 1)[0]];
    }
  }
  return out;
}

/** Eğriler, binalar, yollar, yazılar: UTM metre koordinatlı, her tür ayrı katmanda. Kapalı katman hiç yazılmaz.
 * Görünüm varsayılansa renk ve kalınlık katmandan gelir; değiştirildiyse çizginin kendisine yazılır. */
export function mapEntities(S, st = defaults()) {
  const { area, dem, contours, osm } = S, U = p => localToUTM(area, p[0], p[1]), out = [], { hw, hh } = area, { base, lines, labels } = st, u = area.size / 250;
  out.push({ type: 'pl', layer: 'SINIR', closed: true, pts: [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]].map(U) });
  if (base.on && osm) {
    const tone = layer => base.op < 1 ? { color: mix(aciRGB(LAYER_COLORS[layer]), base.op) } : {}, add = (layer, o) => out.push({ type: 'pl', layer, ...tone(layer), ...o });
    for (const kind of new Set(osm.green.map(f => f.kind))) for (const r of outlines(area, osm.green.filter(f => f.kind === kind))) add('YESIL', { closed: r.closed, pts: r.pts.map(U) });
    for (const r of outlines(area, osm.water)) add('SU', { closed: r.closed, pts: r.pts.map(U) });
    for (const w of osm.waterways) add('SU', { pts: w.pts.map(U) });
    for (const r of osm.roads) add('YOL', { pts: r.pts.map(U) });
    for (const b of osm.buildings) { const z = +dem.sample(...b.rings[0][0]).toFixed(2); for (const r of b.rings) add('BINA', { closed: true, z, pts: r.map(U) }); }
  }
  if (lines.on) {
    const custom = lines.color || lines.op !== defaults().lines.op; // ekrandaki varsayılan opaklık çizimde tam renk sayılır
    for (const c of contours) { const layer = c.index ? 'EGRI_ANA' : 'EGRI_ARA'; out.push({ type: 'pl', layer, pts: c.pts.map(U), z: c.z, closed: c.closed, ...(custom && { color: mix(lines.color || aciRGB(LAYER_COLORS[layer]), lines.op) }), ...(lines.w !== 1 && { lw: (c.index ? .3 : .15) * lines.w }) }); }
  }
  for (const m of mapTexts(S, st)) { const p = U([m.sx, m.sy]); out.push({ type: 'text', layer: m.kot ? 'EGRI_YAZI' : 'YAZI', x: p[0], y: p[1], z: m.z, h: m.pt * .3528 * .7 * u, rot: m.rot, text: m.text, ...(labels.color && { color: labels.color }) }); }
  // kaynakların atfı çerçevenin altında, kendi katmanında
  const h = 1.6 * u, n = Math.max(40, Math.floor(area.w / (h * .72))), L = []; for (const w of credits(S).split(' ')) L.length && (L.at(-1) + ' ' + w).length <= n ? L.push(L.pop() + ' ' + w) : L.push(w);
  L.forEach((text, i) => { const p = U([-hw, -hh - h * (2.2 + i * 1.7)]); out.push({ type: 'text', layer: 'KAYNAK', x: p[0], y: p[1], h, text }); });
  return out;
}

/** Varlıkları önizleme tuvaline çizer: kâğıtta, dosyadaki renk ve kalınlıkla. Yazı boyu büyük harf yüksekliğidir */
export function drawEntities(cv, list, { font, bold }, W, H) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const e of list) for (const [x, y] of e.pts || (e.layer === 'KAYNAK' ? [[e.x, e.y - e.h]] : [])) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  const k = Math.min(W / (x1 - x0), H / (y1 - y0)) * .96, X = x => W / 2 + (x - (x0 + x1) / 2) * k, Y = y => H / 2 - (y - (y0 + y1) / 2) * k, mm = Math.max(W, H) / 297;
  cv.width = W; cv.height = H; const g = cv.getContext('2d'); g.fillStyle = '#FFFFFF'; g.fillRect(0, 0, W, H); g.lineJoin = 'round';
  for (const e of list) {
    g.fillStyle = g.strokeStyle = aciRGB(e.color ? aciOf(e.color) : COLORS[e.layer] || 7);
    if (e.type === 'text') { g.save(); g.translate(X(e.x), Y(e.y)); g.rotate(-(e.rot || 0)); g.font = fontCSS(font, bold, e.h * k / .7); g.fillText(e.text, 0, 0); g.restore(); continue; }
    g.beginPath(); e.pts.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](X(p[0]), Y(p[1]))); if (e.closed || e.type === 'solid') g.closePath(); if (e.type === 'solid') { g.fill(); continue; }
    g.lineWidth = Math.max(.6, (e.lw ? lineweight(e.lw).mm : .15) * mm); g.stroke();
  }
}

/** font: yazı stilinin dosyası */
export function writeDXF(entities, font = 'arial.ttf') {
  const o = [], p = (...a) => { for (let i = 0; i < a.length; i += 2) o.push(a[i], a[i + 1]); }, f = v => (+v.toFixed(4)).toString();
  const layers = [...new Set(entities.map(e => e.layer))];
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const e of entities) for (const [x, y] of e.pts || [[e.x, e.y]]) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  p(0, 'SECTION', 2, 'HEADER', 9, '$ACADVER', 1, 'AC1009', 9, '$EXTMIN', 10, f(x0), 20, f(y0), 30, 0, 9, '$EXTMAX', 10, f(x1), 20, f(y1), 30, 0, 0, 'ENDSEC');
  p(0, 'SECTION', 2, 'TABLES');
  p(0, 'TABLE', 2, 'VPORT', 70, 1, 0, 'VPORT', 2, '*ACTIVE', 70, 0, 10, 0, 20, 0, 11, 1, 21, 1, 12, f((x0 + x1) / 2), 22, f((y0 + y1) / 2), 13, 0, 23, 0, 14, 1, 24, 1, 15, 0, 25, 0, 16, 0, 26, 0, 36, 1, 17, 0, 27, 0, 37, 0, 40, f(Math.max(y1 - y0, (x1 - x0) / 1.8) * 1.1 || 100), 41, 1.8, 42, 50, 43, 0, 44, 0, 50, 0, 51, 0, 71, 0, 72, 100, 73, 1, 74, 1, 75, 0, 76, 0, 77, 0, 78, 0, 0, 'ENDTAB');
  p(0, 'TABLE', 2, 'LTYPE', 70, 1, 0, 'LTYPE', 2, 'CONTINUOUS', 70, 0, 3, 'Solid line', 72, 65, 73, 0, 40, 0, 0, 'ENDTAB');
  p(0, 'TABLE', 2, 'STYLE', 70, 2); for (const [n, f] of [['STANDARD', 'txt'], ['TOPOPICK', font]]) p(0, 'STYLE', 2, n, 70, 0, 40, 0, 41, 1, 50, 0, 71, 0, 42, 1, 3, f, 4, ''); p(0, 'ENDTAB');
  p(0, 'TABLE', 2, 'LAYER', 70, layers.length); for (const l of layers) p(0, 'LAYER', 2, l, 70, 0, 62, COLORS[l] || 7, 6, 'CONTINUOUS'); p(0, 'ENDTAB', 0, 'ENDSEC');
  p(0, 'SECTION', 2, 'ENTITIES');
  for (const e of entities) {
    const col = e.color ? [62, aciOf(e.color)] : [];
    if (e.type === 'solid') { const [a, b, c, d = c] = e.pts; p(0, 'SOLID', 8, e.layer, ...col); [a, b, d, c].forEach((q, i) => p(10 + i, f(q[0]), 20 + i, f(q[1]), 30 + i, 0)); continue; }
    if (e.type === 'text') { p(0, 'TEXT', 8, e.layer, ...col, 7, 'TOPOPICK', 10, f(e.x), 20, f(e.y), 30, f(e.z || 0), 40, f(e.h), 1, cadText(e.text)); if (e.rot) p(50, f(e.rot * 180 / Math.PI)); continue; }
    p(0, 'POLYLINE', 8, e.layer, ...col, 66, 1, 10, 0, 20, 0, 30, f(e.z || 0), 70, e.closed ? 1 : 0);
    for (const [x, y] of e.pts) p(0, 'VERTEX', 8, e.layer, 10, f(x), 20, f(y), 30, f(e.z || 0));
    p(0, 'SEQEND', 8, e.layer);
  }
  p(0, 'ENDSEC', 0, 'EOF');
  return o.join('\r\n') + '\r\n';
}
