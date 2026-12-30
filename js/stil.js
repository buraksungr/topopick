// Harita, önizleme ve çıktıların ortak görünümü: katmanlar, renkler, kalınlık ve yazı tipi. Seçim tarayıcıda saklanır.
import { labelSpots } from './geo.js';
import { t, pct } from './i18n.js';

/** Yazı tipleri: hepsi OFL lisanslı, Türkçe karakterleri tam. file: assets/fonts içindeki ad (normal, kalın) */
export const FONTS = {
  instrument: { family: 'Instrument Sans', file: ['InstrumentSans-Regular', 'InstrumentSans-SemiBold'] },
  barlow: { family: 'Barlow Condensed', file: ['BarlowCondensed-Regular', 'BarlowCondensed-Bold'] },
  poppins: { family: 'Poppins', file: ['Poppins-Regular', 'Poppins-Bold'] },
  ptserif: { family: 'PT Serif', file: ['PT_Serif-Web-Regular', 'PT_Serif-Web-Bold'] },
  plexmono: { family: 'IBM Plex Mono', file: ['IBMPlexMono-Regular', 'IBMPlexMono-Bold'] }
};
export const fontURL = (id, bold) => new URL(`../assets/fonts/${FONTS[id].file[bold ? 1 : 0]}.ttf`, import.meta.url).href;
export const FACE = (id, bold) => `tp-${id}-${bold ? 'b' : 'n'}`;
/** MapLibre stiline eklenen yazı tipleri */
export const mapFaces = () => Object.fromEntries(Object.keys(FONTS).flatMap(id => [0, 1].map(b => [FACE(id, b), fontURL(id, b)])));
const faces = {};
/** Yazı tipini canvas için yükler: indirilen PDF'e gömülen dosyanın aynısı */
export const useFont = id => faces[id] ||= Promise.all([0, 1].map(b => new FontFace(FACE(id, b), `url("${fontURL(id, b)}")`).load().then(f => document.fonts.add(f)))).catch(e => { delete faces[id]; throw e; });
/** Tuval için CSS font yazımı. 'arial': seçilen font bilgisayarda kurulu değilken DWG ve DXF'in kullandığı font */
export const fontCSS = (id, bold, px) => id === 'arial' ? `${bold ? 'bold ' : ''}${px}px Arial, sans-serif` : `${px}px ${FACE(id, bold)}, sans-serif`;
let pen;
/** Yazının mm genişliği (boy punto) */
export function textWidth(s, pt, id, bold) {
  if (typeof document === 'undefined') return s.length * pt * .19;
  pen ||= document.createElement('canvas').getContext('2d'); pen.font = fontCSS(id, bold, 100); return pen.measureText(s).width / 100 * pt * .3528;
}

// ---- seçimler ----
export const defaults = () => ({ base: { on: true, op: 1 }, lines: { on: true, op: .9, color: null, w: 1 }, labels: { on: true, color: null, bold: false, font: 'instrument' } });
const KEY = 'tp-stil', HEX = /^#[0-9a-f]{6}$/i;
/** Kayıttan yalnızca geçerli değerleri alır */
export function readStyle(s) {
  const d = defaults(), n = (v, a, b, e) => Number.isFinite(v) ? Math.max(a, Math.min(b, v)) : e;
  for (const k in d) { const q = s?.[k]; if (!q) continue; if (typeof q.on === 'boolean') d[k].on = q.on; if ('op' in d[k]) d[k].op = n(q.op, .1, 1, d[k].op); if ('color' in d[k] && HEX.test(q.color)) d[k].color = q.color.toUpperCase(); }
  d.lines.w = n(s?.lines?.w, .5, 4, 1); d.labels.bold = s?.labels?.bold === true; if (Object.hasOwn(FONTS, s?.labels?.font)) d.labels.font = s.labels.font; return d;
}
export const style = (() => { try { return readStyle(JSON.parse(localStorage.getItem(KEY))); } catch { return defaults(); } })();
export function setStyle(fn) { fn(style); try { localStorage.setItem(KEY, JSON.stringify(style)); } catch { /* kayıt kapalı olabilir */ } dispatchEvent(new Event('tp-stil')); }

/** Rengin beyaz zemindeki görünümü (op: opaklık) */
export const mix = (h, op) => '#' + [1, 3, 5].map(i => Math.round(255 + (parseInt(h.slice(i, i + 2), 16) - 255) * op).toString(16).padStart(2, '0')).join('').toUpperCase();

