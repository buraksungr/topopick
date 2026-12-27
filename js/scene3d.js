// Harita verisinden baştan kurulan 3D model. Z yukarı, birim metre. Fotoğraf kullanılmaz:
// zemindeki yeşil alan, su ve yollar vektör veriden çizilir.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { inRing, clipRing, ringArea } from './geo.js';

export const LAYERS = [['zemin', 'Zemin'], ['yesil', 'Yeşil alan'], ['agac', 'Ağaç'], ['su', 'Su'], ['yol', 'Yol'], ['bina', 'Bina'], ['egri', 'Eğri']];
const L = (...c) => Object.fromEntries(LAYERS.map(([k], i) => [k, { color: c[i], opacity: 1, visible: true }]));
export const DEFAULTS = () => ({
  mode: 'renkli',
  renkli: L('#F1EEE6', '#B9C4AE', '#A3B196', '#9FB0BC', '#D6D6D3', '#FBF5EA', '#4A4A4A'),
  beyaz: L('#F3F1EB', '#EAE8E1', '#F6F4EF', '#DEDDD8', '#FBFAF7', '#FCFBF8', '#8F8C85'),
  sun: 315, alt: 42, shadow: 85, ex: null
});
const BG = '#F7F5F0', SEL = '#E64A19', RAD = Math.PI / 180, SKY = .5, SUN = .43;

/** Yeşil alanlara simgesel ağaç yerleştirir (konumlar temsilîdir). */
export function seedTrees(S) {
  const { area, osm } = S; if (!osm) return [];
  const N = 1024, cv = document.createElement('canvas'); cv.width = cv.height = N; const g = cv.getContext('2d', { willReadFrequently: true }), k = N / area.size;
  const path = rs => { g.beginPath(); for (const r of rs) { r.forEach((p, i) => g[i ? 'lineTo' : 'moveTo']((p[0] + area.half) * k, (area.half - p[1]) * k)); g.closePath(); } };
  for (const [kind, v] of [['cim', 60], ['park', 150], ['orman', 250]]) { g.fillStyle = `rgb(${v},0,0)`; for (const f of osm.green) if (f.kind === kind) { path(f.rings); g.fill('evenodd'); } }
  g.fillStyle = g.strokeStyle = '#000'; for (const f of [...osm.water, ...osm.buildings]) { path(f.rings); g.fill('evenodd'); g.lineWidth = 4 * k; g.stroke(); }
  for (const r of osm.roads) { g.lineWidth = (r.w + 4) * k; g.beginPath(); r.pts.forEach((p, i) => g[i ? 'lineTo' : 'moveTo']((p[0] + area.half) * k, (area.half - p[1]) * k)); g.stroke(); }
  const d = g.getImageData(0, 0, N, N).data; let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const r0 = treeSize(area); let gap = r0 * 2.5, out;
  for (;;) {
    out = []; for (let y = -area.half + gap; y < area.half - gap; y += gap) for (let x = -area.half + gap; x < area.half - gap; x += gap) {
      const px = x + (rnd() - .5) * gap * .9, py = y + (rnd() - .5) * gap * .9, v = d[((Math.min(N - 1, (area.half - py) * k) | 0) * N + (Math.min(N - 1, (px + area.half) * k) | 0)) * 4];
      if (v > 200 ? rnd() < .85 : v > 100 ? rnd() < .4 : v > 40 && rnd() < .07) out.push({ x: px, y: py, s: r0 * (.75 + rnd() * .5) });
    }
    if (out.length < 9000) return out; gap *= 1.3;
  }
}
export const treeSize = area => Math.max(2.4, Math.min(9, area.size / 400));

