// Arayüz ve pafta dili sayfanın adresinden gelir: / Türkçe, /en/ İngilizce… Sabit metinleri tools/build.mjs sayfaya yazar.
export const LANGS = { tr: 'Türkçe', en: 'English', es: 'Español', de: 'Deutsch', fr: 'Français', it: 'Italiano', pt: 'Português' };
export const lang = typeof document !== 'undefined' && Object.hasOwn(LANGS, document.documentElement.lang) ? document.documentElement.lang : 'tr';
const dict = (await import(`./lang/${lang}.js`)).default;
export const locale = lang === 'pt' ? 'pt-BR' : lang === 'en' ? 'en-GB' : lang;

export const t = (k, v = {}) => (dict[k] ?? k).replace(/\{(\w+)\}/g, (_, n) => v[n] ?? '');
export const num = (n, d = 0) => (Math.round(n * 10 ** d) / 10 ** d + 0).toLocaleString(locale, { maximumFractionDigits: d });
export const pct = (n, d = 0) => t('pct', { n: num(n, d) });
/** Dilin sayfa adresi; açık alan linki (#harita=…) korunur */
export const langURL = l => new URL((l === 'tr' ? '' : l + '/') + location.hash, new URL('../', import.meta.url)).href;
