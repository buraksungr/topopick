// tools/seed-r2000.dwg (Illustrator/RealDWG çıktısı) -> js/dwgtemplate.js
// Çalıştırma: node tools/make-dwg-template.mjs
import fs from 'node:fs';
import { BitReader, BitWriter, crc16 } from '../js/dwgbits.js';
import { LAYER_COLORS } from '../js/caddata.js';

const b = new Uint8Array(fs.readFileSync(new URL('./seed-r2000.dwg', import.meta.url)));
const dv = new DataView(b.buffer);
const loc = [...Array(6)].map((_, i) => ({ at: dv.getUint32(0x1a + i * 9, true), size: dv.getUint32(0x1e + i * 9, true) }));
const SEED = 0xffffff, FIRST = 0x200, LAST = 0xfffffe;

const readMC = (s, sg) => { let v = 0, m = 1; for (;;) { const c = b[s.q++]; if (c & 128) { v += (c & 127) * m; m *= 128; } else if (sg) { v += (c & 63) * m; return c & 64 ? -v : v; } else return v + c * m; } };
const objs = []; let p = loc[2].at;
for (;;) {
  const sz = dv.getUint16(p, false), s = { q: p + 2 }; let h = 0, l = 0;
  while (s.q < p + sz) { h += readMC(s, false); l += readMC(s, true); objs.push({ h, l }); }
  p += sz + 2; if (sz === 2) break;
}
const mapEnd = p;
for (const o of objs) {
  let q = o.l, sz = 0, m = 1, w; do { w = dv.getUint16(q, true); q += 2; sz += (w & 0x7fff) * m; m *= 0x8000; } while (w & 0x8000);
  o.body = b.slice(q, q + sz); o.raw = b.slice(o.l, q + sz + 2);
  const r = new BitReader(o.body); o.type = r.bs(); o.bits = r.rl(); r.h();
  if ([49, 51, 53, 57, 65, 67].includes(o.type)) { let e; while ((e = r.bs())) { r.h(); r.n += e * 8; } r.bl(); o.nameAt = r.n; o.name = r.tv(); o.after = r.n; }
}
const seedOld = Math.max(...objs.map(o => o.h)) + 1;

// BLOCK_HEADER *Model_Space: ilk/son varlık tutamaçlarını sabitle
const msp = objs.find(o => o.type === 49 && o.name.toUpperCase() === '*MODEL_SPACE');
const pl = objs.filter(o => o.type === 77);
{
  const r = new BitReader(msp.body, msp.bits), w = new BitWriter(); w.copy(msp.body, 0, msp.bits);
  let hit = 0;
  while (r.n + 8 <= msp.body.length * 8) {
    const at = r.n, x = r.h(); if (r.n > msp.body.length * 8) break;
    if (x.code === 4 && x.value === pl[0].h) { w.h(4, FIRST); hit++; } else if (x.code === 4 && x.value === pl.at(-1).h) { w.h(4, LAST); hit++; } else w.copy(msp.body, at, r.n);
  }
  if (hit !== 2) throw Error('model space tutamaçları bulunamadı: ' + hit);
  msp.body = w.bytes(); msp.raw = null;
}
const wrap = body => { const o = [body.length & 255, body.length >> 8, ...body]; const c = crc16(o, 0xc0c1); return Uint8Array.from([...o, c & 255, c >> 8]); };
export const vport = objs.find(o => o.type === 65 && o.name.toUpperCase() === '*ACTIVE');

