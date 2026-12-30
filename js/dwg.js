// Gerçek DWG (AutoCAD 2000 / AC1015) yazıcısı.
// Boş bir R2000 şablonuna varlıkları ekler, nesne haritasını ve CRC'leri yeniden kurar.
import { BitReader, BitWriter, crc16, mc, ms } from './dwgbits.js';
import T from './dwgtemplate.js';
import { aciOf, lineweight } from './caddata.js';

const un64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
// Türkçe karakterler: dosya kod sayfası 1252, eksikler \U+XXXX kaçışıyla yazılır
export const cadText = s => [...s].map(c => c.charCodeAt(0) < 127 ? c : '\\U+' + c.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')).join('');

function entity(type, handle, prev, next, layer, e, data, extra) {
  const w = new BitWriter(512);
  w.h(0, handle); w.bs(0);            // EED yok
  w.bit(0); w.bits(2, 2); w.bl(0);    // önizleme yok, model uzayı, tepki verici yok
  w.bit(0);                           // önceki/sonraki bağları açıkça yaz
  w.bs(e.color ? aciOf(e.color) : 256); w.bd(1); w.bits(0, 2); w.bits(0, 2); w.bs(0); w.rc(e.lw ? lineweight(e.lw).code : 29); // renk ve kalınlık verilmemişse katmandan
  data(w);
  const head = new BitWriter(8); head.bs(type);
  const bits = head.n + 32 + w.n;
  const o = new BitWriter(w.n / 8 + 64); o.bs(type); o.rl(bits); o.copy(w.b, 0, w.n);
  o.h(3, 0); o.h(4, prev); o.h(4, next); o.h(5, layer);
  if (extra) o.h(5, extra);
  return seal(o.bytes());
}
function seal(body) {
  const len = ms(body.length), out = new Uint8Array(len.length + body.length + 2);
  out.set(len); out.set(body, len.length);
  const c = crc16(out, 0xc0c1, 0, out.length - 2); out[out.length - 2] = c & 255; out[out.length - 1] = c >> 8;
  return out;
}

function lwpolyline(e) {
  return w => {
    const flag = (e.z ? 8 : 0) | (e.closed ? 512 : 0);
    w.bs(flag); if (e.z) w.bd(e.z); w.bl(e.pts.length);
    e.pts.forEach(([x, y], i) => { if (i) { w.bits(3, 2); w.rd(x); w.bits(3, 2); w.rd(y); } else { w.rd(x); w.rd(y); } });
  };
}
function text(e) {
  return w => {
    const rot = e.rot || 0;
    w.rc((e.z ? 0 : 1) | 2 | 4 | (rot ? 0 : 8) | 16 | 32 | 64 | 128);
    if (e.z) w.rd(e.z);
    w.rd(e.x); w.rd(e.y); w.bit(1); w.bit(1);
    if (rot) w.rd(rot);
    w.rd(e.h); w.tv(cadText(e.text));
  };
}

/** Dolu üçgen ya da dörtgen */
const solid = e => w => { w.bit(1); w.bd(e.z || 0); const [a, b, c, d = c] = e.pts; for (const p of [a, b, d, c]) { w.rd(p[0]); w.rd(p[1]); } w.bit(1); };
/** Yazı stili: font ailesi adıyla yazılır; bilgisayarda kurulu değilse AutoCAD benzer bir fonta geçer */
function styleObject({ family, bold }) {
  const src = un64(T.styleT.body), d = new BitWriter(256), S = T.styleT, name = [0, family.length, 0, 0x21, ...[...family].map(c => c.charCodeAt(0)), 71, 34, 0, 0, bold ? 2 : 0];
  d.h(0, S.h); d.bs(name.length); d.h(5, T.styleT.app); for (const v of name) d.rc(v); d.bs(0); d.copy(src, S.from, S.to); d.tv(family === 'Arial' ? 'arial.ttf' : ''); d.tv('');
  const o = new BitWriter(d.n / 8 + 64); o.bs(53); o.rl(o.n + 32 + d.n); o.copy(d.b, 0, d.n); o.copy(src, S.bits, src.length * 8); return seal(o.bytes());
}

const KIND = { text: 1, solid: 31, pl: 77 };
/** entities: {type:'pl',layer,pts,z,closed} | {type:'solid',layer,pts} | {type:'text',layer,x,y,z,h,rot,text} (metre); color '#rrggbb', lw mm isteğe bağlı -> Uint8Array */
export function writeDWG(entities, font = { family: 'Arial' }) {
  if (entities.length < 2) throw Error('DWG için en az iki varlık gerekir');
  const N = entities.length, hOf = i => i < 0 || i >= N ? 0 : i === 0 ? T.first : i === N - 1 ? T.last : T.first + i;
  const prefix = un64(T.prefix), chunks = [prefix], map = T.map.map(m => [...m]);
  let pos = prefix.length, x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const put = a => { chunks.push(a); pos += a.length; };
  entities.forEach((e, i) => {
    const layer = T.layers[e.layer] ?? T.layers['0'], isT = e.type === 'text';
    for (const [x, y] of isT ? [[e.x, e.y]] : e.pts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    map.push([hOf(i), pos]);
    put(entity(KIND[e.type], hOf(i), hOf(i - 1), hOf(i + 1), layer, e, isT ? text(e) : e.type === 'solid' ? solid(e) : lwpolyline(e), isT ? T.style : 0));
  });
  map.push([T.styleT.h, pos]); put(styleObject(font));

  { // etkin görünümü çizime ortala, yoksa UTM koordinatları ekran dışında kalır
    const src = un64(T.vport.body), r = new BitReader(src, T.vport.after), w = new BitWriter(src.length + 32);
    r.bit(); r.bs(); r.bit(); const keep = r.n; r.bd(); r.bd(); r.rd(); r.rd(); const end = r.n;
    const h = Math.max(y1 - y0, (x1 - x0) / 1.8) * 1.1 || 100;
    w.copy(src, 0, keep); w.bd(h); w.bd(h * 1.8); w.rd((x0 + x1) / 2); w.rd((y0 + y1) / 2); w.copy(src, end, T.vport.bits);
    const bits = w.n; w.copy(src, T.vport.bits, src.length * 8);
    const o = new BitWriter(w.b.length + 8), q = new BitReader(w.b); q.bs(); const a = q.n;
    o.copy(w.b, 0, a); o.rl(bits); o.copy(w.b, a + 32, w.n);
    map.push([T.vport.h, pos]); put(seal(o.bytes()));
  }

  map.sort((a, b) => a[0] - b[0]);
  const mapAt = pos; let sec = [], lh = 0, ll = 0;
  const flush = () => { const a = Uint8Array.from([0, 0, ...sec, 0, 0]), n = sec.length + 2; a[0] = n >> 8; a[1] = n & 255; const c = crc16(a, 0xc0c1, 0, n); a[n] = c >> 8; a[n + 1] = c & 255; put(a); sec = []; lh = ll = 0; };
  for (const [h, l] of map) {
    let e = [...mc(h - lh), ...mc(l - ll, true)];
    if (sec.length + e.length > 2030) { flush(); e = [...mc(h), ...mc(l, true)]; }
    sec.push(...e); lh = h; ll = l;
  }
  flush(); flush();
  const mapSize = pos - mapAt;

  const second = un64(T.second), sv = (bit, v) => { const w = new BitWriter(4); w.rl(v); for (let i = 0; i < 32; i++) { const m = 128 >> ((bit + i) & 7), k = (bit + i) >> 3; second[k] = w.b[i >> 3] & (128 >> (i & 7)) ? second[k] | m : second[k] & ~m; } };
  const tail = un64(T.tail), tailAt = pos + second.length;
  const locs = [T.L0, T.L1, [mapAt, mapSize], [0, 0], [tailAt, tail.length], T.L5];
  sv(T.slots.self, pos); locs.forEach(([a, s], i) => { if (T.slots.a[i] >= 0) sv(T.slots.a[i], a); if (T.slots.s[i] >= 0) sv(T.slots.s[i], s); });
  const ce = second.length - 26, c2 = crc16(second, 0xc0c1, 16, ce); second[ce] = c2 & 255; second[ce + 1] = c2 >> 8;
  put(second); put(tail);

  const out = new Uint8Array(pos), dv = new DataView(out.buffer); let k = 0; for (const c of chunks) { out.set(c, k); k += c.length; }
  locs.forEach(([a, s], i) => { dv.setUint32(0x1a + i * 9, a, true); dv.setUint32(0x1e + i * 9, s, true); });
  const e = 0x19 + locs.length * 9; dv.setUint16(e, crc16(out, 0, 0, e) ^ 0x8461, true);
  return out;
}
