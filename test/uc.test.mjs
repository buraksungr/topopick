import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs'; import { registerHooks } from 'node:module';
// Tarayıcıdaki importmap'in karşılığı
const { imports } = JSON.parse(/type="importmap">([\s\S]*?)<\/script>/.exec(readFileSync(new URL('../index.html', import.meta.url), 'utf8'))[1]), at = p => new URL('../' + p.replace(/^\.?\//, ''), import.meta.url).href;
registerHooks({ resolve: (s, c, next) => { for (const [k, v] of Object.entries(imports)) if (s === k || (k.endsWith('/') && s.startsWith(k))) return next(at(v + s.slice(k.length)), c); return next(s, c); } });
globalThis.document ??= { documentElement: { lang: 'tr' }, querySelector: () => null, querySelectorAll: () => [] }; globalThis.location ??= { hash: '', pathname: '/', href: 'http://x/' }; globalThis.addEventListener ??= () => {}; globalThis.matchMedia ??= () => ({ matches: false });
const { buildingGeometry, freeAfterUpload } = await import('../js/realistic.js'), { support } = await import('../js/scene3d.js');
const ev = (x, y, w, d, h) => ({ rings: [[[x, y], [x + w, y], [x + w, y + d], [x, y + d]]], h, base: 0 });

test('bina: büyüyen tampon her köşeyi taşır; telefonda sade geometri küçülür ama her bina kalır', () => {
  const L = Array.from({ length: 900 }, (_, i) => ev(i % 30 * 30, (i / 30 | 0) * 30, 12 + i % 9, 10 + i % 5, 5 + i % 25)), a = [], b = [], g = buildingGeometry(L, () => 100, a), s = buildingGeometry(L, () => 100, b, true);
  for (const [q, own] of [[g, a], [s, b]]) { const { position: p, color: c, aK: k, normal: n } = q.attributes; assert.equal(p.count, own.length * 3); assert.ok(c.count === p.count && k.count === p.count && n.count === p.count); assert.equal(new Set(own).size, L.length); assert.ok(p.array.every(Number.isFinite)); q.computeBoundingBox(); assert.equal(q.boundingBox.min.z, 98); }
  assert.ok(s.attributes.position.count < g.attributes.position.count * .9);
  freeAfterUpload(g); for (const [k, q] of Object.entries(g.attributes)) { q.onUploadCallback?.(); assert.equal(q.array === null, k !== 'position', k); }
});
test('gölge sığdırma: destek noktaları modelin uç köşelerini kaybetmez', () => {
  const V = []; for (let i = 0; i < 400; i++) V.push([Math.sin(i * 7.1) * 500, Math.cos(i * 3.3) * 300, 50 + 50 * Math.sin(i)]); const P = support(V), ext = (L, d) => Math.max(...L.map(p => p[0] * d[0] + p[1] * d[1] + p[2] * d[2]));
  assert.ok(P.length < V.length); for (const d of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [.7, .7, 0], [.5, -.5, .7]]) assert.ok(ext(P, d) > ext(V, d) - 15, d.join());
});
test('zemin dokusu işlemcide çizilir: telefonda büyük alan ekran kartını düşürmesin', () => { assert.ok(!/image\.getContext\('2d'\)|this\.cv\.getContext\('2d'\)/.test(readFileSync(new URL('../js/realistic.js', import.meta.url), 'utf8') + readFileSync(new URL('../js/scene3d.js', import.meta.url), 'utf8'))); });
