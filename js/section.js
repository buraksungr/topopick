// Kesit: haritada iki nokta -> profil, PDF ve DXF
import { writeDXF } from './cad.js';
import { FACE } from './stil.js';
import { t, num as tr, lang } from './i18n.js';
const nice = (r, n) => [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000].find(s => r / s <= n) || 5000;
export function profile(dem, a, b, ex = 1, n = 300) { const L = Math.hypot(b[0] - a[0], b[1] - a[1]), P = []; for (let i = 0; i <= n; i++) { const k = i / n; P.push([L * k, dem.sample(a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k)]); } let min = Infinity, max = -Infinity; for (const p of P) { min = Math.min(min, p[1]); max = Math.max(max, p[1]); } const g = nice(1, Math.min(8 / Math.max(max - min, 4), 60 * ex / L)); // aralık en az L/60: kot yazıları çakışmaz
  return { P, L, min, max, g, lo: Math.floor(min / g) * g - g, hi: Math.ceil(max / g) * g }; }
export function sectionDXF(p, ex) {
  const Y = z => (z - p.lo) * ex, h = Math.max(p.L / 130, 1), e = [{ type: 'pl', layer: 'ARAZI', pts: p.P.map(q => [q[0], Y(q[1])]) }, { type: 'pl', layer: 'SINIR', closed: true, pts: [[0, 0], [p.L, 0], [p.L, Y(p.hi)], [0, Y(p.hi)]] }];
  for (let z = p.lo; z <= p.hi; z += p.g) e.push({ type: 'pl', layer: 'IZGARA', pts: [[0, Y(z)], [p.L, Y(z)]] }, { type: 'text', layer: 'YAZI', x: -h * 6, y: Y(z) - h / 2, h, text: `${z} m` });
  const s = nice(p.L, 10); for (let x = 0; x <= p.L; x += s) e.push({ type: 'pl', layer: 'IZGARA', pts: [[x, 0], [x, Y(p.hi)]] }, { type: 'text', layer: 'YAZI', x, y: -h * 2, h, text: String(x) });
  e.push({ type: 'text', layer: 'YAZI', x: 0, y: Y(p.hi) + h, h: h * 1.4, text: 'A' }, { type: 'text', layer: 'YAZI', x: p.L, y: Y(p.hi) + h, h: h * 1.4, text: 'B' }, { type: 'text', layer: 'YAZI', x: 0, y: -h * 5, h, text: t('secdxf', { x: ex }) }); return writeDXF(e);
}
export function openSection({ S, map, panel, title, download, fname, busy, toast }) {
  let pts = [], ex = 1, P = null; const geo = () => ({ type: 'FeatureCollection', features: [...(pts.length === 2 ? [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: pts.map(p => S.area.toLL(...p)) } }] : []), ...pts.map((p, i) => ({ type: 'Feature', properties: { t: 'AB'[i] }, geometry: { type: 'Point', coordinates: S.area.toLL(...p) } }))] });
  map.addSource('kesit', { type: 'geojson', data: geo() }); map.addLayer({ id: 'kesit', type: 'line', source: 'kesit', filter: ['==', ['geometry-type'], 'LineString'], paint: { 'line-color': '#E64A19', 'line-width': 3 } });
  map.addLayer({ id: 'kesit-n', type: 'circle', source: 'kesit', filter: ['==', ['geometry-type'], 'Point'], paint: { 'circle-color': '#E64A19', 'circle-radius': 11, 'circle-stroke-color': '#F7F5F0', 'circle-stroke-width': 2 } });
  map.addLayer({ id: 'kesit-t', type: 'symbol', source: 'kesit', filter: ['==', ['geometry-type'], 'Point'], layout: { 'text-field': ['get', 't'], 'text-font': [FACE('instrument')], 'text-size': 13, 'text-allow-overlap': true, 'text-ignore-placement': true }, paint: { 'text-color': '#1A1A1A' } });
  const draw = () => {
    map.getSource('kesit').setData(geo()); P = pts.length === 2 ? profile(S.dem, ...pts, ex) : null;
    panel.innerHTML = `${title(t('section'))}` + (!P ? `<p>${pts.length ? t('secB') : t('secA')}</p>` : `<div class="preview">${svg()}</div><dl class="facts"><dt>${t('length')}</dt><dd>${tr(P.L)} m</dd><dt>${t('elev')}</dt><dd>${tr(P.min)} – ${tr(P.max)} m</dd></dl>
      <fieldset><legend>${t('vex')}</legend><div class="chips">${[1, 2, 5].map(v => `<label><input type="radio" name="kex" value="${v}" ${v === ex ? 'checked' : ''}><span>${v}×</span></label>`).join('')}</div></fieldset><div class="two"><button class="plain" id="kpdf">${t('getpdf')}</button><button class="plain" id="kdxf">${t('getdxf')}</button></div><button class="plain" id="kyeni">${t('newsec')}</button>`);
    if (P) { panel.querySelector('#kpdf').onclick = e => busy(e.currentTarget, async () => download(await pdf(), fname(t('f_section'), 'pdf'))); panel.querySelector('#kdxf').onclick = e => busy(e.currentTarget, () => download(sectionDXF(P, ex), fname(t('f_section'), 'dxf'), 'image/vnd.dxf')); panel.querySelector('#kyeni').onclick = () => { pts = []; draw(); }; }
    panel.onchange = e => { if (e.target.name === 'kex') { ex = +e.target.value; draw(); } };
  };
  const svg = () => { const h = Math.max(16, Math.min(90, (P.hi - P.lo) * ex / P.L * 280)), X = x => 4 + x / P.L * 280, Y = z => 6 + h - (z - P.lo) / (P.hi - P.lo) * h; let g = ''; for (let z = P.lo; z <= P.hi; z += P.g) g += `<path stroke="#1A1A1A" stroke-opacity=".15" d="M4 ${Y(z)}H284"/>`; const d = P.P.map(p => `${X(p[0]).toFixed(1)} ${Y(p[1]).toFixed(1)}`).join('L'); return `<svg viewBox="0 0 288 ${h + 10}" role="img" aria-label="${t('profile')}">${g}<path fill="#1A1A1A" fill-opacity=".1" stroke="none" d="M4 ${6 + h}L${d}L284 ${6 + h}Z"/><path stroke="#E64A19" stroke-width="1.8" d="M${d}"/></svg>`; };
  async function pdf() {
    const { newPDF, fitScale, PRECISION, SOURCES } = await import('./sheet.js'), g = await newPDF(420, 297), sc = Math.max(fitScale(P.L, 370), fitScale((P.hi - P.lo) * ex, 190)), k = 1000 / sc, W = P.L * k, H = (P.hi - P.lo) * ex * k, x = (420 - W) / 2 + 4, y = 60 + (190 - H) / 2 + H, X = v => x + v * k, Y = z => y - (z - P.lo) * ex * k, G = '#CFCBC1';
    g.text(t('sec_t').toLocaleUpperCase(lang), 20, 28, { size: 26, bold: true }); g.text(`${t('hor')} 1:${tr(sc)}`, 400, 24, { size: 11, align: 'right' }); g.text(`${t('ver')} 1:${tr(sc / ex)}`, 400, 30, { size: 11, align: 'right' });
    for (let z = P.lo; z <= P.hi; z += P.g) { g.line([[x, Y(z)], [x + W, Y(z)]], { w: .12, color: G }); g.text(`${tr(z)}`, x - 2, Y(z) + 1, { size: 7.5, align: 'right' }); }
    const s = nice(P.L, 10); for (let v = 0; v <= P.L; v += s) { g.line([[X(v), y], [X(v), Y(P.hi)]], { w: .12, color: G }); g.text(tr(v), X(v), y + 5, { size: 7.5, align: 'center' }); }
    const T = P.P.map(p => [X(p[0]), Y(p[1])]); g.fill([[[x, y], ...T, [x + W, y]]], '#EAE7DD'); g.line(T, { w: .6 }); g.line([[x, y], [x + W, y]], { w: .3 }); g.text('A', x, Y(P.hi) - 4, { size: 14, bold: true, color: '#E64A19' }); g.text('B', x + W, Y(P.hi) - 4, { size: 14, bold: true, color: '#E64A19', align: 'right' });
    const ll = pts.map(p => { const q = S.area.toLL(...p); return `${q[1].toFixed(5)}, ${q[0].toFixed(5)}`; }); g.text(`${t('length')} ${tr(P.L)} m    ${t('elev')} ${tr(P.min)} – ${tr(P.max)} m    A ${ll[0]}    B ${ll[1]}`, 20, 273, { size: 9 }); g.text(PRECISION + ' ' + SOURCES, 20, 281, { size: 6.5, color: '#6B6963', max: 380 }); return g.blob();
  }
  const click = e => { if (pts.length === 2) return; const p = S.area.fromMerc(e.lngLat.lng / 360 + .5, .5 - Math.asinh(Math.tan(e.lngLat.lat * Math.PI / 180)) / (2 * Math.PI)), { hw, hh } = S.area; if (Math.abs(p[0]) > hw || Math.abs(p[1]) > hh) return toast(t('secout')); if (pts[0] && Math.hypot(p[0] - pts[0][0], p[1] - pts[0][1]) < S.area.size / 100) return toast(t('secnear')); pts.push(p); draw(); };
  map.on('click', click); map.getCanvas().style.cursor = 'crosshair'; draw();
  return { close() { map.off('click', click); map.getCanvas().style.cursor = ''; for (const l of ['kesit-t', 'kesit-n', 'kesit']) map.removeLayer(l); map.removeSource('kesit'); } };
}
