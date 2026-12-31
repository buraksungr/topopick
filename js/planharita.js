// Planı gerçek konumuna yerleştirme: yarı saydam plan haritanın üstünde taşınır, döndürülür, ölçeklenir ya da karşılıklı noktalarla çakıştırılır.
import * as maplibregl from '../vendor/maplibre-gl.mjs';
import { mapStyle } from './style-map.js';
import { baseLayer } from './altlik.js';
import { areaAt } from './geo.js';
import { placer } from './plansahne.js';
import { fitPoints } from './planarazi.js';
import { t } from './i18n.js';
const C = 40075016.686;
/** Enlem/boylamı, verilen merkeze göre metreye çevirir (areaAt().toLL'nin tersi) */
export const toXY = ({ lat, lng }, [x, y]) => { const M = v => (1 - Math.log(Math.tan(Math.PI / 4 + v * Math.PI / 360)) / Math.PI) / 2, m = C * Math.cos(lat * Math.PI / 180); return [(x - lng) / 360 * m, (M(lat) - M(y)) * m]; };
/** Plan noktasının enlem/boylamı */
export const planLL = (P, p) => areaAt(P.place.lat, P.place.lng, 1000).toLL(...placer(P).to(p));
/** Nokta çiftlerinden (a: plan, ll: harita) yerleşim -> {place, err} */
export function matchPairs(P, pairs) { const c = P.place, f = fitPoints(pairs.map(p => p.a), pairs.map(p => toXY(c, p.ll))), m = [(P.box[0] + P.box[2]) / 2, (P.box[1] + P.box[3]) / 2], k = Math.cos(f.rot) * f.k, s = Math.sin(f.rot) * f.k, [lng, lat] = areaAt(c.lat, c.lng, 1000).toLL(m[0] * k - m[1] * s + f.x, m[0] * s + m[1] * k + f.y); return { place: { lat, lng, rot: f.rot, mpu: f.k }, err: f.err }; }

