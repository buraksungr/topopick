import { makeLayers, nest, laserEntities, laserSVG, SHEETS } from './maketgeo.js';
import { writeDXF } from './cad.js';
import { t, num } from './i18n.js';
const SC = [200, 500, 1000, 2000, 5000, 10000, 20000], TH = [1, 1.5, 2, 3, 4, 5], n = v => num(v, 1);
export function openMaket({ S, panel, title, download, fname, busy }) {
  const dflt = SC.find(s => S.area.size * 1000 / s <= 480) || 20000, st = S.maket ||= { scale: dflt, thick: 2, sheet: '50 × 70 cm' }; let N = null, timer;
  const sel = (id, name, list, cur, f = v => v) => `<label><span class="lbl">${name}</span><select id="${id}">${list.map(v => `<option value="${v}" ${v === cur ? 'selected' : ''}>${f(v)}</option>`).join('')}</select></label>`;
  panel.innerHTML = `${title(t('maket'))}<div class="two">${sel('ms', t('scale'), SC, st.scale, v => '1:' + num(v))}${sel('mt', t('thick'), TH, st.thick, v => n(v) + ' mm')}</div>${sel('mb', t('board'), Object.keys(SHEETS), st.sheet)}
    <dl class="facts" id="mf"></dl><p class="err" id="me" hidden></p><div class="preview" id="mp" tabindex="0" role="group" aria-label="${t('maket')}"></div><div class="two"><button class="plain" id="mdxf">${t('getdxf')}</button><button class="plain" id="msvg">${t('getsvg')}</button></div>
    <p class="note">${t('mnote')}</p>`;
  const $ = s => panel.querySelector(s);
  const run = () => {
    const m = makeLayers(S.dem, st.scale, st.thick), err = $('#me'); N = m.layers.length ? nest(m, SHEETS[st.sheet]) : null;
    const bad = !N ? t('mmany', { n: m.count }) : N.over ? t('mover', { n: n(m.side / 10) }) : m.count < 3 ? t('mflat') : '';
    err.textContent = bad; err.hidden = !bad; const ok = N && !N.over; $('#mdxf').disabled = $('#msvg').disabled = !ok;
    $('#mf').innerHTML = `<dt>${t('msize')}</dt><dd>${n(m.W / 10)} × ${n(m.H / 10)} cm</dd><dt>${t('layer')}</dt><dd>${t('meach', { n: m.count, s: n(m.step) })}</dd><dt>${t('height')}</dt><dd>${n(m.count * st.thick / 10)} cm</dd>${ok ? `<dt>${t('boards')}</dt><dd><b>${N.sheets.length}</b></dd>` : ''}`;
    $('#mp').hidden = !ok; $('#mp').innerHTML = ok ? laserSVG(N, true) : ''; panel.dataset.ready = '1';
  };
  panel.onchange = e => { if (e.target.id === 'ms') st.scale = +e.target.value; if (e.target.id === 'mt') st.thick = +e.target.value; if (e.target.id === 'mb') st.sheet = e.target.value; clearTimeout(timer); timer = setTimeout(run, 20); };
  $('#mdxf').onclick = e => busy(e.currentTarget, () => download(writeDXF(laserEntities(N)), fname(`${t('f_maket')}-1-${st.scale}`, 'dxf'), 'image/vnd.dxf'));
  $('#msvg').onclick = e => busy(e.currentTarget, () => download(laserSVG(N), fname(`${t('f_maket')}-1-${st.scale}`, 'svg'), 'image/svg+xml')); run();
  return { close() { clearTimeout(timer); } };
}
