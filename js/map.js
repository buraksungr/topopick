// Harita ekranı ve ana akış: alan seç -> eğri oluştur -> indir. Ek araçlar sonuçtan sonra açılır.
import * as maplibregl from '../vendor/maplibre-gl.mjs';
import { mapStyle } from './style-map.js';
import { makeArea, areaAt, readLink, writeLink, loadDEM, contours, autoInterval, INTERVALS, slope, SLOPES, MIN, MAX, SIDE } from './geo.js';
import { t, num as tr, pct, lang } from './i18n.js';
import { loadOSM } from './osm.js';
import { toast, download } from './app.js';
import { findPlaces, placeText, placeZoom } from './search.js';
import { baseLayer } from './altlik.js';
import { gpu } from './net.js';
import { style, styleControls, FACE } from './stil.js';

const $ = (s, r = document) => r.querySelector(s), panel = $('#panel'), frame = $('#frame'), SIZES = [500, 1000, 2000, 5000], RATIOS = { '1:1': 1, '4:3': 4 / 3, '16:9': 16 / 9, A: Math.SQRT2 }; // A: A kâğıdı (A4, A3… hepsi aynı oranda)
export const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* özel sekmede kayıt kapalı olabilir */ } };

let map, S = null, choice = 'auto', view = 'setup', base = 'line', job, slopeOn = false;
let ground, styled, want = null, asp = 1, ratio = '1:1', link = ''; // want: {w,h} sabit alan ölçüsü (metre), yoksa null; asp: çerçevenin en/boy oranı, ratio: seçili hazır oran; link: adrese en son yazılan alan
let tool = null; // {close()}: açık ek aracın temizliği

export function open() {
  if (map) { map.resize(); putLink(); return; }
  if (!gpu()) { frame.hidden = true; panel.innerHTML = `<div class="p-title">${t('create')}</div><p class="err">${t('nogl')}</p><button class="btn" id="again">${t('retry')} <span class="arrow" aria-hidden="true">↻</span></button>`; $('#again').onclick = () => location.reload(); return; }
  if (!$('link[data-ml]')) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = new URL('../vendor/maplibre-gl.css', import.meta.url); l.dataset.ml = ''; document.head.prepend(l); }
  const at = load('tp-konum', { center: [29.0567, 41.0853], zoom: 13.2 });
  map = new maplibregl.Map({ container: 'map', style: mapStyle, ...at, minZoom: 3, maxZoom: 19, dragRotate: false, pitchWithRotate: false, touchPitch: false, attributionControl: false, locale: { 'AttributionControl.ToggleAttribution': t('attr'), 'Map.Title': t('map') } });
  ground = baseLayer(map); styled = ground.ready; styled.then(paint);
  map.touchZoomRotate.disableRotation(); map.keyboard.disableRotation();
  map.addControl(new maplibregl.AttributionControl({ compact: innerWidth < 700 }), 'bottom-right');
  map.on('move', measure); map.on('resize', layout);
  map.on('zoomstart', e => { if (e.originalEvent) want = null; }); // elle yakınlaşınca boyut serbest kalır
  map.on('moveend', () => { save('tp-konum', { center: map.getCenter().toArray(), zoom: map.getZoom() }); if (view !== 'setup') return; const a = frameArea(); if (want && Math.abs(unwanted().w - want.w) > want.w * .001) return fit(a, want); putLink(); });
  new ResizeObserver(() => { document.documentElement.style.setProperty('--panel-h', panel.offsetHeight + 'px'); layout(); }).observe(panel);
  render('setup');
  addEventListener('hashchange', () => { if (location.hash !== link && readLink(location.hash)) location.reload(); }); // açık sayfaya başka bir alan linki yapıştırıldı
  const go = readLink(location.hash); if (go) { asp = go.w / go.h; ratio = nameOf(asp); layout(); fit(go, go); if (go.interval) { choice = go.interval; generate(null, areaAt(go.lat, go.lng, go.w, go.h)); } }
  if (new URLSearchParams(location.search).has('test')) window.__tp = { map, get S() { return S; } };
}

