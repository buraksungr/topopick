// DWG ve DXF'in ortak katman renkleri (AutoCAD renk numarası), renk ve kalınlık eşlemesi.
export const LAYER_COLORS = { EGRI_ANA: 7, EGRI_ARA: 8, EGRI_YAZI: 7, BINA: 30, YOL: 9, SU: 5, SINIR: 7, YESIL: 92, YAZI: 7, ARAZI: 7, KESIT_BINA: 7, GORUNUS: 8, AGAC: 92, IZGARA: 8, KESIT_CIZGI: 1, VAZIYET: 8, PAFTA: 7, KAYNAK: 8 };

// Standart 255 renk: 1-9 ana renkler, 10-249 ton çarkı (15°, beş parlaklık, iki doygunluk), 250-255 gri
const BASE = ['', '#FF0000', '#FFFF00', '#00FF00', '#00FFFF', '#0000FF', '#FF00FF', '#000000', '#808080', '#C0C0C0'], GREY = ['#333333', '#505050', '#696969', '#828282', '#BEBEBE', '#FFFFFF'];
const hex = c => '#' + c.map(v => Math.round(v).toString(16).padStart(2, '0')).join('').toUpperCase(), rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
/** Numaranın beyaz zeminde görünen rengi (7 beyaz zeminde siyahtır) */
export function aciRGB(n) {
  if (n < 10) return BASE[n]; if (n > 249) return GREY[n - 250];
  const H = (Math.floor(n / 10) - 1) * 15 / 60, V = 255 * [1, .65, .5, .3, .15][Math.floor(n % 10 / 2)], S = n % 2 ? .5 : 1, f = k => { const q = (k + H) % 6; return V - V * S * Math.max(0, Math.min(q, 4 - q, 1)); };
  return hex([f(5), f(3), f(1)]);
}
const cache = new Map();
/** Renge en yakın AutoCAD numarası. Beyaza yakın renk 255 olur, siyah 7 (koyu ekranda da görünsün) */
export function aciOf(h) {
  if (!cache.has(h)) { const a = rgb(h); if (Math.max(...a) < 64 && Math.max(...a) - Math.min(...a) < 12) { cache.set(h, 7); return 7; } let best = 7, d = 900; for (let n = 1; n < 256; n++) { const b = rgb(aciRGB(n)), e = 2 * (a[0] - b[0]) ** 2 + 4 * (a[1] - b[1]) ** 2 + 3 * (a[2] - b[2]) ** 2; if (e < d || (n === 1 && Math.max(...a) > 40)) { d = e; best = n; } } cache.set(h, best); }
  return cache.get(h);
}
const LW = [0, 5, 9, 13, 15, 18, 20, 25, 30, 35, 40, 50, 53, 60, 70, 80, 90, 100, 106, 120, 140, 158, 200, 211];
/** mm kalınlığa en yakın AutoCAD kalınlığı: code R2000 dizin numarası, mm gerçek değer */
export const lineweight = mm => { let code = 1; LW.forEach((v, i) => { if (i && Math.abs(v - mm * 100) < Math.abs(LW[code] - mm * 100)) code = i; }); return { code, mm: LW[code] / 100 }; };
