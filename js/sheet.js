// Harita çizimi: aynı çizim kodu hem vektör PDF'e (jsPDF) hem JPEG'e (canvas) gider. Birim mm, y aşağı.
import { SLOPES } from './geo.js';
const INK = '#1A1A1A', CREAM = '#F7F5F0', ORANGE = '#E64A19', GREY = '#6B6963';
const C = { green: '#EAE7DD', water: '#D9D6CD', road: '#B9B5AB', build: '#8A867D', minor: '#8A867D', major: INK };
export const PRECISION = 'Yükseklik verisi yaklaşık 30 m hassasiyetlidir; resmî ölçüm yerine geçmez.';
export const SOURCES = 'Yükseklik: Terrain Tiles (Mapzen/AWS), SRTM ve GMTED2010 (USGS), ETOPO1 (NOAA). Bina, yol, su: OpenFreeMap © OpenMapTiles, veri © OpenStreetMap katkıcıları.';
export const PAPERS = { A4: [297, 210], A3: [420, 297], A2: [594, 420], A1: [841, 594] };
const SCALES = [200, 250, 500, 750, 1000, 1250, 2000, 2500, 4000, 5000, 7500, 10000, 15000, 20000, 25000, 40000, 50000, 75000, 100000];
export const fitScale = (meters, mm) => SCALES.find(s => meters * 1000 / s <= mm) || Math.ceil(meters * 1000 / mm / 1000) * 1000;
const trNum = n => n.toLocaleString('tr-TR');

let fonts;
const b64 = async u => { const r = await fetch(new URL('../assets/fonts/' + u, import.meta.url)); const b = new Uint8Array(await r.arrayBuffer()); let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(s); };
export async function newPDF(w, h) {
  if (!window.jspdf) await new Promise((ok, no) => { const s = document.createElement('script'); s.src = new URL('../vendor/jspdf.umd.min.js', import.meta.url); s.onload = ok; s.onerror = () => no(Error('PDF modülü yüklenemedi')); document.head.append(s); });
  fonts ||= Promise.all([b64('InstrumentSans-Regular.ttf'), b64('InstrumentSans-SemiBold.ttf')]);
  const [r, b] = await fonts, d = new window.jspdf.jsPDF({ unit: 'mm', format: [w, h], orientation: w > h ? 'l' : 'p', compress: true });
  d.addFileToVFS('r.ttf', r); d.addFont('r.ttf', 'IS', 'normal'); d.addFileToVFS('b.ttf', b); d.addFont('b.ttf', 'IS', 'bold');
  const path = (rs, close) => { for (const pts of rs) { d.moveTo(...pts[0]); for (let i = 1; i < pts.length; i++) d.lineTo(...pts[i]); if (close) d.close(); } };
  return {
    doc: d, blob: () => d.output('blob'),
    line(pts, { w = .2, color = INK, close } = {}) { d.setLineWidth(w); d.setDrawColor(color); d.setLineJoin('round'); d.setLineCap('round'); path([pts], close); d.stroke(); },
    clip(x, y, w, h) { d.saveGraphicsState(); d.rect(x, y, w, h, null); d.clip(); d.discardPath(); }, unclip() { d.restoreGraphicsState(); },
    fill(rs, color) { d.setFillColor(color); path(rs, true); d.fillEvenOdd(); },
    text(s, x, y, { size = 8, bold, color = INK, align = 'left', rot = 0, max } = {}) { d.setFont('IS', bold ? 'bold' : 'normal'); d.setFontSize(size); d.setTextColor(color); const t = max ? d.splitTextToSize(s, max) : [s]; t.forEach((q, i) => d.text(q, x, y + i * size * .46, { align, angle: rot })); return t.length * size * .46; },
    image(cv, x, y, w, h) { d.addImage(cv.toDataURL('image/png'), 'PNG', x, y, w, h); }
  };
}
export function newCanvas(w, h, k) {
  const cv = document.createElement('canvas'); cv.width = Math.round(w * k); cv.height = Math.round(h * k);
  const g = cv.getContext('2d'); g.scale(k, k); g.fillStyle = CREAM; g.fillRect(0, 0, w, h);
  const path = (rs, close) => { g.beginPath(); for (const p of rs) { p.forEach((q, i) => i ? g.lineTo(...q) : g.moveTo(...q)); if (close) g.closePath(); } };
  return {
    canvas: cv, blob: () => new Promise((ok, no) => cv.toBlob(b => b ? ok(b) : no(Error('Görsel oluşturulamadı')), 'image/jpeg', .93)),
    line(pts, { w = .2, color = INK, close } = {}) { g.lineWidth = w; g.strokeStyle = color; g.lineJoin = g.lineCap = 'round'; path([pts], close); g.stroke(); },
    clip(x, y, w, h) { g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); }, unclip() { g.restore(); },
    fill(rs, color) { g.fillStyle = color; path(rs, true); g.fill('evenodd'); },
    text(s, x, y, { size = 8, bold, color = INK, align = 'left', rot = 0, max } = {}) {
      g.font = `${bold ? 600 : 400} ${size * .3528}px "Instrument Sans", sans-serif`; g.fillStyle = color; g.textAlign = align;
      const L = []; if (max) { let l = ''; for (const q of s.split(' ')) { if (g.measureText(l + q).width > max && l) { L.push(l); l = ''; } l += q + ' '; } L.push(l); } else L.push(s);
      L.forEach((q, i) => { g.save(); g.translate(x, y + i * size * .46); g.rotate(-rot * Math.PI / 180); g.fillText(q, 0, 0); g.restore(); }); return L.length * size * .46;
    },
    image(im, x, y, w, h) { g.drawImage(im, x, y, w, h); }
  };
}