/** Ortak denetimler. el içine çizer; auto(): seçilmemiş renklerin ekrandaki karşılığı */
export function styleControls(el, auto = () => ({ lines: '#1A1A1A', labels: '#1A1A1A' })) {
  const draw = () => {
    const s = style, a = auto(), head = (k, name, color) => `<div class="lay ${color ? '' : 'nocol'}"><input type="checkbox" data-s="${k}.on" id="st-${k}" ${s[k].on ? 'checked' : ''}><label for="st-${k}">${name}</label>${color ? `<input type="color" data-s="${k}.color" value="${(s[k].color || a[k]).toLowerCase()}" aria-label="${t('l_color', { n: name })}">` : ''}</div>`;
    const range = (key, name, v, min, max, step, out) => `<label class="row sl"><span>${name}</span><input type="range" data-s="${key}" min="${min}" max="${max}" step="${step}" value="${v}"><output>${out}</output></label>`;
    el.innerHTML = `<div class="grp">${head('base', t('st_base'))}${range('base.op', t('opacity'), s.base.op * 100, 10, 100, 1, pct(s.base.op * 100))}</div>
      <div class="grp">${head('lines', t('st_lines'), true)}${range('lines.op', t('opacity'), s.lines.op * 100, 10, 100, 1, pct(s.lines.op * 100))}${range('lines.w', t('weight'), s.lines.w, .5, 4, .1, s.lines.w + '×')}</div>
      <div class="grp">${head('labels', t('st_labels'), true)}<label class="row sel"><span>${t('font')}</span><select data-s="labels.font">${Object.entries(FONTS).map(([k, f]) => `<option value="${k}" ${k === s.labels.font ? 'selected' : ''}>${f.family}</option>`).join('')}</select></label>
      <label class="row sel"><span>${t('weight')}</span><select data-s="labels.bold"><option value="">${t('w_normal')}</option><option value="1" ${s.labels.bold ? 'selected' : ''}>${t('w_bold')}</option></select></label></div><button type="button" class="plain" data-reset>${t('reset')}</button>`;
  };
  el.oninput = e => {
    const key = e.target.dataset.s; if (!key) return; const [k, p] = key.split('.'), i = e.target, v = i.type === 'checkbox' ? i.checked : p === 'op' ? i.value / 100 : p === 'w' ? +i.value : p === 'bold' ? !!i.value : p === 'color' ? i.value.toUpperCase() : i.value;
    if (i.type === 'range') i.nextElementSibling.textContent = p === 'op' ? pct(+i.value) : v + '×'; setStyle(s => { s[k][p] = v; });
  };
  el.onclick = e => { if (e.target.matches('[data-reset]')) { setStyle(s => Object.assign(s, defaults())); draw(); } };
  draw(); return draw;
}

// ---- yazı yerleşimi (önizleme, PDF, JPEG, DWG ve DXF aynı listeyi kullanır) ----
const PT = [12, 11, 9, 9, 8, 7.5, 7.5];
/** Kot yazıları ve yer adları. Konum metre, rot radyan, pt: uzun kenar 250 mm iken punto. Üst üste binen yazı elenir. */
export function mapTexts(S, st = style, withNames = true) {
  const { area } = S, u = area.size / 250, { font, bold } = st.labels, out = [], used = [];
  const add = (o, w) => { const h = o.pt * .3528 * u, c = Math.cos(o.rot), s = Math.sin(o.rot), n = Math.max(1, Math.ceil(w / h)), P = []; for (let i = 0; i <= n; i++) { const k = (i / n - .5) * w; P.push([o.x + c * k, o.y + s * k]); }
    if (P.some(([x, y]) => Math.abs(x) > area.hw - h * .6 || Math.abs(y) > area.hh - h * .6 || used.some(q => Math.hypot(q[0] - x, q[1] - y) < (q[2] + h) * .62))) return false;
    for (const p of P) used.push([...p, h]); out.push({ ...o, w, sx: o.x - c * w / 2 + s * h * .34, sy: o.y - s * w / 2 - c * h * .34 }); return true; };
  if (st.lines.on && st.labels.on) for (const { p, rot, z } of labelSpots(S.contours, area.w, area.h)) { const text = String(z); add({ kot: true, text, x: p[0], y: p[1], z, rot, pt: 6.4 }, textWidth(text, 6.4, font, bold) * u); }
  if (!withNames || !st.labels.on) return out;
  const seen = []; let roads = 0;
  for (const n of [...(S.osm?.names || [])].sort((a, b) => a.rank - b.rank)) {
    const pt = n.pts ? 6 : n.peak ? 7.5 : PT[n.rank], w = textWidth(n.text, pt, font, bold) * u; let x = n.x, y = n.y, rot = 0;
    if (n.pts) {
      if (roads >= 70) break; const D = [0]; for (let i = 1; i < n.pts.length; i++) D.push(D[i - 1] + Math.hypot(n.pts[i][0] - n.pts[i - 1][0], n.pts[i][1] - n.pts[i - 1][1])); const len = D.at(-1); if (len < w * 1.05) continue;
      const at = s => { let i = 1; while (i < D.length - 1 && D[i] < s) i++; const k = (s - D[i - 1]) / (D[i] - D[i - 1] || 1), a = n.pts[i - 1], b = n.pts[i]; return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]; }, a = at(len / 2 - w / 2), b = at(len / 2 + w / 2), m = at(len / 2);
      if (Math.hypot(b[0] - a[0], b[1] - a[1]) < w * .96) continue; x = (a[0] + b[0]) / 4 + m[0] / 2; y = (a[1] + b[1]) / 4 + m[1] / 2; rot = Math.atan2(b[1] - a[1], b[0] - a[0]); if (rot > Math.PI / 2) rot -= Math.PI; if (rot <= -Math.PI / 2) rot += Math.PI;
    } else if (n.peak) y -= pt * .4 * u;
    if (seen.some(q => q[0] === n.text && Math.hypot(q[1] - x, q[2] - y) < area.size / 3)) continue; if (add({ text: n.text, x, y, rot, pt, peak: n.peak && [n.x, n.y] }, w)) { seen.push([n.text, x, y]); if (n.pts) roads++; }
  }
  return out;
}
