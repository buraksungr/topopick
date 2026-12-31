// Çıktı önizlemesi: görünen tuval, indirilecek dosyayla aynı çizim kodundan gelir. Harita ve kesit ortak pencereyi kullanır.
import { t } from './i18n.js';
import { toast, download } from './app.js';
import { style, styleControls, useFont, fontURL, FONTS } from './stil.js';
import { sheet, sheetFile, newCanvas, PAPERS } from './sheet.js';

export const chips = (name, list, v) => `<div class="chips">${list.map(([k, n]) => `<label><input type="radio" name="${name}" value="${k}" ${String(k) === String(v) ? 'checked' : ''}><span>${n}</span></label>`).join('')}</div>`;
/** Pencere. controls: sağ sütunun HTML'i, bind(el, redraw): denetimleri bağlar, page(): {W,H,draw} ya da {render(cv,w,h)}, save(): dosyayı indirir */
export function preview({ title, controls, bind, page, save, onclose }) {
  const d = document.createElement('dialog'), from = document.querySelector('[data-busy]') || document.activeElement; d.className = 'pv'; d.setAttribute('aria-label', title);
  d.innerHTML = `<div class="pv-view"><canvas role="img" aria-label="${title}"></canvas></div><div class="pv-side"><div class="p-title"><span>${title}</span><button type="button" data-close>${t('close')}</button></div><div class="pv-ctl">${controls}</div><button type="button" class="btn" data-save>${t('download')} <span class="arrow" aria-hidden="true">↓</span></button></div>`;
  document.body.append(d); d.showModal(); const view = d.querySelector('.pv-view'), $ = s => d.querySelector(s); let turn = 0, timer;
  async function draw() {
    const me = ++turn, p = await page(), cw = view.clientWidth - 32, ch = view.clientHeight - 32, s = Math.min(cw / p.W, ch / p.H), dpr = Math.min(2, devicePixelRatio || 1); if (me !== turn || !(s > 0)) return;
    let cv; try { if (p.render) { cv = document.createElement('canvas'); p.render(cv, Math.round(p.W * s * dpr), Math.round(p.H * s * dpr)); } else { const g = await newCanvas(p.W, p.H, s * dpr, style.labels.font); p.draw(g); cv = g.canvas; } } catch (e) { console.error(e); return toast(e.message || t('filefail')); }
    if (me !== turn) return; Object.assign(cv.style, { width: p.W * s + 'px', height: p.H * s + 'px' }); cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', title); $('canvas').replaceWith(cv);
  }
  const redraw = () => { clearTimeout(timer); timer = setTimeout(draw, 40); }, ro = new ResizeObserver(redraw); ro.observe(view); addEventListener('tp-stil', redraw);
  const shut = () => { ro.disconnect(); clearTimeout(timer); turn++; removeEventListener('tp-stil', redraw); d.remove(); from?.focus?.(); onclose?.(); };
  d.addEventListener('close', shut); d.addEventListener('keydown', e => e.stopPropagation()); $('[data-close]').onclick = () => d.close();
  $('[data-save]').onclick = async e => { const b = e.currentTarget; if (b.disabled) return; b.disabled = true; try { await new Promise(r => setTimeout(r, 30)); await save(); } catch (x) { console.error(x); toast(x.message || t('filefail')); } finally { b.disabled = false; } };
  bind(d, redraw); redraw(); return d;
}

