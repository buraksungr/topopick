// SketchUp için COLLADA (.dae): 1 birim = 1 metre, Z yukarı, kotlar gerçek (abartısız).
import * as THREE from 'three';
import { inRing, ringArea } from './geo.js';
const f = v => +v.toFixed(3), x = s => s.replace(/[&<>"]/g, '');

export function writeDAE(S, colors) {
  const { dem, area, osm, contours, model } = S, { hw, hh } = area, geos = [], nodes = [], mats = new Map(), Z = (a, b) => dem.sample(a, b);
  const mat = (id, l) => { if (!mats.has(id)) mats.set(id, l); return id; };
  const geo = (id, layer, pos, { tris, lines, quads }) => {
    if (!pos.length) return false; mat(layer, colors[layer]); const n = pos.length / 3, src = `#${id}-v`;
    let prim = ''; if (quads?.length) prim += `<polylist material="m" count="${quads.length / 4}"><input semantic="VERTEX" source="${src}" offset="0"/><vcount>${'4 '.repeat(quads.length / 4)}</vcount><p>${quads.join(' ')}</p></polylist>`;
    if (tris?.length) prim += `<triangles material="m" count="${tris.length / 3}"><input semantic="VERTEX" source="${src}" offset="0"/><p>${tris.join(' ')}</p></triangles>`;
    if (lines?.length) prim += `<lines material="m" count="${lines.length / 2}"><input semantic="VERTEX" source="${src}" offset="0"/><p>${lines.join(' ')}</p></lines>`;
    geos.push(`<geometry id="${id}" name="${id}"><mesh><source id="${id}-p"><float_array id="${id}-a" count="${n * 3}">${pos.map(f).join(' ')}</float_array><technique_common><accessor source="#${id}-a" count="${n}" stride="3"><param name="X" type="float"/><param name="Y" type="float"/><param name="Z" type="float"/></accessor></technique_common></source><vertices id="${id}-v"><input semantic="POSITION" source="#${id}-p"/></vertices>${prim}</mesh></geometry>`); return true;
  };
  const inst = (id, layer) => `<instance_geometry url="#${id}"><bind_material><technique_common><instance_material symbol="m" target="#mat-${layer}"/></technique_common></bind_material></instance_geometry>`;
  const node = (name, body, m = '') => `<node id="n-${x(name)}" name="${x(name)}" type="NODE">${m}${body}</node>`;

  // Arazi: SketchUp'ı yormamak için en çok 100×100 hücre; yüzler zemin/yeşil/su malzemesine ayrılır
  const st = area.size / (Math.min(101, Math.max(dem.nx, dem.ny)) - 1), n = Math.max(2, Math.round(area.w / st) + 1), m = Math.max(2, Math.round(area.h / st) + 1), sx = area.w / (n - 1), sy = area.h / (m - 1), P = [], hit = list => { const B = list.map(q => { let a = 1e9, b = 1e9, c = -1e9, d = -1e9; for (const p of q.rings[0]) { a = Math.min(a, p[0]); b = Math.min(b, p[1]); c = Math.max(c, p[0]); d = Math.max(d, p[1]); } return [a, b, c, d, q.rings]; }); return (u, v) => B.some(b => u >= b[0] && v >= b[1] && u <= b[2] && v <= b[3] && b[4].reduce((o, r) => o !== inRing(r, u, v), false)); };
  for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) { const a = i * sx - hw, b = j * sy - hh; P.push(a, b, Z(a, b)); }
  const su = hit(osm?.water || []), ye = hit(osm?.green || []), T = { zemin: [], yesil: [], su: [] };
  for (let j = 0; j < m - 1; j++) for (let i = 0; i < n - 1; i++) { const a = j * n + i, u = (i + .5) * sx - hw, v = (j + .5) * sy - hh; T[su(u, v) ? 'su' : ye(u, v) ? 'yesil' : 'zemin'].push(a, a + 1, a + n + 1, a, a + n + 1, a + n); }
  const pack = tris => { const m = new Map(), pos = [], t = tris.map(i => { if (!m.has(i)) { m.set(i, pos.length / 3); pos.push(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]); } return m.get(i); }); return [pos, t]; };
  for (const [k, nm] of [['zemin', 'Arazi'], ['yesil', 'Yesil_alan'], ['su', 'Su']]) { const [pos, t] = pack(T[k]); if (geo(nm, k, pos, { tris: t })) nodes.push(node(nm, inst(nm, k))); }

  { const pos = [], ln = []; for (const c of contours) { const s = pos.length / 3; for (const p of c.pts) pos.push(p[0], p[1], c.z + .15); for (let i = 0; i < c.pts.length - 1; i++) ln.push(s + i, s + i + 1); if (c.closed) ln.push(s + c.pts.length - 1, s); } if (geo('Egriler', 'egri', pos, { lines: ln })) nodes.push(node('Egriler', inst('Egriler', 'egri'))); }

  if (osm) { // yollar: araziye oturan şeritler
    const pos = [], t = []; for (const r of osm.roads) {
      const q = [r.pts[0]]; for (let i = 1; i < r.pts.length; i++) { const [a, b] = [r.pts[i - 1], r.pts[i]], d = Math.hypot(b[0] - a[0], b[1] - a[1]), k = Math.max(1, Math.ceil(d / st)); for (let s = 1; s <= k; s++) q.push([a[0] + (b[0] - a[0]) * s / k, a[1] + (b[1] - a[1]) * s / k]); }
      const s0 = pos.length / 3; q.forEach((p, i) => { const a = q[Math.max(0, i - 1)], b = q[Math.min(q.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / l * r.w / 2, ny = (b[0] - a[0]) / l * r.w / 2, z = Z(...p) + .5; pos.push(p[0] + nx, p[1] + ny, z, p[0] - nx, p[1] - ny, z); });
      for (let i = 0; i < q.length - 1; i++) { const a = s0 + i * 2; t.push(a, a + 1, a + 3, a, a + 3, a + 2); }
    } if (geo('Yollar', 'yol', pos, { tris: t })) nodes.push(node('Yollar', inst('Yollar', 'yol')));
  }
  { const pos = [], qd = [], t = []; for (const b of model.buildings) {
      const rs = b.rings.map((r, i) => (ringArea(r) > 0) === (i === 0) ? r : [...r].reverse()), zs = rs[0].map(p => Z(...p)), m = zs.reduce((a, c) => a + c, 0) / zs.length, top = m + b.h, bot = b.base ? m + b.base : Math.min(...zs) - 1, V = rs.map(r => r.map(p => new THREE.Vector2(...p))), base = pos.length / 3; let o = base;
      for (const r of rs) { const L = r.length; for (const p of r) pos.push(p[0], p[1], bot, p[0], p[1], top); for (let i = 0; i < L; i++) { const a = o + i * 2, c = o + ((i + 1) % L) * 2; qd.push(a, c, c + 1, a + 1); } o += L * 2; }
      for (const tr of THREE.ShapeUtils.triangulateShape(V[0], V.slice(1))) t.push(...tr.map(i => base + i * 2 + 1));
    } if (geo('Binalar', 'bina', pos, { quads: qd, tris: t })) nodes.push(node('Binalar', inst('Binalar', 'bina'))); }
  if (model.trees.length) {
    const g = new THREE.OctahedronGeometry(1, 0), p = g.attributes.position, pos = [], t = []; for (let i = 0; i < p.count; i++) { pos.push(p.getX(i), p.getY(i), p.getZ(i) * 1.15 + 1.6); t.push(i); } geo('Agac', 'agac', pos, { tris: t });
    const step = Math.ceil(model.trees.length / 2500); // SketchUp sınırı
    nodes.push(node('Agaclar', model.trees.filter((_, i) => i % step === 0).map((a, i) => node('Agac_' + i, inst('Agac', 'agac'), `<matrix>${f(a.s)} 0 0 ${f(a.x)} 0 ${f(a.s)} 0 ${f(a.y)} 0 0 ${f(a.s)} ${f(Z(a.x, a.y))} 0 0 0 1</matrix>`)).join('')));
  }
  const lin = c => [1, 3, 5].map(i => f(parseInt(c.slice(i, i + 2), 16) / 255)).join(' '), now = new Date().toISOString();
  return `<?xml version="1.0" encoding="utf-8"?>\n<COLLADA xmlns="http://www.collada.org/2005/11/COLLADASchema" version="1.4.1"><asset><contributor><authoring_tool>TopoPick</authoring_tool><comments>${area.local ? 'Yuklenen plandan' : `Merkez ${area.lat.toFixed(6)}, ${area.lng.toFixed(6)}. Veri: Terrain Tiles, OpenStreetMap katkicilari (ODbL).`}</comments></contributor><created>${now}</created><modified>${now}</modified><unit name="meter" meter="1"/><up_axis>Z_UP</up_axis></asset>` +
    `<library_effects>${[...mats].map(([k, l]) => `<effect id="fx-${k}"><profile_COMMON><technique sid="common"><lambert><diffuse><color>${lin(l.color)} 1</color></diffuse>${l.opacity < 1 ? `<transparent opaque="A_ONE"><color>1 1 1 1</color></transparent><transparency><float>${f(l.opacity)}</float></transparency>` : ''}</lambert></technique></profile_COMMON></effect>`).join('')}</library_effects>` +
    `<library_materials>${[...mats.keys()].map(k => `<material id="mat-${k}" name="${k}"><instance_effect url="#fx-${k}"/></material>`).join('')}</library_materials><library_geometries>${geos.join('')}</library_geometries><library_visual_scenes><visual_scene id="s" name="TopoPick">${nodes.join('')}</visual_scene></library_visual_scenes><scene><instance_visual_scene url="#s"/></scene></COLLADA>`;
}
