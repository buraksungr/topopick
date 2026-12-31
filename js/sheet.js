// Harita çizimi: aynı çizim kodu hem vektör PDF'e (jsPDF) hem tuvale (önizleme, JPEG, PNG) gider. Birim mm, y aşağı.
import { SLOPES } from './geo.js';
import { FACE, fontURL, useFont, mapTexts, mix, defaults } from './stil.js';
import { t, num, pct, lang, locale } from './i18n.js';
export const INK = '#1A1A1A', ORANGE = '#E64A19', GREY = '#6B6963';
const C = { green: '#EAE7DD', water: '#D9D6CD', road: '#B9B5AB', build: '#8A867D', minor: '#8A867D', major: INK };
/** Kaynakların istediği atıf; yükseklik yedek servisten geldiyse onun adı yazılır */
export const sources = S => t('sources', { e: S.dem.src === 'mapterhorn' ? t('elev2') : t('elev1') });
/** Çizimin altındaki kaynak ve hassasiyet yazısı; yüklenen planda veri kullanıcınındır */
export const credits = S => S.area.local ? t('plancred') : t('precision') + ' ' + sources(S) + (S.plan ? ' ' + t('planadd') : '');
export const PAPERS = { A4: [297, 210], A3: [420, 297], A2: [594, 420], A1: [841, 594] };
const SCALES = [200, 250, 500, 750, 1000, 1250, 2000, 2500, 3000, 4000, 5000, 6000, 7500, 10000, 15000, 20000, 25000, 40000, 50000, 75000, 100000];
export const fitScale = (meters, mm) => SCALES.find(s => meters * 1000 / s <= mm * 1.0005) || Math.ceil(meters * 1000 / mm / 1000) * 1000;

