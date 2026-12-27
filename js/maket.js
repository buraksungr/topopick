import { makeLayers, nest, laserEntities, laserSVG, SHEETS } from './maketgeo.js';
import { writeDXF } from './cad.js';
const SC = [200, 500, 1000, 2000, 5000, 10000, 20000], TH = [1, 1.5, 2, 3, 4, 5], n = v => v.toLocaleString('tr-TR', { maximumFractionDigits: 1 });
export function openMaket({ S, panel, title, download, fname, busy }) {
  const dflt = SC.find(s => S.area.size * 1000 / s <= 480) || 20000, st = S.maket ||= { scale: dflt, thick: 2, sheet: '50 × 70 cm' }; let N = null, timer;
  const sel = (id, name, list, cur, f = v => v) => `<label><span class="lbl">${name}</span><select id="${id}">${list.map(v => `<option value="${v}" ${v === cur ? 'selected' : ''}>${f(v)}</option>`).join('')}</select></label>`;
  panel.innerHTML = `${title('Maket modu')}<div class="two">${sel('ms', 'Ölçek', SC, st.scale, v => '1:' + v.toLocaleString('tr-TR'))}${sel('mt', 'Karton kalınlığı', TH, st.thick, v => n(v) + ' mm')}</div>${sel('mb', 'Tabaka boyutu', Object.keys(SHEETS), st.sheet)}
    <dl class="facts" id="mf"></dl><p class="err" id="me" hidden></p><div class="preview" id="mp"></div><div class="two"><button class="plain" id="mdxf">DXF indir</button><button class="plain" id="msvg">SVG indir</button></div>
    <p class="note">Kırmızı KES, mavi HIZA (üst katmanın yeri), yeşil NUMARA. Birim mm. 1 numara en alttadır.</p>`;
  const $ = s => panel.querySelector(s);
  const run = () => {
    const m = makeLayers(S.dem, st.scale, st.thick), err = $('#me'); N = m.layers.length ? nest(m, SHEETS[st.sheet]) : null;
    const bad = !N ? `Bu ölçekte ${m.count} katman çıkıyor. Daha küçük ölçek ya da daha kalın karton seç.` : N.over ? `Maket ${n(m.side / 10)} cm, tabakaya sığmıyor. Daha küçük ölçek ya da daha büyük tabaka seç.` : m.count < 3 ? 'Bu ölçekte arazi neredeyse düz kalıyor. Daha ince karton ya da daha büyük ölçek seç.' : '';
    err.textContent = bad; err.hidden = !bad; const ok = N && !N.over; $('#mdxf').disabled = $('#msvg').disabled = !ok;
    $('#mf').innerHTML = `<dt>Maket boyu</dt><dd>${n(m.side / 10)} × ${n(m.side / 10)} cm</dd><dt>Katman</dt><dd>${m.count}, her biri ${n(m.step)} m</dd><dt>Yükseklik</dt><dd>${n(m.count * st.thick / 10)} cm</dd>${ok ? `<dt>Tabaka sayısı</dt><dd><b>${N.sheets.length}</b></dd>` : ''}`;
    $('#mp').hidden = !ok; $('#mp').innerHTML = ok ? laserSVG(N, true) : ''; panel.dataset.ready = '1';
  };
  panel.onchange = e => { if (e.target.id === 'ms') st.scale = +e.target.value; if (e.target.id === 'mt') st.thick = +e.target.value; if (e.target.id === 'mb') st.sheet = e.target.value; clearTimeout(timer); timer = setTimeout(run, 20); };
  $('#mdxf').onclick = e => busy(e.currentTarget, () => download(writeDXF(laserEntities(N)), fname(`maket-1-${st.scale}`, 'dxf'), 'image/vnd.dxf'));
  $('#msvg').onclick = e => busy(e.currentTarget, () => download(laserSVG(N), fname(`maket-1-${st.scale}`, 'svg'), 'image/svg+xml')); run();
  return { close() { clearTimeout(timer); } };
}