// ---- seçim çerçevesi ----
function layout() {
  const mob = innerWidth <= 700, top = mob ? 146 : 104, bottom = mob ? panel.offsetHeight + 40 : 60, W = innerWidth, H = innerHeight;
  const bw = Math.max(120, mob ? W - 48 : W - 2 * 356), bh = Math.max(120, H - top - bottom), w = Math.min(bw, bh * asp), h = w / asp, cx = W / 2, cy = top + (H - top - bottom) / 2, at = want && view === 'setup' && frame.style.width && frameArea();
  Object.assign(frame.style, { width: w + 'px', height: h + 'px', left: cx - w / 2 + 'px', top: cy - h / 2 + 'px' }); if (at) fit(at, want); measure();
}
const nameOf = a => Object.keys(RATIOS).find(k => [RATIOS[k], 1 / RATIOS[k]].some(v => Math.abs(a / v - 1) < .004)) || null;
/** Haritayı, verilen merkez ve ölçü ({w,h} metre) çerçeveye tam oturacak biçimde yerleştirir */
function fit(c, { w, h }, ms = 0) {
  want = { w, h }; const a = areaAt(c.lat, c.lng, w, h), { l, top, s, v } = box(), r = $('#map').getBoundingClientRect();
  map.easeTo({ center: [a.lng, a.lat], zoom: Math.log2(s * a.M / 512 / w), offset: [l + s / 2 - r.left - r.width / 2, top + v / 2 - r.top - r.height / 2], duration: calm() ? 0 : ms });
}
/** Alanı adrese yazar; oluşturulmuş haritada eğri aralığı da eklenir */
function putLink() { if (job) return; link = S ? writeLink(S.area, S.plan ? 'auto' : choice) : writeLink(frameArea()); history.replaceState(history.state, '', link); }
const frameArea = () => { const a = unwanted(); return want && !map.isZooming() ? areaAt(a.lat, a.lng, want.w, want.h) : a; };
const box = () => { const [l, top, s, v] = ['left', 'top', 'width', 'height'].map(k => parseFloat(frame.style[k])); return { l, top, s, v }; };
/** Çerçevenin ekrandaki yerinin haritadaki karşılığı */
function unwanted() { const { l, top, s, v } = box(), r = $('#map').getBoundingClientRect(), y = top + v / 2 - r.top, a = map.unproject([l - r.left, y]), b = map.unproject([l + s - r.left, y]); return makeArea(a.lng, b.lng, a.lat, s / v); }
/** Oranı değiştirir; merkez ve uzun kenar korunur */
function setRatio(v, name = nameOf(v)) { const a = frameArea(), L = a.size; asp = Math.max(1 / 6, Math.min(6, v)); ratio = name; want = null; layout(); fit(a, asp >= 1 ? { w: L, h: L / asp } : { w: L * asp, h: L }); putLink(); }
// Köşe ve kenar tutamaçları: karşı kenar yerinde kalır, bırakınca alan ortalanır
frame.querySelectorAll('[data-h]').forEach(g => {
  let from; g.onpointerdown = e => { if (!e.isPrimary || job) return; e.preventDefault(); from = { x: e.clientX, y: e.clientY, ...box() }; want = null; map.stop(); g.setPointerCapture(e.pointerId); };
  g.onpointermove = e => {
    if (!from) return; const d = g.dataset.h, X = Math.max(4, Math.min(innerWidth - 4, e.clientX)) - from.x, Y = Math.max(4, Math.min(innerHeight - 4, e.clientY)) - from.y, q = 44; let { l, top, s, v } = from;
    if (d.includes('e')) s = Math.max(q, s + X); if (d.includes('w')) { const n = Math.max(q, s - X); l += s - n; s = n; } if (d.includes('s')) v = Math.max(q, v + Y); if (d.includes('n')) { const n = Math.max(q, v - Y); top += v - n; v = n; }
    if (s / v > 6) { const n = s / 6; if (d.includes('n')) top -= n - v; v = n; } if (v / s > 6) { const n = v / 6; if (d.includes('w')) l -= n - s; s = n; }
    Object.assign(frame.style, { left: l + 'px', top: top + 'px', width: s + 'px', height: v + 'px' }); asp = s / v; ratio = null; measure();
  };
  g.onpointerup = g.onpointercancel = () => { if (!from) return; from = null; const a = unwanted(); layout(); fit(a, a, 300); };
});
const dist = m => Math.round(m) < 1000 ? tr(Math.round(m)) + ' m' : tr(m / 1000, 2) + ' km';
function measure() {
  if (!map || view !== 'setup' || !frame.style.width) return;
  const { w, h, size: s } = frameArea(), bad = s > MAX * 1.001 ? t('big') : s < MIN * .999 || Math.min(w, h) < SIDE * .999 ? t('small') : ''; const L = want && SIZES.find(v => Math.abs(v - s) < .5), b = panel.querySelector(`[name=boyut][value="${L || 'free'}"]`); if (b) b.checked = true;
  panel.querySelectorAll('[name=oran]').forEach(i => i.checked = i.value === ratio); const yon = $('#yon', panel); if (yon) { yon.hidden = ratio !== 'A'; yon.querySelector(`[value=${asp < 1 ? 'dikey' : 'yatay'}]`).checked = true; } $('#frame-size').textContent = `${dist(w)} × ${dist(h)}`; for (const [id, v] of [['en', w], ['boy', h]]) { const i = $('#' + id, panel); if (i && i !== document.activeElement) i.value = Math.round(v); }
  const go = $('#go', panel), n = $('#size-note', panel); if (go && !job) { go.disabled = !!bad; n.textContent = bad; n.hidden = !bad; }
}

