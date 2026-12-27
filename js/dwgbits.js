// DWG R2000 (AC1015) bit düzeyi okuma/yazma ve CRC yardımcıları.
export class BitWriter {
  constructor(size = 256) { this.b = new Uint8Array(size); this.n = 0; }
  bit(v) {
    if (this.n >> 3 >= this.b.length) { const c = new Uint8Array(this.b.length * 2); c.set(this.b); this.b = c; }
    if (v) this.b[this.n >> 3] |= 128 >> (this.n & 7);
    this.n++;
  }
  bits(v, k) { for (let i = k - 1; i >= 0; i--) this.bit((v >>> i) & 1); }
  rc(v) { this.bits(v & 255, 8); }
  rs(v) { this.rc(v); this.rc(v >> 8); }
  rl(v) { this.rs(v & 0xffff); this.rs(v >>> 16); }
  rd(v) { for (const x of new Uint8Array(new Float64Array([v]).buffer)) this.rc(x); }
  bs(v) { if (v === 0) this.bits(2, 2); else if (v === 256) this.bits(3, 2); else if (v < 256 && v > 0) { this.bits(1, 2); this.rc(v); } else { this.bits(0, 2); this.rs(v); } }
  bl(v) { if (v === 0) this.bits(2, 2); else if (v < 256 && v > 0) { this.bits(1, 2); this.rc(v); } else { this.bits(0, 2); this.rl(v); } }
  bd(v) { if (v === 0) this.bits(2, 2); else if (v === 1) this.bits(1, 2); else { this.bits(0, 2); this.rd(v); } }
  h(code, value) {
    const bytes = []; for (let v = value; v > 0; v = Math.floor(v / 256)) bytes.unshift(v & 255);
    this.bits(code, 4); this.bits(bytes.length, 4); bytes.forEach(x => this.rc(x));
  }
  tv(s) { s += '\0'; this.bs(s.length); for (let i = 0; i < s.length; i++) this.rc(s.charCodeAt(i)); }
  copy(src, from, to) { for (let i = from; i < to; i++) this.bit(src[i >> 3] & (128 >> (i & 7))); }
  bytes() { return this.b.slice(0, (this.n + 7) >> 3); }
}

export class BitReader {
  constructor(b, bit = 0) { this.b = b; this.n = bit; }
  bit() { const v = this.b[this.n >> 3] & (128 >> (this.n & 7)) ? 1 : 0; this.n++; return v; }
  bits(k) { let v = 0; while (k--) v = v * 2 + this.bit(); return v; }
  rc() { return this.bits(8); }
  rs() { const a = this.rc(); return a | (this.rc() << 8); }
  rl() { const a = this.rs(); return a + this.rs() * 65536; }
  rd() { const u = new Uint8Array(8); for (let i = 0; i < 8; i++) u[i] = this.rc(); return new Float64Array(u.buffer)[0]; }
  bs() { const c = this.bits(2); return c === 0 ? this.rs() : c === 1 ? this.rc() : c === 2 ? 0 : 256; }
  bl() { const c = this.bits(2); return c === 0 ? this.rl() : c === 1 ? this.rc() : 0; }
  bd() { const c = this.bits(2); return c === 0 ? this.rd() : c === 1 ? 1 : 0; }
  h() { const code = this.bits(4), len = this.bits(4); let value = 0; for (let i = 0; i < len; i++) value = value * 256 + this.rc(); return { code, len, value }; }
  tv() { const l = this.bs(); let s = ''; for (let i = 0; i < l; i++) s += String.fromCharCode(this.rc()); return s.replace(/\0$/, ''); }
}

const T = new Uint16Array(256).map((_, i) => { let c = i; for (let k = 0; k < 8; k++) c = c & 1 ? (c >> 1) ^ 0xa001 : c >> 1; return c; });
export function crc16(b, seed, from = 0, to = b.length) {
  let c = seed; for (let i = from; i < to; i++) c = (c >> 8) ^ T[(c ^ b[i]) & 255]; return c;
}

// modüler karakter (nesne haritası) ve modüler kısa (nesne boyu)
export function mc(v, signed) {
  const out = []; let neg = signed && v < 0; v = Math.abs(v);
  while (v >= (signed ? 64 : 128)) { out.push((v & 127) | 128); v = Math.floor(v / 128); }
  out.push(v | (neg ? 64 : 0)); return out;
}
export function ms(v) { const o = []; while (v >= 0x8000) { const w = (v & 0x7fff) | 0x8000; o.push(w & 255, w >> 8); v = Math.floor(v / 0x8000); } o.push(v & 255, v >> 8); return o; }