/** DWG ve DXF font seçimi: çizim dosyasına font gömülemez, kurulu olmayan font AutoCAD'de Türkçe harfleri bozar */
export const CADFONT = `<div class="pg" data-cad><label class="chk"><input type="checkbox" name="inst"> <span>${t('inst')}</span></label><p class="note">${t('fontnote')} <a data-font download></a> <a data-fontb download></a></p></div>`;
export const fontLinks = el => [['[data-font]', false], ['[data-fontb]', true]].forEach(([s, b]) => { const a = el.querySelector(s); a.href = fontURL(style.labels.font, b); a.textContent = `${FONTS[style.labels.font].family} (${t(b ? 'w_bold' : 'w_normal')})`; });
export const cadFont = (inst, bold = style.labels.bold) => { const F = FONTS[style.labels.font]; return inst ? { family: F.family, bold, file: F.file[bold ? 1 : 0] + '.ttf' } : { family: 'Arial', bold, file: bold ? 'arialbd.ttf' : 'arial.ttf' }; };
const load = () => { try { return JSON.parse(localStorage.getItem('tp-pafta')) || {}; } catch { return {}; } };
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
/** Harita ve pafta önizlemesi. o: {layout, slope, slopeData(): eğimi hesaplar, locator(): konum haritası, fname} */
export function previewMap(S, { layout = 'map', slope = false, slopeData, locator, fname }) {
  const f = load(), o = { layout, fmt: 'pdf', paper: PAPERS[f.k] ? f.k : 'A3', project: f.p || '', student: f.o || '', slope }; let loc, locP;
  const cad = () => o.fmt === 'dwg' || o.fmt === 'dxf', crs = S.area.local ? t('localcrs') : `WGS84 / UTM ${S.area.zone}${S.area.lat < 0 ? 'S' : 'N'}`;
  let list = null, d; const labels = () => ({ ...style.labels, font: o.inst ? style.labels.font : 'arial' }), entities = async () => { const c = await import('./cad.js'); await useFont(style.labels.font); return list ||= c.mapEntities(S, { ...style, labels: labels() }); };
  addEventListener('tp-stil', drop); function drop() { list = null; }
  const page = async () => {
    if (cad()) { const c = await import('./cad.js'), e = await entities(), big = S.area.size; return { W: S.area.w / big * 297, H: S.area.h / big * 297, render: (cv, w, h) => c.drawEntities(cv, e, labels(), w, h) }; }
    if (o.slope) slopeData(); if (o.layout === 'pafta' && !loc && locator) { locP ||= locator().then(v => { loc = v; o.redraw?.(); }).catch(e => { console.warn(e); locP = null; }); }
    return sheet(S, { ...o, st: style, locator: loc });
  };
  d = preview({
    title: t('preview'), page, onclose: () => removeEventListener('tp-stil', drop),
    controls: `<fieldset><legend>${t('which')}</legend>${chips('fmt', [['pdf', 'PDF'], ['jpeg', 'JPEG'], ['png', 'PNG'], ['dwg', 'DWG'], ['dxf', 'DXF']], o.fmt)}</fieldset>
      <div class="pg" data-paper><fieldset><legend>${t('paperq')}</legend>${chips('paper', Object.keys(PAPERS).map(k => [k, k]), o.paper)}</fieldset><fieldset><legend>${t('layout')}</legend>${chips('lay', [['map', t('simple')], ['pafta', t('sheet')]], o.layout)}</fieldset>
      <div class="pg" data-id><label><span class="lbl">${t('project')}</span><input type="text" name="project" maxlength="60" value="${esc(o.project)}"></label><label><span class="lbl">${t('student')}</span><input type="text" name="student" maxlength="60" autocomplete="name" value="${esc(o.student)}"></label></div>
      <label class="chk"><input type="checkbox" name="slope" ${o.slope ? 'checked' : ''}> ${t('addslope')}</label></div>
      ${CADFONT}<p class="note" data-cad>${t('dwgnote', { crs })}</p>
      <fieldset><legend>${t('layers')}</legend><div data-style></div></fieldset>`,
    bind(el, redraw) {
      o.redraw = redraw; const $ = s => el.querySelector(s), sync = () => { $('[data-paper]').hidden = cad(); el.querySelectorAll('[data-cad]').forEach(x => x.hidden = !cad()); $('[data-id]').hidden = o.layout !== 'pafta'; $('[data-save]').firstChild.textContent = `${t('download')}${cad() ? '' : ' · ' + o.paper} `; fontLinks(el); };
      styleControls($('[data-style]')); el.addEventListener('input', e => {
        const { name, value, checked, type } = e.target; if (name === 'fmt') o.fmt = value; else if (name === 'lay') o.layout = value; else if (name === 'paper') o.paper = value; else if (name === 'slope') o.slope = checked; else if (name === 'inst') { o.inst = checked; drop(); } else if (type === 'text') o[name] = value.trim(); else return sync();
        try { localStorage.setItem('tp-pafta', JSON.stringify({ p: o.project, o: o.student, k: o.paper })); } catch { /* kayıt kapalı */ } sync(); redraw();
      }); sync();
    },
    async save() {
      if (cad()) {
        const e = await entities(), c = await import('./cad.js'), F = cadFont(o.inst); if (e.filter(x => x.layer !== 'KAYNAK').length < 2) throw Error(t('nocont'));
        return o.fmt === 'dwg' ? download((await import('./dwg.js')).writeDWG(e, F), fname(t('f_map'), 'dwg'), 'image/vnd.dwg') : download(c.writeDXF(e, F.file), fname(t('f_map'), 'dxf'), 'image/vnd.dxf');
      }
      await page(); await locP; download(await sheetFile(await page(), o.fmt, style.labels.font), fname(t(o.layout === 'pafta' ? 'f_sheet' : 'f_map'), o.fmt === 'jpeg' ? 'jpg' : o.fmt));
    }
  });
  return d;
}