export function slopeCanvas(sl, alpha = 255) {
  const cv = document.createElement('canvas'); cv.width = cv.height = sl.n; const g = cv.getContext('2d'), im = g.createImageData(sl.n, sl.n), P = SLOPES.map(s => [1, 3, 5].map(i => parseInt(s[1].slice(i, i + 2), 16)));
  for (let j = 0; j < sl.n; j++) for (let i = 0; i < sl.n; i++) { const k = ((sl.n - 1 - j) * sl.n + i) * 4, c = P[sl.cls[j * sl.n + i]]; im.data.set([...c, alpha], k); }
  g.putImageData(im, 0, 0); return cv;
}

/** Alanı (x,y) köşesinden mm boyutlu kareye çizer */
export function drawMap(g, S, x, y, mm, { osm = true, slope = false } = {}) {
  const { area, contours } = S, k = mm / area.size, q = p => [x + (p[0] + area.half) * k, y + (area.half - p[1]) * k], u = mm / 250;
  g.fill([[[x, y], [x + mm, y], [x + mm, y + mm], [x, y + mm]]], '#FFFFFF');
  g.clip(x, y, mm, mm);
  if (slope && S.slope) g.image(slopeCanvas(S.slope), x, y, mm, mm);
  if (osm && S.osm) {
    if (!slope) for (const f of S.osm.green) g.fill(f.rings.map(r => r.map(q)), C.green);
    for (const f of S.osm.water) g.fill(f.rings.map(r => r.map(q)), C.water);
    for (const f of S.osm.waterways) g.line(f.pts.map(q), { w: .35 * u, color: C.water });
    for (const f of S.osm.roads) g.line(f.pts.map(q), { w: Math.max(.12 * u, f.w * k), color: C.road });
    for (const f of S.osm.buildings) g.fill(f.rings.map(r => r.map(q)), C.build);
  }
  for (const c of contours) g.line(c.pts.map(q), { w: (c.index ? .34 : .17) * u, color: c.index ? C.major : slope ? GREY : C.minor, close: c.closed });
  const placed = [];
  for (const c of contours) if (c.index && c.pts.length > 40) {
    const m = c.pts.length >> 1, a = q(c.pts[m - 2]), b = q(c.pts[m + 2]), p = q(c.pts[m]), pad = 6 * u;
    if (p[0] < x + pad || p[0] > x + mm - pad || p[1] < y + pad || p[1] > y + mm - pad || placed.some(o => Math.hypot(o[0] - p[0], o[1] - p[1]) < 14 * u)) continue; placed.push(p);
    let r = -Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI; if (r > 90) r -= 180; if (r < -90) r += 180;
    const n = r * Math.PI / 180, wd = String(c.z).length * 1.15 * u, ux = [Math.cos(n), -Math.sin(n)], uy = [Math.sin(n), Math.cos(n)], cr = (s, t) => [p[0] + ux[0] * s + uy[0] * t, p[1] + ux[1] * s + uy[1] * t];
    g.fill([[cr(-wd, -1.1 * u), cr(wd, -1.1 * u), cr(wd, 1.1 * u), cr(-wd, 1.1 * u)]], '#FFFFFF');
    g.text(String(c.z), ...cr(-String(c.z).length * .72 * u, .8 * u), { size: 6.4 * u, bold: true, rot: r });
  }
  g.unclip(); g.line([[x, y], [x + mm, y], [x + mm, y + mm], [x, y + mm]], { w: .3 * u, close: true });
}

