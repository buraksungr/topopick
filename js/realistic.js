// "Gerçekçi" mod: zemin, su, yol, bina ve ağaç görünümü. Bütün dokular ve modeller
// burada kodla üretilir; fotoğraf, uydu görüntüsü ya da dış doku dosyası kullanılmaz.
import * as THREE from 'three';
import { inRing, ringArea } from './geo.js';
import { hash, rng, noiseData, obb, roofKind, plantTrees } from './scenery.js';

const RAD = Math.PI / 180, SKYR = .37, SUNR = 2.05, AMB = .2, TREE_K = 1.4; // SKYR gök, SUNR güneş ışınımı; AMB göğün gölgede de kalan payı; TREE_K uzaktan hacim okunsun diye ağaç büyütme
export const EXPOSURE = .7;
const col = c => new THREE.Color(c), pick = (a, r) => a[Math.min(a.length - 1, Math.floor(r * a.length))];

const WALL = ['#EFE7D8', '#E6D8BF', '#F3EFE6', '#DCCDB4', '#D9C2A7', '#CFD0CD', '#E8D3C2', '#C9A78A', '#EDEBE6'].map(col);
const TILE = ['#A9694F', '#9C5F49', '#B57C60', '#8C5A49', '#80604F', '#A8755C', '#77695F', '#94705E'].map(col);
const FLAT = ['#B9B5AD', '#9A9892', '#A7A29A', '#C9C5BD', '#8B8A88', '#A08B7E'].map(col), METAL = col('#A9ABAC');

/** Büyüyen Float32 dizisi: on binlerce binada sıradan dizinin 5 katı bellek istemesini önler */
class Buf { constructor() { this.a = new Float32Array(1 << 14); this.n = 0; } push(...v) { if (this.n + v.length > this.a.length) { const b = new Float32Array(this.a.length * 1.6 | 0); b.set(this.a); this.a = b; } for (const x of v) this.a[this.n++] = x; } done(size) { return new THREE.BufferAttribute(this.a.slice(0, this.n), size); } }
/** Bina geometrisi. aK: tür (0 cephe, 1 kiremit, 2 düz çatı, 3 sade), u, v, rastgele. lite: parapet, baca ve çatı kutuları çizilmez (telefonda çok binalı alan) */
export function buildingGeometry(list, z, own, lite = false) {
  const P = new Buf, C = new Buf, K = new Buf;
  list.forEach((b, id) => {
    const rings = b.rings.map((r, i) => (ringArea(r) > 0) === (i === 0) ? r : [...r].reverse()), o = rings[0]; let lo = Infinity, sum = 0; for (const p of o) { const h = z(...p); lo = Math.min(lo, h); sum += h; }
    const g = sum / o.length, bot = b.base ? g + b.base : lo - 2, top = g + b.h, y0 = b.base ? g + b.base : g, fl = Math.max(1, Math.round((top - y0) / 3)), fh = (top - y0) / fl;
    const box = obb(o), kind = roofKind(b, box), r = hash(box?.x ?? 1, box?.y ?? 2), r2 = hash(r * 91, 3.1), wall = pick(WALL, r2), roof = pick(kind === 'duz' ? FLAT : TILE, hash(r * 57, 8.3));
    const v = (p, c, t, u, w) => { P.push(...p); C.push(c.r, c.g, c.b); K.push(t, u, w, r); };
    const tri = (a, b2, c, k, t, U) => { [a, b2, c].forEach((p, i) => v(p, k, t, ...U[i])); own?.push(id); };
    const quad = (a, b2, c, d, k, t, [u0, w0, u1, w1]) => { tri(a, b2, c, k, t, [[u0, w0], [u1, w0], [u1, w1]]); tri(a, c, d, k, t, [[u0, w0], [u1, w1], [u0, w1]]); };
    const cap = lite ? 0 : kind === 'duz' && b.h > 5.5 ? .9 : kind === 'duz' ? .35 : 0;
    for (const q of rings) for (let i = 0; i < q.length; i++) {
      const a = q[i], c = q[(i + 1) % q.length], l = Math.hypot(c[0] - a[0], c[1] - a[1]), n = l < 2.2 ? 0 : Math.max(1, Math.round(l / 3.1)), u = n || -1;
      quad([...a, bot], [...c, bot], [...c, top], [...a, top], wall, 0, [n ? 0 : -1, (bot - y0) / fh, u, fl - .001]);
      if (cap) quad([...a, top], [...c, top], [...c, top + cap], [...a, top + cap], wall, 3, [0, 0, l, cap]);
    }
    const slab = h => { const V = rings.map(q => q.map(p => new THREE.Vector2(...p))), all = V.flat(); for (const t of THREE.ShapeUtils.triangulateShape(V[0], V.slice(1))) { const p = t.map(i => [all[i].x, all[i].y, h]); tri(...p, roof, 2, p.map(e => [e[0], e[1]])); } };
    const cube = (x, y, hx, hy, h0, h1, k) => { const { ux, uy } = box, q = [[-hx, -hy], [hx, -hy], [hx, hy], [-hx, hy]].map(([s, t]) => [x + s * ux - t * uy, y + s * uy + t * ux]); for (let i = 0; i < 4; i++) { const a = q[i], c = q[(i + 1) % 4]; quad([...a, h0], [...c, h0], [...c, h1], [...a, h1], k, 3, [0, 0, 1, 1]); } quad(...q.map(p => [...p, h1]), k, 3, [0, 0, 1, 1]); };
    if (kind === 'duz') {
      slab(top); if (lite) return; const A = Math.abs(ringArea(o));
      if (box && b.h >= 11 && A > 110 && inRing(o, box.x, box.y)) cube(box.x, box.y, 2.4, 1.9, top, top + 2.8, wall);
      if (box && A > 320) for (let i = 0, n = Math.min(6, A / 320 | 0); i < n; i++) { const s = (hash(r * 77, i) - .5) * 1.5 * box.hl, t = (hash(i, r * 33) - .5) * 1.4 * box.hw, x = box.x + s * box.ux - t * box.uy, y = box.y + s * box.uy + t * box.ux; if (inRing(o, x, y)) cube(x, y, 1.1 + r, .9, top, top + 1.3, METAL); }
      return;
    }
    // eğimli çatı: dikdörtgene oturur, saçağı 0,5 m taşar
    const { x, y, ux, uy } = box, L = box.hl + .5, W = box.hw + .5, H = Math.min(4, W * .55), R = kind === 'kirma' ? Math.max(0, L - W) : L, at = (s, t, h) => [x + s * ux - t * uy, y + s * uy + t * ux, h], e = top - .15, d = top + H, S = Math.hypot(W, H);
    const [a, b2, c, f] = [at(-L, -W, e), at(L, -W, e), at(L, W, e), at(-L, W, e)], m = at(-R, 0, d), n = at(R, 0, d);
    quad(a, b2, n, m, roof, 1, [0, 0, 2 * L, S]); quad(c, f, m, n, roof, 1, [0, 0, 2 * L, S]);
    if (kind === 'kirma') { tri(b2, c, n, roof, 1, [[0, 0], [2 * W, 0], [W, S]]); tri(f, a, m, roof, 1, [[0, 0], [2 * W, 0], [W, S]]); }
    else { const i = box.hl; tri(at(i, -W, e), at(i, W, e), at(i, 0, d - .05), wall, 3, [[0, 0], [1, 0], [0, 1]]); tri(at(-i, W, e), at(-i, -W, e), at(-i, 0, d - .05), wall, 3, [[0, 0], [1, 0], [0, 1]]); }
    if (!lite && b.h > 4 && r2 > .45) cube(...at(box.hl * .35, box.hw * .3, 0).slice(0, 2), .4, .4, top, d + .5, wall); // baca
  });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', P.done(3)); P.a = null; g.setAttribute('color', C.done(3)); C.a = null; g.setAttribute('aK', K.done(4)); K.a = null; if (P.n) g.computeVertexNormals(); return g;
}
/** Konum dışındaki köşe verisi ekran kartına geçince tarayıcı belleğinden silinir (seçim yalnızca konumu okur) */
export const freeAfterUpload = g => { for (const [k, a] of Object.entries(g.attributes)) if (k !== 'position') a.onUpload(function () { this.array = null; }); return g; };

