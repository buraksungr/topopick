// Yüklenen planı tarayıcıda açar: JPG/PNG doğrudan, PDF siteyle gelen pdf.js ile, DXF kendi okuyucumuzla. Dosya hiçbir yere gönderilmez.
import { decodeDXF, parseDXF, extent } from './plandxf.js';
const SIDE = 2400, slug = s => s.replace(/\.[^.]+$/, '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ı/g, 'i').replace(/[^\w-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).toLowerCase() || 'plan';
const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); const g = c.getContext('2d', { willReadFrequently: true }); g.fillStyle = '#FFFFFF'; g.fillRect(0, 0, c.width, c.height); return [c, g]; };
const empty = () => ({ lines: [], build: [], green: [], roads: [], trees: [], bound: null });
const plan = (file, more) => ({ name: file.name, slug: slug(file.name), O: empty(), gap: 1, gap0: 1, z0: null, useZ: false, margin: 100, rmB: true, rmT: true, src: 'site', roadW: 6, treeS: 4, op: .55, ...more }), raster = c => ({ img: c, box: [0, 0, c.width, c.height] });
let lib;
async function pdfjs() { if (!lib) { lib = import('../vendor/pdfjs/pdf.min.mjs'); lib.catch(() => lib = null); (await lib).GlobalWorkerOptions.workerSrc = new URL('../vendor/pdfjs/pdf.worker.min.mjs', import.meta.url).href; } return lib; }
/** PDF sayfasını tuvale çizer. unitM: 1:1 basılı sayfada bir pikselin metresi (pafta ölçeğiyle çarpılınca gerçek ölçü) */
export async function pdfPage(P, n) { const page = await P.pdf.getPage(n), v = page.getViewport({ scale: 1 }), k = Math.min(8, SIDE / Math.max(v.width, v.height)), [c, g] = canvas(v.width * k, v.height * k); await page.render({ canvasContext: g, viewport: page.getViewport({ scale: k }) }).promise; Object.assign(P, raster(c), { page: n, paper: .0254 / 72 / k, O: empty(), scale: null, ruler: null, place: null }); return P; }
export async function readPlan(file) {
  const b = new Uint8Array(await file.arrayBuffer()), head = String.fromCharCode(...b.subarray(0, 8)), ext = /\.(\w+)$/.exec(file.name)?.[1].toLowerCase(); if (!b.length) throw Error('p_badfile');
  if (head.startsWith('%PDF')) { let pdf; try { pdf = await (await pdfjs()).getDocument({ data: b, isEvalSupported: false }).promise; } catch (e) { console.warn(e); throw Error(e.name === 'PasswordException' ? 'p_pdflock' : 'p_badfile'); } return pdfPage(plan(file, { kind: 'pdf', pdf, pages: pdf.numPages }), 1); }
  if (ext === 'dxf' || ext === 'dwg' || head.startsWith('AutoCAD') || /^AC1\d/.test(head)) { let D; try { D = parseDXF(decodeDXF(b)); } catch (e) { throw Error({ isdwg: 'p_isdwg', dxfbin: 'p_dxfbin', dxfempty: 'p_dxfempty' }[e.message] || 'p_badfile'); }
    const box = extent(D.ents); if (!(Math.max(box[2] - box[0], box[3] - box[1]) > 0)) throw Error('p_dxfempty'); const path = new Path2D(); for (const e of D.ents) { e.pts.forEach((p, i) => i ? path.lineTo(...p) : path.moveTo(...p)); if (e.closed) path.closePath(); } return plan(file, { kind: 'dxf', dxf: D, path, box, scale: D.units, layers: Object.fromEntries(D.layers.map(l => [l.name, l.kind])) }); }
  let bmp; try { bmp = await createImageBitmap(new Blob([b], { type: file.type })); } catch { throw Error('p_badfile'); } const k = Math.min(1, SIDE / Math.max(bmp.width, bmp.height)), [c, g] = canvas(bmp.width * k, bmp.height * k); g.imageSmoothingQuality = 'high'; g.drawImage(bmp, 0, 0, c.width, c.height); bmp.close(); return plan(file, { kind: 'img', ...raster(c) });
}
/** Planın haritanın üstüne konacak görseli. DXF şeffaf zemine çizilir */
export function planImage(P) {
  if (P.img) return P.img.toDataURL('image/jpeg', .88); const [a, b, c, d] = P.box, k = 2000 / Math.max(c - a, d - b), cv = document.createElement('canvas'); cv.width = Math.max(2, (c - a) * k); cv.height = Math.max(2, (d - b) * k); const g = cv.getContext('2d'); g.setTransform(k, 0, 0, -k, -a * k, d * k); g.lineWidth = 2.2 / k; g.strokeStyle = '#1A1A1A'; g.stroke(P.path); return cv.toDataURL();
}
/** Çizgi arama için küçültülmüş piksel verisi: {data, width, height, k} (k: arama pikseli / plan pikseli) */
export function tracePixels(P, side = 1700) { const k = Math.min(1, side / Math.max(P.img.width, P.img.height)), [c, g] = canvas(P.img.width * k, P.img.height * k); g.imageSmoothingQuality = 'high'; g.drawImage(P.img, 0, 0, c.width, c.height); const d = g.getImageData(0, 0, c.width, c.height); return { data: d.data, width: c.width, height: c.height, k }; }