export class Model3D {
  constructor(host, S, set) {
    this.S = S; this.set = set; this.host = host; this.W = 1; this.H = 1; this.pad = [0, 0];
    const { area, dem } = S; this.size = area.size; this.selected = null;
    const r = this.r = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    r.domElement.className = 'gl'; host.prepend(r.domElement); r.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap;
    this.mobile = matchMedia('(pointer:coarse)').matches;
    const sc = this.scene = new THREE.Scene(); sc.background = new THREE.Color(BG);
    this.cam = new THREE.PerspectiveCamera(24, 1, this.size / 100, this.size * 20); this.cam.up.set(0, 0, 1);
    this.sun = new THREE.DirectionalLight(0xffffff, 1); this.sun.castShadow = true; const m = Math.min(this.mobile ? 2048 : 4096, r.capabilities.maxTextureSize); this.sun.shadow.mapSize.set(m, m); this.sun.shadow.radius = 2.5;
    const c = this.sun.shadow.camera, q = this.size * .78; Object.assign(c, { left: -q, right: q, top: q, bottom: -q, near: this.size * .2, far: this.size * 3.8 }); c.updateProjectionMatrix(); this.sun.shadow.normalBias = this.size / m * 1.2; this.sun.shadow.bias = -.0004;
    this.hemi = new THREE.AmbientLight(0xffffff, Math.PI * SKY); sc.add(this.sun, this.sun.target, this.hemi);

    // arazi
    const n = dem.n, geo = this.tGeo = new THREE.BufferGeometry(), pos = new Float32Array(n * n * 3), uv = new Float32Array(n * n * 2), idx = new Uint32Array((n - 1) ** 2 * 6);
    for (let j = 0, k = 0; j < n; j++) for (let i = 0; i < n; i++, k++) { pos[k * 3] = i * dem.step - dem.half; pos[k * 3 + 1] = j * dem.step - dem.half; uv[k * 2] = i / (n - 1); uv[k * 2 + 1] = j / (n - 1); }
    for (let j = 0, k = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) { const a = j * n + i; idx.set([a, a + 1, a + n + 1, a, a + n + 1, a + n], k); k += 6; }
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); geo.setIndex(new THREE.BufferAttribute(idx, 1));
    this.cv = document.createElement('canvas'); this.cv.width = this.cv.height = Math.min(this.mobile ? 2048 : 4096, r.capabilities.maxTextureSize);
    this.tex = new THREE.CanvasTexture(this.cv); this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.anisotropy = r.capabilities.getMaxAnisotropy();
    const mat = o => new THREE.MeshLambertMaterial(o), mesh = (g, m, cast = true) => { const o = new THREE.Mesh(g, m); o.castShadow = cast; o.receiveShadow = true; o.frustumCulled = false; sc.add(o); return o; };
    this.terrain = mesh(geo, mat({ map: this.tex, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }));
    this.skirt = mesh(new THREE.BufferGeometry(), mat({}));
    this.plane = mesh(new THREE.PlaneGeometry(this.size * 12, this.size * 12), mat({}), false);
    this.bMesh = mesh(new THREE.BufferGeometry(), mat({})); this.bSel = mesh(new THREE.BufferGeometry(), mat({ color: SEL, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    this.crownG = new THREE.IcosahedronGeometry(1, 2).scale(1, 1, 1.12).translate(0, 0, 1.75); this.trunkG = new THREE.CylinderGeometry(.11, .14, 1.2, 6).rotateX(Math.PI / 2).translate(0, 0, .5);
    this.crownM = mat({}); this.trunkM = mat({});
    this.lineM = new LineMaterial({ linewidth: 1.1, transparent: true }); this.lineM2 = new LineMaterial({ linewidth: 2, transparent: true });
    this.lines = [false, true].map(ix => { const g = new LineSegmentsGeometry(), o = new LineSegments2(g, ix ? this.lineM2 : this.lineM); o.frustumCulled = false; sc.add(o); return o; });
    this.draft = new LineSegments2(new LineSegmentsGeometry(), new LineMaterial({ color: SEL, linewidth: 3, depthTest: false })); this.draft.visible = false; this.draft.frustumCulled = false; this.draft.renderOrder = 9; sc.add(this.draft);
    for (const o of [...this.lines, this.draft]) o.onBeforeRender = () => { }; // çözünürlüğü lineRes verir (ekran dışı hedeflerde boyut farklı)

    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), null); this.quad.frustumCulled = false; this.qs = new THREE.Scene(); this.qs.add(this.quad); this.qc = new THREE.Camera();
    const v = 'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}';
    this.addM = new THREE.ShaderMaterial({ vertexShader: v, fragmentShader: 'uniform sampler2D t;uniform float a;varying vec2 u;void main(){gl_FragColor=vec4(texture2D(t,u).rgb,a);}', uniforms: { t: { value: null }, a: { value: 1 } }, transparent: true, depthTest: false, depthWrite: false });
    this.outM = new THREE.ShaderMaterial({ vertexShader: v, fragmentShader: 'uniform sampler2D t;varying vec2 u;void main(){vec3 c=clamp(texture2D(t,u).rgb,0.,1.);gl_FragColor=vec4(mix(c*12.92,1.055*pow(max(c,vec3(1e-5)),vec3(1./2.4))-.055,step(.0031308,c)),1.);}', uniforms: { t: { value: null } }, depthTest: false, depthWrite: false });
    this.ctl = new OrbitControls(this.cam, r.domElement); Object.assign(this.ctl, { enableDamping: false, maxPolarAngle: 88 * RAD, minDistance: this.size * .25, maxDistance: this.size * 14, zoomToCursor: false });
    this.ctl.addEventListener('change', () => { this.touch(); this.onview?.(); });

    this.paintGround(); this.relief(); this.resize(); this.view('izo'); this.style();
    this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(host);
    this.loop = () => { this.raf = requestAnimationFrame(this.loop); this.frame(); }; this.loop();
  }
  z(x, y) { return (this.S.dem.sample(x, y) - this.S.dem.min) * this.set.ex; }
  get colors() { return this.set[this.set.mode]; }