const ROADK = c => c === 'path' || c === 'track' ? 2 : c === 'rail' || c === 'transit' ? 3 : 0;
/** Araziye oturan yol şeritleri. aR: enine -1..1, boyuna metre, genişlik, tür (0 ana, 1 ara, 2 toprak, 3 ray) */
export function roadGeometry(roads, z, step) {
  const P = [], N = [], R = [], I = [];
  for (const r of [...roads].sort((a, b) => a.w - b.w)) {
    const kind = ROADK(r.cls) || (r.w >= 8 ? 0 : 1), q = [r.pts[0]], up = .25 + r.w * .02;
    for (let i = 1; i < r.pts.length; i++) { const a = r.pts[i - 1], b = r.pts[i], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step)); for (let s = 1; s <= n; s++) q.push([a[0] + (b[0] - a[0]) * s / n, a[1] + (b[1] - a[1]) * s / n]); }
    const s0 = P.length / 3; let len = 0;
    q.forEach((p, i) => {
      const a = q[Math.max(0, i - 1)], b = q[Math.min(q.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / l, ny = (b[0] - a[0]) / l; if (i) len += Math.hypot(p[0] - a[0], p[1] - a[1]);
      for (const t of [-1, 0, 1]) { const x = p[0] + nx * t * r.w / 2, y = p[1] + ny * t * r.w / 2; P.push(x, y, z(x, y) + up); const e = 4; const gx = (z(x + e, y) - z(x - e, y)) / (2 * e), gy = (z(x, y + e) - z(x, y - e)) / (2 * e), m = Math.hypot(gx, gy, 1); N.push(-gx / m, -gy / m, 1 / m); R.push(t, len, r.w, kind); }
    });
    for (let i = 0; i < q.length - 1; i++) for (const k of [0, 1]) { const a = s0 + i * 3 + k; I.push(a + 1, a, a + 3, a + 1, a + 3, a + 4); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('aR', new THREE.Float32BufferAttribute(R, 4)); g.setIndex(I); return g;
}

// ---- ağaçlar: birim taç yarıçapı 1. Ayrıntı düzeyi 0..3 ----
const SPECIES = ['genis', 'cam', 'kavak', 'cali'];
function treeGeometry(kind, d) {
  const P = [], N = [], C = [], r = rng(17 + SPECIES.indexOf(kind) * 131 + d);
  const add = (g, c0, c1, zc, zr, trunk) => { g = g.index ? g.toNonIndexed() : g; const p = g.attributes.position, n = g.attributes.normal; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), q = p.getZ(i); P.push(x, y, q); if (trunk) N.push(n.getX(i), n.getY(i), n.getZ(i)); else { const nx = n.getX(i) * .3 + x * .7, ny = n.getY(i) * .3 + y * .7, nz = n.getZ(i) * .3 + (q - zc) / zr * .7 + .1, m = Math.hypot(nx, ny, nz) || 1; N.push(nx / m, ny / m, nz / m); } const k = trunk ? 0 : Math.max(0, Math.min(1, ((q - zc) / zr + 1) / 2)) * .7 + Math.min(1, Math.hypot(x, y)) * .3, s = c0 + (c1 - c0) * k; if (trunk) C.push(.62, .5, .42); else C.push(s, s, s); } g.dispose(); };
  const blob = (x, y, z, s, sz, det) => { const g = new THREE.IcosahedronGeometry(1, det), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const a = p.getX(i), b = p.getY(i), c = p.getZ(i), k = 1 + (hash(Math.round(a * 50) + z * 7, Math.round(b * 50) + Math.round(c * 50) * 3) - .5) * .34; p.setXYZ(i, x + a * s * k, y + b * s * k, z + c * s * sz * k); } g.computeVertexNormals(); return g; };
  const trunk = (h, w) => d > 1 && add(new THREE.CylinderGeometry(w * .7, w, h, 5, 1, true).rotateX(Math.PI / 2).translate(0, 0, h / 2), 0, 0, 0, 1, true);
  if (kind === 'cam') { const n = [1, 2, 4, 6][d], seg = [5, 6, 8, 10][d]; trunk(.8, .1); for (let i = 0; i < n; i++) { const t = i / n, z0 = .45 + t * 2.7, h = 3.6 - z0 - (n - 1 - i) * .25, g = new THREE.ConeGeometry(.92 * (1 - t * .82), h, seg, 1, true), p = g.attributes.position; for (let j = 0; j < p.count; j++) { const k = 1 + (hash(j % seg, i) - .5) * .3; p.setX(j, p.getX(j) * k); p.setZ(j, p.getZ(j) * k); } add(g.rotateX(Math.PI / 2).rotateZ(i).translate(0, 0, z0 + h / 2), .58, 1.15, 1.9, 1.7); } }
  else if (kind === 'kavak') { trunk(.7, .09); if (d < 2) add(blob(0, 0, 2.3, .52, 3.7, d), .45, 1.15, 2.3, 1.9); else for (let i = 0, n = d === 2 ? 4 : 7; i < n; i++) { const t = i / (n - 1); add(blob((r() - .5) * .2, (r() - .5) * .2, .9 + t * 2.9, .5 * (1 - Math.abs(t - .4) * .75), 1.5, 1), .45, 1.15, 2.3, 1.9); } }
  else if (kind === 'cali') { if (d < 2) add(blob(0, 0, .45, .8, .75, d), .45, 1.1, .45, .6); else for (let i = 0; i < 3; i++) add(blob(Math.cos(i * 2.1) * .35, Math.sin(i * 2.1) * .35, .4 + r() * .2, .55, .85, 1), .45, 1.1, .45, .6); }
  else { trunk(1.1, .12); if (d < 2) add(blob(0, 0, 1.65, 1, .92, d), .6, 1.15, 1.65, 1); else { const n = d === 2 ? 4 : 9; add(blob(0, 0, 1.75, .72, 1, 1), .6, 1.15, 1.65, 1); for (let i = 0; i < n; i++) { const a = i * 2.4 + r(), h = 1.25 + (i % 3) * .42 + r() * .15, q = .5 - (i % 3) * .1; add(blob(Math.cos(a) * q, Math.sin(a) * q, h, .42 + r() * .16, .9, 1), .6, 1.15, 1.65, 1); } } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); return g;
}
const TREEC = { genis: ['#4E6236', '#5A6B3A', '#465A32', '#66713F', '#737445'], cam: ['#374932', '#3F5236', '#324531', '#485739'], kavak: ['#566B3A', '#647642'], cali: ['#646E44', '#73774C', '#56643C'] };
for (const k in TREEC) TREEC[k] = TREEC[k].map(col);