// ---- altlık, arama ----
document.querySelectorAll('[data-base]').forEach(b => b.onclick = () => {
  base = b.dataset.base; document.querySelectorAll('[data-base]').forEach(x => x.setAttribute('aria-pressed', x === b));
  ground?.show(base === 'sat'); paint();
});
const results = $('#results');
$('#search').onsubmit = async e => {
  e.preventDefault(); if (!map) return; const q = $('#search input').value.trim(); if (!q) return;
  results.hidden = false; results.innerHTML = `<p>${t('searching')}</p>`;
  try {
    const f = await findPlaces(q, map.getCenter(), lang); results.innerHTML = f.length ? '' : `<p>${t('nores')}</p>`;
    for (const x of f) {
      const { name, sub } = placeText(x, q), li = document.createElement('li'), b = document.createElement('button'); b.type = 'button';
      b.innerHTML = `${esc(name)}<small>${esc(sub)}</small>`;
      b.onclick = () => { results.hidden = true; map[calm() ? 'jumpTo' : 'flyTo']({ center: x.geometry.coordinates, zoom: placeZoom(x), speed: 2.4 }); };
      li.append(b); results.append(li);
    }
  } catch (e) { console.warn(e); results.innerHTML = `<p>${t('searchfail')}</p><button type="button"><b>${t('retry')}</b></button>`; results.lastChild.onclick = () => $('#search').requestSubmit(); }
};
$('#search input').oninput = e => { if (!e.target.value) results.hidden = true; };
addEventListener('pointerdown', e => { if (!e.target.closest('#search')) results.hidden = true; }, true);
$('#search').addEventListener('keydown', e => { if (e.key === 'Escape') results.hidden = true; });

