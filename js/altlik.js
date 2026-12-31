// Haritanın altlığı: çizgili harita, uydu (Esri, olmazsa EOxCloudless) ve yanıt vermeyen servis için uyarı.
import { OSM } from './style-map.js';
import { esriSource } from './esri.js';
import { toast } from './app.js';
import { t } from './i18n.js';
const SLOW = 12000; let esri = ''; // '' denenmedi, 'ok', 'fail' (sayfa yenilenene kadar EOxCloudless); bütün haritalarda ortak

/** {ready, show(uydu mu)} */
export function baseLayer(map) {
  const ready = new Promise(r => map.once('style.load', r)), seen = new Set(), late = {}, vis = (id, v) => map.getLayer(id) && map.setLayoutProperty(id, 'visibility', v ? 'visible' : 'none'); let on = false, told = -1e9, gone = false;
  /** Süresi içinde tek karo gelmezse servis çalışmıyor sayılır. Arka plandaki sekmede harita çizilmez, süre yeniden başlar */
  const watch = (id, fail) => { clearTimeout(late[id]); if (!seen.has(id)) late[id] = setTimeout(() => { if (gone || seen.has(id)) return; document.hidden ? watch(id, fail) : fail(); }, SLOW); };
  const warn = (key, id) => { if (performance.now() - told < 15000) return; told = performance.now(); toast(t(key), [t('retry'), () => { told = -1e9; seen.delete(id); const s = map.getSource(id); s.url ? s.setUrl(s.url) : s.setTiles(s.tiles); watch(id, () => warn(key, id)); }]); };
  const drop = () => { if (esri === 'fail' && !map.getLayer('esri')) return; esri = 'fail'; show(on); }, line = () => warn('basefail', OSM), sat = () => on && warn('satfail', 'sat');
  map.on('data', e => { if (e.tile && e.sourceId) seen.add(e.sourceId); }); map.on('remove', () => { gone = true; Object.values(late).forEach(clearTimeout); });
  map.on('error', e => { console.warn(e.error); if (e.error?.status === 404) return; if (e.sourceId === 'esri') drop(); else if (e.sourceId === 'sat') sat(); else if (e.sourceId === OSM) line(); });
  ready.then(() => watch(OSM, line));
  async function show(v) {
    on = v; await ready; if (gone) return;
    if (v && esri !== 'fail' && !map.getSource('esri')) try { const s = await esriSource(); if (gone) return; if (!map.getSource('esri')) { map.addSource('esri', s); map.addLayer({ id: 'esri', type: 'raster', source: 'esri', layout: { visibility: 'none' } }, 'perde'); } esri = 'ok'; } catch (e) { console.warn(e); esri = 'fail'; }
    if (gone) return; vis('esri', on && esri === 'ok'); vis('sat', on && esri === 'fail'); if (on) esri === 'ok' ? watch('esri', drop) : watch('sat', sat);
    if (on) map.getContainer().querySelector('.maplibregl-ctrl-attrib.maplibregl-compact')?.classList.add('maplibregl-compact-show'); // telefonda atıf açık başlar
  }
  return { ready, show };
}