// ---- gölgelendirici parçaları ----
const COMMON = `varying vec3 vWP;uniform sampler2D uN;uniform vec3 uSun,uSunC,uHor,uZen,uTint;uniform vec2 uDim;
vec4 nz(vec2 p,float s){return texture2D(uN,p/s);}
vec3 skyc(vec3 d){return mix(uHor,uZen,pow(clamp(d.z,0.,1.),.45));}
float hs(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
float bx(float x,float a,float b,float w){return smoothstep(a-w,a+w,x)-smoothstep(b-w,b+w,x);}`;
const srgb = c => { const k = col(c); return `vec3(${[k.r, k.g, k.b].map(v => v.toFixed(4)).join(',')})`; };

const GROUND = `
vec2 wp=vWP.xy,muv=wp/uDim+.5;vec4 n1=nz(wp,1900.),n2=nz(wp.yx+33.,410.),n3=nz(mat2(.8,.6,-.6,.8)*wp,113.),n4=nz(mat2(.39,.92,-.92,.39)*wp,47.),n5=nz(mat2(.94,-.34,.34,.94)*wp,19.),n6=nz(mat2(.5,.866,-.866,.5)*wp,167.);
vec3 mA=texture2D(uA,muv+(n3.rg-.5)*9./uDim).rgb,mB=texture2D(uB,muv).rgb;float road=smoothstep(.3,.7,mB.b),wat=smoothstep(.35,.65,texture2D(uA,muv).b)*(1.-road);
vec3 gN=normalize(inverseTransformDirection(normalize(vNormal),viewMatrix));float sl=length(gN.xy)/max(gN.z,.15)/max(uEx,.05);
float rk=smoothstep(.55,.95,min(mA.r,mA.g)),fo=mA.r*(1.-rk),gr=mA.g*(1.-rk),field=smoothstep(.12,.3,mB.g)*(1.-max(fo,gr));
vec3 dry=mix(${srgb('#B7A47C')},${srgb('#98945F')},smoothstep(.34,.66,n1.r*.45+n2.r*.35+n3.r*.2));dry=mix(dry,${srgb('#A48A66')},smoothstep(.5,.75,n2.g*.7+n3.g*.3)*.7);
vec3 grs=mix(${srgb('#5C6A3A')},${srgb('#838656')},smoothstep(.3,.7,n2.r*.55+n3.g*.45));grs=mix(grs,${srgb('#A89A70')},smoothstep(.4,.66,n1.g*.4+n6.r*.35+n3.r*.25)*.85);grs=mix(grs,${srgb('#48552F')},smoothstep(.6,.78,n6.g*.55+n3.b*.45)*.7);
vec3 flo=mix(${srgb('#434828')},${srgb('#625A38')},smoothstep(.3,.7,n3.r*.6+n4.r*.4));
float fh=fract(mB.g*9.7);vec3 fld=fh<.34?${srgb('#B79F68')}:fh<.67?${srgb('#8E8A4C')}:${srgb('#94754F')};float an=fh*6.28;fld*=.9+.2*sin(dot(wp,vec2(cos(an),sin(an)))*1.6)*exp(-fwidth(wp.x)*.9)+.15*(n3.r-.5);
vec3 urb=mix(${srgb('#ADA698')},${srgb('#7E8852')},smoothstep(.42,.6,n3.r*.55+n2.b*.45));urb=mix(urb,${srgb('#9A8F7C')},smoothstep(.55,.7,n4.g)*.5);
vec3 rock=mix(${srgb('#8F897F')},${srgb('#B3A995')},n3.g);rock*=.75+.5*nz(vec2(vWP.z*3.+n3.r*18.,wp.x*.12),37.).r;
vec3 c=mix(dry,fld,field);c=mix(c,mix(grs,dry,.18),gr);c=mix(c,urb,mB.r*(1.-.55*max(gr,fo)));c=mix(c,flo,fo);
c=mix(c,rock,max(rk,smoothstep(.34,.6,sl+(n3.b-.5)*.22)*(1.-.5*fo)*(1.-mB.r)));
c*=mix(uTint,uTg,max(gr,fo));c*=.6+.8*(n3.a*.2+n4.b*.4+n5.a*.4);
c=mix(c,${srgb('#686663')}*uTy*(.85+.3*n4.r),road);c=mix(c,mix(${srgb('#2E4A4B')},${srgb('#3E5D58')},n2.r)*uTs*.55,wat);
diffuseColor.rgb=c;`;
const GROUND_N = `{vec2 b=((n4.ba-.5)*.5+(n3.ba-.5)*.4+(n5.ba-.5)*.35)*(1.-.8*road)*(1.-wat);vec3 w=normalize(mix(gN,vec3(0.,0.,1.),wat)+vec3(b,0.));normal=normalize((viewMatrix*vec4(w,0.)).xyz);}`;
// Su: gök, güneş ve üstten alınan yükseklik/renk haritasında ışın yürüterek çevre yansıması
const WATER = `if(wat>.01&&uRefl>.5){vec3 V=normalize(cameraPosition-vWP),w=normalize(vec3((nz(wp,41.).rg-.5)*.045+(nz(wp.yx,8.).rg-.5)*.05,1.)),R=reflect(-V,w);R.z=abs(R.z)+.012;R=normalize(R);
float F=.07+.93*pow(1.-clamp(dot(V,w),0.,1.),4.);vec3 rc=skyc(R);float t=3.;for(int i=0;i<30;i++){vec3 q=vWP+R*t;vec2 u=q.xy/uDim+.5;if(u.x<0.||u.y<0.||u.x>1.||u.y>1.)break;float h=textureLod(uTopZ,u,0.).r;if(q.z<h){if(h-q.z<40.+t*.4)rc=textureLod(uTop,u,0.).rgb;break;}t*=1.27;}
totalEmissiveRadiance+=(rc*F+uSunC*pow(max(dot(R,uSun),0.),700.)*6.*F)*wat;diffuseColor.rgb*=1.-F*wat;}`;

