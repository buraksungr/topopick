// Arayüz ve pafta dili. Türkçe metin index.html içindedir; diğer diller js/lang dosyalarından gelir.
export const LANGS = { tr: 'Türkçe', en: 'English', es: 'Español', de: 'Deutsch', fr: 'Français', it: 'Italiano', pt: 'Português' };
const KEY = 'tp-dil', web = typeof document !== 'undefined';
/** Kayıtlı seçim, yoksa tarayıcı dili, o da desteklenmiyorsa İngilizce */
export const pickLang = (saved, browser) => { const ok = l => Object.hasOwn(LANGS, l) && l; return ok(saved) || ok(String(browser || '').slice(0, 2).toLowerCase()) || 'en'; };
const saved = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
export const lang = web ? pickLang(saved(), navigator.language) : 'tr';
const dict = (await import(`./lang/${lang}.js`)).default;
export const locale = lang === 'pt' ? 'pt-BR' : lang === 'en' ? 'en-GB' : lang;

export const t = (k, v = {}) => (dict[k] ?? k).replace(/\{(\w+)\}/g, (_, n) => v[n] ?? '');
export const num = (n, d = 0) => (Math.round(n * 10 ** d) / 10 ** d + 0).toLocaleString(locale, { maximumFractionDigits: d });
export const pct = (n, d = 0) => t('pct', { n: num(n, d) });
export function setLang(l) { try { localStorage.setItem(KEY, l); } catch { /* kayıt kapalı: dil bu sayfada değişmez */ } location.reload(); }

/** Sayfadaki sabit metinleri çevirir. data-i18n: metin, data-i18n-html: bağlantılı metin, data-i18n-at: "öznitelik:anahtar" */
export function translatePage() {
  document.documentElement.lang = lang; if (lang === 'tr') return;
  document.title = t('h_title'); document.querySelector('meta[name=description]').content = t('h_desc');
  for (const e of document.querySelectorAll('[data-i18n]')) e.textContent = t(e.dataset.i18n);
  for (const e of document.querySelectorAll('[data-i18n-html]')) e.innerHTML = t(e.dataset.i18nHtml);
  for (const e of document.querySelectorAll('[data-i18n-at]')) for (const p of e.dataset.i18nAt.split(',')) { const [a, k] = p.split(':'); e.setAttribute(a, t(k)); }
}
