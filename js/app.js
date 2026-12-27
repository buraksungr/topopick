import { startBackground } from './bg.js';
const $ = (s, r = document) => r.querySelector(s), app = $('#app');
const background = startBackground($('#bg'));
let opener;

async function show(open) {
  if (open === !app.hidden) return;
  app.hidden = !open; $('#site').inert = open; document.body.classList.toggle('app-open', open); background(!open);
  if (!open) { opener?.focus(); return; }
  try { (await import('./map.js')).open(); } catch (e) { console.error(e); toast('Harita yüklenemedi. Bağlantını kontrol edip sayfayı yenile.'); }
}
document.querySelectorAll('[data-open]').forEach(b => b.onclick = () => { opener = b; history.pushState({ app: 1 }, '', '#harita'); show(true); });
$('#back').onclick = () => { if (history.state?.app) history.back(); else { history.replaceState(null, '', location.pathname); show(false); } };
addEventListener('popstate', () => { if (!$('#view3d').hidden) { $('#view3d').dispatchEvent(new Event('close3d')); if (location.hash !== '#harita') show(false); return; } show(location.hash === '#harita'); });
if (location.hash === '#harita') show(true);

document.querySelectorAll('[data-shot]').forEach(b => b.onclick = () => {
  document.querySelectorAll('[data-shot]').forEach(x => x.setAttribute('aria-pressed', x === b));
  document.querySelectorAll('[data-shot-img]').forEach(i => i.hidden = i.dataset.shotImg !== b.dataset.shot);
});

let timer;
export function toast(t) { const el = $('#toast'); el.textContent = t; el.hidden = false; clearTimeout(timer); timer = setTimeout(() => el.hidden = true, 6000); }
export function download(data, name, type = 'application/octet-stream') {
  const a = document.createElement('a'); a.href = URL.createObjectURL(data instanceof Blob ? data : new Blob([data], { type })); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