const BUILD = `
float bt=floor(vK.x+.5),win=0.;vec3 bg=diffuseColor.rgb*uTint;vec4 bn=nz(vWP.xy+vWP.z*1.3+vK.w*90.,7.);bg*=.9+.2*bn.r;
if(uMono.a>.5)bg=uMono.rgb;else if(bt<.5){vec2 c=vK.yz,f=fract(c),id=floor(c),w=fwidth(c)*.75+.004;float ok=step(0.,c.x)*step(0.,c.y),fa=smoothstep(.3,1.1,max(w.x,w.y));float wide=mix(.2,.1,step(.6,vK.w));
win=bx(f.x,wide+.05,.95-wide,w.x)*bx(f.y,.3,.84,w.y);float fr=bx(f.x,wide,1.-wide,w.x)*bx(f.y,.25,.88,w.y);win=mix(win,.2,fa)*ok;fr=mix(fr,.32,fa)*ok;
bg=mix(bg,bg*1.12+.03,fr-win);bg*=1.-.16*(1.-fa)*(1.-smoothstep(.0,.05+w.y,f.y));float r=hs(id+floor(vK.w*999.));vec3 gl=mix(vec3(.035,.05,.062),vec3(.3,.28,.25),step(.7,r)*.8);bg=mix(bg,gl,win*(.92));}
else if(bt<1.5){float p=vK.z/.36,w=fwidth(p),q=vK.y/.3,wq=fwidth(q);float a=1.-smoothstep(.25,1.,w),b=1.-smoothstep(.25,1.,wq);bg*=1.-.3*a*(1.-smoothstep(0.,.35,fract(p)))-.1*b*(.5+.5*cos(q*6.283));vec4 s=nz(vK.yz+vK.w*60.,9.);bg*=.78+.44*(s.r*.5+s.a*.5);}
else if(bt<2.5){vec4 s=nz(vWP.xy+vK.w*50.,19.),s2=nz(vWP.yx,4.);bg*=.72+.4*s.r+.2*s2.a;}
diffuseColor.rgb=bg;`;
const BUILD_E = `if(win>.01){vec3 V=normalize(cameraPosition-vWP),n=normalize(inverseTransformDirection(normal,viewMatrix)),R=reflect(-V,n);float F=.1+.9*pow(1.-clamp(dot(V,n),0.,1.),4.);totalEmissiveRadiance+=skyc(vec3(R.xy,abs(R.z)))*F*win*.75;}`;

