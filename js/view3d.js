// 3D ekranı: ayarlar, bina/ağaç düzenleme, render ve .dae indirme.
import { Model3D, LAYERS, DEFAULTS, seedTrees, treeSize, cleanRing } from './scene3d.js';
import { toast, download } from './app.js';
import { busy, fname } from './map.js';
import { t, num, pct } from './i18n.js';
const host = document.querySelector('#view3d'), KEY = 'tp-3d', FLOOR = 3;
const load = () => { const d = DEFAULTS(); try { const s = JSON.parse(localStorage.getItem(KEY)); if (s) { if (s.v !== 2) { delete s.beyaz; delete s.suns; delete s.sun; delete s.shadow; } /* v2: beyaz maket ve ışık varsayılanları değişti */ for (const k of ['mode', 'shadow', 'taban', 'golge']) if (s[k] != null) d[k] = s[k]; if (typeof s.mono?.on === 'boolean' && /^#[0-9a-f]{6}$/i.test(s.mono.color)) d.mono = { on: s.mono.on, color: s.mono.color }; if (s.suns) Object.assign(d.suns, s.suns); else if (s.sun != null) d.suns.renkli = d.suns.beyaz = [s.sun, s.alt]; [d.sun, d.alt] = d.suns[d.mode]; for (const m of ['gercekci', 'renkli', 'beyaz']) for (const k of LAYERS) Object.assign(d[m][k], s[m]?.[k]); } } catch { /* bozuk kayıt: varsayılan */ } return d; };

export async function open3D(S) {
  const set = load(), save = () => { try { localStorage.setItem(KEY, JSON.stringify({ ...set, v: 2, ex: undefined })); } catch { /* kayıt kapalı */ } };
  const rel = (S.dem.max - S.dem.min) / S.area.size; set.ex = S.ex3d ??= rel < .04 ? 2 : rel < .09 ? 1.5 : 1;
  const own = [S.area.w, S.area.h].map(v => Math.round(3840 * v / S.area.size / 2) * 2).join(',');
  S.model ||= { buildings: S.osm ? [...S.osm.buildings] : [], trees: seedTrees(S) }; const undo = [];
  host.innerHTML = `<div class="top"><button class="btn" id="b3"><span class="arrow" aria-hidden="true">←</span> ${t('map')}</button><div class="seg" role="group" aria-label="${t('look')}"><button data-mode="gercekci">${t('m_real')}</button><button data-mode="renkli">${t('m_soft')}</button><button data-mode="beyaz">${t('m_white')}</button></div></div>
  <details class="ref" ${innerWidth > 900 && innerHeight > 500 ? 'open' : ''}><summary>${t('satref')}</summary><canvas width="336" height="336"></canvas><p>EOxCloudless https://cloudless.eox.at by EOX IT Services GmbH (Contains modified Copernicus Sentinel data 2016 &amp; 2017)</p></details>
  <div class="shot" aria-hidden="true"><span>${t('shot')}</span></div><div class="tip" hidden></div><div class="rub" hidden></div>${['a', 'm', 'b'].map(k => `<button class="cut cut-${k}" data-cut="${k}" hidden aria-label="${k === 'm' ? t('cutmove') : k === 'a' ? 'A' : 'A’'}">${k === 'a' ? 'A' : k === 'b' ? 'A’' : '✥'}</button>`).join('')}
  <aside class="p3">
    <div class="p-title">${t('model3d')}</div>
    <fieldset><legend>${t('rsize')}</legend><div class="rs"><select id="rs" aria-label="${t('rsize')}"><option value="${own}">${t('arearatio')}</option><option value="3840,2160">3840 × 2160</option><option value="3200,3200">3200 × 3200</option><option value="2400,3200">2400 × 3200</option><option value="6000,3375">6000 × 3375</option></select><button class="plain" id="dae">SketchUp .dae</button></div></fieldset>
    <button class="btn" id="kaydet" aria-expanded="false" aria-controls="save">${t('save')} <span class="arrow" aria-hidden="true">↓</span></button><div class="fmt" id="save" hidden><button data-img="png"><b>PNG</b><span>${t('png_s')}</span></button><button data-img="jpeg"><b>JPEG</b><span>${t('white_s')}</span></button><button data-img="pdf"><b>PDF</b><span>${t('white_s')}</span></button></div><p class="note" id="prog" hidden></p>
    <div class="two"><label class="row chk"><input type="checkbox" id="egri"><span>${t('clines')}</span></label><label class="row chk"><input type="checkbox" id="taban"><span>${t('base')}</span></label></div>
    <fieldset><legend>${t('camera')}</legend><div class="two"><button class="plain" data-view="kus">${t('v_kus')}</button><button class="plain" data-view="kirkbes">45°</button><button class="plain" data-view="alcak">${t('v_alcak')}</button><button class="plain" data-view="genel">${t('v_genel')}</button></div></fieldset>
    <details id="kesit3"><summary>${t('sec3')}</summary><div>
      <button class="plain" data-tool="kesit">${t('t_kesit')}</button><div class="two" id="cutb" hidden><button class="plain" id="cutf">${t('flip')}</button><button class="plain" id="cutx">${t('cutdel')}</button></div>
      <button class="btn" id="cutp" hidden>${t('cutsheet')} <span class="arrow" aria-hidden="true">→</span></button><p class="note">${t('cutnote')}</p></div></details>
    <details open><summary>${t('light')}</summary><div>
      <label class="row chk"><input type="checkbox" id="golge"><span>${t('shadows')}</span></label>
      ${[['sun', t('sun'), 0, 359, 1], ['alt', t('alt'), 8, 85, 1], ['shadow', t('shadow'), 0, 100, 1], ['ex', t('vex'), 1, 4, .1], ['az', t('rot'), 0, 359, 1], ['tilt', t('tilt'), 3, 89, 1]].map(([k, n, a, b, s]) => `<label class="row sl"><span>${n}</span><input type="range" data-r="${k}" min="${a}" max="${b}" step="${s}"><output></output></label>`).join('')}</div></details>
    <details><summary>${t('edit')}</summary><div>
      <div class="two"><button class="plain" data-tool="sec">${t('t_sec')}</button><button class="plain" data-tool="kutu">${t('t_kutu')}</button><button class="plain" data-tool="bina">${t('t_bina')}</button><button class="plain" data-tool="agac">${t('t_agac')}</button><button class="plain" data-tool="silgi">${t('t_silgi')}</button><button class="plain" id="undo" disabled>${t('undo')}</button></div>
      <p id="cnt" role="status">${t('nsel', { n: 0 })}</p>
      <label class="row" id="katrow"><span>${t('floors')}</span><input type="number" id="kat" min="1" max="120" value="4" placeholder="–" style="width:84px"></label>
      <div class="two"><button class="plain" id="del" disabled>${t('del')}</button><button class="plain" id="clr" disabled>${t('clearsel')}</button></div>
      <label class="row sl"><span>${t('brush')}</span><input type="range" id="brush" min="1" max="10" step="1" value="4"><output></output></label>
      <p class="note">${t('editnote', { n: FLOOR })}</p></div></details>
    <details><summary>${t('layers')}</summary><div><div class="mono"><label class="row chk"><input type="checkbox" id="mono"><span>${t('mono')}</span></label><input type="color" id="monoc" aria-label="${t('monoc')}"></div><div id="lays"></div></div></details>
    <p class="note">${t('rnote')}</p>
  </aside>`;
  host.hidden = false; const $ = s => host.querySelector(s), $$ = s => host.querySelectorAll(s);
  let M; try { M = new Model3D(host, S, set); } catch (e) { host.hidden = true; host.innerHTML = ''; throw e; }
  M.asp = S.area.w / S.area.h; if (new URLSearchParams(location.search).has('test')) window.__m = M;
  const p3 = $('.p3'), pad = () => innerWidth <= 700 ? M.setPad(0, p3.offsetHeight) : M.setPad(p3.offsetWidth + 24, 0); M.onframe = f => Object.assign($('.shot').style, { width: f.w + 'px', height: f.h + 'px', left: f.x - f.w / 2 + 'px', top: f.y - f.h / 2 + 'px' }); pad(); M.view('genel');
  $('#rs').onchange = e => { const [w, h] = e.target.value.split(',').map(Number); M.setAspect(w / h); }; addEventListener('resize', pad);

  // --- ayarlar
  const fmt = { sun: v => v + '°', alt: v => v + '°', shadow: v => pct(+v), ex: v => num(+v, 1) + '×', az: v => v + '°', tilt: v => v + '°' };
  const sync = () => { const [az, tilt] = M.angles(); $$('[data-r]').forEach(i => { const k = i.dataset.r, v = k === 'az' ? az : k === 'tilt' ? tilt : set[k]; i.value = v; i.nextElementSibling.textContent = fmt[k](v); }); }; M.onview = sync;
  let exT; $$('[data-r]').forEach(i => i.oninput = () => { const k = i.dataset.r, v = +i.value; if (k === 'az' || k === 'tilt') M.vname = null; if (k === 'az') M.orbit(v, 90 - M.angles()[1]); else if (k === 'tilt') M.orbit(M.angles()[0], 90 - v); else { set[k] = v; if (k === 'ex') { S.ex3d = v; clearTimeout(exT); exT = setTimeout(() => M.relief(), 60); } else M.light(); set.suns[set.mode] = [set.sun, set.alt]; save(); } i.nextElementSibling.textContent = fmt[k](v); });
  $$('[data-view]').forEach(b => b.onclick = () => M.view(b.dataset.view));
  const lays = () => {
    $$('[data-mode]').forEach(b => b.setAttribute('aria-pressed', b.dataset.mode === set.mode)); $('#egri').checked = M.colors.egri.visible; $('#taban').checked = set.taban; $('#golge').checked = set.golge; $('#mono').checked = set.mono.on; $('#monoc').value = set.mono.color;
    $('#lays').innerHTML = LAYERS.map(k => { const n = t('l_' + k), l = M.colors[k]; return `<div class="lay" data-l="${k}"><input type="checkbox" ${l.visible ? 'checked' : ''} aria-label="${t('l_show', { n })}"><input type="color" value="${l.color.toLowerCase()}" aria-label="${t('l_color', { n })}"><span>${n}</span><input type="range" min="0" max="100" value="${l.opacity * 100}" aria-label="${t('l_op', { n })}"></div>`; }).join('') + `<button class="plain" id="reset">${t('reset')}</button>`;
    $('#reset').onclick = () => { const d = DEFAULTS(); set[set.mode] = d[set.mode]; set.suns[set.mode] = d.suns[set.mode]; Object.assign(set, { sun: d.suns[set.mode][0], alt: d.suns[set.mode][1], shadow: d.shadow, taban: d.taban, golge: d.golge, mono: d.mono }); save(); lays(); sync(); M.light(); M.style(); };
  };
  let stT; $('#lays').oninput = e => { const l = M.colors[e.target.closest('[data-l]').dataset.l]; if (e.target.type === 'checkbox') { l.visible = e.target.checked; $('#egri').checked = M.colors.egri.visible; } else if (e.target.type === 'color') l.color = e.target.value; else l.opacity = e.target.value / 100; save(); clearTimeout(stT); stT = setTimeout(() => M.style(), 40); };
  $$('[data-mode]').forEach(b => b.onclick = () => { set.mode = b.dataset.mode; [set.sun, set.alt] = set.suns[set.mode]; save(); lays(); M.setMode(); sync(); }); lays(); sync();
  $('#egri').onchange = e => { M.colors.egri.visible = e.target.checked; save(); lays(); M.vis(); M.touch(); }; $('#taban').onchange = e => { set.taban = e.target.checked; save(); M.vis(); M.touch(); };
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
  cv.addEventListener('pointerdown', e => { if (!e.isPrimary) { box = down = null; rub.hidden = true; } /* ikinci parmak: kutu değil, yakınlaştırma */ if (!e.isPrimary || e.button) return; down = [e.clientX, e.clientY]; if (tool === 'kesit') { const p = M.ground(e); if (p) { cutFrom = p; M.hold = true; try { cv.setPointerCapture(e.pointerId); } catch { /* sentetik olay */ } } return; } if (tool === 'kutu') { box = down; try { cv.setPointerCapture(e.pointerId); } catch { /* sentetik olay */ } } if (tool === 'agac' || tool === 'silgi') { snap(); paint = true; last = null; M.hold = true; try { cv.setPointerCapture(e.pointerId); } catch { /* sentetik olay */ } brush(M.ground(e)); } });
  cv.addEventListener('pointermove', e => { if (cutFrom) { const p = e.isPrimary && M.ground(e); if (p && Math.hypot(p[0] - cutFrom[0], p[1] - cutFrom[1]) > S.area.size / 50) setCut({ a: cutFrom, b: p, dir: S.cut?.dir || 1 }); } else if (paint) brush(M.ground(e)); else if (box && e.isPrimary) { const [x, y] = box, far = Math.hypot(e.clientX - x, e.clientY - y) > 6, o = host.getBoundingClientRect(); rub.hidden = !far; Object.assign(rub.style, { left: Math.min(x, e.clientX) - o.left + 'px', top: Math.min(y, e.clientY) - o.top + 'px', width: Math.abs(e.clientX - x) + 'px', height: Math.abs(e.clientY - y) + 'px' }); } else if (tool === 'bina' && draft.length) { const p = M.ground(e); if (p) M.setDraft([...draft, p]); } });
  const up = e => {
    if (cutFrom) { cutFrom = null; M.hold = false; M.touch(true); down = null; if (S.cut) pickTool('kesit'); return; }
    if (box && e.isPrimary) { const a = box, drag = !rub.hidden; box = null; rub.hidden = true; if (drag) { down = null; if (e.type === 'pointerup') choose([...M.sel, ...M.inBox(a, [e.clientX, e.clientY])]); return; } }
    if (paint) { paint = false; M.hold = false; M.touch(); const u = undo.at(-1); if (u && u.trees === D.trees) { undo.pop(); $('#undo').disabled = !undo.length; } return; }
    if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6) { down = null; return; } down = null; if (e.type !== 'pointerup') return;
    if (tool === 'sec' || tool === 'kutu') toggle(M.pick(e)); else if (tool === 'bina') { const p = M.ground(e); if (!p) return; const tol = M.cam.position.distanceTo(M.ctl.target) * .012; if (draft.length > 2 && Math.hypot(p[0] - draft[0][0], p[1] - draft[0][1]) < tol) return finish(); if (!draft.length) choose([]); draft.push(p); M.setDraft(draft); }
  };
  // --- A-A' kesiti: tuvalde sürükleyerek çizilir, uçlardan ya da ortadan taşınır
  const marks = Object.fromEntries([...$$('[data-cut]')].map(b => [b.dataset.cut, b]));
  function setCut(c) { S.cut = c; M.setCut(c); $('#cutb').hidden = $('#cutp').hidden = !c; place(); }
  function place() { const c = S.cut, o = host.getBoundingClientRect(); for (const k in marks) { const p = c && (k === 'm' ? [(c.a[0] + c.b[0]) / 2, (c.a[1] + c.b[1]) / 2] : c[k]), q = p && M.project(...p); marks[k].hidden = !q; if (q) Object.assign(marks[k].style, { left: q[0] - o.left + 'px', top: q[1] - o.top + 'px' }); } }
  M.onmove = () => { if (S.cut) requestAnimationFrame(place); };
  for (const k in marks) { const b = marks[k]; let from = null; const move = (c, dx, dy) => { const { hw, hh } = S.area, cl = (v, h) => Math.max(-h, Math.min(h, v)); if (k === 'm') { const X = [c.a[0], c.b[0]], Y = [c.a[1], c.b[1]]; dx = Math.max(-hw - Math.min(...X), Math.min(hw - Math.max(...X), dx)); dy = Math.max(-hh - Math.min(...Y), Math.min(hh - Math.max(...Y), dy)); return { ...c, a: [c.a[0] + dx, c.a[1] + dy], b: [c.b[0] + dx, c.b[1] + dy] }; } const n = { ...c, [k]: [cl(c[k][0] + dx, hw), cl(c[k][1] + dy, hh)] }; return Math.hypot(n.a[0] - n.b[0], n.a[1] - n.b[1]) < S.area.size / 50 ? null : n; };
    b.onpointerdown = e => { const p = M.ground(e); e.preventDefault(); if (!p) return; from = { p, c: S.cut }; M.hold = true; b.setPointerCapture(e.pointerId); };
    b.onpointermove = e => { const p = from && M.ground(e); if (!p) return; const n = move(from.c, p[0] - from.p[0], p[1] - from.p[1]); if (n) setCut(n); };
    b.onpointerup = b.onpointercancel = () => { if (from) { from = null; M.hold = false; M.touch(true); } };
    b.onkeydown = e => { const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key]; if (!d) return; e.preventDefault(); const n = move(S.cut, d[0] * S.area.size / 200, d[1] * S.area.size / 200); if (n) setCut(n); }; }
  $('#cutf').onclick = () => setCut({ ...S.cut, dir: -S.cut.dir }); $('#cutx').onclick = () => setCut(null);
  $('#cutp').onclick = e => busy(e.currentTarget, async () => (await import('./kesitpafta.js')).previewSection(S, S.cut, { ex: 1, fname })); setCut(S.cut || null);
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  const key = e => { if (e.target.matches('input,select')) return; if (e.key === 'Escape') { if (draft.length) { draft = []; M.setDraft([]); } else if (tool) pickTool(tool); } if (e.key === 'Enter' && draft.length > 2) finish(); if (e.key === 'Delete' || e.key === 'Backspace') remove(); if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); back(); } }; addEventListener('keydown', key);

  // --- çıktılar
  $('#kaydet').onclick = e => { const m = $('#save'); m.hidden = !m.hidden; e.currentTarget.setAttribute('aria-expanded', !m.hidden); };
  $$('[data-img]').forEach(b => b.onclick = () => busy($('#kaydet'), async () => {
    const [w, h] = $('#rs').value.split(',').map(Number), pr = $('#prog'), f = b.dataset.img; $('#save').hidden = true; $('#kaydet').setAttribute('aria-expanded', false); pr.hidden = false;
    try { const cv = await M.shoot(w, h, v => pr.textContent = t('rprog', { p: pct(v * 100) })); download(await image(cv, f), fname(t('f_render'), f === 'jpeg' ? 'jpg' : f)); } finally { pr.hidden = true; }
  }));
  $('#dae').onclick = e => busy(e.currentTarget, async () => download((await import('./dae.js')).writeDAE(S, M.colors), fname(t('f_model'), 'dae'), 'model/vnd.collada+xml'));
  satellite($('.ref canvas'), S.area);
  const close = () => { removeEventListener('resize', pad); removeEventListener('keydown', key); host.removeEventListener('close3d', close); M.dispose(); host.hidden = true; host.innerHTML = ''; };
  host.addEventListener('close3d', close); $('#b3').onclick = close; $('#b3').focus();
}

