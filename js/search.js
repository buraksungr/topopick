// Arama sonuçlarının sırası: önce ülke, il ve ilçeler, sonra öbür coğrafi yerler (dağ, mahalle, köy), en son sokak ve işletmeler.
const isPlace = ({ osm_key: k, osm_value: v }) => k === 'place' || k === 'boundary' || (k === 'natural' && !['tree', 'tree_row', 'shrub'].includes(v));
const isTown = p => isPlace(p) && (['country', 'state', 'province', 'region', 'county', 'city', 'town', 'municipality'].includes(p.osm_value) || (p.osm_key === 'boundary' && ['state', 'county', 'city'].includes(p.type)));
/** Aynı kümede servisin önem sırası korunur. Aynı yerin ikinci kaydı (örneğin millî parkın sınırı ve alanı) atılır. */
export function rankPlaces(features) {
  const seen = new Set(), where = p => [p.name, p.district, p.city, p.county, p.state, p.country].join('|');
  const once = key => f => { const k = key(f.properties); return !seen.has(k) && !!seen.add(k); };
  const places = features.filter(f => isPlace(f.properties)).filter(once(p => p.osm_key + where(p))); for (const f of places) seen.add(where(f.properties));
  return [...places.filter(f => isTown(f.properties)), ...places.filter(f => !isTown(f.properties)), ...features.filter(f => !isPlace(f.properties)).filter(once(where))];
}
