// CAD varlıkları ve DXF (R12) çıktısı. DWG aynı varlık listesini kullanır.
import { localToUTM } from './geo.js';
import { cadText } from './dwg.js';

const COLORS = { EGRI_ANA: 7, EGRI_ARA: 8, EGRI_YAZI: 7, BINA: 30, YOL: 9, SU: 5, SINIR: 7, ARAZI: 7, IZGARA: 8, YAZI: 7, KES: 1, HIZA: 5, NUMARA: 3, TABAKA: 8 };

/** Eğriler, binalar, yollar: UTM metre koordinatlı, her tür ayrı katmanda. */
export function mapEntities({ area, dem, contours, osm }, withOSM = true) {
  const U = p => localToUTM(area, p[0], p[1]), out = [], H = area.half;
  out.push({ type: 'pl', layer: 'SINIR', closed: true, pts: [[-H, -H], [H, -H], [H, H], [-H, H]].map(U) });
  const th = area.size / 160;
  for (const c of contours) {
    out.push({ type: 'pl', layer: c.index ? 'EGRI_ANA' : 'EGRI_ARA', pts: c.pts.map(U), z: c.z, closed: c.closed });
    if (c.index && c.pts.length > 24) {
      const m = c.pts.length >> 1, [x, y] = c.pts[m], [a, b] = c.pts[m + 1]; let rot = Math.atan2(b - y, a - x);
      if (rot > Math.PI / 2) rot -= Math.PI; if (rot < -Math.PI / 2) rot += Math.PI;
      const u = U([x, y]); out.push({ type: 'text', layer: 'EGRI_YAZI', x: u[0], y: u[1], z: c.z, h: th, rot, text: String(c.z) });
    }
  }
  if (withOSM && osm) {
    for (const b of osm.buildings) { const z = +dem.sample(...b.rings[0][0]).toFixed(2); for (const r of b.rings) out.push({ type: 'pl', layer: 'BINA', closed: true, z, pts: r.map(U) }); }
    for (const r of osm.roads) out.push({ type: 'pl', layer: 'YOL', pts: r.pts.map(U) });
    for (const w of osm.waterways) out.push({ type: 'pl', layer: 'SU', pts: w.pts.map(U) });
  }
  return out;
}

export function writeDXF(entities) {
  const o = [], p = (...a) => { for (let i = 0; i < a.length; i += 2) o.push(a[i], a[i + 1]); }, f = v => (+v.toFixed(4)).toString();
  const layers = [...new Set(entities.map(e => e.layer))];
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const e of entities) for (const [x, y] of e.pts || [[e.x, e.y]]) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  p(0, 'SECTION', 2, 'HEADER', 9, '$ACADVER', 1, 'AC1009', 9, '$EXTMIN', 10, f(x0), 20, f(y0), 30, 0, 9, '$EXTMAX', 10, f(x1), 20, f(y1), 30, 0, 0, 'ENDSEC');
  p(0, 'SECTION', 2, 'TABLES');
  p(0, 'TABLE', 2, 'VPORT', 70, 1, 0, 'VPORT', 2, '*ACTIVE', 70, 0, 10, 0, 20, 0, 11, 1, 21, 1, 12, f((x0 + x1) / 2), 22, f((y0 + y1) / 2), 13, 0, 23, 0, 14, 1, 24, 1, 15, 0, 25, 0, 16, 0, 26, 0, 36, 1, 17, 0, 27, 0, 37, 0, 40, f(Math.max(y1 - y0, (x1 - x0) / 1.8) * 1.1 || 100), 41, 1.8, 42, 50, 43, 0, 44, 0, 50, 0, 51, 0, 71, 0, 72, 100, 73, 1, 74, 1, 75, 0, 76, 0, 77, 0, 78, 0, 0, 'ENDTAB');
  p(0, 'TABLE', 2, 'LTYPE', 70, 1, 0, 'LTYPE', 2, 'CONTINUOUS', 70, 0, 3, 'Solid line', 72, 65, 73, 0, 40, 0, 0, 'ENDTAB');
  p(0, 'TABLE', 2, 'LAYER', 70, layers.length); for (const l of layers) p(0, 'LAYER', 2, l, 70, 0, 62, COLORS[l] || 7, 6, 'CONTINUOUS'); p(0, 'ENDTAB', 0, 'ENDSEC');
  p(0, 'SECTION', 2, 'ENTITIES');
  for (const e of entities) {
    if (e.type === 'text') { p(0, 'TEXT', 8, e.layer, 10, f(e.x), 20, f(e.y), 30, f(e.z || 0), 40, f(e.h), 1, cadText(e.text)); if (e.rot) p(50, f(e.rot * 180 / Math.PI)); continue; }
    p(0, 'POLYLINE', 8, e.layer, 66, 1, 10, 0, 20, 0, 30, f(e.z || 0), 70, e.closed ? 1 : 0);
    for (const [x, y] of e.pts) p(0, 'VERTEX', 8, e.layer, 10, f(x), 20, f(y), 30, f(e.z || 0));
    p(0, 'SEQEND', 8, e.layer);
  }
  p(0, 'ENDSEC', 0, 'EOF');
  return o.join('\r\n') + '\r\n';
}
