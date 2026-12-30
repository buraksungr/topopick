// Harita ekranı ve ana akış: alan seç -> eğri oluştur -> indir. Ek araçlar sonuçtan sonra açılır.
import * as maplibregl from '../vendor/maplibre-gl.mjs';
import { mapStyle } from './style-map.js';
import { makeArea, areaAt, readLink, writeLink, loadDEM, contours, autoInterval, INTERVALS, slope, SLOPES, MIN, MAX } from './geo.js';
import { t, num as tr, pct, lang } from './i18n.js';
import { loadOSM } from './osm.js';
import { toast, download } from './app.js';
import { rankPlaces } from './search.js';
import { esriSource } from './esri.js';

const $ = (s, r = document) => r.querySelector(s), panel = $('#panel'), frame = $('#frame'), SIZES = [500, 1000, 2000, 5000];
export const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* özel sekmede kayıt kapalı olabilir */ } };

let map, S = null, choice = 'auto', view = 'setup', base = 'line', job, opacity = .9, visible = true, withOSM = true, slopeOn = false;
let styled, want = null, link = ''; // want: seçili hazır boyut (metre), yoksa null; link: adrese en son yazılan alan
let esri = ''; // Esri uydu: '' denenmedi, 'wait', 'ok', 'fail' (sayfa yenilenene kadar EOxCloudless)
let tool = null; // {close()}: açık ek aracın temizliği

export function open() {
  if (map) { map.resize(); putLink(); return; }
  if (!$('link[data-ml]')) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = new URL('../vendor/maplibre-gl.css', import.meta.url); l.dataset.ml = ''; document.head.prepend(l); }
  const at = load('tp-konum', { center: [29.0567, 41.0853], zoom: 13.2 });
  map = new maplibregl.Map({ container: 'map', style: mapStyle, ...at, minZoom: 3, maxZoom: 19, dragRotate: false, pitchWithRotate: false, touchPitch: false, attributionControl: false, locale: { 'AttributionControl.ToggleAttribution': t('attr'), 'Map.Title': t('map') } });
  styled = new Promise(r => map.once('style.load', r));
  map.touchZoomRotate.disableRotation(); map.keyboard.disableRotation();
  map.addControl(new maplibregl.AttributionControl({ compact: innerWidth < 700 }), 'bottom-right');
  map.on('move', measure); map.on('resize', layout);
  map.on('zoomstart', e => { if (e.originalEvent) want = null; }); // elle yakınlaşınca boyut serbest kalır
  map.on('moveend', () => { save('tp-konum', { center: map.getCenter().toArray(), zoom: map.getZoom() }); if (view !== 'setup') return; const a = frameArea(); if (want && Math.abs(unwanted().size - want) > want * .001) return fit(a, want); putLink(); });
  map.on('error', e => { console.warn(e.error); if (e.sourceId === 'esri') { esri = 'fail'; showSat(); } if (e.sourceId === 'sat' && base === 'sat') toast(t('satfail')); });
  new ResizeObserver(() => { document.documentElement.style.setProperty('--panel-h', panel.offsetHeight + 'px'); layout(); }).observe(panel);
  render('setup');
  addEventListener('hashchange', () => { if (location.hash !== link && readLink(location.hash)) location.reload(); }); // açık sayfaya başka bir alan linki yapıştırıldı
  const go = readLink(location.hash); if (go) { fit(go, go.size); if (go.interval) { choice = go.interval; generate(null, areaAt(go.lat, go.lng, go.size)); } }
  if (new URLSearchParams(location.search).has('test')) window.__tp = { map, get S() { return S; } };
}