/** Yazıyı max genişliğe göre satırlara böler (PDF ve tuval aynı ölçüyü kullanır) */
const wrap = (s, max, width) => { const L = []; let l = ''; for (const q of s.split(' ')) { if (l && width(l + ' ' + q) > max) { L.push(l); l = q; } else l = l ? l + ' ' + q : q; } return [...L, l]; };
const files = {};
const b64 = async u => { const r = await fetch(u); if (!r.ok) throw Error(t('pdffail')); const b = new Uint8Array(await r.arrayBuffer()); let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(s); };
export async function newPDF(w, h, font = 'instrument') {
  if (!window.jspdf) await new Promise((ok, no) => { const s = document.createElement('script'); s.src = new URL('../vendor/jspdf.umd.min.js', import.meta.url); s.onload = ok; s.onerror = () => no(Error(t('pdffail'))); document.head.append(s); });
  files[font] ||= Promise.all([b64(fontURL(font)), b64(fontURL(font, true))]).catch(e => { delete files[font]; throw e; });
  const [r, b] = await files[font], d = new window.jspdf.jsPDF({ unit: 'mm', format: [w, h], orientation: w > h ? 'l' : 'p', compress: true });
  d.addFileToVFS('r.ttf', r); d.addFont('r.ttf', 'TP', 'normal'); d.addFileToVFS('b.ttf', b); d.addFont('b.ttf', 'TP', 'bold');
  const path = (rs, close) => { for (const pts of rs) { d.moveTo(...pts[0]); for (let i = 1; i < pts.length; i++) d.lineTo(...pts[i]); if (close) d.close(); } };
  return {
    doc: d, blob: () => d.output('blob'), layer() {}, alpha(v) { d.setGState(new d.GState({ opacity: v, 'stroke-opacity': v })); },
    line(pts, { w = .2, color = INK, close, dash } = {}) { d.setLineWidth(w); d.setDrawColor(color); d.setLineJoin('round'); d.setLineCap('round'); d.setLineDashPattern(dash || [], 0); path([pts], close); d.stroke(); },
    clip(x, y, w, h) { d.saveGraphicsState(); d.rect(x, y, w, h, null); d.clip(); d.discardPath(); }, unclip() { d.restoreGraphicsState(); },
    fill(rs, color) { d.setFillColor(color); path(rs, true); d.fillEvenOdd(); },
    text(s, x, y, { size = 8, bold, color = INK, align = 'left', rot = 0, max, fit, halo } = {}) {
      d.setFont('TP', bold ? 'bold' : 'normal'); d.setFontSize(size); if (fit) d.setFontSize(size *= Math.min(1, fit / d.getTextWidth(s))); const L = max ? wrap(s, max, q => d.getTextWidth(q)) : [s];
      if (halo) { d.setDrawColor('#FFFFFF'); d.setLineWidth(halo); d.setLineJoin('round'); d.setLineDashPattern([], 0); d.text(s, x, y, { align, angle: rot, renderingMode: 'stroke' }); }
      d.setTextColor(color); L.forEach((q, i) => d.text(q, x, y + i * size * .46, { align, angle: rot })); return L.length * size * .46;
    },
    image(cv, x, y, w, h) { d.addImage(cv.toDataURL('image/png'), 'PNG', x, y, w, h); }
  };
}
/** k: piksel/mm. Zemin beyaz kâğıt */
export async function newCanvas(w, h, k, font = 'instrument') {
  await useFont(font); const cv = document.createElement('canvas'); cv.width = Math.round(w * k); cv.height = Math.round(h * k);
  const g = cv.getContext('2d'); g.scale(k, k); g.fillStyle = '#FFFFFF'; g.fillRect(0, 0, w, h);
  const path = (rs, close) => { g.beginPath(); for (const p of rs) { p.forEach((q, i) => i ? g.lineTo(...q) : g.moveTo(...q)); if (close) g.closePath(); } };
  return {
    canvas: cv, blob: (type = 'image/jpeg') => new Promise((ok, no) => cv.toBlob(b => b ? ok(b) : no(Error(t('imgfail'))), type, .93)), layer() {}, alpha(v) { g.globalAlpha = v; },
    line(pts, { w = .2, color = INK, close, dash } = {}) { g.lineWidth = w; g.strokeStyle = color; g.lineJoin = g.lineCap = 'round'; g.setLineDash(dash || []); path([pts], close); g.stroke(); },
    clip(x, y, w, h) { g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); }, unclip() { g.restore(); },
    fill(rs, color) { g.fillStyle = color; path(rs, true); g.fill('evenodd'); },
    text(s, x, y, { size = 8, bold, color = INK, align = 'left', rot = 0, max, fit, halo } = {}) {
      const set = () => g.font = `${size * .3528}px ${FACE(font, bold)}, sans-serif`; set(); if (fit) { size *= Math.min(1, fit / g.measureText(s).width); set(); } g.fillStyle = color; g.textAlign = align;
      const L = max ? wrap(s, max, q => g.measureText(q).width) : [s];
      L.forEach((q, i) => { g.save(); g.translate(x, y + i * size * .46); g.rotate(-rot * Math.PI / 180); if (halo) { g.strokeStyle = '#FFFFFF'; g.lineWidth = halo; g.lineJoin = 'round'; g.setLineDash([]); g.strokeText(q, 0, 0); } g.fillText(q, 0, 0); g.restore(); }); return L.length * size * .46;
    },
    image(im, x, y, w, h) { g.drawImage(im, x, y, w, h); }
  };
}

export function slopeCanvas(sl, alpha = 255) {
  const { nx, ny } = sl, cv = document.createElement('canvas'); cv.width = nx; cv.height = ny; const g = cv.getContext('2d'), im = g.createImageData(nx, ny), P = SLOPES.map(s => [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16)));
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const k = ((ny - 1 - j) * nx + i) * 4, c = P[sl.cls[j * nx + i]]; im.data.set([...c, alpha], k); }
  g.putImageData(im, 0, 0); const k = Math.ceil(1600 / Math.max(nx, ny)); if (k < 2) return cv; // hücre kenarları önizlemede ve dosyada aynı keskinlikte dursun
  const big = document.createElement('canvas'); big.width = nx * k; big.height = ny * k; const b = big.getContext('2d'); b.imageSmoothingEnabled = false; b.drawImage(cv, 0, 0, big.width, big.height); return big;
}

