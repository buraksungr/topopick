// OpenFreeMap (OpenStreetMap) vektör karolarından bina, yol, su ve yeşil alan.
import { PbfReader } from 'pbf';
import { VectorTile, classifyRings } from '@mapbox/vector-tile';
import { clipLine, clipRing, ringArea } from './geo.js';
import { lang } from './i18n.js';

const Z = 14, ROAD = { motorway: 16, trunk: 14, primary: 12, secondary: 10, tertiary: 8, minor: 6, busway: 6, service: 4, track: 3, path: 2, rail: 3, transit: 3 };
const GREEN = { wood: 'orman', forest: 'orman', grass: 'cim', park: 'park', cemetery: 'park' };
const GROUND = { farmland: 'tarla', rock: 'kaya', residential: 'sehir', commercial: 'sehir', retail: 'sehir', industrial: 'sehir', school: 'sehir', university: 'sehir', hospital: 'sehir' };
const PLACE = ['city', 'town', 'suburb', 'village', 'quarter', 'neighbourhood', 'hamlet'];
let tilejson;

export async function loadOSM(area, signal) {
  tilejson ||= fetch('https://tiles.openfreemap.org/planet').then(r => { if (!r.ok) throw Error(r.status); return r.json(); }).catch(e => { tilejson = null; throw e; });
  const url = (await tilejson).tiles[0], N = 2 ** Z, X = area.hw, Y = area.hh, out = { buildings: [], roads: [], water: [], waterways: [], green: [], ground: [], names: [] };
  const fx = v => Math.floor((area.cx + v / area.M) * N), fy = v => Math.floor((area.cy - v / area.M) * N), jobs = [];
  for (let ty = fy(Y); ty <= fy(-Y); ty++) for (let tx = fx(-X); tx <= fx(X); tx++) jobs.push([tx, ty]);
  const work = async () => {
    for (let j; (j = jobs.pop());) {
      const r = await fetch(url.replace('{z}', Z).replace('{x}', j[0]).replace('{y}', j[1]), { signal });
      if (r.status === 404 || r.status === 204) continue;
      if (!r.ok) throw Error('Bina ve yol verisi alınamadı (' + r.status + ')');
      const buf = await r.arrayBuffer(); if (buf.byteLength) parse(new VectorTile(new PbfReader(buf)), j[0], j[1], N, area, out);
    }
  };
  await Promise.all([work(), work(), work(), work()]); // servisi yormamak için en çok 4 eşzamanlı istek
  return out;
}

function parse(vt, tx, ty, N, area, out) {
  const X = area.hw, Y = area.hh, each = (name, fn) => { const l = vt.layers[name]; if (l) for (let i = 0; i < l.length; i++) fn(l.feature(i), l.extent); };
  const conv = e => p => area.fromMerc((tx + p.x / e) / N, (ty + p.y / e) / N);
  const inArea = rings => { const r = rings.map(q => clipRing(q, -X, -Y, X, Y)).filter(q => q.length > 2 && Math.abs(ringArea(q)) > 1); return r; };
  const polys = (f, e, exact, fn) => {
    for (const poly of classifyRings(f.loadGeometry())) {
      let rings = poly.map(r => r.slice(0, -1).map(p => [p.x, p.y]));
      if (exact(rings[0], e)) rings = rings.map(r => clipRing(r, -2, -2, e + 2, e + 2)).filter(r => r.length > 2);
      if (!rings.length) continue;
      const c = conv(e); rings = inArea(rings.map(r => r.map(([x, y]) => c({ x, y })))); if (rings.length) fn(rings);
    }
  };
  const always = () => true;
  each('building', (f, e) => {
    if (f.properties.hide_3d) return;
    const h = f.properties.render_height || 5, base = f.properties.render_min_height || 0;
    // Bina iki karoda da tam görünüyorsa merkezinin düştüğü karoya aittir; tampona kadar uzanıyorsa karo sınırından kesilir.
    let skip = false;
    const cut = r => { let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; for (const [x, y] of r) { a = Math.min(a, x); b = Math.min(b, y); c = Math.max(c, x); d = Math.max(d, y); } const mx = (a + c) / 2, my = (b + d) / 2, B = e / 64; const edge = a <= -B + 1 || b <= -B + 1 || c >= e + B - 1 || d >= e + B - 1; skip = !edge && (mx < 0 || my < 0 || mx >= e || my >= e); return edge; };
    polys(f, e, cut, rings => { if (!skip) out.buildings.push({ rings, h, base }); });
  });
  each('water', (f, e) => { if (f.properties.brunnel !== 'tunnel') polys(f, e, always, rings => out.water.push({ rings })); });
  for (const layer of ['landcover', 'landuse']) each(layer, (f, e) => {
    const p = f.properties, k = p.subclass === 'forest' || p.subclass === 'wood' ? 'orman' : p.subclass === 'park' || p.subclass === 'garden' ? 'park' : GREEN[p.class];
    const z = GROUND[p.class]; if (z && f.type === 3) polys(f, e, always, rings => out.ground.push({ rings, kind: z }));
    if (k && f.type === 3) polys(f, e, always, rings => out.green.push({ rings, kind: k }));
  });
  const lines = (f, e, fn) => { const c = conv(e); for (const l of f.loadGeometry()) for (const q of clipLine(l.map(p => [p.x, p.y]), 0, 0, e, e)) for (const s of clipLine(q.map(([x, y]) => c({ x, y })), -X, -Y, X, Y)) fn(s); };
  each('transportation', (f, e) => {
    const p = f.properties, w = ROAD[p.class]; if (f.type !== 2 || !w || p.brunnel === 'tunnel') return;
    lines(f, e, pts => out.roads.push({ pts, cls: p.class, w: p.ramp ? 6 : w }));
  });
  // yazılar: yerleşim ve tepe adları nokta, sokak adları çizgi
  const nameOf = p => p['name:' + lang] || p['name:latin'] || p.name, dot = (f, e, rank, peak) => { const text = nameOf(f.properties); if (!text || f.type !== 1) return; for (const l of f.loadGeometry()) for (const p of l) { if (p.x < 0 || p.y < 0 || p.x >= e || p.y >= e) continue; const [x, y] = conv(e)(p); if (Math.abs(x) < X && Math.abs(y) < Y) out.names.push({ text, x, y, rank, peak }); } };
  each('place', (f, e) => { const r = PLACE.indexOf(f.properties.class); if (r >= 0) dot(f, e, r); });
  each('mountain_peak', (f, e) => dot(f, e, 3.5, true));
  each('transportation_name', (f, e) => { const text = nameOf(f.properties); if (text && f.type === 2) lines(f, e, pts => out.names.push({ text, pts, rank: 10 - (ROAD[f.properties.class] || 0) / 10 })); });
  each('waterway', (f, e) => { if (f.type === 2 && f.properties.brunnel !== 'tunnel') lines(f, e, pts => out.waterways.push({ pts, w: f.properties.class === 'river' ? 8 : 3 })); });
}
