// Harita ekranı ve ana akış: alan seç -> eğri oluştur -> indir. Ek araçlar sonuçtan sonra açılır.
import * as maplibregl from '../vendor/maplibre-gl.mjs';
import { mapStyle } from './style-map.js';
import { makeArea, loadDEM, contours, autoInterval, INTERVALS, slope, SLOPES } from './geo.js';
import { loadOSM } from './osm.js';
import { toast, download } from './app.js';

const $ = (s, r = document) => r.querySelector(s), panel = $('#panel'), frame = $('#frame'), MIN = 300, MAX = 8000;
export const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const tr = (n, d = 0) => (Math.round(n * 10 ** d) / 10 ** d + 0).toLocaleString('tr-TR', { maximumFractionDigits: d });
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* özel sekmede kayıt kapalı olabilir */ } };

let map, S = null, choice = 'auto', view = 'setup', base = 'line', job, opacity = .9, visible = true, withOSM = true, slopeOn = false;
let tool = null; // {close()}: açık ek aracın temizliği

export function open() {
  if (map) { map.resize(); return; }
  if (!$('link[data-ml]')) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'vendor/maplibre-gl.css'; l.dataset.ml = ''; document.head.prepend(l); }
  const at = load('tp-konum', { center: [29.0567, 41.0853], zoom: 13.2 });
  map = new maplibregl.Map({ container: 'map', style: mapStyle, ...at, minZoom: 3, maxZoom: 17.5, dragRotate: false, pitchWithRotate: false, touchPitch: false, attributionControl: false, locale: { 'AttributionControl.ToggleAttribution': 'Kaynakları göster', 'Map.Title': 'Harita' } });
  map.touchZoomRotate.disableRotation(); map.keyboard.disableRotation();
  map.addControl(new maplibregl.AttributionControl({ compact: innerWidth < 700 }), 'bottom-right');
  map.on('move', measure); map.on('resize', layout);
  map.on('moveend', () => save('tp-konum', { center: map.getCenter().toArray(), zoom: map.getZoom() }));
  map.on('error', e => { console.warn(e.error); if (e.sourceId === 'sat' && base === 'sat') toast('Uydu görüntüsünün bir kısmı yüklenemedi.'); });
  new ResizeObserver(() => { document.documentElement.style.setProperty('--panel-h', panel.offsetHeight + 'px'); layout(); }).observe(panel);
  render('setup');
  if (new URLSearchParams(location.search).has('test')) window.__tp = { map, get S() { return S; } };
}

// ---- seçim çerçevesi ----
function layout() {
  const mob = innerWidth <= 700, top = mob ? 146 : 104, bottom = mob ? panel.offsetHeight + 40 : 60, W = innerWidth, H = innerHeight;
  const s = Math.max(120, Math.min(H - top - bottom, mob ? W - 48 : W - 2 * 356)), cx = W / 2, cy = top + (H - top - bottom) / 2;
  Object.assign(frame.style, { width: s + 'px', height: s + 'px', left: cx - s / 2 + 'px', top: cy - s / 2 + 'px' }); measure();
}
function frameArea() {
  const l = parseFloat(frame.style.left), t = parseFloat(frame.style.top), s = parseFloat(frame.style.width), r = $('#map').getBoundingClientRect();
  const a = map.unproject([l - r.left, t + s / 2 - r.top]), b = map.unproject([l + s - r.left, t + s / 2 - r.top]); return makeArea(a.lng, b.lng, a.lat);
}
const dist = m => m < 1000 ? tr(Math.round(m)) + ' m' : tr(m / 1000, 2) + ' km';
function measure() {
  if (!map || view !== 'setup' || !frame.style.width) return;
  const s = frameArea().size, bad = s > MAX * 1.001 ? 'Alan çok büyük: en fazla 8 km. Yakınlaş.' : s < MIN ? 'Alan çok küçük: en az 300 m. Uzaklaş.' : '';
  $('#frame-size').textContent = `${dist(s)} × ${dist(s)}`;
  const go = $('#go', panel), n = $('#size-note', panel); if (go && !job) { go.disabled = !!bad; n.textContent = bad; n.hidden = !bad; }
}