// ---- seçim çerçevesi ----
function layout() {
  const mob = innerWidth <= 700, top = mob ? 146 : 104, bottom = mob ? panel.offsetHeight + 40 : 60, W = innerWidth, H = innerHeight;
  const s = Math.max(120, Math.min(H - top - bottom, mob ? W - 48 : W - 2 * 356)), cx = W / 2, cy = top + (H - top - bottom) / 2, at = want && view === 'setup' && frame.style.width && frameArea();
  Object.assign(frame.style, { width: s + 'px', height: s + 'px', left: cx - s / 2 + 'px', top: cy - s / 2 + 'px' }); if (at) fit(at, want); measure();
}
/** Haritayı, verilen merkez ve kenar çerçeveye tam oturacak biçimde yerleştirir */
function fit(c, size, ms = 0) {
  want = size; const a = areaAt(c.lat, c.lng, size), l = parseFloat(frame.style.left), top = parseFloat(frame.style.top), s = parseFloat(frame.style.width), r = $('#map').getBoundingClientRect();
  map.easeTo({ center: [a.lng, a.lat], zoom: Math.log2(s * a.M / 512 / size), offset: [l + s / 2 - r.left - r.width / 2, top + s / 2 - r.top - r.height / 2], duration: calm() ? 0 : ms });
}
/** Alanı adrese yazar; oluşturulmuş haritada eğri aralığı da eklenir */
function putLink() { if (job) return; link = S ? writeLink(S.area, choice) : writeLink(frameArea()); history.replaceState(history.state, '', link); }
const frameArea = () => { const a = unwanted(); return want && !map.isZooming() ? areaAt(a.lat, a.lng, want) : a; };
function unwanted() {
  const l = parseFloat(frame.style.left), t = parseFloat(frame.style.top), s = parseFloat(frame.style.width), r = $('#map').getBoundingClientRect();
  const a = map.unproject([l - r.left, t + s / 2 - r.top]), b = map.unproject([l + s - r.left, t + s / 2 - r.top]); return makeArea(a.lng, b.lng, a.lat);
}
const dist = m => Math.round(m) < 1000 ? tr(Math.round(m)) + ' m' : tr(m / 1000, 2) + ' km';
function measure() {
  if (!map || view !== 'setup' || !frame.style.width) return;
  const s = frameArea().size, bad = s > MAX * 1.001 ? t('big') : s < MIN ? t('small') : ''; const b = panel.querySelector(`[name=boyut][value="${SIZES.includes(want) ? want : 'free'}"]`); if (b) b.checked = true;
  $('#frame-size').textContent = `${dist(s)} × ${dist(s)}`;
  const go = $('#go', panel), n = $('#size-note', panel); if (go && !job) { go.disabled = !!bad; n.textContent = bad; n.hidden = !bad; }
}