const LINES = { major: C.major, minor: C.minor };
/** Eğrinin çıktıdaki rengi ve kalınlığı. Ekrandaki varsayılan opaklık (.9) baskıda tam renktir. */
const lineLook = (st, index, slope) => ({ w: (index ? .34 : .17) * st.lines.w, color: mix(st.lines.color || (index ? LINES.major : slope ? GREY : LINES.minor), Math.min(1, st.lines.op / .9)) });
/** Alanı sol üst köşesi (x,y) olan dikdörtgene çizer; k: mm/metre. Kapalı katman çizilmez. */
export function drawMap(g, S, x, y, k, { st = defaults(), slope = false, names = true, u = S.area.size * k / 250 } = {}) {
  const { area, contours, osm } = S, W = area.w * k, H = area.h * k, q = p => [x + (p[0] + area.hw) * k, y + (area.hh - p[1]) * k], box = [[x, y], [x + W, y], [x + W, y + H], [x, y + H]], { base, lines, labels } = st, over = slope && S.slope, tone = c => over ? c : mix(c, base.op);
  g.fill([box], '#FFFFFF'); g.clip(x, y, W, H);
  if (over) g.image(slopeCanvas(S.slope), x, y, W, H);
  if (base.on && osm) {
    if (over) g.alpha(base.op);
    if (!over) for (const f of osm.green) g.fill(f.rings.map(r => r.map(q)), tone(C.green));
    for (const f of osm.water) g.fill(f.rings.map(r => r.map(q)), tone(C.water));
    for (const f of osm.waterways) g.line(f.pts.map(q), { w: .35 * u, color: tone(C.water) });
    for (const f of osm.roads) g.line(f.pts.map(q), { w: Math.max(.12 * u, f.w * k), color: tone(C.road) });
    for (const f of osm.buildings) g.fill(f.rings.map(r => r.map(q)), tone(C.build));
    if (over) g.alpha(1);
  }
  if (lines.on) for (const c of contours) { const l = lineLook(st, c.index, over); g.line(c.pts.map(q), { w: l.w * u, color: l.color, close: c.closed }); }
  if (names) for (const m of mapTexts(S, st)) {
    if (m.peak) { const [a, b] = q(m.peak), s = .9 * u; g.fill([[[a, b - s], [a + s, b + s * .7], [a - s, b + s * .7]]], labels.color || INK); }
    g.text(m.text, ...q([m.sx, m.sy]), { size: m.pt * u, bold: labels.bold, color: labels.color || INK, rot: m.rot * 180 / Math.PI, halo: .75 * u });
  }
  g.unclip(); g.line(box, { w: .3 * u, close: true });
}

/** İnce kuzey oku; (x,y) ölçek çubuğunun hizasında, s yükseklik (mm) */
export function north(g, x, y, s, halo) { if (halo) for (const l of [[[x, y], [x, y - s]], [[x - s * .16, y - s * .66], [x, y - s], [x + s * .16, y - s * .66]]]) g.line(l, { w: s * .035 + halo, color: '#FFFFFF' }); g.line([[x, y], [x, y - s]], { w: s * .035 }); g.line([[x - s * .16, y - s * .66], [x, y - s], [x + s * .16, y - s * .66]], { w: s * .035 }); g.text(t('N'), x + s * .26, y - s * .02, { size: s * 1.15, halo }); }
/** Ölçek çubuğu ve hemen sağında kuzey oku. s: yazı ölçeği, maxMm: ikisinin toplam yeri */
export function scaleBar(g, x, y, mPerMm, maxMm, s = 1, withNorth = true) {
  const nice = [5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 2500, 5000].filter(v => v * 4 / mPerMm <= maxMm - 16 * s).pop() || 5, w = nice / mPerMm;
  for (let i = 0; i < 4; i++) { const b = [[x + i * w, y], [x + (i + 1) * w, y], [x + (i + 1) * w, y + 1.4 * s], [x + i * w, y + 1.4 * s]]; if (i % 2 === 0) g.fill([b], INK); g.line(b, { w: .12 * s, close: true }); }
  for (const i of [0, 1, 2, 4]) g.text(i === 4 ? num(nice * i) + ' m' : num(nice * i), x + i * w, y + 4.6 * s, { size: 6.5 * s, align: 'center' });
  if (withNorth) north(g, x + 4 * w + 8 * s, y + 1.4 * s, 6.5 * s); return 4 * w;
}
const info = S => S.area.local ? '' : `${num(S.area.lat, 5)}° ${t('N')}  ${num(S.area.lng, 5)}° ${t('E')}`, dims = S => `${num(S.area.w)} × ${num(S.area.h)} m`;
const boxScale = (S, w, h) => Math.max(fitScale(S.area.w, w), fitScale(S.area.h, h));

