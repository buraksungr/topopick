// Arama sonuçlarının sırası: önce ülke, il ve ilçeler, sonra öbür coğrafi yerler (dağ, mahalle, köy), en son sokak ve işletmeler.
const isPlace = ({ osm_key: k, osm_value: v }) => k === 'place' || k === 'boundary' || (k === 'natural' && !['tree', 'tree_row', 'shrub'].includes(v));
const isTown = p => isPlace(p) && (['country', 'state', 'province', 'region', 'county', 'city', 'town', 'municipality'].includes(p.osm_value) || (p.osm_key === 'boundary' && ['state', 'county', 'city'].includes(p.type)));
/** Yer ve adres araması (Photon). Konum yalnızca eşit sonuçları ayırır (düşük location_bias_scale); lang: Photon'un desteklediği diller */
export async function findPlaces(q, c, lang) {
  const l = ['en', 'de', 'fr'].includes(lang) ? '&lang=' + lang : '', r = await fetch(`https://photon.komoot.io/api/?limit=20&lat=${c.lat.toFixed(1)}&lon=${c.lng.toFixed(1)}&zoom=5&location_bias_scale=0.1${l}&q=${encodeURIComponent(q)}`); if (!r.ok) throw Error(r.status);
  return rankPlaces((await r.json()).features).slice(0, 8);
}
/** Sonucun adı ve altındaki açıklama */
export const placeText = ({ properties: p }, q = '') => ({ name: p.name || [p.street, p.housenumber].filter(Boolean).join(' ') || q, sub: [...new Set([p.name && p.street, p.district, p.city, p.county, p.state, p.country])].filter(v => v && v !== p.name).join(', ') });
export const placeZoom = ({ properties: p }) => { const Z = { city: 12, town: 13, county: 11, province: 9, state: 9, country: 6 }; return Z[p.osm_value] || Z[p.type] || 13.5; };
/** Aynı kümede servisin önem sırası korunur. Aynı yerin ikinci kaydı (örneğin millî parkın sınırı ve alanı) atılır. */
export function rankPlaces(features) {
  const seen = new Set(), where = p => [p.name, p.district, p.city, p.county, p.state, p.country].join('|');
  const once = key => f => { const k = key(f.properties); return !seen.has(k) && !!seen.add(k); };
  const places = features.filter(f => isPlace(f.properties)).filter(once(p => p.osm_key + where(p))); for (const f of places) seen.add(where(f.properties));
  return [...places.filter(f => isTown(f.properties)), ...places.filter(f => !isTown(f.properties)), ...features.filter(f => !isPlace(f.properties)).filter(once(where))];
}