const ROAD = `
float x=vR.x,wd=vR.z,k=floor(vR.w+.5);vec4 a1=nz(vWP.xy,29.),a2=nz(vWP.yx,3.7);vec3 rc=mix(${srgb('#5A5957')},${srgb('#7E7B76')},k<.5?a1.r*.5:.45+a1.r*.55);float px=fwidth(x*wd*.5)+1e-4;
if(k<1.5){rc*=.86+.28*(a2.a*.5+a1.b*.5);if(k<.5){float L=max(2.,floor((wd-1.2)/3.4+.5)),q=(x*.5+.5)*(L),e=abs(fract(q+.5)-.5)/L*wd,ed=min(q,L-q);float hw=max(.1,px*.55),m=1.-smoothstep(hw*.6,hw*1.4,ed<.5?abs(ed/L*wd-.35):e);float vf=fwidth(vR.y);float ds=ed<.5?1.:mix(step(fract(vR.y/12.),.42),.42,smoothstep(.8,2.2,vf));rc=mix(rc,vec3(.78),m*ds*mix(.85,.3,smoothstep(.2,1.4,px))*(1.-smoothstep(1.2,3.5,px)*(ed<.5?.6:1.)));}}
else if(k<2.5)rc=mix(${srgb('#A8936F')},${srgb('#8E7A58')},a1.r);
else{rc=${srgb('#7C756C')}*(.8+.4*a2.a);float d=abs(abs(x*wd*.5)-.72);rc=mix(rc,vec3(.1),(1.-smoothstep(.06,.12+px,d))*(1.-smoothstep(.4,1.5,px)));}
diffuseColor.rgb=rc*uTint;`;

const TREE = `{float e=abs(dot(normalize(vNormal),normalize(vViewPosition)));if(nz(vWP.xy+vWP.z*vec2(.7,-.6),22.).b*.5+nz(vWP.yx+vWP.z*.8,55.).a*.5>.4+e*.6)discard;float l=nz(vWP.xy+vWP.z*vec2(.83,.57),31.).b,m=nz(vWP.yx-vWP.z*.6,62.).a;diffuseColor.rgb*=uTint*max(.25,.2+.8*l+.8*m);}`;