/** Sade harita: ölçekli çizim, altında ölçek ve bilgi */
function simple(g, S, W, H, { st, slope }) {
  const u = Math.min(W, H) / 210, m = 10, top = 24 * u, foot = 40 * u, sc = boxScale(S, W - 2 * m, H - top - foot), k = 1000 / sc, mw = S.area.w * k, mh = S.area.h * k, x = (W - mw) / 2;
  g.text('TOPOPICK', m, 16 * u, { size: 15 * u, bold: true }); g.text(`1:${num(sc)}`, W - m, 16 * u, { size: 15 * u, bold: true, align: 'right' });
  const y = top + (H - top - foot - mh) / 2; drawMap(g, S, x, y, k, { st, slope }); let b = H - foot + 8 * u;
  scaleBar(g, m + 1, b, sc / 1000, 100 * u, u, !S.area.local); g.text(`${st.lines.on ? t('eq2', { i: num(S.interval, 2), m: num(S.interval * 5, 2) }) + '   ' : ''}`, m, b + 11.5 * u, { size: 8 * u }); g.text(`${info(S)}   ${dims(S)}`.trim(), m, b + 16 * u, { size: 8 * u });
  g.text(credits(S), m, b + 22 * u, { size: 6 * u, color: GREY, max: W - 2 * m });
}
/** Hazır pafta: çerçeve, harita ve sağda künye */
function ready(g, S, W, H, { project, student, locator, slope, st }) {
  const u = H / 297, m = 10 * u, side = 92 * u, sc = boxScale(S, W - 3 * m - side, H - 4 * m), k = 1000 / sc, mw = S.area.w * k, mh = S.area.h * k;
  g.line([[m, m], [W - m, m], [W - m, H - m], [m, H - m]], { w: .35 * u, close: true });
  const colX = W - m - side; g.line([[colX, m], [colX, H - m]], { w: .2 * u });
  drawMap(g, S, m + (colX - m - mw) / 2, (H - mh) / 2, k, { st, slope });
  const x = colX + 6 * u, w = side - 12 * u; let y = m + 12 * u; const rule = () => { g.line([[colX, y], [W - m, y]], { w: .15 * u }); y += 7 * u; }, lab = s => { g.text(s, x, y, { size: 7 * u, color: ORANGE, bold: true }); y += 5 * u; };
  y += g.text((project || t('sheet_t')).toLocaleUpperCase(lang), x, y, { size: 19 * u, bold: true, max: w }) + 1 * u;
  if (student) { g.text(student, x, y, { size: 10 * u, fit: w }); y += 5 * u; } rule();
  if (!S.area.local) { lab(t('location')); const L = w * .72; if (locator) g.image(locator, x, y, L, L); g.line([[x, y], [x + L, y], [x + L, y + L], [x, y + L]], { w: .15 * u, close: true }); y += L + 5 * u; rule(); }
  const items = [], osm = st.base.on && S.osm, tone = c => mix(c, slope ? 1 : st.base.op);
  if (st.lines.on) items.push(['line', lineLook(st, true, slope), t('major', { m: num(S.interval * 5, 2) })], ['line', lineLook(st, false, slope), t('minor', { m: num(S.interval, 2) })]);
  if (osm) items.push(['box', tone(C.build), t('building')], ['box', tone(C.road), t('road')], ['box', tone(C.water), t('water')]); if (osm && !slope) items.push(['box', tone(C.green), t('green')]);
  if (slope && S.slope) SLOPES.forEach((c, i) => items.push(['box', c, t('slopeof', { n: t('s' + i), p: pct(S.slope.share[i], 1) })]));
  if (items.length) {
    lab(t('legend')); const rows = Math.ceil(items.length / 2);
    items.forEach(([kind, c, n], i) => { const X = x + (i >= rows ? w * .5 : 0), Y = y + (i % rows) * 5.6 * u; if (kind === 'line') g.line([[X, Y - 1 * u], [X + 7 * u, Y - 1 * u]], { w: c.w * 1.4 * u, color: c.color }); else { const b = [[X, Y - 2.6 * u], [X + 7 * u, Y - 2.6 * u], [X + 7 * u, Y + .6 * u], [X, Y + .6 * u]]; g.fill([b], c); g.line(b, { w: .1 * u, close: true }); } g.text(n, X + 9 * u, Y, { size: 7 * u, fit: w / 2 - 10 * u }); });
    y += rows * 5.6 * u + 2 * u; rule();
  }
  lab(t('scale')); g.text(`1:${num(sc)}`, x, y + 3 * u, { size: 16 * u, bold: true }); y += 10 * u; scaleBar(g, x + 1, y, sc / 1000, w * .95, u, !S.area.local); y += 9 * u; rule();
  for (const s of [...(S.area.local ? [dims(S)] : [info(S), dims(S), `WGS84 / UTM ${S.area.zone}${S.area.lat < 0 ? 'S' : 'N'}`]), `${t('elev')} ${num(S.dem.min)} – ${num(S.dem.max)} m`, new Date().toLocaleDateString(locale)]) { g.text(s, x, y, { size: 7.5 * u, fit: w }); y += 4.2 * u; }
  g.text(credits(S), x, H - m - 17 * u, { size: 5.4 * u, color: GREY, max: w });
}
/** Kâğıt ölçüsü ve çizim. Önizleme, PDF ve JPEG aynı draw ile çizilir. opt: {layout: 'map'|'pafta', paper, st, slope, project, student, locator} */
export function sheet(S, opt) {
  let [W, H] = PAPERS[opt.paper] || PAPERS.A4; if (opt.layout !== 'pafta' && S.area.h >= S.area.w) [W, H] = [H, W];
  return { W, H, draw: g => (opt.layout === 'pafta' ? ready : simple)(g, S, W, H, opt) };
}
/** Kâğıda göre çözünürlük: 300 dpi, büyük kâğıtta tuval 16 milyon pikseli geçmeyecek kadar (telefon tarayıcılarının sınırı) */
export const paperDpi = (W, H) => Math.min(300, Math.floor(Math.sqrt(16e6 / (W * H)) * 25.4));
/** Görsele gerçek kâğıt ölçüsünü yazar (JPEG: JFIF yoğunluğu, PNG: pHYs); yazdırınca ölçek ve ölçek çubuğu tutar */
export function setDpi(b, dpi) {
  if (b[0] === 0xFF && b[1] === 0xD8) { if (b[2] !== 0xFF || b[3] !== 0xE0) return b; const o = b.slice(); o[13] = 1; o[14] = o[16] = dpi >> 8; o[15] = o[17] = dpi & 255; return o; }
  const c = new Uint8Array(21), v = new DataView(c.buffer), m = Math.round(dpi / .0254); v.setUint32(0, 9); c.set([0x70, 0x48, 0x59, 0x73], 4); v.setUint32(8, m); v.setUint32(12, m); c[16] = 1; let r = -1; for (let i = 4; i < 17; i++) { r ^= c[i]; for (let k = 0; k < 8; k++) r = r & 1 ? 0xEDB88320 ^ (r >>> 1) : r >>> 1; } v.setUint32(17, (r ^ -1) >>> 0);
  const o = new Uint8Array(b.length + 21); o.set(b.subarray(0, 33)); o.set(c, 33); o.set(b.subarray(33), 54); return o; // IHDR 33. baytta biter
}
/** sheet() sonucunu dosyaya çevirir. type: 'pdf' | 'jpeg' | 'png' */
export async function sheetFile(p, type, font) {
  await useFont(font); if (type === 'pdf') { const g = await newPDF(p.W, p.H, font); p.draw(g); return g.blob(); }
  const dpi = paperDpi(p.W, p.H), g = await newCanvas(p.W, p.H, dpi / 25.4, font); p.draw(g); const b = await g.blob('image/' + type); return new Blob([setDpi(new Uint8Array(await b.arrayBuffer()), dpi)], { type: 'image/' + type });
}