// HANDSEED: başlık bölümünde H(0, seedOld) desenini bul, 3 bayta genişlet
function widenSeed(src, from, to) {
  const hits = [];
  for (let i = from; i < to - 16; i++) { const r = new BitReader(src, i); const x = r.h(); if (x.code === 0 && x.len === 1 && x.value === seedOld) hits.push([i, r.n]); }
  return hits;
}
{ // INSUNITS (BS 4 = mm) -> 6 (metre): hemen ardından CEPSNTYPE (BS 0) ve FINGERPRINTGUID gelir
  let n = 0; const end = (loc[0].at + loc[0].size - 60) * 8;
  for (let i = loc[0].at * 8; i < end; i++) { const r = new BitReader(b, i); if (r.bits(2) === 1 && r.rc() === 4 && r.bits(2) === 2 && r.bits(2) === 1 && r.rc() === 39 && r.rc() === 0x7b) { const w = new BitWriter(4); w.rc(6); for (let k = 0; k < 8; k++) { const q = i + 2 + k, m = 128 >> (q & 7); b[q >> 3] = w.b[0] & (128 >> k) ? b[q >> 3] | m : b[q >> 3] & ~m; } n++; } }
  if (n !== 1) throw Error('INSUNITS bulunamadı: ' + n);
}
const hd = b.slice(loc[0].at, loc[0].at + loc[0].size); // sentinel16, RL boy, veri, CRC, sentinel16
const hlen = new DataView(hd.buffer).getUint32(16, true);
const hits = widenSeed(hd, 20 * 8, (20 + hlen) * 8);
const pick = Number(process.env.SEED_HIT || 0);
console.log('HANDSEED adayları', hits.length, 'eski', seedOld.toString(16));
let w = new BitWriter(); w.copy(hd, 160, hits[pick][0]); w.h(0, SEED); w.copy(hd, hits[pick][1], (20 + hlen) * 8);
const hdata = w.bytes(), hbuf = new Uint8Array(16 + 4 + hdata.length + 2 + 16);
hbuf.set(hd.slice(0, 16)); new DataView(hbuf.buffer).setUint32(16, hdata.length, true); hbuf.set(hdata, 20);
new DataView(hbuf.buffer).setUint16(20 + hdata.length, crc16(hbuf, 0xc0c1, 16, 20 + hdata.length), true); hbuf.set(hd.slice(-16), 22 + hdata.length);

// İkinci başlık (nesne haritasından sonra)
const sh = b.slice(mapEnd, loc[4].at);
const shv = new DataView(sh.buffer);
if (crc16(sh, 0xc0c1, 16, sh.length - 26) !== shv.getUint16(sh.length - 26, true)) throw Error('ikinci başlık CRC modeli yanlış');
const findRL = v => { for (let i = 160; i < sh.length * 8 - 34; i++) { const r = new BitReader(sh, i); if (r.bits(2) === 0 && r.rl() === v) return i + 2; } throw Error('ikinci başlıkta yok: ' + v); };
const slots = { self: findRL(mapEnd), a: loc.map((l, i) => i < 3 ? findRL(l.at) : -1), s: loc.map((l, i) => i < 3 ? findRL(l.size) : -1) };
const hs = Buffer.from(sh).indexOf(Buffer.from([1, 0, seedOld, 1, 1, 1]));
if (hs < 0) throw Error('ikinci başlıkta HANDSEED yok');
const second = Buffer.concat([sh.slice(0, hs), Buffer.from([3, 0, 255, 255, 255]), sh.slice(hs + 3)]);
second.writeUInt32LE(second.length - 32, 16);
console.log('ikinci başlık yuvaları', slots);