// ---- altlık, arama ----
document.querySelectorAll('[data-base]').forEach(b => b.onclick = () => {
  base = b.dataset.base; document.querySelectorAll('[data-base]').forEach(x => x.setAttribute('aria-pressed', x === b));
  showSat(); paint();
});
/** Uydu altlığı: Esri ilk basışta istenir; hata verirse yerini EOxCloudless alır */
async function showSat() {
  await styled; const on = base === 'sat', show = (id, v) => map.getLayer(id) && map.setLayoutProperty(id, 'visibility', v ? 'visible' : 'none');
  if (on && !esri) {
    esri = 'wait';
    try { map.addSource('esri', await esriSource()); map.addLayer({ id: 'esri', type: 'raster', source: 'esri', layout: { visibility: 'none' } }, 'label-road'); esri = 'ok'; } catch (e) { console.warn(e); esri = 'fail'; }
    return showSat();
  }
  show('esri', on && esri === 'ok'); show('sat', on && esri === 'fail');
  if (on) $('.maplibregl-ctrl-attrib.maplibregl-compact')?.classList.add('maplibregl-compact-show'); // telefonda atıf açık başlar
}
const results = $('#results');
$('#search').onsubmit = async e => {
  e.preventDefault(); const q = $('#search input').value.trim(); if (!q) return;
  results.hidden = false; results.innerHTML = `<p>${t('searching')}</p>`;
  try {
    // konum yalnızca eşit sonuçları ayırır (düşük location_bias_scale); lang: Photon'un desteklediği diller
    const c = map.getCenter(), l = ['en', 'de', 'fr'].includes(lang) ? '&lang=' + lang : '', r = await fetch(`https://photon.komoot.io/api/?limit=20&lat=${c.lat.toFixed(1)}&lon=${c.lng.toFixed(1)}&zoom=5&location_bias_scale=0.1${l}&q=${encodeURIComponent(q)}`); if (!r.ok) throw Error(r.status);
    const f = rankPlaces((await r.json()).features).slice(0, 8); results.innerHTML = f.length ? '' : `<p>${t('nores')}</p>`;
    for (const x of f) {
      const p = x.properties, li = document.createElement('li'), b = document.createElement('button'); b.type = 'button';
      const sub = [...new Set([p.district, p.city, p.county, p.state, p.country])].filter(v => v && v !== p.name).join(', ');
      b.innerHTML = `${esc(p.name || [p.street, p.housenumber].filter(Boolean).join(' ') || q)}<small>${esc(sub)}</small>`;
      b.onclick = () => { results.hidden = true; const Z = { city: 12, town: 13, county: 11, province: 9, state: 9, country: 6 }, z = Z[p.osm_value] || Z[p.type] || 13.5; map[calm() ? 'jumpTo' : 'flyTo']({ center: x.geometry.coordinates, zoom: z, speed: 2.4 }); };
      li.append(b); results.append(li);
    }
  } catch { results.innerHTML = `<p>${t('searchfail')}</p>`; }
};
$('#search input').oninput = e => { if (!e.target.value) results.hidden = true; };
addEventListener('pointerdown', e => { if (!e.target.closest('#search')) results.hidden = true; }, true);
$('#search').addEventListener('keydown', e => { if (e.key === 'Escape') results.hidden = true; });

// ---- harita katmanları ----
const EMPTY = { type: 'FeatureCollection', features: [] };
const corners = a => { const h = a.half; return [a.toLL(-h, h), a.toLL(h, h), a.toLL(h, -h), a.toLL(-h, -h)]; };
function drawContours() {
  const f = S.contours.map(c => { const g = c.pts.map(p => S.area.toLL(...p)); if (c.closed) g.push(g[0]); return { type: 'Feature', properties: { z: c.z, i: c.index }, geometry: { type: 'LineString', coordinates: g } }; });
  const c = corners(S.area), box = { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: [...c, c[0]] } };
  if (!map.getSource('egri')) {
    map.addSource('egri', { type: 'geojson', data: EMPTY, attribution: t('elevsrc') + ': <a href="https://registry.opendata.aws/terrain-tiles/">Terrain Tiles</a>, USGS, NOAA' }); map.addSource('alan', { type: 'geojson', data: box });
    map.addLayer({ id: 'alan', type: 'line', source: 'alan', paint: { 'line-color': '#E64A19', 'line-width': 2 } });
    map.addLayer({ id: 'egri', type: 'line', source: 'egri', layout: { 'line-join': 'round' }, paint: { 'line-width': ['case', ['get', 'i'], 1.7, .75] } });
    map.addLayer({ id: 'egri-kot', type: 'symbol', source: 'egri', filter: ['get', 'i'], layout: { 'symbol-placement': 'line', 'symbol-spacing': 110, 'text-padding': 8, 'text-field': ['to-string', ['get', 'z']], 'text-font': ['Noto Sans Regular'], 'text-size': 11 }, paint: { 'text-halo-width': 1.6 } });
  }
  map.getSource('egri').setData({ type: 'FeatureCollection', features: f }); map.getSource('alan').setData(box); paint();
}
function paint() {
  if (!map.getLayer('egri')) return; const sat = base === 'sat', c = sat ? '#F7F5F0' : '#1A1A1A', v = S && visible ? 'visible' : 'none';
  for (const id of ['egri', 'egri-kot']) map.setLayoutProperty(id, 'visibility', v); map.setLayoutProperty('alan', 'visibility', S ? 'visible' : 'none');
  map.setPaintProperty('egri', 'line-color', c); map.setPaintProperty('egri', 'line-opacity', opacity);
  map.setPaintProperty('egri-kot', 'text-color', c); map.setPaintProperty('egri-kot', 'text-halo-color', sat ? '#1A1A1A' : '#F7F5F0'); map.setPaintProperty('egri-kot', 'text-opacity', opacity);
}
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
    const [dem, osm] = await Promise.all([loadDEM(area, job.signal), loadOSM(area, job.signal).catch(e => { if (e.name === 'AbortError') throw e; console.warn(e); return null; })]);
    await styled; // linkten açılışta veri, harita stilinden önce gelebilir
    const interval = choice === 'auto' ? autoInterval(dem.max - dem.min) : +choice;
    S = { area, dem, osm, interval, contours: contours(dem, interval) }; visible = true; clearTimeout(kill); job = null;
    drawContours(); render('result'); putLink();
    if (innerWidth <= 700) { const h = area.half; map.fitBounds([area.toLL(-h, -h), area.toLL(h, h)], { padding: { top: 124, bottom: panel.offsetHeight + 16, left: 16, right: 16 }, duration: calm() ? 0 : 500 }); }
    if (!osm) toast(t('osmfail'));
  } catch (e) { clearTimeout(kill); const user = job?.signal.aborted && job.signal.reason !== 'süre'; job = null; render('setup'); if (!user) { console.error(e); const n = $('#fail', panel); n.hidden = false; } }
}
function setInterval_(v) { choice = v; S.interval = v === 'auto' ? autoInterval(S.dem.max - S.dem.min) : +v; S.contours = contours(S.dem, S.interval); drawContours(); render('result'); putLink(); }

