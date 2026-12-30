// A-A' kesit paftasının önizlemesi ve indirilmesi (PDF, PNG, JPEG, DWG)
import * as THREE from 'three';
import { t, num } from './i18n.js';
import { download } from './app.js';
import { style, styleControls, useFont } from './stil.js';
import { cutSection, sectionSheet, recorder } from './kesit3d.js';
import { sheetFile, PAPERS } from './sheet.js';
import { preview, chips, CADFONT, fontLinks, cadFont } from './onizleme.js';
import { ringArea } from './geo.js';

const triangulate = rs => { const V = rs.map((r, i) => ((ringArea(r) > 0) === (i === 0) ? r : [...r].reverse()).map(p => new THREE.Vector2(...p))), all = V.flat(); return THREE.ShapeUtils.triangulateShape(V[0], V.slice(1)).map(f => f.map(i => [all[i].x, all[i].y])); };
export function previewSection(S, cut, { fname }) {
  const o = { fmt: 'pdf', paper: 'A3', ex: 1, depth: 0 }; let P = null, key = ''; const cad = () => o.fmt === 'dwg';
  const sheet = (st = style) => { if (key !== o.depth + '') { P = cutSection(S, { ...cut, depth: o.depth || Infinity }); key = o.depth + ''; } return sectionSheet(S, P, { paper: o.paper, ex: o.ex, st }); };
  const list = async () => { await useFont(style.labels.font); const font = o.inst ? style.labels.font : 'arial', p = sheet({ ...style, labels: { ...style.labels, font } }), g = recorder(p.sc, font, triangulate); p.draw(g); return { p, list: g.list, font }; };
  const page = async () => { if (!cad()) return sheet(); const [{ p, list: e, font }, c] = await Promise.all([list(), import('./cad.js')]); return { W: p.W, H: p.H, render: (cv, w, h) => c.drawEntities(cv, e, { font, bold: false }, w, h) }; };
  return preview({
    title: t('sec3'), page,
    controls: `<fieldset><legend>${t('which')}</legend>${chips('fmt', [['pdf', 'PDF'], ['png', 'PNG'], ['jpeg', 'JPEG'], ['dwg', 'DWG']], o.fmt)}</fieldset><fieldset><legend>${t('paper')}</legend>${chips('paper', Object.keys(PAPERS).map(k => [k, k]), o.paper)}</fieldset>
      <fieldset><legend>${t('vex')}</legend>${chips('ex', [1, 1.5, 2, 3, 5].map(v => [v, num(v, 1) + '×']), o.ex)}</fieldset><fieldset><legend>${t('depthof')}</legend>${chips('depth', [[50, '50 m'], [100, '100 m'], [250, '250 m'], [0, t('all')]], o.depth)}</fieldset>
      ${CADFONT}<details class="more"><summary>${t('siteplan')}</summary><div data-style></div></details>`,
    bind(el, redraw) {
      const sync = () => { el.querySelector('[data-cad]').hidden = !cad(); fontLinks(el); }; styleControls(el.querySelector('[data-style]')); sync();
      el.addEventListener('input', e => { const { name, value, checked } = e.target; if (name === 'fmt' || name === 'paper') o[name] = value; else if (name === 'ex' || name === 'depth') o[name] = +value; else if (name === 'inst') o.inst = checked; else return sync(); sync(); redraw(); });
    },
    async save() {
      const n = fname(t('f_section'), o.fmt === 'jpeg' ? 'jpg' : o.fmt); if (!cad()) return download(await sheetFile(sheet(), o.fmt, style.labels.font, 5000), n);
      const { list: e } = await list(); download((await import('./dwg.js')).writeDWG(e, cadFont(o.inst, false)), n, 'image/vnd.dwg');
    }
  });
}