const out = []; let pos = 0; const put = a => { out.push(a); pos += a.length; };
put(b.slice(0, loc[0].at)); const L0 = [pos, hbuf.length]; put(hbuf);
const L1 = [pos, loc[1].size]; put(b.slice(loc[1].at, loc[1].at + loc[1].size));
// Katmanlar: tohumdakilere renk verilir, eksikler SU katmanının kopyasıyla eklenir ve LAYER_CONTROL listesine yazılır
{
  const L = objs.filter(o => o.type === 51), ctl = objs.find(o => o.type === 50), src = L.find(o => o.name === 'SU'); let next = seedOld + 1; const added = [];
  const layer = (o, h, name, color) => { const r = new BitReader(o.body, o.after); r.bit(); r.bs(); r.bit(); r.bs(); const at = r.n; r.bs(); const w = new BitWriter(); w.h(0, h); w.bs(0); w.bl(0); w.tv(name); w.copy(o.body, o.after, at); w.bs(color); w.copy(o.body, r.n, o.bits); return frame(51, w, o); };
  const frame = (type, data, o) => { const w = new BitWriter(); w.bs(type); w.rl(w.n + 32 + data.n); w.copy(data.b, 0, data.n); w.copy(o.body, o.bits, o.body.length * 8); return w.bytes(); };
  for (const o of L) if (LAYER_COLORS[o.name]) { o.body = layer(o, o.h, o.name, LAYER_COLORS[o.name]); o.raw = null; }
  for (const name in LAYER_COLORS) if (!L.some(o => o.name === name)) { const h = next++; if (h >= 256 || h >= FIRST) throw Error('tutamaç taştı'); added.push(h); objs.push({ h, type: 51, name, body: layer(src, h, name, LAYER_COLORS[name]) }); }
  const r = new BitReader(ctl.body); r.bs(); r.rl(); const at = r.n; r.h(); r.bs(); r.bl(); const upto = r.n, n = r.bl(), q = new BitReader(ctl.body, ctl.bits); for (let i = 0; i < n + 2; i++) q.h();
  const w = new BitWriter(), d = new BitWriter(); d.copy(ctl.body, at, upto); d.bl(n + added.length); w.bs(50); w.rl(w.n + 32 + d.n); w.copy(d.b, 0, d.n); w.copy(ctl.body, ctl.bits, q.n); for (const h of added) w.h(2, h); ctl.body = w.bytes(); ctl.raw = null;
}
// Standard yazı stili: font adı yazıcıda seçilir. head: EED'den sonra ad ve ölçüler, tail: tutamaçlar
const std = objs.find(o => o.type === 53 && o.name === 'Standard'), styleT = (() => {
  const r = new BitReader(std.body); r.bs(); r.rl(); r.h(); r.bs(); const a = r.n; r.bl(); r.tv(); r.bit(); r.bs(); r.bit(); r.bit(); r.bit(); r.bd(); r.bd(); r.bd(); r.rc(); r.bd(); return { h: std.h, body: std.body, from: a, to: r.n, bits: std.bits, app: objs.find(o => o.type === 67 && new BitReader(o.body, o.nameAt).tv() === 'ACAD').h };
})();
const map = [];
for (const o of objs) { if (o.type === 77 || o === vport || o === std) continue; map.push([o.h, pos]); put(o.raw || wrap(o.body)); }
const prefix = Buffer.concat(out);
const layers = Object.fromEntries(objs.filter(o => o.type === 51).map(o => [o.name, o.h]));
const style = std.h;
const b64 = a => Buffer.from(a).toString('base64');
fs.writeFileSync(new URL('../js/dwgtemplate.js', import.meta.url), `// tools/make-dwg-template.mjs üretti, elle düzenlemeyin.\nexport default ${JSON.stringify({ prefix: b64(prefix), map, L0, L1, L5: [loc[5].at, loc[5].size], second: b64(second), slots, tail: b64(b.slice(loc[4].at, loc[4].at + loc[4].size)), layers, style, styleT: { ...styleT, body: b64(styleT.body) }, first: FIRST, last: LAST, vport: { h: vport.h, body: b64(vport.body), bits: vport.bits, after: vport.after } })};\n`);
console.log({ layers, style, vport: vport.h.toString(16), objs: map.length, prefix: prefix.length });
{ // örnek LWPOLYLINE ve VPORT dökümü
  const o = pl[0], r = new BitReader(o.body); r.bs(); r.rl(); console.log('H', r.h(), 'eed', r.bs(), 'gr', r.bit(), 'mode', r.bits(2), 'react', r.bl(), 'nolinks', r.bit(), 'col', r.bs(), 'lts', r.bd(), 'ltf', r.bits(2), 'ps', r.bits(2), 'inv', r.bs(), 'lw', r.rc(), 'flag', r.bs(), 'n', r.bl(), 'bits', r.n, o.bits);
  const q = new BitReader(o.body, o.bits); const hs = []; while (q.n + 8 <= o.body.length * 8) hs.push(q.h()); console.log(hs);
  const v = new BitReader(vport.body, vport.after); console.log('vp', v.bit(), v.bs(), v.bit(), 'h', v.bd(), 'asp', v.bd(), 'c', v.rd(), v.rd());
}
