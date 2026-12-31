// Harita verisinden baştan kurulan 3D model. Z yukarı, birim metre. Fotoğraf kullanılmaz:
// zemindeki yeşil alan, su ve yollar vektör veriden çizilir.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { Realistic, buildingGeometry, freeAfterUpload, EXPOSURE } from './realistic.js';
import { inRing, clipRing, ringArea } from './geo.js';
import { t } from './i18n.js';

export const LAYERS = ['zemin', 'yesil', 'agac', 'su', 'yol', 'bina', 'egri'];
const L = (...c) => Object.fromEntries(LAYERS.map((k, i) => [k, { color: c[i], opacity: 1, visible: true }]));
export const DEFAULTS = () => ({
  mode: 'gercekci', taban: true,
  gercekci: { ...L('#B5A98A', '#7F8F55', '#5B7038', '#4C6B78', '#5E5E61', '#D9D0C2', '#3A3A3A'), egri: { color: '#3A3A3A', opacity: .8, visible: false } },
  renkli: L('#F1EEE6', '#B9C4AE', '#A3B196', '#9FB0BC', '#D6D6D3', '#FBF5EA', '#4A4A4A'),
  beyaz: { ...L('#E9E6DE', '#E1DED5', '#F1EFE9', '#D3D1CA', '#F2F0EA', '#FFFFFF', '#77736B'), egri: { color: '#77736B', opacity: .7, visible: false } },
  // gerçekçi modda güneş batıda, gölgeler yana düşüp görünür; diğer modlarda harita geleneği olan kuzeybatı ışığı
  sun: 285, alt: 32, suns: { gercekci: [285, 32], renkli: [315, 42], beyaz: [315, 34] }, shadow: 92, golge: true, mono: { on: false, color: '#E9E4DA' }, ex: null
});
const BG = '#F7F5F0', SEL = '#E64A19', RAD = Math.PI / 180, SKY = .5, SUN = .43, W_SKY = .36, W_SUN = .6; // W_: beyaz makette biçimi ışık ve gölge anlatır

/** Yeşil alanlara simgesel ağaç yerleştirir (konumlar temsilîdir). */
export function seedTrees(S) {
  const { area, osm } = S; if (!osm) return [];
  const N = 1024, cv = document.createElement('canvas'); cv.width = cv.height = N; const g = cv.getContext('2d', { willReadFrequently: true }), k = N / area.size;
  const path = rs => { g.beginPath(); for (const r of rs) { r.forEach((p, i) => g[i ? 'lineTo' : 'moveTo']((p[0] + area.half) * k, (area.half - p[1]) * k)); g.closePath(); } };
  for (const [kind, v] of [['cim', 60], ['park', 150], ['orman', 250]]) { g.fillStyle = `rgb(${v},0,0)`; for (const f of osm.green) if (f.kind === kind) { path(f.rings); g.fill('evenodd'); } }
  g.fillStyle = g.strokeStyle = '#000'; for (const f of [...osm.water, ...osm.buildings]) { path(f.rings); g.fill('evenodd'); g.lineWidth = 4 * k; g.stroke(); }
  for (const r of osm.roads) { g.lineWidth = (r.w + 4) * k; g.beginPath(); r.pts.forEach((p, i) => g[i ? 'lineTo' : 'moveTo']((p[0] + area.half) * k, (area.half - p[1]) * k)); g.stroke(); }
  const d = g.getImageData(0, 0, N, N).data; let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const mask = new Uint8Array(N * N); for (let i = 0; i < mask.length; i++) mask[i] = d[i * 4];
  const r0 = treeSize(area); let gap = r0 * 2.5, out;
  for (;;) {
    out = []; for (let y = -area.hh + gap; y < area.hh - gap; y += gap) for (let x = -area.hw + gap; x < area.hw - gap; x += gap) {
      const px = x + (rnd() - .5) * gap * .9, py = y + (rnd() - .5) * gap * .9, v = d[((Math.min(N - 1, (area.half - py) * k) | 0) * N + (Math.min(N - 1, (px + area.half) * k) | 0)) * 4];
      if (v > 200 ? rnd() < .85 : v > 100 ? rnd() < .4 : v > 40 && rnd() < .07) out.push({ x: px, y: py, s: r0 * (.75 + rnd() * .5), k: v > 200 ? 1 : v > 100 ? 2 : 3 });
    }
    if (out.length < 9000) { S.forest = { mask, N, gap }; return out; } gap *= 1.3;
  }
}
export const treeSize = area => Math.max(2.4, Math.min(9, area.size / 400));

/** Nokta kümesini, sığdırmaya yetecek uç noktalarına indirir (400 yönde en uçtaki) */
const DIRS = Array.from({ length: 400 }, (_, i) => { const z = 1 - (i + .5) / 200, r = Math.sqrt(1 - z * z), a = i * 2.399963; return [Math.cos(a) * r, Math.sin(a) * r, z]; });
export function support(V) { const S = new Set(); for (const [x, y, z] of DIRS) { let m = -Infinity, k = null; for (const p of V) { const d = p[0] * x + p[1] * y + p[2] * z; if (d > m) { m = d; k = p; } } if (k) S.add(k); } return [...S]; }

/** Gök ışığının modelden çok uzağa varan solgun gölgesi (en çok %5) görüntü kenarında çizgi bırakmasın, son %3'te sıfıra iner */
function feather(im, top, H) { const d = im.data, w = im.width, e = Math.max(2, Math.min(w, H) * .03); for (let y = 0, k = 3; y < im.height; y++) for (let x = 0; x < w; x++, k += 4) if (d[k] && d[k] < 13) { const m = Math.min(x, w - 1 - x, y + top, H - 1 - y - top); if (m < e) d[k] *= m / e; } }

const ACES = `uniform float k;vec3 aces(vec3 c){const mat3 A=mat3(vec3(.59719,.07600,.02840),vec3(.35458,.90834,.13383),vec3(.04823,.01566,.83777));const mat3 B=mat3(vec3(1.60475,-.10208,-.00327),vec3(-.53108,1.10813,-.07276),vec3(-.07367,-.00605,1.07602));c=A*(c*k/.6);vec3 a=c*(c+.0245786)-.000090537,b=c*(.983729*c+.4329510)+.238081;return clamp(B*(a/b),0.,1.);}`;