export function north(g, x, y, s) { g.fill([[[x, y - s], [x + s * .38, y + s * .6], [x, y + s * .3]]], INK); g.line([[x, y - s], [x - s * .38, y + s * .6], [x, y + s * .3]], { w: s * .03, close: true }); g.text('K', x, y - s * 1.2, { size: s * 1.4, bold: true, align: 'center' }); }
export function scaleBar(g, x, y, mPerMm, maxMm) {
  const nice = [10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 2500, 5000].filter(v => v * 4 / mPerMm <= maxMm).pop() || 10, w = nice / mPerMm;
  for (let i = 0; i < 4; i++) { const b = [[x + i * w, y], [x + (i + 1) * w, y], [x + (i + 1) * w, y + 1.6], [x + i * w, y + 1.6]]; if (i % 2 === 0) g.fill([b], INK); g.line(b, { w: .15, close: true }); }
  for (const i of [0, 1, 2, 4]) g.text(i === 4 ? trNum(nice * i) + ' m' : trNum(nice * i), x + i * w, y + 4.8, { size: 6.5, align: 'center' });
}
const info = S => `${S.area.lat.toFixed(5).replace('.', ',')}° K  ${S.area.lng.toFixed(5).replace('.', ',')}° D`;

/** "İndir" penceresindeki sade PDF: ölçekli harita */
export async function simplePDF(S, opt) {
  const W = 210, H = 297, g = await newPDF(W, H), sc = fitScale(S.area.size, 186), mm = S.area.size * 1000 / sc, x = (W - mm) / 2, y = 26;
  g.text('TOPOPICK', 12, 16, { size: 15, bold: true }); g.text(`1:${trNum(sc)}`, W - 12, 16, { size: 15, bold: true, align: 'right' });
  drawMap(g, S, x, y, mm, opt); let b = y + mm + 12;
  scaleBar(g, x + 2, b, sc / 1000, 90); north(g, x + mm - 8, b + 4, 7);
  g.text(`Eğri aralığı ${S.interval} m, ana eğri ${S.interval * 5} m`, x, b + 14, { size: 8 }); g.text(info(S), x, b + 18.5, { size: 8 });
  g.text(PRECISION + ' ' + SOURCES, x, b + 26, { size: 6, color: GREY, max: mm }); return g.blob();
}
export async function mapJPEG(S, opt) {
  await document.fonts.load('600 20px "Instrument Sans"', 'ğş'); await document.fonts.load('400 20px "Instrument Sans"', 'ğş');
  const g = newCanvas(270, 290, 14); drawMap(g, S, 10, 10, 250, opt);
  scaleBar(g, 12, 265, S.area.size / 250, 90); g.text(`Eğri aralığı ${S.interval} m   ${info(S)}`, 130, 268, { size: 9 });
  g.text(PRECISION + ' ' + SOURCES, 12, 277, { size: 6.5, color: GREY, max: 236 }); north(g, 254, 273, 5); return g.blob();
}