// ---- panel ----
const chips = () => `<fieldset><legend>${t('interval')}</legend><div class="chips">${['auto', ...INTERVALS].map(v => `<label><input type="radio" name="aralik" value="${v}" ${String(choice) === String(v) ? 'checked' : ''}><span>${v === 'auto' ? t('auto') : v}</span></label>`).join('')}</div></fieldset>`;
const sizes = () => `<fieldset><legend>${t('size')}</legend><div class="chips">${[...SIZES, 'free'].map(v => `<label><input type="radio" name="boyut" value="${v}"><span>${v === 'free' ? t('free') : dist(v)}</span></label>`).join('')}</div></fieldset>`;
const title = s => `<div class="p-title"><span>${s}</span><button data-go="result">${t('back')}</button></div>`;
export function render(v) {
  if (tool) { tool.close(); tool = null; }
  view = v; frame.hidden = v !== 'setup'; if (slopeOn && v !== 'egim') showSlope(false);
  if (v === 'setup') {
    panel.innerHTML = `<div class="p-title">${t('create')}</div>${sizes()}${chips()}<p class="note" id="size-note" hidden></p><p class="err" id="fail" hidden>${t('demfail')}</p>${job ? `<div class="spin" role="progressbar" aria-label="${t('loading')}"></div>` : ''}<button class="btn" id="go">${job ? t('stop') : t('create')} <span class="arrow" aria-hidden="true">${job ? '×' : '→'}</span></button>`;
    panel.onchange = e => { if (e.target.name === 'aralik') choice = e.target.value; if (e.target.name === 'boyut') { if (e.target.value === 'free') want = null; else fit(frameArea(), +e.target.value, 500); } }; $('#go').onclick = generate; layout();
  }
  if (v === 'result') {
    const flat = !S.contours.length;
    panel.innerHTML = `<div class="p-title"><span>${t('ready')}</span><button data-go="new">${t('newarea')}</button></div>
      <dl class="facts"><dt>${t('elev')}</dt><dd>${tr(S.dem.min)} – ${tr(S.dem.max)} m</dd><dt>${t('contour')}</dt><dd>${t('nlines', { n: tr(S.contours.length), i: S.interval })}</dd></dl>
      ${flat ? `<p class="err">${t('flat')}</p>` : ''}${chips()}
      <div class="row sl"><label class="chk"><input type="checkbox" id="vis" ${visible ? 'checked' : ''}> ${t('contours')}</label><input type="range" id="op" min="10" max="100" value="${opacity * 100}" aria-label="${t('cvis')}"><output>${pct(opacity * 100)}</output></div>
      <button class="btn" data-go="indir">${t('download')} <span class="arrow" aria-hidden="true">↓</span></button><button class="btn" id="go3d">${t('go3d')} <span class="arrow" aria-hidden="true">→</span></button><button class="plain" id="copy">${t('copy')}</button>
      <p class="note">${t('accuracy')}</p>
      <div class="tools"><button data-go="maket">${t('maket')} <small>${t('maket_s')}</small></button><button data-go="kesit">${t('section')} <small>${t('section_s')}</small></button><button data-go="egim">${t('slope')} <small>${t('slope_s')}</small></button><button data-go="pafta">${t('sheet')} <small>PDF</small></button></div>`;
    panel.onchange = e => { if (e.target.name === 'aralik') setInterval_(e.target.value); if (e.target.id === 'vis') { visible = e.target.checked; paint(); } };
    $('#op').oninput = e => { opacity = e.target.value / 100; e.target.nextElementSibling.textContent = pct(+e.target.value); paint(); };
    $('#go3d').onclick = async e => { const b = e.currentTarget; b.disabled = true; try { await (await import('./view3d.js')).open3D(S); } catch (x) { console.error(x); toast(t('no3d')); } b.disabled = false; };
    $('#copy').onclick = async () => { try { await navigator.clipboard.writeText(location.href); toast(t('copied')); } catch { toast(t('copyfail')); } };
  }
  if (v === 'indir') {
    panel.innerHTML = `${title(t('which'))}<div class="fmt"><button data-f="pdf"><b>PDF</b><span>${t('pdf_s')}</span></button><button data-f="dwg"><b>DWG</b><span>${t('dwg_s')}</span></button><button data-f="jpeg"><b>JPEG</b><span>3780 px</span></button></div>
      <label class="chk"><input type="checkbox" id="osm" ${withOSM && S.osm ? 'checked' : ''} ${S.osm ? '' : 'disabled'}> ${t('addosm')}</label><p class="note">${t('dwgnote', { crs: `WGS84 / UTM ${S.area.zone}${S.area.lat < 0 ? 'S' : 'N'}` })} <button class="linkish" data-f="dxf">${t('dxf')}</button></p>`;
    panel.onchange = e => { withOSM = e.target.checked; };
    panel.querySelectorAll('[data-f]').forEach(b => b.onclick = () => busy(b, () => exportAs(b.dataset.f)));
  }
  if (v === 'pafta') {
    const f = load('tp-pafta', {}); panel.innerHTML = `${title(t('sheet'))}<label><span class="lbl">${t('project')}</span><input type="text" id="proje" maxlength="60" value="${esc(f.p || '')}"></label><label><span class="lbl">${t('student')}</span><input type="text" id="ogr" maxlength="60" autocomplete="name" value="${esc(f.o || '')}"></label>
      <label><span class="lbl">${t('paper')}</span><select id="kagit">${['A4', 'A3', 'A2', 'A1'].map(k => `<option ${k === (f.k || 'A3') ? 'selected' : ''}>${k}</option>`).join('')}</select></label><label class="chk"><input type="checkbox" id="pegim"> ${t('addslope')}</label>
      <button class="btn" id="paf">${t('getsheet')} <span class="arrow" aria-hidden="true">↓</span></button><p class="note">${t('sheetnote')}</p>`;
    panel.onchange = null; $('#paf').onclick = e => busy(e.currentTarget, async () => {
      const o = { project: $('#proje').value.trim(), student: $('#ogr').value.trim(), paper: $('#kagit').value, slope: $('#pegim').checked }; save('tp-pafta', { p: o.project, o: o.student, k: o.paper });
      if (o.slope) S.slope ||= slope(S.dem); const m = await import('./sheet.js'); download(await m.sheetPDF(S, { ...o, locator: await locator() }), fname(t('f_sheet'), 'pdf'));
    });
  }
  if (v === 'egim') {
    S.slope ||= slope(S.dem); showSlope(true);
    panel.innerHTML = `${title(t('slope'))}<ul class="legend">${SLOPES.map((c, i) => `<li><i style="background:${c}"></i>${t('s' + i)}<b>${t('ofarea', { p: pct(S.slope.share[i], 1) })}</b></li>`).join('')}</ul><button class="btn" data-go="pafta">${t('tosheet')} <span class="arrow" aria-hidden="true">→</span></button><p class="note">${t('slopenote')}</p>`; panel.onchange = null;
  }
  if (v === 'kesit') import('./section.js').then(m => { if (view === 'kesit') tool = m.openSection({ S, map, panel, title, download, fname, busy, toast }); });
  if (v === 'maket') import('./maket.js').then(m => { if (view === 'maket') tool = m.openMaket({ S, panel, title, download, fname, busy }); });
  panel.scrollTop = 0;
}
panel.addEventListener('click', e => { const g = e.target.closest('[data-go]')?.dataset.go; if (!g) return; if (g === 'new') { const S0 = S.area; S = null; paint(); render('setup'); if (want) fit(S0, want); putLink(); } else render(g); });