  /** Zemin çizimi: vektör yeşil alan, su, yol */
  paintGround() {
    const { area, osm } = this.S, g = this.cv.getContext('2d'), N = this.cv.width, k = N / area.size, C = this.colors, X = x => (x + area.half) * k, Y = y => (area.half - y) * k;
    const use = l => { g.globalAlpha = l.opacity; g.fillStyle = g.strokeStyle = l.color; return l.visible && l.opacity > 0; };
    const poly = rs => { for (const r of rs) { r.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](X(p[0]), Y(p[1]))); g.closePath(); } };
    g.clearRect(0, 0, N, N); if (use(C.zemin)) g.fillRect(0, 0, N, N);
    if (osm) {
      g.lineJoin = g.lineCap = 'round';
      // her katman tek yolda: saydamlıkta üst üste binen parçalar koyulaşmasın
      if (use(C.yesil)) { g.beginPath(); for (const f of osm.green) poly(f.rings.map((r, i) => (ringArea(r) > 0) === (i === 0) ? r : [...r].reverse())); g.fill('nonzero'); }
      if (use(C.su)) { g.beginPath(); for (const f of osm.water) poly(f.rings.map((r, i) => (ringArea(r) > 0) === (i === 0) ? r : [...r].reverse())); g.fill('nonzero'); this.strokes(g, osm.waterways, k, X, Y); }
      if (use(C.yol)) this.strokes(g, osm.roads, k, X, Y);
    }
    g.globalAlpha = 1; this.tex.needsUpdate = true;
  }
  strokes(g, list, k, X, Y) {
    const by = new Map(); for (const r of list) (by.get(r.w) || by.set(r.w, []).get(r.w)).push(r);
    for (const [w, rs] of by) { g.lineWidth = Math.max(w * k, 1.2); g.beginPath(); for (const r of rs) r.pts.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](X(p[0]), Y(p[1]))); g.stroke(); }
  }

  /** Düşey abartı değişince arazi, etek, eğri, bina ve ağaç kotlarını yeniden kurar */
  relief() {
    const { dem, contours } = this.S, ex = this.set.ex, n = dem.n, p = this.tGeo.attributes.position, base = this.base = -this.size * .035;
    for (let k = 0; k < n * n; k++) p.array[k * 3 + 2] = (dem.h[k] - dem.min) * ex; p.needsUpdate = true; this.tGeo.computeVertexNormals();
    const v = [], H = dem.half, at = (i, j) => [i * dem.step - H, j * dem.step - H, (dem.h[j * n + i] - dem.min) * ex];
    for (let i = 0; i < n - 1; i++) for (const [a, b] of [[at(i, 0), at(i + 1, 0)], [at(i + 1, n - 1), at(i, n - 1)], [at(0, i + 1), at(0, i)], [at(n - 1, i), at(n - 1, i + 1)]]) v.push(...a, a[0], a[1], base, b[0], b[1], base, ...a, b[0], b[1], base, ...b);
    this.skirt.geometry.dispose(); this.skirt.geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); this.skirt.geometry.computeVertexNormals();
    this.plane.position.z = base; const up = this.size * .0007;
    for (const ix of [0, 1]) { const s = []; for (const c of contours) if (c.index === !!ix) { const z = (c.z - dem.min) * ex + up, P = c.pts, m = c.closed ? P.length : P.length - 1; for (let i = 0; i < m; i++) { const a = P[i], b = P[(i + 1) % P.length]; s.push(a[0], a[1], z, b[0], b[1], z); } } this.lines[ix].geometry.dispose(); this.lines[ix].geometry = new LineSegmentsGeometry(); this.lines[ix].hasData = s.length > 0; if (s.length) this.lines[ix].geometry.setPositions(s); }
    const mid = (dem.max - dem.min) * ex * .35; this.ctl.target.z = mid; this.ctl.update(); this.buildings(); this.trees(); this.light(); this.style();
  }

  prism(b, v, own, id) {
    const o = b.rings[0]; let lo = Infinity, sum = 0; for (const p of o) { const z = this.z(...p); lo = Math.min(lo, z); sum += z; }
    const top = sum / o.length + b.h, bot = b.base ? sum / o.length + b.base : lo - 2;
    const rings = b.rings.map((r, i) => (ringArea(r) > 0) === (i === 0) ? r : [...r].reverse());
    for (const r of rings) for (let i = 0; i < r.length; i++) { const a = r[i], c = r[(i + 1) % r.length]; v.push(a[0], a[1], bot, c[0], c[1], bot, c[0], c[1], top, a[0], a[1], bot, c[0], c[1], top, a[0], a[1], top); own?.push(id, id); }
    const V = rings.map(r => r.map(p => new THREE.Vector2(...p))), all = V.flat();
    for (const t of THREE.ShapeUtils.triangulateShape(V[0], V.slice(1))) { for (const i of t) v.push(all[i].x, all[i].y, top); own?.push(id); }
  }
  geom(list, own) { const v = []; list.forEach((b, i) => this.prism(b, v, own, i)); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); if (v.length) g.computeVertexNormals(); return g; }
  buildings() { this.owner = []; this.bMesh.geometry.dispose(); this.bMesh.geometry = this.geom(this.S.model.buildings, this.owner); this.mark(); this.touch(); }
  trees() {
    const T = this.S.model.trees, m = new THREE.Matrix4(), c = new THREE.Color(); for (const o of [this.crown, this.trunk]) if (o) { this.scene.remove(o); o.dispose(); }
    [this.crown, this.trunk] = [[this.crownG, this.crownM], [this.trunkG, this.trunkM]].map(([g, mt]) => { const o = new THREE.InstancedMesh(g, mt, Math.max(1, T.length)); o.count = T.length; o.castShadow = o.receiveShadow = true; o.frustumCulled = false; this.scene.add(o); return o; });
    T.forEach((t, i) => { m.makeScale(t.s, t.s, t.s).setPosition(t.x, t.y, this.z(t.x, t.y)); this.crown.setMatrixAt(i, m); this.trunk.setMatrixAt(i, m); });
    this.treeColors(); this.vis(); this.touch();
  }
  treeColors() { const c = new THREE.Color(), s = new THREE.Color(SEL); this.S.model.trees.forEach((t, i) => this.crown.setColorAt(i, t === this.selected ? s : c.set(this.colors.agac.color).multiplyScalar(.94 + (i * 37 % 13) / 100))); if (this.crown.instanceColor) this.crown.instanceColor.needsUpdate = true; }
  mark() { const b = this.S.model.buildings.includes(this.selected) ? [this.selected] : []; this.bSel.geometry.dispose(); this.bSel.geometry = this.geom(b); this.bSel.visible = b.length > 0; }
  select(o) { this.selected = o; this.mark(); this.treeColors(); this.touch(); }

  vis() { const C = this.colors, on = l => l.visible && l.opacity > 0; if (this.crown) this.crown.visible = this.trunk.visible = on(C.agac) && this.crown.count > 0; this.bMesh.visible = on(C.bina) && this.S.model.buildings.length > 0; this.skirt.visible = on(C.zemin); this.lines.forEach(l => l.visible = on(C.egri) && l.hasData); }
  style() {
    const C = this.colors, op = (m, l) => { m.opacity = l.opacity; const t = l.opacity < 1; if (m.transparent !== t) { m.transparent = t; m.needsUpdate = true; } };
    this.bMesh.material.color.set(C.bina.color); op(this.bMesh.material, C.bina); this.crownM.color.set('#fff'); op(this.crownM, C.agac); this.trunkM.color.set(C.agac.color).multiplyScalar(.7); op(this.trunkM, C.agac);
    this.skirt.material.color.set(C.zemin.color); op(this.skirt.material, C.zemin); op(this.terrain.material, { opacity: C.zemin.visible ? C.zemin.opacity : 0 }); this.terrain.material.opacity = 1; this.terrain.castShadow = C.zemin.visible;
    for (const m of [this.lineM, this.lineM2]) { m.color.set(C.egri.color); m.opacity = C.egri.opacity; }
    if (this.crown) this.treeColors(); this.paintGround(); this.vis(); this.touch();
  }
  dir(az, alt) { return new THREE.Vector3(Math.sin(az * RAD) * Math.cos(alt * RAD), Math.cos(az * RAD) * Math.cos(alt * RAD), Math.sin(alt * RAD)); }
  aim(v) { const c = this.ctl.target.z * .5; this.sun.target.position.set(0, 0, c); this.sun.target.updateMatrixWorld(); this.sun.position.copy(v).multiplyScalar(this.size * 2).add(this.sun.target.position); }
  light() {
    const s = Math.sin(this.set.alt * RAD); this.sunI = Math.PI * SUN / Math.max(.34, s); this.E = this.sunI / Math.PI * s + SKY;
    this.sun.intensity = this.sunI; this.sun.shadow.intensity = this.set.shadow / 100; this.aim(this.dir(this.set.sun, this.set.alt)); this.hemi.intensity = Math.PI * SKY; this.plane.material.color.set(BG).multiplyScalar(1 / this.E); this.touch();
  }

  /** pad: panelin kapattığı sağ ve alt piksel */
  setPad(right, bottom) { this.pad = [right, bottom]; this.resize(); }
  resize() { const w = this.host.clientWidth, h = this.host.clientHeight; if (!w || !h) return; this.W = w; this.H = h; this.r.setSize(w, h, false); this.cam.aspect = w / h; const [R, B] = this.pad; this.cam.setViewOffset(w, h, R / 2, B / 2, w, h); this.cam.updateProjectionMatrix(); this.free?.dispose(); this.free = null; this.touch(); }
  view(name) {
    const t = { ust: [0, 1], izo: [35, 52], alcak: [28, 76] }[name], fw = (this.W - this.pad[0]) / this.H, fh = (this.H - this.pad[1]) / this.H, d = this.size * .5 / Math.tan(12 * RAD) * 1.28 / Math.min(1, fw / 1.36, fh);
    this.orbit(t[0], t[1], d);
  }
  orbit(az, polar, d = this.cam.position.distanceTo(this.ctl.target)) { const p = Math.max(.6, polar) * RAD, a = az * RAD; this.ctl.target.x = this.ctl.target.y = 0; this.cam.position.set(-Math.sin(a) * Math.sin(p) * d, -Math.cos(a) * Math.sin(p) * d, Math.cos(p) * d).add(this.ctl.target); this.ctl.update(); this.touch(); }
  angles() { return [((Math.round(-this.ctl.getAzimuthalAngle() / RAD) % 360) + 360) % 360, Math.round(90 - this.ctl.getPolarAngle() / RAD)]; }

  // ---- görüntü: hareket ederken hızlı, durunca örnek biriktirerek yumuşak gölgeli ----
  touch() { this.n = 0; this.dirty = true; this.at = performance.now(); }
  targets(w, h) { const o = { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false }, a = new THREE.WebGLRenderTarget(w, h, o), b = new THREE.WebGLRenderTarget(w, h, { ...o, depthBuffer: false }); return { a, b, w, h, dispose() { a.dispose(); b.dispose(); } }; }
  pass(mat, to) { this.quad.material = mat; this.r.setRenderTarget(to); const c = this.r.autoClear; this.r.autoClear = false; this.r.render(this.qs, this.qc); this.r.autoClear = c; }
  sample(T, i, view) {
    const hal = (k, b) => { let f = 1, r = 0; while (k > 0) { f /= b; r += f * (k % b); k = Math.floor(k / b); } return r; }, u = hal(i + 1, 2), v = hal(i + 1, 3), sunny = i % 3 === 0;
    this.hemi.intensity = Math.PI * SKY * .45; // gölgede kalan yüzler tam kararmasın
    if (sunny) { const j = i / 3, a = hal(j + 1, 2) * 2 * Math.PI, r = Math.sqrt(hal(j + 1, 3)) * 2.4; this.sun.intensity = this.sunI * 3; this.aim(this.dir(this.set.sun + r * Math.cos(a) / Math.cos(this.set.alt * RAD), Math.min(89, this.set.alt + r * Math.sin(a)))); }
    else { const s = .12 + .88 * u; this.sun.intensity = Math.PI * SKY * .55 * 1.5 / .56; this.aim(this.dir(v * 360, Math.asin(s) / RAD)); } // s ortalaması .56: yatay düzlemde toplam SKY
    const [fw, fh, x, y, w, h] = view; this.cam.setViewOffset(fw, fh, x + (hal(i + 1, 5) - .5) * w / T.w, y + (hal(i + 1, 7) - .5) * h / T.h, w, h);
    this.r.setRenderTarget(T.a); this.r.render(this.scene, this.cam); this.addM.uniforms.t.value = T.a.texture; this.addM.uniforms.a.value = 1 / (i + 1); this.pass(this.addM, T.b);
  }
  frame() {
    const max = this.mobile ? 36 : 72; if (!this.dirty && this.n >= max) return;
    const view = [this.W, this.H, this.pad[0] / 2, this.pad[1] / 2, this.W, this.H];
    if (performance.now() - this.at < 220 || this.hold) { if (this.dirty) { this.light0(); this.lineRes(this.W, this.H, 1); this.r.setRenderTarget(null); this.r.render(this.scene, this.cam); this.dirty = false; } this.n = 0; return; }
    const p = this.r.getPixelRatio(), w = Math.round(this.W * p), h = Math.round(this.H * p); if (!this.free) this.free = this.targets(w, h); this.lineRes(w, h, p);
    this.sample(this.free, this.n++, view); if (this.n >= 12 || this.n >= max) { this.outM.uniforms.t.value = this.free.b.texture; this.pass(this.outM, null); } this.dirty = false; this.light0();
  }
  light0() { this.cam.setViewOffset(this.W, this.H, this.pad[0] / 2, this.pad[1] / 2, this.W, this.H); this.sun.intensity = this.sunI; this.hemi.intensity = Math.PI * SKY; this.aim(this.dir(this.set.sun, this.set.alt)); }

  lineRes(w, h, k) { for (const [m, b] of [[this.lineM, 1.1], [this.lineM2, 2], [this.draft.material, 3]]) { m.resolution.set(w, h); m.linewidth = b * k; } }

  /** Yüksek çözünürlüklü PNG. onp(0..1) ilerleme */
  async png(w, h, onp) {
    const lim = Math.min(this.r.capabilities.maxTextureSize, this.r.getContext().getParameter(this.r.getContext().MAX_RENDERBUFFER_SIZE)); if (Math.max(w, h) > lim) { const k = lim / Math.max(w, h); w = Math.floor(w * k); h = Math.floor(h * k); }
    cancelAnimationFrame(this.raf); const T = this.targets(w, h), fov = this.cam.fov, asp = this.cam.aspect, av = (this.W - this.pad[0]) / (this.H - this.pad[1]), ae = w / h, N = 96, sel = this.selected, dr = this.draft.visible;
    let out;
    try {
      if (sel) this.select(null); this.draft.visible = false;
      const tan = Math.tan(fov / 2 * RAD) * (this.H - this.pad[1]) / this.H * Math.max(1, av / ae); this.cam.fov = 2 * Math.atan(tan) / RAD; this.cam.aspect = ae;
      this.lineRes(w, h, Math.max(w, h) / 1900);
      for (let i = 0; i < N; i++) { this.sample(T, i, [w, h, 0, 0, w, h]); if (i % 4 === 3) { onp?.(i / N); await new Promise(r => setTimeout(r)); if (this.dead) throw Error('Render durduruldu.'); } }
      const F = new THREE.WebGLRenderTarget(w, h, { depthBuffer: false }); this.outM.uniforms.t.value = T.b.texture; this.pass(this.outM, F);
      const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const g = cv.getContext('2d'), rows = 256, buf = new Uint8ClampedArray(w * rows * 4);
      for (let y = 0; y < h; y += rows) { const q = Math.min(rows, h - y); this.r.readRenderTargetPixels(F, 0, y, w, q, new Uint8Array(buf.buffer)); const im = g.createImageData(w, q); for (let j = 0; j < q; j++) im.data.set(buf.subarray(j * w * 4, (j + 1) * w * 4), (q - 1 - j) * w * 4); g.putImageData(im, 0, h - y - q); }
      F.dispose(); out = await new Promise((ok, no) => cv.toBlob(b => b ? ok(b) : no(Error('PNG oluşturulamadı. Daha küçük boyut seç.')), 'image/png'));
    } finally { T.dispose(); this.cam.fov = fov; this.cam.aspect = asp;this.draft.visible = dr; this.light0(); if (!this.dead) { if (sel) this.select(sel); this.resize(); this.loop(); } }
    return out;
  }

  // ---- seçme ve zemin isabeti ----
  ray(e) { const r = this.r.domElement.getBoundingClientRect(), c = new THREE.Raycaster(); this.cam.updateMatrixWorld(); c.setFromCamera(new THREE.Vector2((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2), this.cam); return c; }
  ground(e) {
    const { origin: o, direction: d } = this.ray(e).ray, H = this.size / 2, top = (this.S.dem.max - this.S.dem.min) * this.set.ex + 1; if (d.z >= 0) return null;
    let t = Math.max(0, (top - o.z) / d.z), end = -o.z / d.z + 1, st = (end - t) / 400, f = t => { const x = o.x + d.x * t, y = o.y + d.y * t; return o.z + d.z * t - this.z(x, y); };
    for (; t <= end + st; t += st) if (f(t) <= 0) { let a = t - st, b = t; for (let i = 0; i < 18; i++) { const m = (a + b) / 2; if (f(m) > 0) a = m; else b = m; } const x = o.x + d.x * b, y = o.y + d.y * b; return Math.abs(x) <= H && Math.abs(y) <= H ? [x, y] : null; }
    return null;
  }
  pick(e) {
    const c = this.ray(e), h = []; if (this.bMesh.visible) h.push(...c.intersectObject(this.bMesh)); if (this.crown.visible) { this.crown.computeBoundingSphere(); h.push(...c.intersectObject(this.crown)); } h.sort((a, b) => a.distance - b.distance);
    if (!h[0]) return null; return h[0].object === this.crown ? this.S.model.trees[h[0].instanceId] : this.S.model.buildings[this.owner[h[0].faceIndex]];
  }
  setDraft(pts) { this.draft.visible = pts.length > 1; if (!this.draft.visible) return this.touch(); const s = [], up = this.size * .002; for (let i = 0; i < pts.length - 1; i++) s.push(...pts[i], this.z(...pts[i]) + up, ...pts[i + 1], this.z(...pts[i + 1]) + up); this.draft.geometry.dispose(); this.draft.geometry = new LineSegmentsGeometry(); this.draft.geometry.setPositions(s); this.touch(); }
  dispose() { this.dead = true; cancelAnimationFrame(this.raf); this.ro.disconnect(); this.ctl.dispose(); this.free?.dispose(); this.scene.traverse(o => { o.geometry?.dispose?.(); o.material?.dispose?.(); }); this.tex.dispose(); this.r.dispose(); this.r.forceContextLoss(); this.r.domElement.remove(); }
}
export const cleanRing = (pts, H) => { const r = clipRing(pts, -H, -H, H, H); return r.length > 2 && Math.abs(ringArea(r)) > 4 ? r : null; };
export { inRing };
