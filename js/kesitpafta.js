// Kesit paftalarının önizlemesi ve indirilmesi (PDF, PNG, JPEG, DWG)
import * as THREE from 'three';
import { t, num } from './i18n.js';
import { download } from './app.js';
import { style, styleControls, useFont } from './stil.js';
import { cutSection, sectionSheet, recorder } from './kesit3d.js';
import { sheetFile, newPDF, newCanvas, PAPERS } from './sheet.js';
import { preview, chips, CADFONT, fontLinks, cadFont } from './onizleme.js';
import { ringArea } from './geo.js';

const triangulate = rs => { const V = rs.map((r, i) => ((ringArea(r) > 0) === (i === 0) ? r : [...r].reverse()).map(p => new THREE.Vector2(...p))), all = V.flat(); return THREE.ShapeUtils.triangulateShape(V[0], V.slice(1)).map(f => f.map(i => [all[i].x, all[i].y])); };
/** cuts: [{name, a, b, dir}], which: açılışta seçili kesitin adı ya da 'all' */
export function previewSection(S, cuts, which, { fname }) {
  const o = { fmt: 'pdf', paper: 'A3', ex: 1, depth: 0, which }, made = new Map(), cad = () => o.fmt === 'dwg', chosen = () => o.which === 'all' ? cuts : cuts.filter(c => c.name === o.which);
  const sheets = (st = style) => chosen().map(c => { const key = c.name + o.depth; if (!made.has(key)) made.set(key, cutSection(S, { ...c, depth: o.depth || Infinity })); return { name: c.name, ...sectionSheet(S, made.get(key), { paper: o.paper, ex: o.ex, st, cuts }) }; });
  const list = async () => { await useFont(style.labels.font); const font = o.inst ? style.labels.font : 'arial', ps = sheets({ ...style, labels: { ...style.labels, font } }), all = []; let y = 0;
    for (const p of ps) { const g = recorder(p.sc, font, triangulate); p.draw(g); for (const e of g.list) all.push(e.pts ? { ...e, pts: e.pts.map(q => [q[0], q[1] - y]) } : { ...e, y: e.y - y }); y += p.H * p.sc / 1000 * 1.06; } // hepsi tek dosyada alt alta, her biri 1 birim = 1 metre
    return { p: ps[0], n: ps.length, W: Math.max(...ps.map(p => p.W * p.sc)), H: y * 1000 / 1.0, list: all, font }; };
  const page = async () => {
    if (cad()) { const [{ p, n, W, H, list: e, font }, c] = await Promise.all([list(), import('./cad.js')]); return { ...(n > 1 ? { W, H } : { W: p.W, H: p.H }), render: (cv, w, h) => c.drawEntities(cv, e, { font, bold: false }, w, h) }; }
    const ps = sheets(); if (ps.length === 1) return ps[0]; const gap = 14, H = ps.reduce((a, p) => a + p.H + gap, -gap), W = ps[0].W, k = 1600 / Math.max(W, H), cvs = []; for (const p of ps) { const g = await newCanvas(p.W, p.H, k * 1.5, style.labels.font); p.draw(g); cvs.push(g.canvas); }
    return { W, H, render: (cv, w, h) => { cv.width = w; cv.height = h; const g = cv.getContext('2d'); g.fillStyle = '#E9E6DE'; g.fillRect(0, 0, w, h); ps.forEach((p, i) => g.drawImage(cvs[i], 0, i * (p.H + gap) * h / H, w, p.H * h / H)); } };
  };
  return preview({
    title: t('cutsheet'), page,
    controls: `${cuts.length > 1 ? `<fieldset><legend>${t('section')}</legend>${chips('which', [...cuts.map(c => [c.name, `${c.name}-${c.name}’`]), ['all', t('allcuts')]], o.which)}</fieldset>` : ''}<fieldset><legend>${t('which')}</legend>${chips('fmt', [['pdf', 'PDF'], ['png', 'PNG'], ['jpeg', 'JPEG'], ['dwg', 'DWG']], o.fmt)}</fieldset><fieldset><legend>${t('paper')}</legend>${chips('paper', Object.keys(PAPERS).map(k => [k, k]), o.paper)}</fieldset>
      <fieldset><legend>${t('vex')}</legend>${chips('ex', [1, 1.5, 2, 3, 5].map(v => [v, num(v, 1) + '×']), o.ex)}</fieldset><fieldset><legend>${t('depthof')}</legend>${chips('depth', [[50, '50 m'], [100, '100 m'], [250, '250 m'], [0, t('all')]], o.depth)}</fieldset>
      ${CADFONT}<details class="more"><summary>${t('siteplan')}</summary><div data-style></div></details>`,
    bind(el, redraw) {
      const sync = () => { el.querySelector('[data-cad]').hidden = !cad(); fontLinks(el); }; styleControls(el.querySelector('[data-style]')); sync();
      el.addEventListener('input', e => { const { name, value, checked } = e.target; if (name === 'fmt' || name === 'paper' || name === 'which') o[name] = value; else if (name === 'ex' || name === 'depth') o[name] = +value; else if (name === 'inst') o.inst = checked; else return sync(); sync(); redraw(); });
    },
    async save() {
      const x = o.fmt === 'jpeg' ? 'jpg' : o.fmt, id = o.which === 'all' ? '' : '-' + o.which, n = fname(t('f_section') + id, x);
      if (!cad()) {
        const ps = sheets(); if (ps.length === 1) return download(await sheetFile(ps[0], o.fmt, style.labels.font, 5000), n);
        if (o.fmt === 'pdf') { await useFont(style.labels.font); const g = await newPDF(ps[0].W, ps[0].H, style.labels.font); ps.forEach((p, i) => { if (i) g.doc.addPage([p.W, p.H], 'l'); p.draw(g); }); return download(g.blob(), n); }
        const files = []; for (const p of ps) files.push({ name: fname(`${t('f_section')}-${p.name}`, x), data: new Uint8Array(await (await sheetFile(p, o.fmt, style.labels.font, 5000)).arrayBuffer()) });
        return download((await import('./zip.js')).zip(files), fname(t('f_section'), 'zip'), 'application/zip');
      }
      const { list: e } = await list(); download((await import('./dwg.js')).writeDWG(e, cadFont(o.inst, false)), n, 'image/vnd.dwg');
    }
  });
}