/** Render tuvalini dosyaya çevirir. PNG şeffaf kalır; JPEG ve PDF beyaz zemine oturur */
async function image(cv, type) {
  const out = (c, m) => new Promise((ok, no) => c.toBlob(b => b ? ok(b) : no(Error(t('pngfail'))), m, .95)); if (type === 'png') return out(cv, 'image/png');
  const c = document.createElement('canvas'); c.width = cv.width; c.height = cv.height; const g = c.getContext('2d'); g.fillStyle = '#FFFFFF'; g.fillRect(0, 0, c.width, c.height); g.drawImage(cv, 0, 0); if (type === 'jpeg') return out(c, 'image/jpeg');
  const k = 420 / Math.max(c.width, c.height), w = c.width * k, h = c.height * k, p = await (await import('./sheet.js')).newPDF(w, h); p.doc.addImage(c.toDataURL('image/jpeg', .95), 'JPEG', 0, 0, w, h); return p.blob();
}

async function satellite(cv, a) {
  cv.width = Math.round(336 * a.w / a.size); cv.height = Math.round(336 * a.h / a.size); cv.style.aspectRatio = a.w / a.h; const H = a.h / a.M;
  const g = cv.getContext('2d'), N = cv.width, s = a.w / a.M, z = Math.min(14, Math.ceil(Math.log2(N / 256 / s))), n = 2 ** z, x0 = (a.cx - s / 2) * n, y0 = (a.cy - H / 2) * n, w = s * n, k = N / w;
  for (let y = Math.floor(y0); y < y0 + H * n; y++) for (let x = Math.floor(x0); x < x0 + w; x++) { const i = new Image(); i.onload = () => g.drawImage(i, (x - x0) * k, (y - y0) * k, k + .5, k + .5); i.src = `https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/${z}/${y}/${x}.jpg`; }
}