export function openPlanMap(el, P, { url, center, zoom, change, match }) {
  if (!document.querySelector('link[data-ml]')) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = new URL('../vendor/maplibre-gl.css', import.meta.url); l.dataset.ml = ''; document.head.prepend(l); }
  el.innerHTML = `<div class="pmap"></div><div class="ph"><button class="cut ph-m" data-ph="m" aria-label="${t('p_move')}" title="${t('p_move')}">✥</button><button class="cut ph-r" data-ph="r" aria-label="${t('p_turn')}" title="${t('p_turn')}">↻</button><button class="cut ph-s" data-ph="s" aria-label="${t('p_size')}" title="${t('p_size')}">⤡</button></div><div class="pp"></div>`;
  const $ = s => el.querySelector(s), map = new maplibregl.Map({ container: $('.pmap'), style: mapStyle, center, zoom, minZoom: 3, maxZoom: 20, dragRotate: false, pitchWithRotate: false, touchPitch: false, attributionControl: false, locale: { 'AttributionControl.ToggleAttribution': t('attr'), 'Map.Title': t('map') } }); map.touchZoomRotate.disableRotation(); map.keyboard.disableRotation(); map.addControl(new maplibregl.AttributionControl({ compact: innerWidth < 700 }), 'bottom-left');
  let op = .6, pairs = [], half = null, on = false; const { ready, show: base } = baseLayer(map);
  const corners = () => { const [a, b, c, d] = P.box; return [[a, d], [c, d], [c, b], [a, b]].map(p => planLL(P, p)); };
  function place() { map.getSource('plan')?.setCoordinates(corners()); put(); }
  function put() { if (!P.place) return; const [a, b, c, d] = P.box, S = { m: [(a + c) / 2, (b + d) / 2], r: [(a + c) / 2, d], s: [c, b] }, r = map.getContainer(); for (const h of el.querySelectorAll('[data-ph]')) { const q = map.project(planLL(P, S[h.dataset.ph])); let { x, y } = q; if (h.dataset.ph === 'r') { const m = map.project(planLL(P, S.m)), L = Math.hypot(x - m.x, y - m.y) || 1; x += (x - m.x) / L * 26; y += (y - m.y) / L * 26; } h.hidden = on || x < 0 || y < 0 || x > r.clientWidth || y > r.clientHeight; h.style.left = x + 'px'; h.style.top = y + 'px'; }
    $('.pp').innerHTML = [...pairs, ...(half ? [half] : [])].map((p, i) => [p.a && ['a', planLL(P, p.a)], p.ll && ['b', p.ll]].filter(Boolean).map(([k, ll]) => { const q = map.project(ll); return `<i class="pp-${k}" style="left:${q.x}px;top:${q.y}px">${i + 1}</i>`; }).join('')).join(''); }
  ready.then(() => { map.setPaintProperty('perde', 'background-opacity', 0); map.addSource('plan', { type: 'image', url, coordinates: corners() }); map.addLayer({ id: 'plan', type: 'raster', source: 'plan', paint: { 'raster-opacity': op, 'raster-fade-duration': 0 } }); put(); }); map.on('move', put);
  // tutamaçlar
  const H = $('.ph'), ll = e => { const r = map.getContainer().getBoundingClientRect(), q = map.unproject([e.clientX - r.left, e.clientY - r.top]); return [q.lng, q.lat]; }; let grab = null;
  H.onpointerdown = e => { const k = e.target.closest('[data-ph]')?.dataset.ph; if (!k) return; e.preventDefault(); e.target.setPointerCapture(e.pointerId); grab = { k, p: { ...P.place }, a: toXY(P.place, ll(e)) }; };
  H.onpointermove = e => { if (!grab) return; const q = toXY(grab.p, ll(e)), { a, p, k } = grab; if (k === 'm') { const [lng, lat] = areaAt(p.lat, p.lng, 1000).toLL(q[0] - a[0], q[1] - a[1]); P.place = { ...p, lng, lat }; } else if (k === 'r') P.place = { ...p, rot: p.rot + Math.atan2(q[1], q[0]) - Math.atan2(a[1], a[0]) }; else P.place = { ...p, mpu: p.mpu * Math.max(.05, Math.hypot(...q) / Math.hypot(...a)) }; place(); change(); }; H.onpointerup = H.onpointercancel = () => grab = null;
  H.onkeydown = e => { const k = e.target.closest('[data-ph]')?.dataset.ph, d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key]; if (!k || !d) return; e.preventDefault(); const s = P.place.mpu * (P.box[2] - P.box[0]) / 200, p = P.place; if (k === 'm') { const [lng, lat] = areaAt(p.lat, p.lng, 1000).toLL(d[0] * s, d[1] * s); P.place = { ...p, lng, lat }; } else if (k === 'r') P.place = { ...p, rot: p.rot - (d[0] || d[1]) * Math.PI / 360 }; else P.place = { ...p, mpu: p.mpu * (1 + (d[0] || d[1]) * .005) }; place(); change(); };
  // karşılıklı noktalar: önce plandaki yer, sonra haritadaki karşılığı. İkinci çiftten sonra plan kendiliğinden oturur
  map.on('click', e => { if (!on) return; const q = [e.lngLat.lng, e.lngLat.lat]; if (!half) half = { a: placer(P).from(toXY(P.place, q)) }; else { pairs.push({ ...half, ll: q }); half = null; if (pairs.length > 1) { const m = matchPairs(P, pairs); if (m.place.mpu > 0 && Number.isFinite(m.place.mpu)) P.place = m.place; api.err = m.err; place(); change(); } if (pairs.length === 3) on = false; } see(); });
  const see = () => { if (map.getLayer('plan')) map.setPaintProperty('plan', 'raster-opacity', on && half ? Math.min(op, .25) : op); map.getCanvas().style.cursor = on ? 'crosshair' : ''; put(); match(); };
  const api = { map, place, base, err: null, set op(v) { op = v; see(); }, get op() { return op; }, get matching() { return on; }, get half() { return !!half; }, get count() { return pairs.length; }, start() { pairs = []; half = null; api.err = null; on = true; see(); }, stop() { on = false; half = null; see(); }, clear() { pairs = []; half = null; on = false; api.err = null; see(); }, show(max = 17) { const c = corners(), x = c.map(p => p[0]), y = c.map(p => p[1]); map.fitBounds([[Math.min(...x), Math.min(...y)], [Math.max(...x), Math.max(...y)]], { padding: 50, maxZoom: max, duration: 0 }); }, close() { map.remove(); el.innerHTML = ''; } }; return api;
}
