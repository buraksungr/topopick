import { startBackground } from './bg.js';
import { t, lang, LANGS, langURL } from './i18n.js';
const $ = (s, r = document) => r.querySelector(s), app = $('#app');
const pick = $('#lang select'); pick.innerHTML = Object.entries(LANGS).map(([k, n]) => `<option value="${k}" lang="${k}">${n}</option>`).join(''); pick.value = lang; addEventListener('pageshow', () => pick.value = lang); // geri tuşuyla dönünce de doğru dil seçili kalsın
pick.onchange = () => location.href = langURL(pick.value);
const background = startBackground($('#bg')), onMap = () => /^#harita(=|$)/.test(location.hash);
let opener;

async function show(open) {
  if (open === !app.hidden) return;
  app.hidden = !open; $('#site').inert = open; document.body.classList.toggle('app-open', open); background(!open);
  if (!open) { opener?.focus(); return; }
  try { (await import('./map.js')).open(); } catch (e) { console.error(e); toast(t('mapfail'), [t('retry'), () => location.reload()]); }
}
document.querySelectorAll('[data-open]').forEach(b => b.onclick = () => { opener = b; history.pushState({ app: 1 }, '', '#harita'); show(true); });
$('#back').onclick = () => { if (history.state?.app) history.back(); else { history.replaceState(null, '', location.pathname); show(false); } };
addEventListener('popstate', () => {
  const plan = $('.plan:not([hidden])'); if (plan) { onMap() ? history.pushState({ plan: 1 }, '') : history.pushState({ app: 1 }, '', '#harita'); ($('#view3d').hidden ? plan : $('#view3d')).dispatchEvent(new Event($('#view3d').hidden ? 'closeplan' : 'close3d')); return; } // geri tuşu yalnızca en üstteki ekranı kapatır, yüklenen plan kaybolmaz
  if (!$('#view3d').hidden) { $('#view3d').dispatchEvent(new Event('close3d')); if (!onMap()) show(false); return; } show(onMap()); });
if (onMap()) show(true);

document.querySelectorAll('[data-shot]').forEach(b => b.onclick = () => {
  document.querySelectorAll('[data-shot]').forEach(x => x.setAttribute('aria-pressed', x === b));
  document.querySelectorAll('[data-shot-img]').forEach(i => i.hidden = i.dataset.shotImg !== b.dataset.shot);
});

let timer;
/** act: [düğme yazısı, işlev] isteğe bağlı */
export function toast(s, act) { const el = $('#toast'); el.textContent = s; if (act) { const b = document.createElement('button'); b.type = 'button'; b.className = 'linkish'; b.textContent = act[0]; b.onclick = () => { el.hidden = true; act[1](); }; el.append(' ', b); } el.hidden = false; clearTimeout(timer); timer = setTimeout(() => el.hidden = true, act ? 20000 : 6000); }
export function download(data, name, type = 'application/octet-stream') {
  const a = document.createElement('a'); a.href = URL.createObjectURL(data instanceof Blob ? data : new Blob([data], { type })); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
