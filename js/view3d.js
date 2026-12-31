// 3D ekranı: ayarlar, bina/ağaç düzenleme, render ve .dae indirme.
import { Model3D, LAYERS, DEFAULTS, seedTrees, treeSize, cleanRing } from './scene3d.js';
import { toast, download } from './app.js';
import { busy, fileName } from './map.js';
import { GREY, sources, newPDF } from './sheet.js';
import { FACE, useFont } from './stil.js';
import { insideCut, freeName } from './kesit3d.js';
import { t, num, pct } from './i18n.js';
import { gpu, slowGPU, maxPixels, capSize } from './net.js';
const host = document.querySelector('#view3d'), KEY = 'tp-3d', FLOOR = 3;
const load = () => { const d = DEFAULTS(); try { const s = JSON.parse(localStorage.getItem(KEY)); if (s) { if (s.v !== 2) { delete s.beyaz; delete s.suns; delete s.sun; delete s.shadow; } /* v2: beyaz maket ve ışık varsayılanları değişti */ for (const k of ['mode', 'shadow', 'taban', 'golge']) if (s[k] != null) d[k] = s[k]; if (typeof s.mono?.on === 'boolean' && /^#[0-9a-f]{6}$/i.test(s.mono.color)) d.mono = { on: s.mono.on, color: s.mono.color }; if (s.suns) Object.assign(d.suns, s.suns); else if (s.sun != null) d.suns.renkli = d.suns.beyaz = [s.sun, s.alt]; [d.sun, d.alt] = d.suns[d.mode]; for (const m of ['gercekci', 'renkli', 'beyaz']) for (const k of LAYERS) Object.assign(d[m][k], s[m]?.[k]); } } catch { /* bozuk kayıt: varsayılan */ } return d; };

export async function open3D(S) {
  const card = gpu(); if (!card) return toast(t('nogl')); if (slowGPU(card)) toast(t('slowgl'));
  const fname = (what, ext) => fileName(S, what, ext);
  const set = load(), save = () => { try { localStorage.setItem(KEY, JSON.stringify({ ...set, v: 2, ex: undefined, duz: undefined })); } catch { /* kayıt kapalı */ } };
  const rel = (S.dem.max - S.dem.min) / S.area.size; set.ex = S.ex3d ??= S.setGap || S.area.local ? 1 : rel < .04 ? 2 : rel < .09 ? 1.5 : 1;
  const cap = maxPixels(), fits = (w, h) => capSize(w, h, cap), own = fits(...[S.area.w, S.area.h].map(v => Math.round(3840 * v / S.area.size / 2) * 2)), sizes = [[3840, 2160], [3200, 3200], [2400, 3200], ...(cap < Infinity ? [] : [[6000, 3375]])].map(q => fits(...q)); // telefonda en çok 4K: büyük render sekmeyi kapatıyor
  S.model ||= { buildings: S.osm ? [...S.osm.buildings] : [], trees: seedTrees(S) }; const undo = [];
  host.innerHTML = `<div class="top"><button class="btn" id="b3"><span class="arrow" aria-hidden="true">←</span> ${t(S.area.local ? 'plan' : 'map')}</button><div class="seg" role="group" aria-label="${t('look')}"><button data-mode="gercekci">${t('m_real')}</button><button data-mode="renkli">${t('m_soft')}</button><button data-mode="beyaz">${t('m_white')}</button></div></div>
  ${S.area.local ? '' : `<details class="ref" hidden ${innerWidth > 900 && innerHeight > 500 ? 'open' : ''}><summary>${t('satref')}</summary><canvas width="336" height="336"></canvas><p>EOxCloudless https://cloudless.eox.at by EOX IT Services GmbH (Contains modified Copernicus Sentinel data 2016 &amp; 2017)</p></details>`}
  <div class="shot" aria-hidden="true"><span>${t('shot')}</span></div><div class="tip" hidden></div><div class="rub" hidden></div><div id="marks"></div>
  <aside class="p3" aria-label="${t('go3d')}">
    <div class="p-title">${t('model3d')}</div>
    <nav class="jump" aria-label="${t('menus')}">${[...(S.setGap ? [['arazi3', t('terrain')]] : []), ['kesit3', t('t_kesit')], ['isik3', t('light')], ['duzen3', t('edit')], ['katman3', t('layers')]].map(([k, n]) => `<button type="button" data-jump="${k}">${n}</button>`).join('')}</nav>
    <fieldset><legend>${t('rsize')}</legend><div class="rs"><select id="rs" aria-label="${t('rsize')}"><option value="${own}">${t('arearatio')}</option>${sizes.map(([w, h]) => `<option value="${w},${h}">${w} × ${h}</option>`).join('')}</select><button class="plain" id="dae">SketchUp .dae</button></div></fieldset>
    <button class="btn" id="kaydet" aria-expanded="false" aria-controls="save">${t('save')} <span class="arrow" aria-hidden="true">↓</span></button><div class="fmt" id="save" hidden><button data-img="png"><b>PNG</b><span>${t('png_s')}</span></button><button data-img="jpeg"><b>JPEG</b><span>${t('white_s')}</span></button><button data-img="pdf"><b>PDF</b><span>${t('white_s')}</span></button></div><p class="note" id="prog" hidden></p>
    <label class="row chk"><input type="checkbox" id="topo" checked><span>${t('topo')}</span></label><p class="note" id="duzn" hidden>${t('flatnote')}</p>
    <div class="two"><label class="row chk"><input type="checkbox" id="egri"><span>${t('clines')}</span></label><label class="row chk"><input type="checkbox" id="taban"><span>${t('base')}</span></label></div>
    ${S.setGap ? `<details id="arazi3" open><summary>${t('terrain')}</summary><div>${S.gapControl()}</div></details>` : ''}
    <details id="kesit3" open><summary>${t('section')}</summary><div>
      <button class="btn kes" data-tool="kesit">${t('t_kesit')} <span class="arrow" aria-hidden="true">+</span></button><ul id="cutl"></ul>
      <button class="btn" id="cutp" hidden>${t('cutsheet')} <span class="arrow" aria-hidden="true">→</span></button><p class="note">${t('cutnote')}</p></div></details>
    <fieldset><legend>${t('camera')}</legend><div class="two"><button class="plain" data-view="kus">${t('v_kus')}</button><button class="plain" data-view="kirkbes">45°</button><button class="plain" data-view="alcak">${t('v_alcak')}</button><button class="plain" data-view="genel">${t('v_genel')}</button></div></fieldset>
    <details id="isik3" open><summary>${t('light')}</summary><div>
      <label class="row chk"><input type="checkbox" id="golge"><span>${t('shadows')}</span></label>
      ${[['sun', t('sun'), 0, 359, 1], ['alt', t('alt'), 8, 85, 1], ['shadow', t('shadow'), 0, 100, 1], ['ex', t('vex'), 1, 4, .1], ['az', t('rot'), 0, 359, 1], ['tilt', t('tilt'), 3, 89, 1]].map(([k, n, a, b, s]) => `<label class="row sl"><span>${n}</span><input type="range" data-r="${k}" min="${a}" max="${b}" step="${s}"><output></output></label>`).join('')}</div></details>
    <details id="duzen3" open><summary>${t('edit')}</summary><div>
      <div class="two"><button class="plain" data-tool="sec">${t('t_sec')}</button><button class="plain" data-tool="kutu">${t('t_kutu')}</button><button class="plain" data-tool="bina">${t('t_bina')}</button><button class="plain" data-tool="agac">${t('t_agac')}</button><button class="plain" data-tool="silgi">${t('t_silgi')}</button><button class="plain" id="undo" disabled>${t('undo')}</button></div>
      <p id="cnt" role="status">${t('nsel', { n: 0 })}</p>
      <label class="row" id="katrow"><span>${t('floors')}</span><input type="number" id="kat" min="1" max="120" value="4" placeholder="–" style="width:84px"></label>
      <div class="two"><button class="plain" id="del" disabled>${t('del')}</button><button class="plain" id="clr" disabled>${t('clearsel')}</button></div>
      <label class="row sl"><span>${t('brush')}</span><input type="range" id="brush" min="1" max="10" step="1" value="4"><output></output></label>
      <p class="note">${t('editnote', { n: FLOOR })}</p></div></details>
    <details id="katman3" open><summary>${t('layers')}</summary><div><div class="mono"><label class="row chk"><input type="checkbox" id="mono"><span>${t('mono')}</span></label><input type="color" id="monoc" aria-label="${t('monoc')}"></div><div id="lays"></div></div></details>
    <p class="note">${t(S.area.local ? 'plancred' : 'rnote')}</p>
  </aside>`;
  host.hidden = false; const $ = s => host.querySelector(s), $$ = s => host.querySelectorAll(s);
  let M; try { M = new Model3D(host, S, set); } catch (e) { host.hidden = true; host.innerHTML = ''; throw e; }
  M.asp = S.area.w / S.area.h; if (new URLSearchParams(location.search).has('test')) window.__m = M;
  const p3 = $('.p3'), pad = () => innerWidth <= 700 ? M.setPad(0, p3.offsetHeight, $('.top').offsetTop + $('.top').offsetHeight - 6) : M.setPad(p3.offsetWidth + 24, 0); M.onframe = f => Object.assign($('.shot').style, { width: f.w + 'px', height: f.h + 'px', left: f.x - f.w / 2 + 'px', top: f.y - f.h / 2 + 'px' }); pad(); M.view('genel');
  $$('[data-jump]').forEach(b => b.onclick = () => { const d = $('#' + b.dataset.jump); d.open = true; p3.scrollTo({ top: d.offsetTop - $('.jump').offsetHeight + 1, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); });
  $('#rs').onchange = e => { const [w, h] = e.target.value.split(',').map(Number); M.setAspect(w / h); }; addEventListener('resize', pad);

  // --- ayarlar
  const fmt = { sun: v => v + '°', alt: v => v + '°', shadow: v => pct(+v), ex: v => num(+v, 1) + '×', az: v => v + '°', tilt: v => v + '°' };
  const sync = () => { const [az, tilt] = M.angles(); $$('[data-r]').forEach(i => { const k = i.dataset.r, v = k === 'az' ? az : k === 'tilt' ? tilt : set[k]; i.value = v; i.nextElementSibling.textContent = fmt[k](v); }); }; M.onview = sync;
  let exT; $$('[data-r]').forEach(i => i.oninput = () => { const k = i.dataset.r, v = +i.value; if (k === 'az') M.turn(v, 90 - M.angles()[1]); else if (k === 'tilt') M.turn(M.angles()[0], 90 - v); else { set[k] = v; if (k === 'ex') { S.ex3d = v; clearTimeout(exT); exT = setTimeout(() => M.relief(), 60); } else M.light(); set.suns[set.mode] = [set.sun, set.alt]; save(); } i.nextElementSibling.textContent = fmt[k](v); });
  $$('[data-view]').forEach(b => b.onclick = () => M.view(b.dataset.view));
  const lays = () => {
    $$('[data-mode]').forEach(b => b.setAttribute('aria-pressed', b.dataset.mode === set.mode)); $('#egri').checked = M.colors.egri.visible; $('#taban').checked = set.taban; $('#golge').checked = set.golge; $('#mono').checked = set.mono.on; $('#monoc').value = set.mono.color;
    $('#lays').innerHTML = LAYERS.map(k => { const n = t('l_' + k), l = M.colors[k]; return `<div class="lay" data-l="${k}"><input type="checkbox" ${l.visible ? 'checked' : ''} aria-label="${t('l_show', { n })}"><input type="color" value="${l.color.toLowerCase()}" aria-label="${t('l_color', { n })}"><span>${n}</span><input type="range" min="0" max="100" value="${l.opacity * 100}" aria-label="${t('l_op', { n })}"></div>`; }).join('') + `<button class="plain" id="reset">${t('reset')}</button>`;
    $('#reset').onclick = () => { const d = DEFAULTS(); set[set.mode] = d[set.mode]; set.suns[set.mode] = d.suns[set.mode]; Object.assign(set, { sun: d.suns[set.mode][0], alt: d.suns[set.mode][1], shadow: d.shadow, taban: d.taban, golge: d.golge, mono: d.mono }); save(); lays(); sync(); M.light(); M.style(); };
  };
  let stT; $('#lays').oninput = e => { const l = M.colors[e.target.closest('[data-l]').dataset.l]; if (e.target.type === 'checkbox') { l.visible = e.target.checked; $('#egri').checked = M.colors.egri.visible; } else if (e.target.type === 'color') l.color = e.target.value; else l.opacity = e.target.value / 100; save(); clearTimeout(stT); stT = setTimeout(() => M.style(), 40); };
  $$('[data-mode]').forEach(b => b.onclick = () => { set.mode = b.dataset.mode; [set.sun, set.alt] = set.suns[set.mode]; save(); lays(); M.setMode(); sync(); }); lays(); sync();
  $('#egri').onchange = e => { M.colors.egri.visible = e.target.checked; save(); lays(); M.vis(); M.touch(); }; $('#taban').onchange = e => { set.taban = e.target.checked; save(); M.vis(); M.touch(); };
  $('#topo').onchange = e => { set.duz = !e.target.checked; $('#duzn').hidden = !set.duz; $('#egri').disabled = $('[data-r=ex]').disabled = set.duz; M.relief(); place(); }; // kaydedilmez: her açılış araziyle başlar
  S.bindGap?.(p3, () => { M.relief(); place(); });
  $('#golge').onchange = e => { set.golge = e.target.checked; save(); M.light(); }; $('#mono').onchange = e => { set.mono.on = e.target.checked; save(); M.style(); }; $('#monoc').oninput = e => { set.mono = { on: true, color: e.target.value }; $('#mono').checked = true; save(); clearTimeout(stT); stT = setTimeout(() => M.style(), 40); };

  // --- düzenleme
  let tool = null, draft = [], paint = false, last = null, box = null, cutFrom = null; const cv = M.r.domElement, tip = $('.tip'), rub = $('.rub'), D = S.model;
  const snap = () => { undo.push({ buildings: D.buildings, trees: D.trees }); if (undo.length > 60) undo.shift(); $('#undo').disabled = false; };
  const radius = () => S.area.size * $('#brush').value / 200, bl = () => $('#brush').parentElement.querySelector('output').textContent = Math.round(radius()) + ' m'; $('#brush').oninput = bl; bl();
  const pickTool = n => { tool = tool === n ? null : n; draft = []; M.setDraft([]); choose(tool === 'bina' || tool === 'agac' || tool === 'silgi' ? [] : M.sel); $$('[data-tool]').forEach(b => b.setAttribute('aria-pressed', b.dataset.tool === tool)); tip.hidden = !tool; if (tool) hint(); cv.style.cursor = tool ? 'crosshair' : ''; const nav = !tool || tool === 'sec'; M.ctl.mouseButtons.LEFT = nav ? 0 : -1; M.ctl.touches.ONE = nav ? 0 : -1; };
  $$('[data-tool]').forEach(b => b.onclick = () => pickTool(b.dataset.tool));
  const hint = () => tip.textContent = (M.sel.size ? t('nsel', { n: num(M.sel.size) }) + '. ' : '') + t('i_' + tool);
  const floors = o => Math.max(1, Math.round((o.h - (o.base || 0)) / FLOOR));
  function choose(list) {
    M.select(list); const n = M.sel.size, F = new Set([...M.sel].filter(o => o.rings).map(floors)), kat = $('#kat'); $('#del').disabled = $('#clr').disabled = !n; $('#cnt').textContent = t('nsel', { n: num(n) }); if (tool) hint();
    if (F.size) kat.value = F.size === 1 ? [...F][0] : ''; else kat.value ||= 4; // farklı katlar seçiliyse boş kalır, yazılan sayı hepsine uygulanır
  }
  const toggle = o => { if (!o) return; const s = new Set(M.sel); if (!s.delete(o)) s.add(o); choose(s); };
  const changed = (b, tr) => { if (b) M.buildings(); if (tr) M.trees(); };
  const remove = () => { const s = M.sel; if (!s.size) return; snap(); const b = D.buildings.filter(o => !s.has(o)), tr = D.trees.filter(o => !s.has(o)), cb = b.length < D.buildings.length, ct = tr.length < D.trees.length; if (cb) D.buildings = b; if (ct) D.trees = tr; choose([]); changed(cb, ct); }; $('#del').onclick = remove; $('#clr').onclick = () => choose([]);
  const back = () => { const u = undo.pop(); if (!u) return; const b = u.buildings !== D.buildings, t = u.trees !== D.trees; Object.assign(D, u); choose([]); changed(b, t); $('#undo').disabled = !undo.length; }; $('#undo').onclick = back;
  $('#kat').onchange = e => { const v = Math.max(1, Math.min(120, Math.round(+e.target.value) || 1)); e.target.value = v; const s = M.sel, next = new Set(s); if (!D.buildings.some(b => s.has(b))) return; snap(); D.buildings = D.buildings.map(b => { if (!s.has(b)) return b; const n = { ...b, h: v * FLOOR + (b.base || 0) }; next.delete(b); next.add(n); return n; }); M.sel = next; M.buildings(); };
  const finish = () => { const r = cleanRing(draft, S.area), fl = Math.max(1, Math.min(120, Math.round(+$('#kat').value) || 1)); draft = []; M.setDraft([]); if (!r) return toast(t('smallb')); snap(); const b = { rings: [r], h: fl * FLOOR, base: 0 }; D.buildings = [...D.buildings, b]; M.buildings(); choose([b]); tip.textContent = t('added', { n: fl }); };
  const brush = p => {
    if (!p) return; const R = radius(); if (last && Math.hypot(p[0] - last[0], p[1] - last[1]) < R * .35) return; last = p;
    if (tool === 'silgi') { const k = D.trees.filter(t => Math.hypot(t.x - p[0], t.y - p[1]) > R); if (k.length !== D.trees.length) { D.trees = k; M.trees(); } return; }
    const s = treeSize(S.area), near = D.trees.filter(t => Math.hypot(t.x - p[0], t.y - p[1]) < R + s * 2), add = []; for (let i = 0; i < 40 && add.length < 14; i++) { const a = Math.random() * 6.283, r = Math.sqrt(Math.random()) * R, x = p[0] + Math.cos(a) * r, y = p[1] + Math.sin(a) * r; if (Math.abs(x) < S.area.hw && Math.abs(y) < S.area.hh && ![...near, ...add].some(t => Math.hypot(t.x - x, t.y - y) < s * 1.7)) add.push({ x, y, s: s * (.75 + Math.random() * .5) }); }
    if (add.length) { D.trees = [...D.trees, ...add]; M.trees(); }
  };
  let down = null;
  cv.addEventListener('pointerdown', e => { if (!e.isPrimary) { box = down = null; rub.hidden = true; } /* ikinci parmak: kutu değil, yakınlaştırma */ if (!e.isPrimary || e.button) return; down = [e.clientX, e.clientY]; if (tool === 'kesit') { const p = M.ground(e, true); if (p) { cutFrom = { p, i: -1 }; M.hold = true; try { cv.setPointerCapture(e.pointerId); } catch { /* sentetik olay */ } } return; } if (tool === 'kutu') { box = down; try { cv.setPointerCapture(e.pointerId); } catch { /* sentetik olay */ } } if (tool === 'agac' || tool === 'silgi') { snap(); paint = true; last = null; M.hold = true; try { cv.setPointerCapture(e.pointerId); } catch { /* sentetik olay */ } brush(M.ground(e)); } });
  cv.addEventListener('pointermove', e => { if (cutFrom) { const p = e.isPrimary && M.ground(e, true), q = cutFrom.p; if (p && Math.hypot(p[0] - q[0], p[1] - q[1]) > S.area.size / 50) { if (cutFrom.i < 0) { cutFrom.i = S.cuts.length; S.cuts = [...S.cuts, { name: freeName(S.cuts), a: q, b: p, dir: 1 }]; S.cutSel = cutFrom.i; } setCut({ ...S.cuts[cutFrom.i], b: p }); } } else if (paint) brush(M.ground(e)); else if (box && e.isPrimary) { const [x, y] = box, far = Math.hypot(e.clientX - x, e.clientY - y) > 6, o = host.getBoundingClientRect(); rub.hidden = !far; Object.assign(rub.style, { left: Math.min(x, e.clientX) - o.left + 'px', top: Math.min(y, e.clientY) - o.top + 'px', width: Math.abs(e.clientX - x) + 'px', height: Math.abs(e.clientY - y) + 'px' }); } else if (tool === 'bina' && draft.length) { const p = M.ground(e); if (p) M.setDraft([...draft, p]); } });
  const up = e => {
    if (cutFrom) { const { i } = cutFrom; cutFrom = null; M.hold = false; M.touch(true); down = null; if (i >= 0) { const c = S.cuts[i]; if (!insideCut(S.area, c.a, c.b)) { dropCut(i); toast(t('cutout')); } else pickTool('kesit'); } return; }
    if (box && e.isPrimary) { const a = box, drag = !rub.hidden; box = null; rub.hidden = true; if (drag) { down = null; if (e.type === 'pointerup') choose([...M.sel, ...M.inBox(a, [e.clientX, e.clientY])]); return; } }
    if (paint) { paint = false; M.hold = false; M.touch(); const u = undo.at(-1); if (u && u.trees === D.trees) { undo.pop(); $('#undo').disabled = !undo.length; } return; }
    if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6) { down = null; return; } down = null; if (e.type !== 'pointerup') return;
    if (tool === 'sec' || tool === 'kutu') toggle(M.pick(e)); else if (tool === 'bina') { const p = M.ground(e); if (!p) return; const tol = M.cam.position.distanceTo(M.ctl.target) * .012; if (draft.length > 2 && Math.hypot(p[0] - draft[0][0], p[1] - draft[0][1]) < tol) return finish(); if (!draft.length) choose([]); draft.push(p); M.setDraft(draft); }
  };
  // --- kesitler: tuvalde sürükleyerek çizilir, seçili olan uçlarından ya da ortasından taşınır. Uçlar alanın dışına taşabilir
  S.cuts ||= []; S.cutSel ??= 0; const marks = $('#marks'), mid = c => [(c.a[0] + c.b[0]) / 2, (c.a[1] + c.b[1]) / 2], metres = c => { const i = insideCut(S.area, c.a, c.b); return i ? num(Math.hypot(i.b[0] - i.a[0], i.b[1] - i.a[1])) + ' m' : '–'; };
  function cutUI() {
    $('#cutl').innerHTML = S.cuts.map((c, i) => `<li><button type="button" class="plain" data-cs="${i}" aria-pressed="${i === S.cutSel}">${c.name}-${c.name}’ <small>${metres(c)}</small></button><button type="button" class="plain" data-cf="${i}" aria-label="${c.name}-${c.name}’: ${t('flip')}" title="${t('flip')}">⇅</button><button type="button" class="plain" data-cx="${i}" aria-label="${c.name}-${c.name}’: ${t('cutdel')}" title="${t('cutdel')}">×</button></li>`).join('');
    $('#cutp').hidden = !S.cuts.length; marks.innerHTML = S.cuts.map((c, i) => (i === S.cutSel ? ['a', 'm', 'b'] : ['a', 'b']).map(k => `<button class="cut cut-${k}${i === S.cutSel ? '' : ' cut-o'}" data-i="${i}" data-cut="${k}" aria-label="${k === 'm' ? t('cutmove') : c.name + (k === 'a' ? '' : '’')}">${k === 'm' ? '✥' : c.name + (k === 'a' ? '' : '’')}</button>`).join('')).join('');
    M.setCuts(S.cuts, S.cutSel); place();
  }
  function setCut(c, i = S.cutSel) { S.cuts = S.cuts.map((q, k) => k === i ? c : q); if (marks.querySelectorAll('.cut-m').length !== 1 || $('#cutl').children.length !== S.cuts.length || !marks.querySelector(`.cut-m[data-i="${i}"]`)) return cutUI(); M.setCuts(S.cuts, S.cutSel); $(`[data-cs="${i}"] small`).textContent = metres(c); place(); }
  function dropCut(i) { S.cuts = S.cuts.filter((_, k) => k !== i); S.cutSel = Math.max(0, Math.min(S.cuts.length - 1, S.cutSel > i ? S.cutSel - 1 : S.cutSel)); cutUI(); }
  function place() { const o = host.getBoundingClientRect(); for (const b of marks.children) { const c = S.cuts[b.dataset.i], k = b.dataset.cut, q = c && M.project(...(k === 'm' ? mid(insideCut(S.area, c.a, c.b) || c) : c[k])); b.hidden = !q; if (q) Object.assign(b.style, { left: q[0] - o.left + 'px', top: q[1] - o.top + 'px' }); } }
  M.onmove = () => { if (S.cuts.length) requestAnimationFrame(place); };
  const move = (c, k, dx, dy) => { const n = k === 'm' ? { ...c, a: [c.a[0] + dx, c.a[1] + dy], b: [c.b[0] + dx, c.b[1] + dy] } : { ...c, [k]: [c[k][0] + dx, c[k][1] + dy] }; return Math.hypot(n.a[0] - n.b[0], n.a[1] - n.b[1]) > S.area.size / 50 && insideCut(S.area, n.a, n.b) ? n : null; }; // çizgi alandan tümüyle çıkmaz
  let grab = null; const pickCut = i => { if (S.cutSel === i) return; S.cutSel = i; cutUI(); };
  marks.onpointerdown = e => { const b = e.target.closest('.cut'), p = b && M.ground(e, true); if (!p) return; e.preventDefault(); const i = +b.dataset.i; if (i !== S.cutSel) return pickCut(i); grab = { p, c: S.cuts[i], k: b.dataset.cut }; M.hold = true; b.setPointerCapture(e.pointerId); };
  marks.onpointermove = e => { const p = grab && M.ground(e, true); if (!p) return; const n = move(grab.c, grab.k, p[0] - grab.p[0], p[1] - grab.p[1]); if (n) setCut(n); };
  marks.onpointerup = marks.onpointercancel = () => { if (grab) { grab = null; M.hold = false; M.touch(true); } };
  marks.onkeydown = e => { const b = e.target.closest('.cut'), d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key]; if (!b) return; const i = +b.dataset.i, k = b.dataset.cut; if (i !== S.cutSel) { if (d || e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pickCut(i); marks.querySelector(`[data-i="${i}"][data-cut="${k}"]`).focus(); } return; } if (!d) return; e.preventDefault(); const n = move(S.cuts[i], k, d[0] * S.area.size / 200, d[1] * S.area.size / 200); if (n) setCut(n); };
  $('#cutl').onclick = e => { const d = e.target.closest('button')?.dataset; if (!d) return; if (d.cs) pickCut(+d.cs); if (d.cf) { const i = +d.cf; S.cutSel = i; S.cuts = S.cuts.map((c, k) => k === i ? { ...c, dir: -c.dir } : c); cutUI(); } if (d.cx) dropCut(+d.cx); };
  $('#cutp').onclick = e => busy(e.currentTarget, async () => (await import('./kesitpafta.js')).previewSection(S, S.cuts, S.cuts[S.cutSel].name, { fname })); cutUI();
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  const key = e => { if (e.target.matches('input,select')) return; if (e.key === 'Escape') { if (draft.length) { draft = []; M.setDraft([]); } else if (tool) pickTool(tool); } if (e.key === 'Enter' && draft.length > 2) finish(); if (e.key === 'Delete' || e.key === 'Backspace') remove(); if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); back(); } }; addEventListener('keydown', key);

  // --- çıktılar
  $('#kaydet').onclick = e => { const m = $('#save'); m.hidden = !m.hidden; e.currentTarget.setAttribute('aria-expanded', !m.hidden); };
  $$('[data-img]').forEach(b => b.onclick = () => busy($('#kaydet'), async () => {
    const [w, h] = $('#rs').value.split(',').map(Number), pr = $('#prog'), f = b.dataset.img; $('#save').hidden = true; $('#kaydet').setAttribute('aria-expanded', false); pr.hidden = false;
    try { const cv = await M.shoot(w, h, v => pr.textContent = t('rprog', { p: pct(v * 100) })); download(await image(cv, f, S), fname(t('f_render'), f === 'jpeg' ? 'jpg' : f)); } finally { pr.hidden = true; }
  }));
  $('#dae').onclick = e => busy(e.currentTarget, async () => download((await import('./dae.js')).writeDAE(set.duz ? flatten(S) : S, M.colors), fname(t('f_model'), 'dae'), 'model/vnd.collada+xml'));
  if (!S.area.local) satellite($('.ref canvas'), S.area);
  M.onlost = () => { close(); toast(t('glost'), [t('retry'), () => open3D(S)]); };
  const from = document.querySelector('[data-busy]'), close = () => { removeEventListener('resize', pad); removeEventListener('keydown', key); host.removeEventListener('close3d', close); M.dispose(); host.hidden = true; host.innerHTML = ''; from?.focus(); };
  host.addEventListener('close3d', close); $('#b3').onclick = close; $('#b3').focus(); // çıkınca odak ekranı açan düğmeye döner
}

/** Topografya kapalıyken indirilen model de düz plakadır */
const flatten = S => ({ ...S, contours: [], dem: { ...S.dem, max: S.dem.min, sample: () => S.dem.min } });
/** Render tuvalini dosyaya çevirir. PNG şeffaf kalır; JPEG ve PDF beyaz zemine oturur */
async function image(cv, type, S) {
  const out = (c, m) => new Promise((ok, no) => c.toBlob(b => b ? ok(b) : no(Error(t('pngfail'))), m, .95)); if (type === 'png') return out(cv, 'image/png');
  const c = document.createElement('canvas'); c.width = cv.width; c.height = cv.height; const g = c.getContext('2d'); g.fillStyle = '#FFFFFF'; g.fillRect(0, 0, c.width, c.height); g.drawImage(cv, 0, 0);
  if (!S.area.local) { await useFont('instrument'); const px = Math.max(16, Math.round(Math.min(c.width, c.height) / 90)); g.font = `${px}px ${FACE('instrument')}, sans-serif`; g.textAlign = 'right'; g.fillStyle = GREY; g.fillText(sources(S), c.width - px, c.height - px, c.width - 2 * px); }
  if (type === 'jpeg') return out(c, 'image/jpeg');
  const k = 420 / Math.max(c.width, c.height), w = c.width * k, h = c.height * k, p = await newPDF(w, h); p.doc.addImage(c.toDataURL('image/jpeg', .95), 'JPEG', 0, 0, w, h); return p.blob();
}

async function satellite(cv, a) {
  cv.width = Math.round(336 * a.w / a.size); cv.height = Math.round(336 * a.h / a.size); cv.style.aspectRatio = a.w / a.h; const H = a.h / a.M;
  const g = cv.getContext('2d'), N = cv.width, s = a.w / a.M, z = Math.min(14, Math.ceil(Math.log2(N / 256 / s))), n = 2 ** z, x0 = (a.cx - s / 2) * n, y0 = (a.cy - H / 2) * n, w = s * n, k = N / w;
  for (let y = Math.floor(y0); y < y0 + H * n; y++) for (let x = Math.floor(x0); x < x0 + w; x++) { const i = new Image(); i.onload = () => { cv.closest('.ref')?.removeAttribute('hidden'); g.drawImage(i, (x - x0) * k, (y - y0) * k, k + .5, k + .5); }; i.src = `https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/${z}/${y}/${x}.jpg`; }
}
