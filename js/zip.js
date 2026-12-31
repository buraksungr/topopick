// Birden çok dosyayı tek ZIP'te toplar (sıkıştırmasız; görseller zaten sıkışıktır).
const T = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ (n >>> 1) : n >>> 1; return n; });
export const crc32 = b => { let c = -1; for (let i = 0; i < b.length; i++) c = T[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };
/** files: [{name, data: Uint8Array}] */
export function zip(files) {
  const now = new Date(), time = now.getHours() << 11 | now.getMinutes() << 5 | now.getSeconds() >> 1, date = Math.max(0, now.getFullYear() - 1980) << 9 | now.getMonth() + 1 << 5 | now.getDate(), out = [], dir = []; let at = 0;
  const rec = (sig, f, extra) => { const b = new Uint8Array((extra ? 46 : 30) + f.n.length), v = new DataView(b.buffer), o = extra ? 2 : 0; v.setUint32(0, sig, true); if (extra) v.setUint16(4, 20, true); v.setUint16(4 + o, 20, true); v.setUint16(6 + o, 0x800, true); v.setUint16(10 + o, time, true); v.setUint16(12 + o, date, true); v.setUint32(14 + o, f.crc, true); v.setUint32(18 + o, f.data.length, true); v.setUint32(22 + o, f.data.length, true); v.setUint16(26 + o, f.n.length, true); if (extra) v.setUint32(42, f.at, true); b.set(f.n, extra ? 46 : 30); return b; };
  for (const x of files) { const f = { n: new TextEncoder().encode(x.name), data: x.data, crc: crc32(x.data), at }, h = rec(0x04034b50, f); out.push(h, x.data); at += h.length + x.data.length; dir.push(rec(0x02014b50, f, true)); }
  const size = dir.reduce((a, d) => a + d.length, 0), e = new DataView(new ArrayBuffer(22)); e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, size, true); e.setUint32(16, at, true);
  return new Blob([...out, ...dir, e.buffer], { type: 'application/zip' });
}