function patch(mat, U, { attr = '', color, normal, emis, pars = '' }) {
  mat.onBeforeCompile = s => {
    Object.assign(s.uniforms, U); const [name, v] = attr ? [attr, attr === 'aK' ? 'vK' : 'vR'] : [];
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nvarying vec3 vWP;${attr ? `attribute vec4 ${name};varying vec4 ${v};` : ''}`).replace('#include <project_vertex>', `#include <project_vertex>\n{vec4 q=vec4(transformed,1.);\n#ifdef USE_INSTANCING\nq=instanceMatrix*q;\n#endif\nvWP=(modelMatrix*q).xyz;${attr ? `${v}=${name};` : ''}}`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${COMMON}${pars}${attr ? `varying vec4 ${v};` : ''}`).replace('#include <color_fragment>', '#include <color_fragment>\n' + color).replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + (normal || '')).replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + (emis || ''));
  }; mat.customProgramCacheKey = () => 'tp' + color.length + attr; return mat;
}

export class Realistic {
  constructor(M) {
    this.M = M; const size = M.size, r = M.r, V = (...a) => ({ value: new THREE.Vector3(...a) }), T = v => ({ value: v }), W = () => ({ value: new THREE.Color(1, 1, 1) });
    this.noise = new THREE.DataTexture(noiseData(), 256, 256, THREE.RGBAFormat); Object.assign(this.noise, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, anisotropy: 4, needsUpdate: true });
    // Dokular işlemcide çizilir (willReadFrequently): on binlerce yolu tek seferde ekran kartına boyatmak telefonda bağlamı düşürüyordu
    const mask = N => { const cv = document.createElement('canvas'); const { w, h, size } = M.S.area; N = Math.min(N, r.capabilities.maxTextureSize); cv.width = Math.round(N * w / size); cv.height = Math.round(N * h / size); const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.NoColorSpace; t.anisotropy = r.capabilities.getMaxAnisotropy(); return t; };
    this.A = mask(M.mobile ? 1024 : 2048); this.B = mask(M.mobile ? 1024 : 2048);
    const U = this.U = { uN: T(this.noise), uSun: V(0, 0, 1), uSunC: W(), uHor: W(), uZen: W(), uDim: { value: new THREE.Vector2(M.S.area.w, M.S.area.h) } };
    this.G = { ...U, uA: T(this.A), uB: T(this.B), uEx: T(1), uTint: W(), uTg: W(), uTs: W(), uTy: W(), uTop: T(null), uTopZ: T(null), uRefl: T(0) };
    const std = o => new THREE.MeshStandardMaterial({ roughness: .94, metalness: 0, ...o });
    this.ground = patch(std({ polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }), this.G, { color: GROUND, normal: GROUND_N, emis: WATER, pars: 'uniform sampler2D uA,uB,uTop,uTopZ;uniform vec3 uTg,uTs,uTy;uniform float uEx,uRefl;' });
    this.bU = { ...U, uTint: W(), uMono: { value: new THREE.Vector4(1, 1, 1, 0) } }; this.build = patch(std({ vertexColors: true, roughness: .82, side: THREE.DoubleSide, shadowSide: THREE.DoubleSide }), this.bU, { attr: 'aK', color: BUILD, emis: BUILD_E, pars: 'uniform vec4 uMono;' });
    this.rU = { ...U, uTint: W() }; this.roadM = patch(std({ polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 }), this.rU, { attr: 'aR', color: ROAD });
    this.tU = { ...U, uTint: W() }; this.treeM = patch(std({ vertexColors: true, shadowSide: THREE.DoubleSide }), this.tU, { color: TREE });
    this.skirt = std({ color: '#8A7A62', emissive: '#3E372C' }); this.floor = std({});
    this.road = new THREE.Mesh(new THREE.BufferGeometry(), this.roadM); this.road.receiveShadow = true; this.road.frustumCulled = false; this.road.visible = false; M.scene.add(this.road);
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(size * 9, 32, 24), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, depthTest: false, uniforms: { uHor: U.uHor, uZen: U.uZen }, vertexShader: 'varying vec3 d;void main(){d=position.xzy*vec3(1.,-1.,1.);gl_Position=projectionMatrix*vec4(mat3(modelViewMatrix)*vec3(position.x,position.y,position.z),1.);d=position;}', fragmentShader: 'uniform vec3 uHor,uZen;varying vec3 d;void main(){vec3 n=normalize(d);gl_FragColor=vec4(mix(uHor,uZen,pow(clamp(n.z,0.,1.),.45)),1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}' })); this.dome.frustumCulled = false; this.dome.renderOrder = -10; this.dome.visible = false; M.scene.add(this.dome);
    this.fog = new THREE.Fog(0xffffff, 1, 2); this.meshes = []; this.geos = {};
    this.zMat = new THREE.ShaderMaterial({ side: THREE.DoubleSide, vertexShader: 'varying float h;void main(){vec4 p=vec4(position,1.);\n#ifdef USE_INSTANCING\np=instanceMatrix*p;\n#endif\np=modelMatrix*p;h=p.z;gl_Position=projectionMatrix*viewMatrix*p;}', fragmentShader: 'varying float h;void main(){gl_FragColor=vec4(h,0.,0.,1.);}' });
  }

  /** Alan türü haritaları. A: orman, çim, su (orman+çim birlikte = kaya). B: yerleşim, tarla, yol */
  paint(C) {
    const { area, osm } = this.M.S, on = l => l.visible ? l.opacity : 0;
    const start = t => { const g = t.image.getContext('2d', { willReadFrequently: true }), N = t.image.width, P = t.image.height, k = N / area.w; g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; g.fillStyle = '#000'; g.fillRect(0, 0, N, P); g.setTransform(k, 0, 0, -k, N / 2, P / 2); g.lineJoin = g.lineCap = 'round'; g.px = 1 / k; t.needsUpdate = true; return g; };
    const poly = (g, rings) => { g.beginPath(); for (const r of rings) { r.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](p[0], p[1])); g.closePath(); } }, line = (g, pts, w) => { g.lineWidth = Math.max(w, g.px); g.beginPath(); pts.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](p[0], p[1])); g.stroke(); };
    const a = start(this.A), b = start(this.B); if (!osm) return;
    for (const f of osm.ground || []) if (f.kind === 'kaya') { a.fillStyle = '#FF0'; poly(a, f.rings); a.fill('evenodd'); }
    a.globalAlpha = on(C.yesil); for (const [k, c] of [['cim', '#0D0'], ['park', '#0F0'], ['orman', '#F00']]) { a.fillStyle = c; for (const f of osm.green) if (f.kind === k) { poly(a, f.rings); a.fill('evenodd'); } }
    a.globalAlpha = on(C.su); a.fillStyle = a.strokeStyle = '#00F'; for (const f of osm.water) { poly(a, f.rings); a.fill('evenodd'); } for (const w of osm.waterways) line(a, w.pts, w.w);
    (osm.ground || []).forEach((f, i) => { if (f.kind !== 'tarla') return; b.fillStyle = `rgb(0,${90 + hash(i, 4) * 160 | 0},0)`; poly(b, f.rings); b.fill('evenodd'); });
    b.globalCompositeOperation = 'lighter'; b.fillStyle = 'rgb(105,0,0)'; for (const f of osm.ground || []) if (f.kind === 'sehir') { poly(b, f.rings); b.fill('evenodd'); }
    b.strokeStyle = b.fillStyle = 'rgb(70,0,0)'; for (const f of osm.buildings) for (const w of [26, 12]) { poly(b, [f.rings[0]]); b.lineWidth = w; b.stroke(); b.fill(); }
    b.globalAlpha = on(C.yol); b.strokeStyle = '#00F'; for (const r of osm.roads) if (!ROADK(r.cls)) line(b, r.pts, r.w * .92);
  }

  roads() { const { S } = this.M; this.road.geometry.dispose(); this.road.geometry = roadGeometry(S.osm?.roads || [], (x, y) => this.M.z(x, y), S.dem.step * .5); }

  /** q: 0 telefon/yavaş cihaz, 1 normal, 2 render */
  trees(q) {
    const M = this.M, S = M.S, mob = M.mobile, inst = [9e3, 24e3, mob ? 32e3 : 11e4][q], tris = [6e5, 2e6, mob ? 25e5 : 85e5][q]; this.clearTrees(); if (!S.model.trees.length) return;
    const L = plantTrees(S, inst), by = {}; for (const t of L) (by[t.sp + 0] ||= []).push(t);
    const geo = (k, d) => this.geos[k + d] ||= treeGeometry(k, d), num = (k, d) => geo(k, d).attributes.position.count / 3; let d = 3; this.count = L.length;
    if (q < 2) { while (d && L.reduce((a, t) => a + num(t.sp, d), 0) > tris) d--; for (const k of SPECIES) if (by[k + 0]) { const l = by[k + 0]; delete by[k + 0]; by[k + d] = l; } }
    else { // render: ekranda büyük görünen ağaçlar ayrıntılı, uzaktakiler sade; üçgen bütçesi yakından uzağa harcanır
      const c = M.cam.position, v = new THREE.Vector3(), f = M.outH / 2 / Math.tan(M.cam.fov / 2 * RAD) ; for (const k in by) delete by[k]; let left = tris - L.length * 20;
      for (const t of L) { v.set(t.x, t.y, M.z(t.x, t.y)); t.px = t.s * TREE_K * f / v.distanceTo(c); v.project(M.cam); if (Math.abs(v.x) > 1.1 || Math.abs(v.y) > 1.15 || v.z > 1) t.px = 0; }
      for (const t of [...L].sort((a, b) => b.px - a.px)) { let e = t.px > 13 ? 3 : t.px > 5 ? 2 : 1; while (e && num(t.sp, e) > left) e--; left -= num(t.sp, e); (by[t.sp + e] ||= []).push(t); }
    }
    this.detail = Object.fromEntries(Object.entries(by).map(([k, l]) => [k, l.length]));
    const m = new THREE.Matrix4(), e = new THREE.Euler(), o = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3();
    for (const key in by) { const l = by[key], k = l[0].sp, I = new THREE.InstancedMesh(this.geos[key], this.treeM, l.length); I.castShadow = I.receiveShadow = true; I.frustumCulled = false; l.forEach((t, i) => { e.set((t.c - .5) * .12, (t.r - .5) * .12, t.r * 6.283); m.compose(p.set(t.x, t.y, M.z(t.x, t.y) - .15), o.setFromEuler(e), s.set(t.s * (.88 + t.c * .24), t.s * (.88 + t.r * .24), t.s * (.86 + t.c * .5)).multiplyScalar(TREE_K)); I.setMatrixAt(i, m); }); M.scene.add(I); this.meshes.push({ I, l, k }); }
    this.colorTrees();
  }
  colorTrees() { const c = new THREE.Color(), T = this.M.S.model.trees, sel = this.M.sel, SEL = col('#E64A19').multiplyScalar(1.6); for (const { I, l, k } of this.meshes) { l.forEach((t, i) => I.setColorAt(i, sel.has(T[t.ti]) ? SEL : c.copy(pick(TREEC[k], (t.r * 7.3 + t.c) % 1)).multiplyScalar(1.05 + t.c * .5))); I.instanceColor.needsUpdate = true; } }
  clearTrees() { for (const { I } of this.meshes) { this.M.scene.remove(I); I.dispose(); } this.meshes = []; }

  /** Katman renkleri varsayılana göre çarpan olarak uygulanır; varsayılan renkte doku kendi rengindedir. */
  tint(C, D) { const t = (u, k) => { const a = col(C[k].color), b = col(D[k].color); u.value.setRGB(a.r / b.r, a.g / b.g, a.b / b.b); }; t(this.G.uTint, 'zemin'); t(this.G.uTg, 'yesil'); t(this.G.uTs, 'su'); t(this.G.uTy, 'yol'); t(this.rU.uTint, 'yol'); t(this.bU.uTint, 'bina'); t(this.tU.uTint, 'agac'); const m = this.M.set.mono, c = col(m.color); this.bU.uMono.value.set(c.r, c.g, c.b, m.on ? 1 : 0); this.G.uEx.value = this.M.ex; }

  light(set) {
    const s = Math.sin(set.alt * RAD), k = Math.min(1, s / .6), U = this.U; this.sunC = new THREE.Color().setRGB(1, .7 + .23 * k, .42 + .4 * k); this.sunI = Math.PI * SUNR * (.62 + .38 * k);
    U.uSun.value.copy(this.M.dir(set.sun, set.alt)); U.uSunC.value.copy(this.sunC).multiplyScalar(this.sunI); U.uHor.value.setRGB(.92, .97, 1.04).multiplyScalar(SKYR * 1.75); U.uZen.value.setRGB(.42, .66, 1.1).multiplyScalar(SKYR * 1.25);
    this.fog.color.copy(U.uHor.value); this.floor.color.setRGB(.62, .64, .65);
  }
  /** Gök örneğinin rengi (yükseklik sinüsü s) ve ortam ışığı */
  skyColor(c, s) { const h = this.U.uHor.value, z = this.U.uZen.value, k = Math.pow(s, .45); return c.setRGB(h.r + (z.r - h.r) * k, h.g + (z.g - h.g) * k, h.b + (z.b - h.b) * k).multiplyScalar(1 / (SKYR * 1.3)); }
  get sky() { return Math.PI * SKYR; }
  get amb() { return AMB; }
  haze(d) { this.fog.near = d * .85; this.fog.far = d * 5.2; }

  /** Su yansıması için sahnenin üstten rengi ve yüksekliği */
  top() {
    const M = this.M, S = M.S, { hw, hh } = S.area; this.G.uRefl.value = 0; if (!S.osm || !(S.osm.water.length + S.osm.waterways.length) || !M.colors.su.visible) return;
    const N = M.mobile ? 512 : 1024, R = this.tops ||= [0, 1].map(i => new THREE.WebGLRenderTarget(N, N, { type: THREE.HalfFloatType, minFilter: i ? THREE.NearestFilter : THREE.LinearFilter, magFilter: i ? THREE.NearestFilter : THREE.LinearFilter })), zt = (S.dem.max - S.dem.min) * M.ex + 600, cam = this.ortho ||= new THREE.OrthographicCamera(-hw, hw, hh, -hh, 1, 1e5); cam.position.set(0, 0, zt); cam.updateMatrixWorld();
    const hide = [this.dome, M.plane, M.skirt, ...M.lines, M.draft].map(o => [o, o.visible]); for (const [o] of hide) o.visible = false; const { near, far } = this.fog; this.fog.near = 1e6; this.fog.far = 2e6; this.G.uTop.value = this.G.uTopZ.value = null;
    M.r.setRenderTarget(R[0]); M.r.render(M.scene, cam); M.scene.overrideMaterial = this.zMat; M.r.setRenderTarget(R[1]); M.r.render(M.scene, cam); M.scene.overrideMaterial = null;
    for (const [o, v] of hide) o.visible = v; Object.assign(this.fog, { near, far }); this.G.uTop.value = R[0].texture; this.G.uTopZ.value = R[1].texture; this.G.uRefl.value = 1;
  }
  dispose() { this.clearTrees(); for (const g of Object.values(this.geos)) g.dispose(); for (const m of [this.ground, this.build, this.roadM, this.treeM, this.skirt, this.floor, this.zMat]) m.dispose(); for (const t of [this.noise, this.A, this.B, ...(this.tops || [])]) t.dispose(); }
}