// ---- altlık, arama ----
document.querySelectorAll('[data-base]').forEach(b => b.onclick = () => {
  base = b.dataset.base; document.querySelectorAll('[data-base]').forEach(x => x.setAttribute('aria-pressed', x === b));
  map.setLayoutProperty('sat', 'visibility', base === 'sat' ? 'visible' : 'none'); paint();
});
const results = $('#results');
$('#search').onsubmit = async e => {
  e.preventDefault(); const q = $('#search input').value.trim(); if (!q) return;
  results.hidden = false; results.innerHTML = '<p>Aranıyor…</p>';
  try {
    const c = map.getCenter(), r = await fetch(`https://photon.komoot.io/api/?limit=6&lat=${c.lat.toFixed(1)}&lon=${c.lng.toFixed(1)}&q=${encodeURIComponent(q)}`); if (!r.ok) throw Error(r.status);
    const f = (await r.json()).features; results.innerHTML = f.length ? '' : '<p>Sonuç yok. İl ya da ilçe adını ekleyip yeniden dene.</p>';
    for (const x of f) {
      const p = x.properties, li = document.createElement('li'), b = document.createElement('button'); b.type = 'button';
      const sub = [...new Set([p.district, p.city, p.county, p.state, p.country])].filter(v => v && v !== p.name).join(', ');
      b.innerHTML = `${esc(p.name || [p.street, p.housenumber].filter(Boolean).join(' ') || q)}<small>${esc(sub)}</small>`;
      b.onclick = () => { results.hidden = true; const z = { city: 12, county: 11, state: 9, country: 6 }[p.type] || 13.5; map[matchMedia('(prefers-reduced-motion: reduce)').matches ? 'jumpTo' : 'flyTo']({ center: x.geometry.coordinates, zoom: z, speed: 2.4 }); };
      li.append(b); results.append(li);
    }
  } catch { results.innerHTML = '<p>Arama servisi yanıt vermedi. Biraz sonra yeniden dene ya da haritayı kaydır.</p>'; }
};
$('#search input').oninput = e => { if (!e.target.value) results.hidden = true; };
$('#map').addEventListener('pointerdown', () => results.hidden = true);
$('#search').addEventListener('keydown', e => { if (e.key === 'Escape') results.hidden = true; });