export class Model3D {
  constructor(host, S, set) {
    this.S = S; this.set = set; this.host = host; this.W = 1; this.H = 1; this.pad = [0, 0, 0]; this.asp = 16 / 9; this.shadowStale = this.topStale = true;
    const { area, dem } = S; this.size = area.size; this.sel = new Set(); // seçili binalar ve ağaçlar
    const r = this.r = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    r.domElement.className = 'gl'; host.prepend(r.domElement); r.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.shadowMap.autoUpdate = false;
    this.mobile = matchMedia('(pointer:coarse)').matches;
    const sc = this.scene = new THREE.Scene(); sc.background = new THREE.Color(BG);
    this.cam = new THREE.PerspectiveCamera(24, 1, this.size / 100, this.size * 90); this.cam.up.set(0, 0, 1);
    this.sun = new THREE.DirectionalLight(0xffffff, 1); this.sun.castShadow = true; const m = Math.min(this.mobile ? 2048 : 4096, r.capabilities.maxTextureSize); this.sun.shadow.mapSize.set(m, m); this.sun.shadow.radius = 2.5;
    
    this.hemi = new THREE.AmbientLight(0xffffff, Math.PI * SKY); sc.add(this.sun, this.sun.target, this.hemi);

    // arazi
    const n = dem.nx, e = dem.ny, geo = this.tGeo = new THREE.BufferGeometry(), pos = new Float32Array(n * e * 3), uv = new Float32Array(n * e * 2), idx = new Uint32Array((n - 1) * (e - 1) * 6);
    for (let j = 0, k = 0; j < e; j++) for (let i = 0; i < n; i++, k++) { pos[k * 3] = i * dem.sx - dem.hw; pos[k * 3 + 1] = j * dem.sy - dem.hh; uv[k * 2] = i / (n - 1); uv[k * 2 + 1] = j / (e - 1); }
    for (let j = 0, k = 0; j < e - 1; j++) for (let i = 0; i < n - 1; i++) { const a = j * n + i; idx.set([a, a + 1, a + n + 1, a, a + n + 1, a + n], k); k += 6; }
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); geo.setIndex(new THREE.BufferAttribute(idx, 1));
    this.cv = document.createElement('canvas'); this.texK = Math.min(this.mobile ? 2048 : 4096, r.capabilities.maxTextureSize) / area.size; this.cv.width = Math.round(area.w * this.texK); this.cv.height = Math.round(area.h * this.texK); // piksel/metre iki yönde aynı: doku sünmez
    this.tex = new THREE.CanvasTexture(this.cv); this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.anisotropy = r.capabilities.getMaxAnisotropy();
    const mat = o => new THREE.MeshLambertMaterial(o), mesh = (g, m, cast = true) => { const o = new THREE.Mesh(g, m); o.castShadow = cast; o.receiveShadow = true; o.frustumCulled = false; sc.add(o); return o; };
    this.terrain = mesh(geo, mat({ map: this.tex, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }));
    this.skirt = mesh(new THREE.BufferGeometry(), mat({}));
    this.lid = mesh(new THREE.PlaneGeometry(area.w, area.h), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, shadowSide: THREE.DoubleSide })); // maketin içinde görünmez kapak: gölge payı yüzünden taban kenarında açık çizgi kalmasın
    this.plane = mesh(new THREE.PlaneGeometry(this.size * 120, this.size * 120), mat({}), false);
    this.bMesh = mesh(new THREE.BufferGeometry(), mat({})); this.bSel = mesh(new THREE.BufferGeometry(), mat({ color: SEL, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    this.crownG = new THREE.IcosahedronGeometry(1, 2).scale(1, 1, 1.12).translate(0, 0, 1.75); this.trunkG = new THREE.CylinderGeometry(.11, .14, 1.2, 6).rotateX(Math.PI / 2).translate(0, 0, .5);
    this.crownM = mat({}); this.trunkM = mat({});
    this.lineM = new LineMaterial({ linewidth: 1.1, transparent: true }); this.lineM2 = new LineMaterial({ linewidth: 2, transparent: true });
    this.lines = [false, true].map(ix => { const g = new LineSegmentsGeometry(), o = new LineSegments2(g, ix ? this.lineM2 : this.lineM); o.frustumCulled = false; sc.add(o); return o; });
    this.draft = new LineSegments2(new LineSegmentsGeometry(), new LineMaterial({ color: SEL, linewidth: 3, depthTest: false })); this.draft.visible = false; this.draft.frustumCulled = false; this.draft.renderOrder = 9; sc.add(this.draft);
    for (const o of [...this.lines, this.draft]) o.onBeforeRender = () => { }; // çözünürlüğü lineRes verir (ekran dışı hedeflerde boyut farklı)

    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), null); this.quad.frustumCulled = false; this.qs = new THREE.Scene(); this.qs.add(this.quad); this.qc = new THREE.Camera();
    const v = 'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}';
    this.addM = new THREE.ShaderMaterial({ vertexShader: v, fragmentShader: 'uniform sampler2D t;varying vec2 u;void main(){gl_FragColor=texture2D(t,u);}', uniforms: { t: { value: null } }, transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.ConstantAlphaFactor, blendDst: THREE.OneMinusConstantAlphaFactor }); // blendAlpha: örneğin ortalamadaki payı, saydamlık kanalı da ortalanır
    this.outM = new THREE.ShaderMaterial({ vertexShader: v, fragmentShader: ACES + 'uniform sampler2D t;uniform float al;varying vec2 u;void main(){vec4 s=texture2D(t,u);float o=al>0.?clamp(s.a,0.,1.):1.;vec3 c=al>0.?s.rgb/max(s.a,1e-4):s.rgb;c=k>0.?aces(c):clamp(c,0.,1.);gl_FragColor=vec4(mix(c*12.92,1.055*pow(max(c,vec3(1e-5)),vec3(1./2.4))-.055,step(.0031308,c)),o);}', uniforms: { t: { value: null }, k: { value: 0 }, al: { value: 0 } }, depthTest: false, depthWrite: false });
    this.castM = new THREE.ShadowMaterial({ transparent: false, blending: THREE.NoBlending, fog: false }); // render'da zeminin yerine geçer: yalnızca gölgeyi saydamlık olarak yazar
    this.ctl = new OrbitControls(this.cam, r.domElement); Object.assign(this.ctl, { enableDamping: false, maxPolarAngle: 88 * RAD, minDistance: this.size * .25, maxDistance: this.size * 60, zoomToCursor: false });
    this.ctl.addEventListener('change', () => { if (this.vname && !this.fitting && this.drag) { this.vname = 'aci'; return this.view('aci'); } this.touch(true); this.onview?.(); });
    // döndürürken sığdırma sürer; yakınlaştırma ve kaydırma kareyi kullanıcıya bırakır
    this.ctl.addEventListener('start', () => { this.drag = [0, 3].includes(this.ctl.state); if (!this.drag) this.vname = null; }); this.ctl.addEventListener('end', () => { this.drag = false; });
    this.flat = { terrain: this.terrain.material, bMesh: this.bMesh.material, skirt: this.skirt.material, plane: this.plane.material };

    r.domElement.addEventListener('webglcontextlost', e => { e.preventDefault(); if (!this.dead) { this.lost = true; this.onlost?.(); } }); // bellek yetmedi: ekran donmasın, uyarı çıksın
    this.setMode(); this.resize();
    this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(host);
    this.loop = () => { this.raf = requestAnimationFrame(this.loop); this.frame(); }; this.loop();
  }
  /** Düşey abartı; topografya kapalıyken (set.duz) sıfırdır, arazi düz plaka olur */
  get ex() { return this.set.duz ? 0 : this.set.ex; }
  z(x, y) { return (this.S.dem.sample(x, y) - this.S.dem.min) * this.ex; }
  get colors() { return this.set[this.set.mode]; }

  get shade() { return this.set.golge ? this.set.shadow / 100 : 0; }
  get skyK() { return this.set.mode === 'beyaz' ? W_SKY : SKY; }
  get real() { return this.set.mode === 'gercekci'; }
  /** Görünüm değişince malzemeleri ve ona bağlı geometriyi değiştirir */
  setMode() {
    const on = this.real; if (on) this.R ||= new Realistic(this); if (this.was === on) { this.light(); return this.style(); } this.was = on; this.q = this.mobile ? 0 : 1; const R = this.R, F = this.flat;
    Object.entries(on ? { terrain: R.ground, bMesh: R.build, skirt: R.skirt, plane: R.floor } : F).forEach(([k, m]) => this[k].material = m);
    if (R) { R.dome.visible = on; if (!on) { R.clearTrees(); R.road.visible = false; } } this.scene.fog = on ? R.fog : null; this.scene.background = on ? null : new THREE.Color(BG);
    this.r.toneMapping = on ? THREE.ACESFilmicToneMapping : THREE.NoToneMapping; this.r.toneMappingExposure = this.outM.uniforms.k.value = on ? EXPOSURE : 0; if (!on) for (const l of [this.sun, this.hemi]) l.color.set(0xffffff);
    this.relief();
  }

  /** Zemin çizimi: vektör yeşil alan, su, yol */
  paintGround() {
    if (this.real) return this.R.paint(this.colors);
    const { area, osm } = this.S, g = this.cv.getContext('2d', { willReadFrequently: true }), k = this.texK, C = this.colors, X = x => (x + area.hw) * k, Y = y => (area.hh - y) * k;
    const use = l => { g.globalAlpha = l.opacity; g.fillStyle = g.strokeStyle = l.color; return l.visible && l.opacity > 0; };
    const poly = rs => { for (const r of rs) { r.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](X(p[0]), Y(p[1]))); g.closePath(); } };
    g.clearRect(0, 0, this.cv.width, this.cv.height); if (use(C.zemin)) g.fillRect(0, 0, this.cv.width, this.cv.height);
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
    const { dem, contours } = this.S, ex = this.ex, n = dem.nx, m = dem.ny, p = this.tGeo.attributes.position, base = this.base = -this.size * (this.set.duz ? .012 : .006); this.P = null;
    for (let k = 0; k < n * m; k++) p.array[k * 3 + 2] = (dem.h[k] - dem.min) * ex; p.needsUpdate = true; this.tGeo.computeVertexNormals();
    const v = [], at = (i, j) => [i * dem.sx - dem.hw, j * dem.sy - dem.hh, (dem.h[j * n + i] - dem.min) * ex];
    const wall = (a, b) => v.push(...a, a[0], a[1], base, b[0], b[1], base, ...a, b[0], b[1], base, ...b);
    for (let i = 0; i < n - 1; i++) { wall(at(i, 0), at(i + 1, 0)); wall(at(i + 1, m - 1), at(i, m - 1)); } for (let j = 0; j < m - 1; j++) { wall(at(0, j + 1), at(0, j)); wall(at(n - 1, j), at(n - 1, j + 1)); }
    this.skirt.geometry.dispose(); this.skirt.geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); this.skirt.geometry.computeVertexNormals();
    this.plane.position.z = base; this.lid.position.z = base * .35; const up = this.size * .0007;
    for (const ix of [0, 1]) { const s = []; for (const c of contours) if (c.index === !!ix) { const z = (c.z - dem.min) * ex + up, P = c.pts, m = c.closed ? P.length : P.length - 1, at = c.own ? p => Math.max(z, this.z(...p) + up) : () => z; /* own: yüklenen plandaki çizgi, araziye gömülmesin */ for (let i = 0; i < m; i++) { const a = P[i], b = P[(i + 1) % P.length]; s.push(a[0], a[1], at(a), b[0], b[1], at(b)); } } this.lines[ix].geometry.dispose(); this.lines[ix].geometry = new LineSegmentsGeometry(); this.lines[ix].hasData = s.length > 0; if (s.length) this.lines[ix].geometry.setPositions(s); }
    const mid = (dem.max - dem.min) * ex * .35; this.ctl.target.z = mid; this.ctl.update(); if (this.real) this.R.roads(); if (this.cutAt) this.setCuts(...this.cutAt); this.buildings(); this.trees(); this.light(); this.style(); if (this.vname && this.W > 1) this.view(this.vname);
  }

  prism(b, v, own, id) {
    const o = b.rings[0]; let lo = Infinity, sum = 0; for (const p of o) { const z = this.z(...p); lo = Math.min(lo, z); sum += z; }
    const top = sum / o.length + b.h, bot = b.base ? sum / o.length + b.base : lo - 2;
    const rings = b.rings.map((r, i) => (ringArea(r) > 0) === (i === 0) ? r : [...r].reverse());
    for (const r of rings) for (let i = 0; i < r.length; i++) { const a = r[i], c = r[(i + 1) % r.length]; v.push(a[0], a[1], bot, c[0], c[1], bot, c[0], c[1], top, a[0], a[1], bot, c[0], c[1], top, a[0], a[1], top); own?.push(id, id); }
    const V = rings.map(r => r.map(p => new THREE.Vector2(...p))), all = V.flat();
    for (const t of THREE.ShapeUtils.triangulateShape(V[0], V.slice(1))) { for (const i of t) v.push(all[i].x, all[i].y, top); own?.push(id); }
  }
  geom(list, own) { if (this.real) return freeAfterUpload(buildingGeometry(list, (x, y) => this.z(x, y), own, this.mobile && this.S.model.buildings.length > 12000)); const v = []; list.forEach((b, i) => this.prism(b, v, own, i)); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); if (v.length) g.computeVertexNormals(); return g; }
  buildings() { this.P = null; this.owner = []; this.bMesh.geometry.dispose(); this.bMesh.geometry = this.geom(this.S.model.buildings, this.owner); this.mark(); this.touch(); }
  trees() {
    this.P = null;    const T = this.S.model.trees, m = new THREE.Matrix4(), c = new THREE.Color(); for (const o of [this.crown, this.trunk]) if (o) { this.scene.remove(o); o.dispose(); }
    if (this.real) { this.crown = this.trunk = null; this.R.trees(this.q); this.vis(); return this.touch(); }
    [this.crown, this.trunk] = [[this.crownG, this.crownM], [this.trunkG, this.trunkM]].map(([g, mt]) => { const o = new THREE.InstancedMesh(g, mt, Math.max(1, T.length)); o.count = T.length; o.castShadow = o.receiveShadow = true; o.frustumCulled = false; this.scene.add(o); return o; });
    T.forEach((t, i) => { m.makeScale(t.s, t.s, t.s).setPosition(t.x, t.y, this.z(t.x, t.y)); this.crown.setMatrixAt(i, m); this.trunk.setMatrixAt(i, m); });
    this.treeColors(); this.vis(); this.touch();
  }
  treeColors() { if (this.real) return this.R.colorTrees(); const c = new THREE.Color(), s = new THREE.Color(SEL); this.S.model.trees.forEach((t, i) => this.crown.setColorAt(i, this.sel.has(t) ? s : c.set(this.colors.agac.color).multiplyScalar(.94 + (i * 37 % 13) / 100))); if (this.crown.instanceColor) this.crown.instanceColor.needsUpdate = true; }
  mark() { const b = [...this.sel].filter(o => o.rings); this.bSel.geometry.dispose(); this.bSel.geometry = this.geom(b); this.bSel.visible = b.length > 0; }
  select(list) { this.sel = new Set(list); this.mark(); this.treeColors(); this.touch(); }

  vis() { this.P = null; const C = this.colors, on = l => l.visible && l.opacity > 0; if (this.crown) this.crown.visible = this.trunk.visible = on(C.agac) && this.crown.count > 0; this.bMesh.visible = on(C.bina) && this.S.model.buildings.length > 0; this.skirt.visible = this.lid.visible = on(C.zemin) && this.set.taban; if (this.real) { this.R.road.visible = on(C.yol); for (const t of this.R.meshes) t.I.visible = on(C.agac); this.terrain.visible = on(C.zemin); } else this.terrain.visible = true; this.lines.forEach(l => l.visible = on(C.egri) && l.hasData && !this.set.duz); }
  style() {
    const C = this.colors, op = (m, l) => { m.opacity = l.opacity; const t = l.opacity < 1; if (m.transparent !== t) { m.transparent = t; m.needsUpdate = true; } };
    if (this.real) {
      const R = this.R; R.tint(C, DEFAULTS().gercekci); op(R.build, C.bina); op(R.treeM, C.agac); op(R.ground, C.zemin); op(R.skirt, C.zemin); op(R.roadM, C.yol); this.terrain.castShadow = true;
      for (const m of [this.lineM, this.lineM2]) { m.color.set(C.egri.color); m.opacity = C.egri.opacity; } this.treeColors(); this.paintGround(); this.vis(); return this.touch();
    }
    this.bMesh.material.color.set(this.set.mono.on ? this.set.mono.color : C.bina.color); op(this.bMesh.material, C.bina); this.crownM.color.set('#fff'); op(this.crownM, C.agac); this.trunkM.color.set(C.agac.color).multiplyScalar(.7); op(this.trunkM, C.agac);
    this.skirt.material.color.set(C.zemin.color); op(this.skirt.material, C.zemin); op(this.terrain.material, { opacity: C.zemin.visible ? C.zemin.opacity : 0 }); this.terrain.material.opacity = 1; this.terrain.castShadow = C.zemin.visible;
    for (const m of [this.lineM, this.lineM2]) { m.color.set(C.egri.color); m.opacity = C.egri.opacity; }
    if (this.crown) this.treeColors(); this.paintGround(); this.vis(); this.touch();
  }
  dir(az, alt) { return new THREE.Vector3(Math.sin(az * RAD) * Math.cos(alt * RAD), Math.cos(az * RAD) * Math.cos(alt * RAD), Math.sin(alt * RAD)); }
  /** Güneşi v yönüne koyar. Gölge kamerası modeli ve gölgenin düştüğü yeri tam kaplar: alçak güneşte uzun gölge kesilmez */
  aim(v) {
    this.sunZ = v.z; const s = this.sun, c = s.shadow.camera, D = this.size * 2; s.target.position.set(0, 0, 0); s.target.updateMatrixWorld(); s.position.copy(v).multiplyScalar(D);
    const h = Math.hypot(v.x, v.y) || 1, X = [-v.y / h, v.x / h, 0], Y = [-v.z * X[1], v.z * X[0], h]; let x = 0, y = 0, n = Infinity, f = 0; for (const p of this.body()) { const q = D - p[0] * v.x - p[1] * v.y - p[2] * v.z; x = Math.max(x, Math.abs(p[0] * X[0] + p[1] * X[1])); y = Math.max(y, Math.abs(p[0] * Y[0] + p[1] * Y[1] + p[2] * Y[2])); n = Math.min(n, q); f = Math.max(f, q + (p[2] - this.base) / Math.max(.05, v.z)); }
    const g = this.size * .02; x += g; y += g; n = Math.max(this.size * .01, n - g); f += g; Object.assign(c, { left: -x, right: x, top: y, bottom: -y, near: n, far: f }); c.updateProjectionMatrix(); s.shadow.normalBias = Math.max(x, y) / this.size / .78 * this.size / s.shadow.mapSize.x * 1.2; s.shadow.bias = -.0015 * this.size / (f - n);
  }
  light() {
    if (this.real) { this.R.light(this.set); this.sun.shadow.intensity = this.shade; this.light0(); return this.touch(); }
    const s = Math.sin(this.set.alt * RAD); this.sunI = Math.PI * (this.set.mode === 'beyaz' ? W_SUN : SUN) / Math.max(.34, s); this.E = this.sunI / Math.PI * s + this.skyK;
    this.sun.intensity = this.sunI; this.sun.shadow.intensity = this.shade; this.aim(this.dir(this.set.sun, this.set.alt)); this.hemi.intensity = Math.PI * this.skyK; this.plane.material.color.set(BG).multiplyScalar(1 / this.E); this.touch();
  }

  /** pad: panelin kapattığı sağ ve alt piksel */
  /** Panel ve düğmelerin örttüğü kenarlar; kayıt alanı kalan yere oturur */
  setPad(right, bottom, top = 0) { this.pad = [right, bottom, top]; this.resize(); }
  offset() { const [R, B, T] = this.pad; return [this.W, this.H, R / 2, (B - T) / 2, this.W, this.H]; }
  resize() { const w = this.host.clientWidth, h = this.host.clientHeight; if (!w || !h) return; this.W = w; this.H = h; this.r.setSize(w, h, false); this.cam.aspect = w / h; this.cam.setViewOffset(...this.offset()); this.cam.updateProjectionMatrix(); this.free?.dispose(); this.free = null; this.touch(true); this.onframe?.(this.frameBox()); if (this.vname) this.view(this.vname); }
  /** Seçili render oranının ekranda görünen alana sığan karesi (piksel) */
  frameBox() { const [R, B, T] = this.pad, vw = Math.max(40, this.W - R), vh = Math.max(40, this.H - B - T), w = Math.min(vw - 28, (vh - 28) * this.asp); return { w, h: w / this.asp, x: vw / 2, y: T + vh / 2 }; }
  setAspect(a) { this.asp = a; this.onframe?.(this.frameBox()); if (this.vname) this.view(this.vname); }
  /** Bütün görünümlerde model ve güneş gölgesi karenin içinde kalır. */
  view(name) { this.vname = name; this.fit(...{ genel: [35, 52], kus: [0, .6], kirkbes: [20, 45], alcak: [20, 65] }[name] || this.turned()); }
  turned() { return [-this.ctl.getAzimuthalAngle() / RAD, this.ctl.getPolarAngle() / RAD]; }
  /** Sığdırma ve gölge için modelin dış noktaları: arazi, taban, bina ve ağaç tepeleri */
  body() {
    if (this.P) return this.P; const { dem, model } = this.S, { nx, ny, hw, hh } = dem, C = this.colors, on = l => l.visible && l.opacity > 0, N = 48, Z = new Float32Array((N + 1) ** 2), V = [];
    const up = (x, y, z) => { const i = Math.max(0, Math.min(N - 1, Math.floor((x + hw) / hw / 2 * N))), j = Math.max(0, Math.min(N - 1, Math.floor((y + hh) / hh / 2 * N))), k = j * (N + 1) + i; for (const q of [k, k + 1, k + N + 1, k + N + 2]) if (z > Z[q]) Z[q] = z; };
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) up(i * dem.sx - hw, j * dem.sy - hh, (dem.h[j * nx + i] - dem.min) * this.ex);
    if (on(C.bina)) for (const b of model.buildings) for (const p of b.rings[0]) up(p[0], p[1], this.z(...p) + b.h + 2); if (on(C.agac)) for (const t of model.trees) up(t.x, t.y, this.z(t.x, t.y) + t.s * 4);
    for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) V.push([(i / N * 2 - 1) * hw, (j / N * 2 - 1) * hh, Z[j * (N + 1) + i]]); for (const x of [-hw, hw]) for (const y of [-hh, hh]) V.push([x, y, this.base]);
    return this.P = support(V);
  }
  /** Gölgenin tabandaki izi; güneş yarım açıklığı kadar daha alçak alınır, yumuşak kenar da sığsın */
  cast(P) { if (!this.shade) return []; const alt = Math.max(4, this.set.alt - 2.4), k = 1 / Math.tan(alt * RAD), out = []; for (const da of [-2.4, 2.4]) { const v = this.dir(this.set.sun + da, 0); for (const [x, y, z] of P) { const L = (z - this.base) * k; if (L > 0) out.push([x - v.x * L, y - v.y * L, this.base]); } } return support(out); }
  fit(az, polar) {
    const P = this.body(), V = [...P, ...this.cast(P)], f = this.frameBox(), a = az * RAD, p = Math.max(.6, polar) * RAD, ty = Math.tan(12 * RAD) * f.h / this.H * .94, tx = ty * this.asp, B = [-Math.sin(a) * Math.sin(p), -Math.cos(a) * Math.sin(p), Math.cos(p)], R = [Math.cos(a), -Math.sin(a), 0], U = [B[1] * R[2] - B[2] * R[1], B[2] * R[0] - B[0] * R[2], B[0] * R[1] - B[1] * R[0]], dot = (q, w) => q[0] * w[0] + q[1] * w[1] + q[2] * w[2];
    const Q = V.map(q => [dot(q, R), dot(q, U), dot(q, B)]); let cx = 0, cy = 0, d = 0; const cz = this.ctl.target.set(0, 0, (this.S.dem.max - this.S.dem.min) * this.ex / 2).z * B[2];
    // en kısa uzaklık: her nokta karenin içinde, görüntü iki yönde ortalı
    for (let n = 0; n < 12; n++) {
      d = 0; for (const [x, y, z] of Q) d = Math.max(d, z - cz + Math.max(Math.abs(x - cx) / tx, Math.abs(y - cy) / ty)); if (n === 11) break;
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity; for (const [x, y, z] of Q) { const w = d - z + cz, X = (x - cx) / w, Y = (y - cy) / w; if (X < x0) x0 = X; if (X > x1) x1 = X; if (Y < y0) y0 = Y; if (Y > y1) y1 = Y; } cx += (x0 + x1) / 2 * d; cy += (y0 + y1) / 2 * d;
    }
    this.ctl.target.set(...[0, 1, 2].map(i => R[i] * cx + U[i] * cy + B[i] * cz)); this.fitting = true; this.orbit(az, polar, d); this.fitting = false;
  }
  orbit(az, polar, d = this.cam.position.distanceTo(this.ctl.target)) { const p = Math.max(.6, polar) * RAD, a = az * RAD; this.cam.position.set(-Math.sin(a) * Math.sin(p) * d, -Math.cos(a) * Math.sin(p) * d, Math.cos(p) * d).add(this.ctl.target); this.ctl.update(); this.touch(true); }
  /** Kaydırıcıyla döndürme: sığdırılmış görünüm sığdırılmış kalır */
  turn(az, polar) { if (!this.vname) return this.orbit(az, polar); this.vname = 'aci'; this.fit(az, polar); }
  angles() { return [((Math.round(-this.ctl.getAzimuthalAngle() / RAD) % 360) + 360) % 360, Math.round(90 - this.ctl.getPolarAngle() / RAD)]; }

  // ---- görüntü: hareket ederken hızlı, durunca örnek biriktirerek yumuşak gölgeli ----
  touch(cam) { this.onmove?.(); if (!cam) this.shadowStale = this.topStale = this.refit = true; this.n = 0; this.dirty = true; this.at = performance.now(); }
  targets(w, h) { const o = { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false }, a = new THREE.WebGLRenderTarget(w, h, o), b = new THREE.WebGLRenderTarget(w, h, { ...o, depthBuffer: false }); return { a, b, w, h, dispose() { a.dispose(); b.dispose(); } }; }
  pass(mat, to) { this.quad.material = mat; this.r.setRenderTarget(to); const c = this.r.autoClear; this.r.autoClear = false; this.r.render(this.qs, this.qc); this.r.autoClear = c; }
  sample(T, i, view) {
    const hal = (k, b) => { let f = 1, r = 0; while (k > 0) { f /= b; r += f * (k % b); k = Math.floor(k / b); } return r; }, u = hal(i + 1, 2), v = hal(i + 1, 3), sunny = i % 3 === 0; this.r.shadowMap.needsUpdate = this.shadowStale = true;
    if (this.real) return this.sampleReal(T, i, view, hal, u, v, sunny);
    this.hemi.intensity = Math.PI * this.skyK * .45; // gölgede kalan yüzler tam kararmasın
    if (sunny) { const j = i / 3, a = hal(j + 1, 2) * 2 * Math.PI, r = Math.sqrt(hal(j + 1, 3)) * 2.4; this.sun.intensity = this.sunI * 3; this.aim(this.dir(this.set.sun + r * Math.cos(a) / Math.cos(this.set.alt * RAD), Math.min(89, this.set.alt + r * Math.sin(a)))); }
    else { const s = .12 + .88 * u; this.sun.intensity = Math.PI * this.skyK * .55 * 1.5 / .56; this.aim(this.dir(v * 360, Math.asin(s) / RAD)); } // s ortalaması .56: yatay düzlemde toplam SKY
    this.accumulate(T, i, view, hal);
  }
  sampleReal(T, i, view, hal, u, v, sunny) {
    const R = this.R; if (this.topStale) { this.topStale = false; this.light0(); R.haze(this.cam.position.distanceTo(this.ctl.target)); R.top(); this.r.shadowMap.needsUpdate = true; }
    R.haze(this.cam.position.distanceTo(this.ctl.target)); this.hemi.color.setRGB(1, .97, .92); this.hemi.intensity = R.sky * R.amb;
    if (sunny) { const j = i / 3, a = hal(j + 1, 2) * 2 * Math.PI, r = Math.sqrt(hal(j + 1, 3)) * 1.6; this.sun.color.copy(R.sunC); this.sun.intensity = R.sunI * 3; this.aim(this.dir(this.set.sun + r * Math.cos(a) / Math.cos(this.set.alt * RAD), Math.min(89, this.set.alt + r * Math.sin(a)))); }
    else { const s = .1 + .9 * u; R.skyColor(this.sun.color, s); this.sun.intensity = R.sky * (1 - R.amb) * 1.5 / .55; this.aim(this.dir(v * 360, Math.asin(s) / RAD)); }
    this.accumulate(T, i, view, hal);
  }
  accumulate(T, i, view, hal) {
    // gölge, zemine düşen toplam ışığın bu örnekte kesilen payıdır; .6: yarı saydam ve yumuşak kalsın
    this.castM.opacity = .6 * this.sun.intensity * this.sunZ / (this.real ? this.R.sky + this.R.sunI * Math.sin(this.set.alt * RAD) : Math.PI * this.E);
    const [fw, fh, x, y, w, h] = view; this.cam.setViewOffset(fw, fh, x + (hal(i + 1, 5) - .5) * w / T.w, y + (hal(i + 1, 7) - .5) * h / T.h, w, h);
    this.r.setRenderTarget(T.a); this.r.render(this.scene, this.cam); this.addM.uniforms.t.value = T.a.texture; this.addM.blendAlpha = 1 / (i + 1); this.pass(this.addM, T.b);
  }
  frame() {
    if (this.refit && !this.hold && performance.now() - this.at > 220) this.settle();
    const max = this.mobile ? 36 : 72; if (!this.dirty && this.n >= max) return;
    const view = this.offset();
    if (this.dirty || performance.now() - this.at < 220 || this.hold) { if (this.dirty) { this.pace(); this.light0(); this.r.shadowMap.needsUpdate = this.shadowStale; this.shadowStale = false; this.lineRes(this.W, this.H, 1); this.r.setRenderTarget(null); this.r.render(this.scene, this.cam); this.dirty = false; } this.n = 0; return; }
    const p = this.r.getPixelRatio(), w = Math.round(this.W * p), h = Math.round(this.H * p); if (!this.free) this.free = this.targets(w, h); this.lineRes(w, h, p);
    this.sample(this.free, this.n++, view); if (this.n >= 12 || this.n >= max) { this.outM.uniforms.t.value = this.free.b.texture; this.pass(this.outM, null); } this.dirty = false; this.light0();
  }
  /** Güneş, abartı, bina ya da ağaç değişince model ve gölge yeniden sığdırılır */
  settle() { this.refit = false; if (this.vname) this.view(this.vname); }
  /** Hareket sırasında kare hızı düşükse ağır ağaçları yalnızca render'a bırakır */
  pace() { const t = performance.now(), d = t - (this.lastT || 0); this.lastT = t; if (!this.real || !this.q || d > 400) return; this.slow = (this.slow || 0) * .85 + d * .15; if (this.slow > 60) { this.q = 0; this.slow = 0; this.trees(); } }
  light0() {
    this.cam.setViewOffset(...this.offset());
    if (this.real) { const R = this.R; R.haze(this.cam.position.distanceTo(this.ctl.target)); this.sun.color.copy(R.sunC); this.sun.intensity = R.sunI; this.hemi.color.setRGB(.88, .97, 1.08); this.hemi.intensity = R.sky * .8; return this.aim(this.dir(this.set.sun, this.set.alt)); }
    this.sun.intensity = this.sunI; this.hemi.intensity = Math.PI * this.skyK; this.aim(this.dir(this.set.sun, this.set.alt)); }

  lineRes(w, h, k) { const f = this.set.mode === 'beyaz' ? .6 : 1; for (const [m, b] of [[this.lineM, 1.1 * f], [this.lineM2, 2 * f], [this.draft.material, 3], ...(this.cut ? [[this.cut.material, 3.4], [this.cut2.material, 2]] : [])]) { m.resolution.set(w, h); m.linewidth = b * k; } }

  /** Yüksek çözünürlüklü render, arka planı şeffaf tuval: yalnızca maket ve gölgesi. onp(0..1) ilerleme */
  async shoot(w, h, onp) {
    const lim = Math.min(this.r.capabilities.maxTextureSize, this.r.getContext().getParameter(this.r.getContext().MAX_RENDERBUFFER_SIZE)); if (Math.max(w, h) > lim) { const k = lim / Math.max(w, h); w = Math.floor(w * k); h = Math.floor(h * k); }
    if (this.refit) this.settle(); cancelAnimationFrame(this.raf); const T = this.targets(w, h), fov = this.cam.fov, asp = this.cam.aspect, ae = w / h, N = this.real ? (this.mobile ? 48 : 72) : 96, q0 = this.q, sel = this.sel, dr = this.draft.visible, ct = [this.cut?.visible, this.cut2?.visible], sc = this.scene, bg = sc.background, floor = this.plane.material, sky = this.R?.dome.visible;
    let out;
    try {
      if (sel.size) this.select([]); this.draft.visible = false; if (this.cut) this.cut.visible = this.cut2.visible = false; sc.background = null; this.plane.material = this.castM; if (sky) this.R.dome.visible = false; this.r.setClearAlpha(0); this.outM.uniforms.al.value = 1;
      const tan = Math.tan(fov / 2 * RAD) * this.frameBox().h / this.H; this.cam.fov = 2 * Math.atan(tan) / RAD; this.cam.aspect = ae;
      if (this.real) { this.q = 2; this.outH = h; this.cam.clearViewOffset(); this.cam.updateMatrixWorld(); this.trees(); }
      this.lineRes(w, h, Math.max(w, h) / 1900);
      for (let i = 0; i < N; i++) { this.sample(T, i, [w, h, 0, 0, w, h]); if (i % 4 === 3) { onp?.(i / N); await new Promise(r => setTimeout(r)); if (this.dead) throw Error(t(this.lost ? 'glost' : 'rstop')); } }
      const F = new THREE.WebGLRenderTarget(w, h, { depthBuffer: false }); this.outM.uniforms.t.value = T.b.texture; this.pass(this.outM, F);
      const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const g = cv.getContext('2d'), rows = 256, buf = new Uint8ClampedArray(w * rows * 4);
      for (let y = 0; y < h; y += rows) { const q = Math.min(rows, h - y); this.r.readRenderTargetPixels(F, 0, y, w, q, new Uint8Array(buf.buffer)); const im = g.createImageData(w, q); for (let j = 0; j < q; j++) im.data.set(buf.subarray(j * w * 4, (j + 1) * w * 4), (q - 1 - j) * w * 4); feather(im, h - y - q, h); g.putImageData(im, 0, h - y - q); }
      F.dispose(); out = cv;
    } finally { T.dispose(); sc.background = bg; this.plane.material = floor; if (sky) this.R.dome.visible = true; this.r.setClearAlpha(1); this.outM.uniforms.al.value = 0; this.cam.fov = fov; this.cam.aspect = asp; this.draft.visible = dr; if (this.cut) [this.cut.visible, this.cut2.visible] = ct; this.light0(); if (!this.dead) { if (this.real) { this.q = q0; this.trees(); } if (sel.size) this.select(sel); this.resize(); this.loop(); } }
    return out;
  }

  // ---- seçme ve zemin isabeti ----
  ray(e) { const r = this.r.domElement.getBoundingClientRect(), c = new THREE.Raycaster(); this.cam.updateMatrixWorld(); c.setFromCamera(new THREE.Vector2((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2), this.cam); return c; }
  /** İmlecin zemindeki yeri (metre). wide: alanın dışı da sayılır; orada zemin kenar kotunda uzar, en çok bir alan boyu */
  ground(e, wide) {
    const { origin: o, direction: d } = this.ray(e).ray; return this.hit(o, d, wide);
  }
  hit(o, d, wide) {
    const { hw, hh } = this.S.dem, q = v => Math.max(-this.size * 1.2, Math.min(this.size * 1.2, v)), top = (this.S.dem.max - this.S.dem.min) * this.ex + 1; if (d.z >= 0) return null;
    let t = Math.max(0, (top - o.z) / d.z), end = -o.z / d.z + 1, st = (end - t) / 400, f = t => { const x = o.x + d.x * t, y = o.y + d.y * t; return o.z + d.z * t - this.z(x, y); };
    for (; t <= end + st; t += st) if (f(t) <= 0) { let a = t - st, b = t; for (let i = 0; i < 18; i++) { const m = (a + b) / 2; if (f(m) > 0) a = m; else b = m; } const x = o.x + d.x * b, y = o.y + d.y * b; if (wide) return [q(x), q(y)]; return Math.abs(x) <= hw && Math.abs(y) <= hh ? [x, y] : null; }
    return null;
  }
  pick(e) {
    const c = this.ray(e), h = []; if (this.bMesh.visible) h.push(...c.intersectObject(this.bMesh)); if (this.real) { for (const { I, l } of this.R.meshes) if (I.visible) { I.computeBoundingSphere(); for (const q of c.intersectObject(I)) h.push({ distance: q.distance, tree: this.S.model.trees[l[q.instanceId].ti] }); } } else if (this.crown.visible) { this.crown.computeBoundingSphere(); h.push(...c.intersectObject(this.crown)); } h.sort((a, b) => a.distance - b.distance);
    if (!h[0]) return null; if (h[0].tree) return h[0].tree; return h[0].object === this.crown ? this.S.model.trees[h[0].instanceId] : this.S.model.buildings[this.owner[h[0].faceIndex]];
  }
  /** Ekrandaki kutunun içinde görünen binalar ve ağaçlar. Tepe arkasında kalanlar alınmaz. a, b: istemci pikseli */
  inBox(a, b) {
    const C = this.colors, r = this.r.domElement.getBoundingClientRect(), v = new THREE.Vector3(), eye = this.cam.position; this.cam.updateMatrixWorld();
    const x0 = Math.min(a[0], b[0]), x1 = Math.max(a[0], b[0]), y0 = Math.min(a[1], b[1]), y1 = Math.max(a[1], b[1]);
    return [...(this.bMesh.visible ? this.S.model.buildings : []), ...(C.agac.visible && C.agac.opacity > 0 ? this.S.model.trees : [])].filter(o => {
      let x = o.x, y = o.y; if (o.rings) { x = y = 0; const q = o.rings[0]; for (const p of q) { x += p[0] / q.length; y += p[1] / q.length; } } const z = this.z(x, y) + (o.rings ? o.h : o.s * 1.75);
      v.set(x, y, z).project(this.cam); const X = r.left + (v.x + 1) / 2 * r.width, Y = r.top + (1 - v.y) / 2 * r.height; if (v.z > 1 || X < x0 || X > x1 || Y < y0 || Y > y1) return false;
      const H = this.size / 2, L = Math.hypot(eye.x - x, eye.y - y, eye.z - z); for (let i = 1, st = this.size / 200; i < 200; i++) { const t = i * st / L, X = x + (eye.x - x) * t, Y = y + (eye.y - y) * t; if (t > 1 || Math.abs(X) > H || Math.abs(Y) > H) break; if (this.z(X, Y) > z + (eye.z - z) * t) return false; } return true;
    });
  }
  /** Ekran konumu (istemci pikseli); arkada kalan nokta null */
  project(x, y, up = 0) { const r = this.r.domElement.getBoundingClientRect(), v = new THREE.Vector3(x, y, this.z(x, y) + up); this.cam.updateMatrixWorld(); v.project(this.cam); return v.z > 1 ? null : [r.left + (v.x + 1) / 2 * r.width, r.top + (1 - v.y) / 2 * r.height]; }
  /** Kesit çizgileri araziye oturur, uçlarda bakış yönünü gösteren oklar vardır. list: [{a, b, dir}], at: seçili olan kalın çizilir */
  setCuts(list, at) {
    if (!this.cut) [this.cut, this.cut2] = [1, .75].map(opacity => { const o = new LineSegments2(new LineSegmentsGeometry(), new LineMaterial({ color: SEL, linewidth: 3, depthTest: false, transparent: opacity < 1, opacity })); o.frustumCulled = false; o.renderOrder = 8; o.onBeforeRender = () => { }; this.scene.add(o); return o; });
    this.cutAt = [list, at]; for (const [o, on] of [[this.cut, list.filter((_, i) => i === at)], [this.cut2, list.filter((_, i) => i !== at)]]) { const s = on.flatMap(c => this.cutLine(c)); o.visible = s.length > 0; if (!s.length) continue; o.geometry.dispose(); o.geometry = new LineSegmentsGeometry(); o.geometry.setPositions(s); } this.touch(true);
  }
  cutLine({ a, b, dir }) {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], f = [-u[1] * dir, u[0] * dir], s = [], up = this.size * .003, ar = this.size * .05, P = (x, y) => [x, y, this.z(x, y) + up], seg = (p, q) => s.push(...P(...p), ...P(...q)), n = 80;
    for (let i = 0; i < n; i++) seg([a[0] + u[0] * L * i / n, a[1] + u[1] * L * i / n], [a[0] + u[0] * L * (i + 1) / n, a[1] + u[1] * L * (i + 1) / n]);
    for (const e of [a, b]) { const tip = [e[0] + f[0] * ar, e[1] + f[1] * ar]; seg(e, tip); for (const k of [-1, 1]) seg(tip, [tip[0] - f[0] * ar * .35 + u[0] * k * ar * .22, tip[1] - f[1] * ar * .35 + u[1] * k * ar * .22]); }
    return s;
  }
  setDraft(pts) { this.draft.visible = pts.length > 1; if (!this.draft.visible) return this.touch(true); const s = [], up = this.size * .002; for (let i = 0; i < pts.length - 1; i++) s.push(...pts[i], this.z(...pts[i]) + up, ...pts[i + 1], this.z(...pts[i + 1]) + up); this.draft.geometry.dispose(); this.draft.geometry = new LineSegmentsGeometry(); this.draft.geometry.setPositions(s); this.touch(true); }
  dispose() { this.dead = true; cancelAnimationFrame(this.raf); this.ro.disconnect(); this.ctl.dispose(); this.free?.dispose(); this.R?.dispose(); this.castM.dispose(); this.scene.traverse(o => { o.geometry?.dispose?.(); o.material?.dispose?.(); }); this.tex.dispose(); this.r.dispose(); this.r.forceContextLoss(); this.r.domElement.remove(); }
}
export const cleanRing = (pts, { hw, hh }) => { const r = clipRing(pts, -hw, -hh, hw, hh); return r.length > 2 && Math.abs(ringArea(r)) > 4 ? r : null; };
export { inRing };
