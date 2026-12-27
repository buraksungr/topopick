// Esri World Imagery (ArcGIS Basemap Styles service). Karo başına sayılan model kullanılır: aylık 2.000.000 karo ücretsiz.
// Oturum modeli ayda 1.000 oturumla sınırlıdır; bir ziyaret 2.000 karodan az harcadıkça karo modeli kotayı daha az tüketir.
// Anahtar tarayıcıya gittiği için gizli değildir; yalnızca basemap yetkisi taşımalı ve ArcGIS'te site adresiyle sınırlı olmalıdır.
const KEY = 'AAPTagxgwxSoCxIzdlPgpwmB60Q..U2L9085FBDRldeu_qGoH3ZhO_JMHcFVlvazuA3QpkzfdSTPT5mT3o9_ufRkS3IlklUW07YLkWjU4FczVpZwLwNDnApqfNy_AX9zmI2hEFIe0IRJ6X3Fbs5eUqpt0tlbl8jiDfH9owNTQRxdRSxvOWKN0vbvDqjEtbqv2mvlFOnpRjaYhB1OIsFBZ4B_M1wS4JDyqz1iA7L0mGzR_G9RYHSneb0Fk5przXmfw3Teubqhw93PF6L6vUPj8Ehs.AT1_J94hayQQ';
const STYLE = 'https://basemapstyles-api.arcgis.com/arcgis/rest/services/styles/v2/styles/arcgis/imagery/standard?token=';

/** Uydu kaynağını Esri'den alır. Anahtar geçersizse, kota bittiyse ya da servis yanıt vermezse hata fırlatır. */
export async function esriSource() {
  const r = await fetch(STYLE + KEY, { signal: AbortSignal.timeout(8000) }), s = Object.values((await r.json()).sources ?? {}).find(x => x.type === 'raster');
  if (!r.ok || !s) throw new Error('Esri: ' + r.status);
  return { type: 'raster', tiles: s.tiles, tileSize: s.tileSize, maxzoom: 19, attribution: 'Powered by <a href="https://www.esri.com">Esri</a> | ' + String(s.attribution).replace(/[<>]/g, '') };
}
