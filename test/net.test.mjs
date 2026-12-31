import test from 'node:test'; import assert from 'node:assert/strict';
import { get, json, firstOf, capSize, slowGPU } from '../js/net.js'; import { outlines } from '../js/cad.js'; import { areaAt } from '../js/geo.js';

const serve = async (list, fn) => { const old = globalThis.fetch, n = { calls: 0 }; globalThis.fetch = (u, { signal } = {}) => { const v = list[Math.min(n.calls++, list.length - 1)]; if (v === 'hang') return new Promise((_, no) => signal.addEventListener('abort', () => no(new DOMException('x', 'AbortError')))); if (v === 'net') return Promise.reject(new TypeError('ağ')); return Promise.resolve(new Response(v === 204 || v === 404 ? null : '{"a":1}', { status: v })); }; try { return await fn(n); } finally { globalThis.fetch = old; } };
test('istek: sunucu hatasında bir kez daha dener, kota hatasında denemez, 404 boş döner, süresi dolan istek kesilir', async () => {
  await serve([503, 200], async n => { assert.deepEqual(await json('http://x/'), { a: 1 }); assert.equal(n.calls, 2); });
  await serve([429], async n => { await assert.rejects(get('http://x/'), e => e.status === 429); assert.equal(n.calls, 1); });
  await serve([404], async () => assert.equal(await get('http://x/'), null));
  await serve(['hang'], async n => { await assert.rejects(get('http://x/', { ms: 30 }), /yanıt yok/); assert.equal(n.calls, 1); });
  await serve(['hang'], async () => { const c = new AbortController(); setTimeout(() => c.abort(), 20); await assert.rejects(get('http://x/', { signal: c.signal }), { name: 'AbortError' }); });
});
test('yedek: ilk kaynak çalışmazsa ikincisine geçer ve orada kalır; ikisi de çalışmazsa hata verir', async () => {
  const seen = [], warn = console.warn; console.warn = () => {}; try {
    const f = firstOf(['a', 'b']), go = bad => f(async k => { seen.push(k); if (bad.includes(k)) throw Error(k); return k; });
    assert.equal(await go(['a']), 'b'); assert.equal(await go([]), 'b'); assert.deepEqual(seen, ['a', 'b', 'b']); await assert.rejects(go(['a', 'b']));
  } finally { console.warn = warn; }
});
test('zayıf cihaz: görsel boyutu orana dokunmadan sınırlanır, yazılım ekran kartı tanınır', () => {
  const [w, h] = capSize(6000, 3375, 3840 * 2160); assert.ok(w * h <= 3840 * 2160 && Math.abs(w / h - 16 / 9) < .01); assert.deepEqual(capSize(3840, 2160, Infinity), [3840, 2160]);
  assert.ok(slowGPU('Google SwiftShader')); assert.ok(!slowGPU('NVIDIA GeForce'));
});
test('su sınırı: komşu karolardaki parçalar tek kapalı çizgi olur, karo kenarı çizilmez', () => {
  const a = areaAt(41, 29, 4000), T = a.M / 2 ** 14, x = (Math.round(a.cx * 2 ** 14) / 2 ** 14 - a.cx) * a.M, y = (a.cy - (Math.floor(a.cy * 2 ** 14) + .5) / 2 ** 14) * a.M, o = T / 4096 * 2;
  const L = [[x - 300, y - 200], [x + o, y - 200], [x + o, y + 200], [x - 300, y + 200]], R = [[x - o, y - 200], [x + 300, y - 200], [x + 300, y + 200], [x - o, y + 200]];
  const r = outlines(a, [{ rings: [L] }, { rings: [R] }]); assert.equal(r.length, 1); assert.ok(r[0].closed); assert.equal(r[0].pts.length, 8);
  const n = r[0].pts; for (let i = 0; i < n.length; i++) { const p = n[i], q = n[(i + 1) % n.length]; assert.ok(!(Math.abs(p[0] - x) < 3 && Math.abs(q[0] - x) < 3 && Math.abs(p[1] - q[1]) > 50)); }
  const alone = [[x + 50, y], [x + 90, y], [x + 90, y + 40]]; assert.deepEqual(outlines(a, [{ rings: [alone] }]), [{ pts: alone, closed: true }]);
});
