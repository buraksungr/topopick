import { startBackground } from './bg.js';
import { t, lang, LANGS, setLang, translatePage } from './i18n.js';
const $ = (s, r = document) => r.querySelector(s), app = $('#app');
translatePage(); document.documentElement.classList.remove('wait');
const pick = $('#lang select'); pick.innerHTML = Object.entries(LANGS).map(([k, n]) => `<option value="${k}" lang="${k}">${n}</option>`).join(''); pick.value = lang; pick.previousElementSibling.textContent = lang.toUpperCase(); pick.onchange = () => setLang(pick.value);
const background = startBackground($('#bg')), onMap = () => /^#harita(=|$)/.test(location.hash);
let opener;

async function show(open) {
  if (open === !app.hidden) return;
  app.hidden = !open; $('#site').inert = open; document.body.classList.toggle('app-open', open); background(!open);
  if (!open) { opener?.focus(); return; }
  try { (await import('./map.js')).open(); } catch (e) { console.error(e); toast(t('mapfail')); }
}
document.querySelectorAll('[data-open]').forEach(b => b.onclick = () => { opener = b; history.pushState({ app: 1 }, '', '#harita'); show(true); });
$('#back').onclick = () => { if (history.state?.app) history.back(); else { history.replaceState(null, '', location.pathname); show(false); } };
addEventListener('popstate', () => { if (!$('#view3d').hidden) { $('#view3d').dispatchEvent(new Event('close3d')); if (!onMap()) show(false); return; } show(onMap()); });
if (onMap()) show(true);

document.querySelectorAll('[data-shot]').forEach(b => b.onclick = () => {
  document.querySelectorAll('[data-shot]').forEach(x => x.setAttribute('aria-pressed', x === b));
  document.querySelectorAll('[data-shot-img]').forEach(i => i.hidden = i.dataset.shotImg !== b.dataset.shot);
});

let timer;
export function toast(s) { const el = $('#toast'); el.textContent = s; el.hidden = false; clearTimeout(timer); timer = setTimeout(() => el.hidden = true, 6000); }
export function download(data, name, type = 'application/octet-stream') {
  const a = document.createElement('a'); a.href = URL.createObjectURL(data instanceof Blob ? data : new Blob([data], { type })); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