/** Hazır pafta */
export async function sheetPDF(S, { paper = 'A3', project, student, locator, slope }) {
  const [W, H] = PAPERS[paper], u = H / 297, g = await newPDF(W, H), m = 10 * u, side = 92 * u, box = Math.min(H - 2 * m, W - 3 * m - side), sc = fitScale(S.area.size, box), mm = S.area.size * 1000 / sc;
  g.line([[m, m], [W - m, m], [W - m, H - m], [m, H - m]], { w: .35 * u, close: true });
  const colX = W - m - side; g.line([[colX, m], [colX, H - m]], { w: .2 * u });
  drawMap(g, S, m + (colX - m - mm) / 2, m + (H - 2 * m - mm) / 2, mm, { osm: true, slope });
  const x = colX + 6 * u, w = side - 12 * u; let y = m + 12 * u; const rule = () => { g.line([[colX, y], [W - m, y]], { w: .15 * u }); y += 7 * u; }, lab = t => { g.text(t, x, y, { size: 7 * u, color: ORANGE, bold: true }); y += 5 * u; };
  y += g.text((project || 'Topografya paftası').toLocaleUpperCase('tr'), x, y, { size: 19 * u, bold: true, max: w }) + 1 * u;
  if (student) { g.text(student, x, y, { size: 10 * u }); y += 5 * u; } rule();
  lab('Konum haritası'); if (locator) { g.image(locator, x, y, w * .72, w * .72); g.line([[x, y], [x + w * .72, y], [x + w * .72, y + w * .72], [x, y + w * .72]], { w: .15 * u, close: true }); }
  north(g, x + w * .88, y + 12 * u, 8 * u); y += w * .72 + 5 * u; rule();
  lab('Lejant');
  const items = [['line', C.major, .5, `Ana eğri (${S.interval * 5} m)`], ['line', C.minor, .25, `Ara eğri (${S.interval} m)`]];
  if (S.osm) items.push(['box', C.build, 0, 'Bina'], ['box', C.road, 0, 'Yol'], ['box', C.water, 0, 'Su']); if (S.osm && !slope) items.push(['box', C.green, 0, 'Yeşil alan']);
  if (slope && S.slope) SLOPES.forEach(([n, c], i) => items.push(['box', c, 0, `Eğim ${n} (alanın %${S.slope.share[i].toLocaleString('tr-TR', { maximumFractionDigits: 1 })})`]));
  const rows = Math.ceil(items.length / 2);
  items.forEach(([t, c, lw, n], i) => { const X = x + (i >= rows ? w * .5 : 0), Y = y + (i % rows) * 5.6 * u; if (t === 'line') g.line([[X, Y - 1 * u], [X + 7 * u, Y - 1 * u]], { w: lw * u, color: c }); else { const b = [[X, Y - 2.6 * u], [X + 7 * u, Y - 2.6 * u], [X + 7 * u, Y + .6 * u], [X, Y + .6 * u]]; g.fill([b], c); g.line(b, { w: .1 * u, close: true }); } g.text(n, X + 9 * u, Y, { size: 7 * u }); });
  y += rows * 5.6 * u + 2 * u; rule();
  lab('Ölçek'); g.text(`1:${trNum(sc)}`, x, y + 3 * u, { size: 16 * u, bold: true }); y += 8 * u; scaleBar(g, x + 1, y, sc / 1000, w * .85); y += 10 * u; rule();
  for (const t of [info(S), `WGS84 / UTM ${S.area.zone}${S.area.lat < 0 ? 'S' : 'N'}`, `Kot ${Math.round(S.dem.min)} – ${Math.round(S.dem.max)} m`, new Date().toLocaleDateString('tr-TR')]) { g.text(t, x, y, { size: 7.5 * u }); y += 4.2 * u; }
  g.text(PRECISION + ' ' + SOURCES, x, H - m - 17 * u, { size: 5.4 * u, color: GREY, max: w }); return g.blob();
}