export const fname = (what, ext) => `topopick-${what}-${S.area.lat.toFixed(4)}_${S.area.lng.toFixed(4)}.${ext}`;
export async function busy(b, fn) { if (b.disabled) return; b.disabled = true; try { await new Promise(r => setTimeout(r, 30)); await fn(); } catch (e) { console.error(e); toast(e.message || t('filefail')); } finally { b.disabled = false; } }
async function exportAs(f) {
  const osm = withOSM && !!S.osm;
  if (f === 'dwg' || f === 'dxf') { const c = await import('./cad.js'), e = c.mapEntities(S, osm); if (e.length < 2) throw Error(t('nocont')); if (f === 'dwg') download((await import('./dwg.js')).writeDWG(e), fname(t('f_map'), 'dwg'), 'image/vnd.dwg'); else download(c.writeDXF(e), fname(t('f_map'), 'dxf'), 'image/vnd.dxf'); return; }
  const m = await import('./sheet.js'); download(f === 'pdf' ? await m.simplePDF(S, { osm }) : await m.mapJPEG(S, { osm }), fname(t('f_map'), f === 'pdf' ? 'pdf' : 'jpg'));
}

/** Pafta için küçük konum haritası (çizgili altlık, alan turuncu) */
async function locator() {
  const d = document.createElement('div'); d.style.cssText = 'position:fixed;left:-2000px;top:0;width:420px;height:420px'; document.body.append(d);
  const m = new maplibregl.Map({ container: d, style: { ...mapStyle, layers: mapStyle.layers.filter(l => l.id !== 'sat') }, center: [S.area.lng, S.area.lat], zoom: Math.max(5, Math.log2(420 * S.area.M / 512 / S.area.size) - 3.4), interactive: false, attributionControl: false, pixelRatio: 2, fadeDuration: 0, canvasContextAttributes: { preserveDrawingBuffer: true } });
  try {
    await new Promise(r => { const w = setTimeout(r, 12000); m.once('idle', () => { clearTimeout(w); r(); }); });
    const c = document.createElement('canvas'); c.width = c.height = 840; const g = c.getContext('2d'); g.drawImage(m.getCanvas(), 0, 0, 840, 840);
    const p = corners(S.area).map(q => m.project(q)), s = Math.max(18, (p[1].x - p[0].x) * 2); g.strokeStyle = '#E64A19'; g.lineWidth = 6; g.strokeRect(420 - s / 2, 420 - s / 2, s, s); return c;
  } finally { m.remove(); d.remove(); }
}
