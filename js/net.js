// Dış servis istekleri ve cihaz yeterliliği: hiçbir servis beklerken siteyi dondurmasın.
const nap = ms => new Promise(r => setTimeout(r, ms));
/** Süre sınırlı istek; bağlantı ya da sunucu hatasında bir kez daha dener, süresi dolan isteği yinelemez. Boş yanıt (204, 404) null döner.
 * Kota ve yetki hatasında (4xx) yeniden denemez, yedeğe hemen geçilebilsin. */
export async function get(url, { signal, ms = 10000, tries = 2 } = {}) {
  for (let i = 1; ; i++) {
    if (signal?.aborted) throw new DOMException('durduruldu', 'AbortError');
    const c = new AbortController(), stop = () => c.abort(), late = setTimeout(stop, ms); signal?.addEventListener('abort', stop);
    try {
      const r = await fetch(url, { signal: c.signal }); if (r.status === 204 || r.status === 404) return null;
      if (!r.ok) throw Object.assign(Error(`${new URL(url).host}: ${r.status}`), { status: r.status }); return await r.arrayBuffer();
    } catch (e) {
      if (signal?.aborted) throw new DOMException('durduruldu', 'AbortError'); if (e.name === 'AbortError') throw Error(`${new URL(url).host}: yanıt yok`); if (i >= tries || e.status < 500) throw e;
    } finally { clearTimeout(late); signal?.removeEventListener('abort', stop); }
    await nap(400);
  }
}
export const json = async (url, o) => { const b = await get(url, o); if (!b) throw Error(`${new URL(url).host}: boş yanıt`); return JSON.parse(new TextDecoder().decode(b)); };
/** Kaynakları sırayla dener; çalışan kaynak oturum boyunca ilk sırada kalır */
export function firstOf(list) { let at = 0; return async (fn, signal) => { let err; for (let i = 0; i < list.length; i++) { const k = (at + i) % list.length; try { const r = await fn(list[k]); at = k; return r; } catch (e) { if (signal?.aborted) throw e; console.warn(e); err ||= e; } } throw err; }; }

/** Ekran kartının adı; WebGL 2 yoksa null */
export function gpu() { try { const g = document.createElement('canvas').getContext('webgl2'); if (!g) return null; const d = g.getExtension('WEBGL_debug_renderer_info'), n = d && g.getParameter(d.UNMASKED_RENDERER_WEBGL); g.getExtension('WEBGL_lose_context')?.loseContext(); return String(n || 'WebGL'); } catch { return null; } }
export const slowGPU = n => /swiftshader|llvmpipe|softpipe|basic render|software/i.test(n);
/** Belleği sınırlı cihazda bir görselin en çok piksel sayısı (4K); üstü telefonda sekmeyi kapatır */
export const maxPixels = () => matchMedia('(pointer:coarse)').matches || (navigator.deviceMemory || 8) <= 4 ? 3840 * 2160 : Infinity;
export const capSize = (w, h, max) => { const k = Math.min(1, Math.sqrt(max / (w * h))); return k === 1 ? [w, h] : [w, h].map(v => Math.floor(v * k / 2) * 2); };