// ---- harita katmanları ----
const EMPTY = { type: 'FeatureCollection', features: [] };
const corners = a => { const h = a.half; return [a.toLL(-h, h), a.toLL(h, h), a.toLL(h, -h), a.toLL(-h, -h)]; };
function drawContours() {
  const f = S.contours.map(c => { const g = c.pts.map(p => S.area.toLL(...p)); if (c.closed) g.push(g[0]); return { type: 'Feature', properties: { z: c.z, i: c.index }, geometry: { type: 'LineString', coordinates: g } }; });
  const c = corners(S.area), box = { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: [...c, c[0]] } };
  if (!map.getSource('egri')) {
    map.addSource('egri', { type: 'geojson', data: EMPTY, attribution: 'Yükseklik: <a href="https://registry.opendata.aws/terrain-tiles/">Terrain Tiles</a>, USGS, NOAA' }); map.addSource('alan', { type: 'geojson', data: box });
    map.addLayer({ id: 'alan', type: 'line', source: 'alan', paint: { 'line-color': '#E64A19', 'line-width': 2 } });
    map.addLayer({ id: 'egri', type: 'line', source: 'egri', layout: { 'line-join': 'round' }, paint: { 'line-width': ['case', ['get', 'i'], 1.7, .75] } });
    map.addLayer({ id: 'egri-kot', type: 'symbol', source: 'egri', filter: ['get', 'i'], layout: { 'symbol-placement': 'line', 'symbol-spacing': 260, 'text-field': ['to-string', ['get', 'z']], 'text-font': ['Noto Sans Regular'], 'text-size': 11 }, paint: { 'text-halo-width': 1.6 } });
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
async function generate() {
  if (job) { job.abort(); return; }
  const area = frameArea(); job = new AbortController(); const kill = setTimeout(() => job?.abort('süre'), 60000); render('setup');
  try {
    const [dem, osm] = await Promise.all([loadDEM(area, job.signal), loadOSM(area, job.signal).catch(e => { if (e.name === 'AbortError') throw e; console.warn(e); return null; })]);
    const interval = choice === 'auto' ? autoInterval(dem.max - dem.min) : +choice;
    S = { area, dem, osm, interval, contours: contours(dem, interval) }; visible = true; clearTimeout(kill); job = null;
    if (!map.isStyleLoaded()) await new Promise(r => { const t = setTimeout(r, 4000); map.once('idle', () => { clearTimeout(t); r(); }); });
    drawContours(); render('result');
    if (innerWidth <= 700) { const h = area.half; map.fitBounds([area.toLL(-h, -h), area.toLL(h, h)], { padding: { top: 124, bottom: panel.offsetHeight + 16, left: 16, right: 16 }, duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 500 }); }
    if (!osm) toast('Bina ve yol verisi alınamadı. Eğriler hazır; binalar için alanı yeniden oluştur.');
  } catch (e) { clearTimeout(kill); const user = job?.signal.aborted && job.signal.reason !== 'süre'; job = null; render('setup'); if (!user) { console.error(e); const n = $('#fail', panel); n.hidden = false; } }
}
function setInterval_(v) { choice = v; S.interval = v === 'auto' ? autoInterval(S.dem.max - S.dem.min) : +v; S.contours = contours(S.dem, S.interval); drawContours(); render('result'); }

// ---- panel ----
const chips = () => `<fieldset><legend>Eğri aralığı (metre)</legend><div class="chips">${['auto', ...INTERVALS].map(v => `<label><input type="radio" name="aralik" value="${v}" ${String(choice) === String(v) ? 'checked' : ''}><span>${v === 'auto' ? 'Otomatik' : v}</span></label>`).join('')}</div></fieldset>`;
const title = (t, b = 'Geri') => `<div class="p-title"><span>${t}</span><button data-go="result">${b}</button></div>`;
export function render(v) {
  if (tool) { tool.close(); tool = null; }
  view = v; frame.hidden = v !== 'setup'; if (slopeOn && v !== 'egim') showSlope(false);
  if (v === 'setup') {
    panel.innerHTML = `<div class="p-title">Harita oluştur</div>${chips()}<p class="note" id="size-note" hidden></p><p class="err" id="fail" hidden>Yükseklik verisi alınamadı. İnternet bağlantını kontrol edip yeniden dene.</p>${job ? '<div class="spin" role="progressbar" aria-label="Veri yükleniyor"></div>' : ''}<button class="btn" id="go">${job ? 'Durdur' : 'Harita oluştur'} <span class="arrow" aria-hidden="true">${job ? '×' : '→'}</span></button>`;
    panel.onchange = e => { if (e.target.name === 'aralik') choice = e.target.value; }; $('#go').onclick = generate; layout();
  }
  if (v === 'result') {
    const flat = !S.contours.length;
    panel.innerHTML = `<div class="p-title"><span>Haritan hazır</span><button data-go="new">Yeni alan</button></div>
      <dl class="facts"><dt>Kot</dt><dd>${tr(S.dem.min)} – ${tr(S.dem.max)} m</dd><dt>Eğri</dt><dd>${tr(S.contours.length)} çizgi, ${S.interval} m aralık</dd></dl>
      ${flat ? '<p class="err">Alan neredeyse düz, bu aralıkta eğri çıkmadı. Daha küçük aralık ya da daha geniş alan seç.</p>' : ''}${chips()}
      <div class="row sl"><label class="chk"><input type="checkbox" id="vis" ${visible ? 'checked' : ''}> Eğriler</label><input type="range" id="op" min="10" max="100" value="${opacity * 100}" aria-label="Eğri görünürlüğü"><output>%${Math.round(opacity * 100)}</output></div>
      <button class="btn" data-go="indir">İndir <span class="arrow" aria-hidden="true">↓</span></button><button class="btn" id="go3d">3D model ve render <span class="arrow" aria-hidden="true">→</span></button>
      <p class="note">Veri yaklaşık 30 m hassasiyetlidir, resmî ölçüm yerine geçmez.</p>
      <div class="tools"><button data-go="maket">Maket modu <small>lazer kesim</small></button><button data-go="kesit">Kesit <small>iki nokta</small></button><button data-go="egim">Eğim haritası <small>dört sınıf</small></button><button data-go="pafta">Hazır pafta <small>PDF</small></button></div>`;
    panel.onchange = e => { if (e.target.name === 'aralik') setInterval_(e.target.value); if (e.target.id === 'vis') { visible = e.target.checked; paint(); } };
    $('#op').oninput = e => { opacity = e.target.value / 100; e.target.nextElementSibling.textContent = `%${e.target.value}`; paint(); };
    $('#go3d').onclick = async e => { const b = e.currentTarget; b.disabled = true; try { await (await import('./view3d.js')).open3D(S); } catch (x) { console.error(x); toast('3D görünüm açılamadı. Tarayıcında WebGL kapalı olabilir.'); } b.disabled = false; };
  }
  if (v === 'indir') {
    panel.innerHTML = `${title('Hangi format?')}<div class="fmt"><button data-f="pdf"><b>PDF</b><span>A4, ölçekli</span></button><button data-f="dwg"><b>DWG</b><span>AutoCAD 2000 ve üstü</span></button><button data-f="jpeg"><b>JPEG</b><span>3780 px</span></button></div>
      <label class="chk"><input type="checkbox" id="osm" ${withOSM && S.osm ? 'checked' : ''} ${S.osm ? '' : 'disabled'}> Binaları ve yolları ekle</label><p class="note">DWG metre birimli, WGS84 / UTM ${S.area.zone}${S.area.lat < 0 ? 'S' : 'N'} koordinatlıdır. Eğriler, binalar ve yollar ayrı katmandadır. <button class="linkish" data-f="dxf">DXF olarak indir</button></p>`;
    panel.onchange = e => { withOSM = e.target.checked; };
    panel.querySelectorAll('[data-f]').forEach(b => b.onclick = () => busy(b, () => exportAs(b.dataset.f)));
  }
  if (v === 'pafta') {
    const f = load('tp-pafta', {}); panel.innerHTML = `${title('Hazır pafta')}<label><span class="lbl">Proje adı</span><input type="text" id="proje" maxlength="60" value="${esc(f.p || '')}"></label><label><span class="lbl">Öğrenci adı</span><input type="text" id="ogr" maxlength="60" autocomplete="name" value="${esc(f.o || '')}"></label>
      <label><span class="lbl">Kâğıt</span><select id="kagit">${['A4', 'A3', 'A2', 'A1'].map(k => `<option ${k === (f.k || 'A3') ? 'selected' : ''}>${k}</option>`).join('')}</select></label><label class="chk"><input type="checkbox" id="pegim"> Eğim haritasını ekle</label>
      <button class="btn" id="paf">Paftayı indir <span class="arrow" aria-hidden="true">↓</span></button><p class="note">Kuzey oku, ölçek çubuğu, lejant ve konum haritası otomatik yerleşir. Adın yalnızca bu tarayıcıda saklanır.</p>`;
    panel.onchange = null; $('#paf').onclick = e => busy(e.currentTarget, async () => {
      const o = { project: $('#proje').value.trim(), student: $('#ogr').value.trim(), paper: $('#kagit').value, slope: $('#pegim').checked }; save('tp-pafta', { p: o.project, o: o.student, k: o.paper });
      if (o.slope) S.slope ||= slope(S.dem); const m = await import('./sheet.js'); download(await m.sheetPDF(S, { ...o, locator: await locator() }), fname('pafta', 'pdf'));
    });
  }
  if (v === 'egim') {
    S.slope ||= slope(S.dem); showSlope(true);
    panel.innerHTML = `${title('Eğim haritası')}<ul class="legend">${SLOPES.map(([n, c], i) => `<li><i style="background:${c}"></i>${n}<b>alanın %${tr(S.slope.share[i], 1)}</b></li>`).join('')}</ul><button class="btn" data-go="pafta">Paftaya ekle <span class="arrow" aria-hidden="true">→</span></button><p class="note">Eğim 30 m hassasiyetli veriden hesaplanır. Dar şev ve setler görünmez.</p>`; panel.onchange = null;
  }
  if (v === 'kesit') import('./section.js').then(m => { if (view === 'kesit') tool = m.openSection({ S, map, panel, title, download, fname, busy, toast }); });
  if (v === 'maket') import('./maket.js').then(m => { if (view === 'maket') tool = m.openMaket({ S, panel, title, download, fname, busy }); });
  panel.scrollTop = 0;
}
panel.addEventListener('click', e => { const g = e.target.closest('[data-go]')?.dataset.go; if (!g) return; if (g === 'new') { S = null; paint(); render('setup'); } else render(g); });

export const fname = (what, ext) => `topopick-${what}-${S.area.lat.toFixed(4)}_${S.area.lng.toFixed(4)}.${ext}`;
export async function busy(b, fn) { if (b.disabled) return; b.disabled = true; try { await new Promise(r => setTimeout(r, 30)); await fn(); } catch (e) { console.error(e); toast(e.message || 'Dosya hazırlanamadı.'); } finally { b.disabled = false; } }
async function exportAs(f) {
  const osm = withOSM && !!S.osm;
  if (f === 'dwg' || f === 'dxf') { const c = await import('./cad.js'), e = c.mapEntities(S, osm); if (e.length < 2) throw Error('Bu alanda eğri yok, dosya boş olur.'); if (f === 'dwg') download((await import('./dwg.js')).writeDWG(e), fname('harita', 'dwg'), 'image/vnd.dwg'); else download(c.writeDXF(e), fname('harita', 'dxf'), 'image/vnd.dxf'); return; }
  const m = await import('./sheet.js'); download(f === 'pdf' ? await m.simplePDF(S, { osm }) : await m.mapJPEG(S, { osm }), fname('harita', f === 'pdf' ? 'pdf' : 'jpg'));
}

/** Pafta için küçük konum haritası (çizgili altlık, alan turuncu) */
async function locator() {
  const d = document.createElement('div'); d.style.cssText = 'position:fixed;left:-2000px;top:0;width:420px;height:420px'; document.body.append(d);
  const m = new maplibregl.Map({ container: d, style: { ...mapStyle, layers: mapStyle.layers.filter(l => l.id !== 'sat') }, center: [S.area.lng, S.area.lat], zoom: Math.max(5, Math.log2(420 * S.area.M / 512 / S.area.size) - 3.4), interactive: false, attributionControl: false, pixelRatio: 2, fadeDuration: 0, canvasContextAttributes: { preserveDrawingBuffer: true } });
  try {
    await new Promise(r => { const t = setTimeout(r, 12000); m.once('idle', () => { clearTimeout(t); r(); }); });
    const c = document.createElement('canvas'); c.width = c.height = 840; const g = c.getContext('2d'); g.drawImage(m.getCanvas(), 0, 0, 840, 840);
    const p = corners(S.area).map(q => m.project(q)), s = Math.max(18, (p[1].x - p[0].x) * 2); g.strokeStyle = '#E64A19'; g.lineWidth = 6; g.strokeRect(420 - s / 2, 420 - s / 2, s, s); return c;
  } finally { m.remove(); d.remove(); }
}