// ---- harita katmanları ----
const ELEV = { '': t('elevsrc') + ': <a href="https://registry.opendata.aws/terrain-tiles/">Terrain Tiles</a>, USGS, NOAA', mapterhorn: t('elevsrc') + ': <a href="https://mapterhorn.com/attribution">© Mapterhorn</a>' };
const EMPTY = { type: 'FeatureCollection', features: [] };
const corners = a => { const { hw, hh } = a; return [a.toLL(-hw, hh), a.toLL(hw, hh), a.toLL(hw, -hh), a.toLL(-hw, -hh)]; };
function drawContours() {
  const f = S.contours.map(c => { const g = c.pts.map(p => S.area.toLL(...p)); if (c.closed) g.push(g[0]); return { type: 'Feature', properties: { z: c.z, i: c.index }, geometry: { type: 'LineString', coordinates: g } }; });
  const c = corners(S.area), box = { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: [...c, c[0]] } };
  if (!map.getSource('egri')) {
    map.addSource('egri', { type: 'geojson', data: EMPTY, attribution: ELEV[''] }); map.addSource('alan', { type: 'geojson', data: box });
    map.addLayer({ id: 'alan', type: 'line', source: 'alan', paint: { 'line-color': '#E64A19', 'line-width': 2 } });
    map.addLayer({ id: 'egri', type: 'line', source: 'egri', layout: { 'line-join': 'round' }, paint: {} });
    map.addLayer({ id: 'egri-kot', type: 'symbol', source: 'egri', filter: ['get', 'i'], layout: { 'symbol-placement': 'line', 'symbol-spacing': 110, 'text-padding': 8, 'text-field': ['to-string', ['get', 'z']], 'text-font': [FACE('instrument')], 'text-size': 11 }, paint: { 'text-halo-width': 1.6 } });
  }
  map.getSource('egri').attribution = S.area.local || S.dem.src == null ? ELEV[''] : ELEV[S.dem.src]; map.getSource('egri').setData({ type: 'FeatureCollection', features: f }); map.getSource('alan').setData(box); drawPlan(); paint();
}
/** Yüklenen planın binaları, yolları ve yeşil alanları; kaldırılan mevcut binalar altlıkta da gizlenir */
function drawPlan() {
  const p = S?.planObj, R = r => { const g = r.map(q => S.area.toLL(...q)); return [...g, g[0]]; }, F = (k, type, coordinates) => ({ type: 'Feature', properties: { k }, geometry: { type, coordinates } });
  if (map.getLayer('line-build')) map.setFilter('line-build', p?.clear ? ['>', ['distance', { type: 'Polygon', coordinates: [R(p.clear)] }], 0] : null); if (!p && !map.getSource('planobj')) return;
  if (!map.getSource('planobj')) { map.addSource('planobj', { type: 'geojson', data: EMPTY }); const k = v => ['==', ['get', 'k'], v]; map.addLayer({ id: 'plan-green', type: 'fill', source: 'planobj', filter: k('g'), paint: { 'fill-color': '#C9D0BB', 'fill-opacity': .8 } }, 'alan'); map.addLayer({ id: 'plan-road', type: 'line', source: 'planobj', filter: k('r'), layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': '#7D786E', 'line-width': 3 } }, 'alan'); map.addLayer({ id: 'plan-build', type: 'fill', source: 'planobj', filter: k('b'), paint: { 'fill-color': '#8A867D', 'fill-outline-color': '#1A1A1A' } }, 'alan'); }
  map.getSource('planobj').setData(p ? { type: 'FeatureCollection', features: [...p.green.map(g => F('g', 'Polygon', g.rings.map(R))), ...p.roads.map(r => F('r', 'LineString', r.pts.map(q => S.area.toLL(...q)))), ...p.buildings.map(b => F('b', 'Polygon', b.rings.map(R)))] } : EMPTY);
}
const LABELS = ['label-road', 'label-peak', 'label-place'], autoColor = () => base === 'sat' ? '#F7F5F0' : '#1A1A1A';
const dark = h => [1, 3, 5].reduce((a, i, k) => a + parseInt(h.slice(i, i + 2), 16) * [.299, .587, .114][k], 0) < 140;
/** Seçilen görünümü haritaya uygular (stil.js) */
function paint() {
  if (!map?.getLayer('perde')) return; const { base: b, lines, labels } = style, face = [FACE(labels.font, labels.bold)], vis = (id, v) => map.setLayoutProperty(id, 'visibility', v ? 'visible' : 'none');
  map.setPaintProperty('perde', 'background-opacity', b.on ? 1 - b.op : 1);
  for (const id of LABELS) { const own = labels.color, base0 = id === 'label-road' ? '#55524B' : '#1A1A1A'; vis(id, labels.on); map.setLayoutProperty(id, 'text-font', face); map.setPaintProperty(id, 'text-color', own || base0); map.setPaintProperty(id, 'text-halo-color', dark(own || base0) ? '#F7F5F0' : '#1A1A1A'); }
  if (!map.getLayer('egri')) return; const c = labels.color || autoColor();
  vis('egri', S && lines.on); vis('egri-kot', S && lines.on && labels.on); vis('alan', S);
  map.setPaintProperty('egri', 'line-color', lines.color || autoColor()); map.setPaintProperty('egri', 'line-opacity', lines.op); map.setPaintProperty('egri', 'line-width', ['case', ['get', 'i'], 1.7 * lines.w, .75 * lines.w]);
  map.setLayoutProperty('egri-kot', 'text-font', face); map.setPaintProperty('egri-kot', 'text-color', c); map.setPaintProperty('egri-kot', 'text-halo-color', dark(c) ? '#F7F5F0' : '#1A1A1A');
}
addEventListener('tp-stil', paint);
async function showSlope(on) {
  slopeOn = on; if (map.getLayer('egim')) { map.removeLayer('egim'); map.removeSource('egim'); } if (!on) return;
  S.slope ||= slope(S.dem); const { slopeCanvas } = await import('./sheet.js');
  map.addSource('egim', { type: 'image', url: slopeCanvas(S.slope).toDataURL(), coordinates: corners(S.area) });
  map.addLayer({ id: 'egim', type: 'raster', source: 'egim', paint: { 'raster-opacity': .78, 'raster-resampling': 'linear', 'raster-fade-duration': 0 } }, 'alan');
}

// ---- oluşturma ----
async function generate(_, area = frameArea()) {
  if (job) { job.abort(); return; }
  job = new AbortController(); const kill = setTimeout(() => job?.abort('süre'), 60000); render('setup');
  try {
    // bina ve yol verisi eğrileri bekletmez ya da düşürmez: gelmezse harita onsuz açılır
    const more = loadOSM(area, job.signal).catch(e => { console.warn(e); return null; }), dem = await loadDEM(area, job.signal), osm = await more; if (job.signal.aborted && job.signal.reason !== 'süre') throw Error('durduruldu');
    await styled; // linkten açılışta veri, harita stilinden önce gelebilir
    const interval = choice === 'auto' ? autoInterval(dem.max - dem.min) : +choice;
    S = { area, dem, osm, interval, contours: contours(dem, interval) }; clearTimeout(kill); job = null;
    drawContours(); render('result'); putLink();
    if (innerWidth <= 700) { map.fitBounds([area.toLL(-area.hw, -area.hh), area.toLL(area.hw, area.hh)], { padding: { top: 124, bottom: panel.offsetHeight + 16, left: 16, right: 16 }, duration: calm() ? 0 : 500 }); }
    if (!osm) askOSM();
  } catch (e) { clearTimeout(kill); const user = job?.signal.aborted && job.signal.reason !== 'süre'; job = null; render('setup'); if (!user) { console.error(e); const n = $('#fail', panel); n.hidden = false; n.querySelector('button').onclick = () => generate(null, area); } }
}
/** Bina ve yol verisi gelmediyse yalnızca onu yeniden ister */
function askOSM(s = S) { toast(t('osmfail'), [t('retry'), async () => { toast(t('loading')); try { s.osm = await loadOSM(s.area); } catch (e) { console.warn(e); if (S === s) askOSM(s); return; } s.model = null; if (S === s) toast(t('osmok')); }]); }
/** Yüklenen planla kurulan sahneyi haritaya alır: indirme, pafta, kesit, eğim ve maket aynı düğmelerle çalışır */
async function openPlan() { (await import('./plan.js')).openPlan({ center: map.getCenter().toArray(), zoom: map.getZoom(), adopt }); }
function adopt(s) { const gap = s.setGap; if (gap) s.setGap = v => { gap(v); if (S !== s) return; choice = String(s.interval); drawContours(); render('result'); }; S = s; choice = String(s.interval); want = null; asp = s.area.w / s.area.h; drawContours(); render('result'); putLink(); map.fitBounds([s.area.toLL(-s.area.hw, -s.area.hh), s.area.toLL(s.area.hw, s.area.hh)], { padding: innerWidth <= 700 ? { top: 124, bottom: panel.offsetHeight + 16, left: 16, right: 16 } : { top: 90, bottom: 60, left: 40, right: 370 }, duration: 0 }); }
function setInterval_(v) { choice = v; S.interval = v === 'auto' ? autoInterval(S.dem.max - S.dem.min) : +v; S.contours = contours(S.dem, S.interval); drawContours(); render('result'); putLink(); }

// ---- panel ----
const chips = () => `<fieldset><legend>${t('interval')}</legend><div class="chips">${['auto', ...INTERVALS].map(v => `<label><input type="radio" name="aralik" value="${v}" ${String(choice) === String(v) ? 'checked' : ''}><span>${v === 'auto' ? t('auto') : v}</span></label>`).join('')}</div></fieldset>`;
const sizes = () => `<fieldset><legend>${t('size')}</legend><div class="chips">${[...SIZES, 'free'].map(v => `<label><input type="radio" name="boyut" value="${v}"><span>${v === 'free' ? t('free') : dist(v)}</span></label>`).join('')}</div></fieldset>
  <fieldset><legend>${t('ratio')}</legend><div class="chips">${Object.keys(RATIOS).map(v => `<label><input type="radio" name="oran" value="${v}"><span>${v === 'A' ? t('apaper') : v}</span></label>`).join('')}</div></fieldset>
  <fieldset id="yon" hidden><legend>${t('orient')}</legend><div class="chips">${['yatay', 'dikey'].map(v => `<label><input type="radio" name="yon" value="${v}"><span>${t(v)}</span></label>`).join('')}</div></fieldset>
  <div class="wh"><label><span class="lbl">${t('width')} (m)</span><input type="number" id="en" min="${SIDE}" max="${MAX}" inputmode="numeric"></label><label><span class="lbl">${t('depth')} (m)</span><input type="number" id="boy" min="${SIDE}" max="${MAX}" inputmode="numeric"></label><button type="button" class="plain" id="cevir">${t('rotate')}</button></div>`;
let laysOpen = false; const lays = () => `<details class="more" id="lays-d" ${laysOpen ? 'open' : ''}><summary>${t('layers')}</summary><div id="lays"></div></details>`;
const bindLays = () => { styleControls($('#lays', panel), () => ({ lines: autoColor(), labels: '#1A1A1A' })); $('#lays-d', panel).ontoggle = e => { laysOpen = e.target.open; }; };
const title = s => `<div class="p-title"><span>${s}</span><button data-go="result">${t('back')}</button></div>`;
export function render(v) {
  if (tool) { tool.close(); tool = null; }
  view = v; frame.hidden = v !== 'setup'; if (slopeOn && v !== 'egim') showSlope(false);
  if (v === 'setup') {
    panel.innerHTML = `<div class="p-title">${t('create')}</div>${sizes()}${chips()}${lays()}<p class="note" id="size-note" hidden></p><p class="err" id="fail" role="alert" hidden>${t('demfail')} <button type="button" class="linkish">${t('retry')}</button></p>${job ? `<div class="spin" role="progressbar" aria-label="${t('loading')}"></div>` : ''}<button class="btn" id="go">${job ? t('stop') : t('create')} <span class="arrow" aria-hidden="true">${job ? '×' : '→'}</span></button>${job ? '' : `<button class="plain" id="planyukle">${t('p_open')} <small>JPG, PNG, PDF, DXF</small></button>`}`;
    panel.onchange = e => { if (e.target.name === 'aralik') choice = e.target.value; if (e.target.name === 'boyut') { const L = +e.target.value; if (!L) want = null; else fit(frameArea(), asp >= 1 ? { w: L, h: L / asp } : { w: L * asp, h: L }, 500); }
      if (e.target.name === 'oran') setRatio(asp < 1 ? 1 / RATIOS[e.target.value] : RATIOS[e.target.value], e.target.value);
      if (e.target.name === 'yon') setRatio(e.target.value === 'dikey' ? 1 / RATIOS.A : RATIOS.A, 'A');
      if (e.target.id === 'en' || e.target.id === 'boy') { const q = id => Math.max(SIDE, Math.min(MAX, Math.round(+$('#' + id).value) || SIDE)), w = q('en'), h = q('boy'), a = frameArea(); asp = Math.max(1 / 6, Math.min(6, w / h)); ratio = nameOf(asp); want = null; layout(); fit(a, e.target.id === 'en' ? { w, h: w / asp } : { w: h * asp, h }); e.target.blur(); measure(); } };
    $('#cevir').onclick = () => setRatio(1 / asp, ratio); bindLays(); $('#go').onclick = generate; $('#planyukle')?.addEventListener('click', e => busy(e.currentTarget, openPlan)); layout();
  }
  if (v === 'result') {
    const flat = !S.contours.length;
    panel.innerHTML = `<div class="p-title"><span>${t('ready')}</span><button data-go="new">${t('newarea')}</button></div>
      <dl class="facts"><dt>${t('elev')}</dt><dd>${tr(S.dem.min)} – ${tr(S.dem.max)} m</dd><dt>${t('contour')}</dt><dd>${t('nlines', { n: tr(S.contours.length), i: tr(S.interval, 2) })}</dd></dl>
      ${flat ? `<p class="err">${t('flat')}</p>` : ''}${chips()}
      ${lays()}
      <button class="btn" id="indir">${t('download')} <span class="arrow" aria-hidden="true">↓</span></button><button class="btn" id="go3d">${t('go3d')} <span class="arrow" aria-hidden="true">→</span></button>${S.plan ? `<button class="plain" id="planyukle">${t('p_edit')}</button><p class="note">${t('p_keep')}</p>` : `<button class="plain" id="copy">${t('copy')}</button>`}
      <p class="note">${t('accuracy')}</p>
      <div class="tools"><button data-go="maket">${t('maket')} <small>${t('maket_s')}</small></button><button data-go="kesit">${t('section')} <small>${t('section_s')}</small></button><button data-go="egim">${t('slope')} <small>${t('slope_s')}</small></button><button id="pafta">${t('sheet')} <small>PDF, JPEG</small></button></div>`;
    panel.onchange = e => { if (e.target.name === 'aralik') setInterval_(e.target.value); }; bindLays(); $('#indir').onclick = e => busy(e.currentTarget, () => openPreview('map')); $('#pafta').onclick = e => busy(e.currentTarget, () => openPreview('pafta'));
    $('#go3d').onclick = e => busy(e.currentTarget, async () => { try { await (await import('./view3d.js')).open3D(S); } catch (x) { console.error(x); toast(t('no3d')); } });
    $('#planyukle')?.addEventListener('click', e => busy(e.currentTarget, openPlan)); if (!S.plan) $('#copy').onclick = async () => { try { await navigator.clipboard.writeText(location.href); toast(t('copied')); } catch { toast(t('copyfail')); } };
  }
  if (v === 'egim') {
    S.slope ||= slope(S.dem); showSlope(true);
    panel.innerHTML = `${title(t('slope'))}<ul class="legend">${SLOPES.map((c, i) => `<li><i style="background:${c}"></i>${t('s' + i)}<b>${t('ofarea', { p: pct(S.slope.share[i], 1) })}</b></li>`).join('')}</ul><button class="btn" id="pafta">${t('tosheet')} <span class="arrow" aria-hidden="true">→</span></button><p class="note">${t('slopenote')}</p>`; panel.onchange = null; $('#pafta').onclick = e => busy(e.currentTarget, () => openPreview('pafta', true));
  }
  if (v === 'kesit') import('./section.js').then(m => { if (view === 'kesit') tool = m.openSection({ S, map, panel, title, download, fname, busy, toast }); });
  if (v === 'maket') import('./maket.js').then(m => { if (view === 'maket') tool = m.openMaket({ S, panel, title, download, fname, busy }); });
  panel.scrollTop = 0;
}
panel.addEventListener('click', e => { const g = e.target.closest('[data-go]')?.dataset.go; if (!g) return; if (g === 'new') { const a = S.area; if (S.plan && !INTERVALS.includes(+choice)) choice = 'auto'; S = null; drawPlan(); paint(); asp = a.w / a.h; render('setup'); fit(a, a); putLink(); } else render(g); });

/** Konumu olmayan plan (S.area.local) dosya adında yüklenen planın adını taşır */
export const fileName = ({ area: a }, what, ext) => `topopick-${what}-${a.local || `${a.lat.toFixed(4)}_${a.lng.toFixed(4)}`}.${ext}`;
export const fname = (what, ext) => fileName(S, what, ext);
export async function busy(b, fn) { if (b.disabled) return; b.disabled = true; b.dataset.busy = ''; try { await new Promise(r => setTimeout(r, 30)); await fn(); } catch (e) { console.error(e); toast(e.message || t('filefail')); } finally { b.disabled = false; delete b.dataset.busy; } }
/** İndirme önizlemesi: sade harita ya da hazır pafta */
async function openPreview(layout, withSlope) {
  const m = await import('./onizleme.js'); m.previewMap(S, { layout, slope: !!withSlope, slopeData: () => S.slope ||= slope(S.dem), locator: () => S.locator ? Promise.resolve(S.locator) : locator().then(c => S.locator = c), fname });
}

/** Pafta için küçük konum haritası (çizgili altlık, alan turuncu) */
async function locator() {
  const d = document.createElement('div'); d.style.cssText = 'position:fixed;left:-2000px;top:0;width:420px;height:420px'; document.body.append(d);
  const m = new maplibregl.Map({ container: d, style: { ...mapStyle, layers: mapStyle.layers.filter(l => l.id !== 'sat') }, center: [S.area.lng, S.area.lat], zoom: Math.max(5, Math.log2(420 * S.area.M / 512 / S.area.size) - 3.4), interactive: false, attributionControl: false, pixelRatio: 2, fadeDuration: 0, canvasContextAttributes: { preserveDrawingBuffer: true } });
  try {
    await new Promise(r => { const w = setTimeout(r, 12000); m.once('idle', () => { clearTimeout(w); r(); }); });
    const c = document.createElement('canvas'), k = Math.max(18, 840 * Math.max(...[1, 2].map(i => Math.hypot(m.project(corners(S.area)[i]).x - m.project(corners(S.area)[i - 1]).x, m.project(corners(S.area)[i]).y - m.project(corners(S.area)[i - 1]).y))) / 420) / S.area.size; c.width = c.height = 840; const g = c.getContext('2d'); g.drawImage(m.getCanvas(), 0, 0, 840, 840);
    const w = S.area.w * k, h = S.area.h * k; g.strokeStyle = '#E64A19'; g.lineWidth = 6; g.strokeRect(420 - w / 2, 420 - h / 2, w, h); return c;
  } finally { m.remove(); d.remove(); }
}
