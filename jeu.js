// Montée en forêt : essai de rendu réaliste (Three.js, WebGL2)
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import './reseau.js';
import { route } from './route.js';
import { GLSL, PANO, habille, materiauSol, post } from './shaders.js';
import { atlas } from './inscriptions.js';
import { plier, fougere, arrondir } from './vegetation.js';
import { creerCiel, directionSoleil, SOLEIL_HAUT } from './ciel.js';

const Q = new URLSearchParams(location.search);
const $ = i => document.getElementById(i);
const V3 = THREE.Vector3;
const alea = s => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const borne = (x, a, b) => Math.min(b, Math.max(a, x));
const liss = (a, b, x) => { x = borne((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };

// ---------------------------------------------------------------- moteur
const rendu = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
rendu.toneMapping = THREE.NoToneMapping;
rendu.shadowMap.enabled = true; rendu.shadowMap.type = THREE.PCFShadowMap; rendu.shadowMap.autoUpdate = false;
document.body.prepend(rendu.domElement);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(62, 1, .08, 190000);

// ---------------------------------------------------------------- chargement
// téléphone et tablette : iOS ferme une page qui prend trop de mémoire. Les plus grandes textures ont une version allégée (assets/m)
const petit = matchMedia('(any-pointer:coarse)').matches && Math.min(screen.width, screen.height) < 1100 && !Q.has('hd');
if (petit) { const M = new Set('bois bois_nr ecorce fleurs fleurs_n fougere_n foule hetre hetre_n imp_c imp_n pano_masque rock_moss_set_01 rock_moss_set_01_n rock_moss_set_02 rock_moss_set_02_n sapin sapin_n sol0_nr sol1_nr sol2_nr velo_pieces_n velo_pieces_orm velo_pieces panneau_velo coureur_h_c coureur_h_n coureur_h_r coureur_f_c coureur_f_n coureur_f_r'.split(' ')), P = THREE.ImageLoader.prototype, load = P.load; P.load = function (u, ok, av, non) { const q = /^(.*assets\/)((?:modeles\/)?)([\w.]+)\.webp$/.exec(u); return q && (q[2] || M.has(q[3])) ? load.call(this, q[1] + 'm/' + q[2] + q[3] + '.webp', ok, av, () => load.call(this, u, ok, av, non)) : load.call(this, u, ok, av, non); }; }
const suivi = new THREE.LoadingManager(); suivi.onProgress = (_, n, t) => { const b = document.querySelector('#bar i'); if (b) b.style.width = 100 * n / t + '%'; };
suivi.onError = u => console.warn('Fichier manquant', u);
const tl = new THREE.TextureLoader(suivi), aniso = Math.min(8, rendu.capabilities.getMaxAnisotropy());
const tex = (n, srgb = true, rep = true) => { const t = tl.load('./assets/' + n + '.webp'); t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = aniso; if (rep) t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; };
const gltf = tex => { tex.flipY = false; return tex; };
const T = {}; for (const n of ['sol0', 'sol1', 'sol2', 'bitume']) T[n] = tex(n); for (const n of ['sol0_nr', 'sol1_nr', 'sol2_nr', 'bitume_n']) T[n] = tex(n, false);
T.imp_c = tex('imp_c', true, false); T.imp_n = tex('imp_n', false, false);

const prets = new Promise(r => { suivi.onLoad = r; });
const foretP = new GLTFLoader(suivi).loadAsync('./assets/foret.glb');

// bruit répétable, quatre canaux
function bruit(N = 256) {
  const r = alea(11), d = new Uint8Array(N * N * 4);
  for (let c = 0; c < 4; c++) {
    const acc = new Float32Array(N * N); let amp = 1, tot = 0;
    for (const f of [[8, 16, 32, 64, 128], [16, 32, 64, 128], [4, 8, 16, 32, 64], [32, 64, 128]][c]) {
      const g = Float32Array.from({ length: f * f }, r), k = N / f;
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const u = x / k, v = y / k, i = u | 0, j = v | 0; let a = u - i, b = v - j; a = a * a * (3 - 2 * a); b = b * b * (3 - 2 * b);
        const G = (p, q) => g[(q % f) * f + p % f];
        acc[y * N + x] += amp * ((G(i, j) * (1 - a) + G(i + 1, j) * a) * (1 - b) + (G(i, j + 1) * (1 - a) + G(i + 1, j + 1) * a) * b);
      } tot += amp; amp *= .55;
    }
    for (let i = 0; i < N * N; i++) d[i * 4 + c] = 255 * borne((acc[i] / tot - .5) * 1.7 + .5, 0, 1);
  }
  const t = new THREE.DataTexture(d, N, N, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}
T.bruit = bruit();
T.peint = atlas('./assets/', aniso); // inscriptions peintes sur la route

// ---------------------------------------------------------------- terrain
const R = route();                       // tracé, altitudes, distance à la route
const solY = R.hauteur, distR = R.distance;

// un seul soleil, bas et chaud ; le ciel, la lumière ambiante et la brume en découlent
const SOL = directionSoleil(), CIEL = creerCiel(rendu, SOL, matchMedia('(any-pointer:coarse)').matches);

// ---------------------------------------------------------------- semis
const ESP = ['silver_fir_04', 'silver_fir_02', 'silver_fir_05', 'silver_fir_06', 'hetre_a', 'hetre_b', 'hetre_c'];
const arbres = [];
{
  const r = alea(2024), pas = 3.1, B = R.boite;
  const dens = (x, z) => .5 + .5 * Math.sin(x * .031 + 1.7 * Math.sin(z * .021)) * Math.cos(z * .027 + 1.3 * Math.sin(x * .017));
  for (let z = B.z0 + 3; z < B.z1 - 3; z += pas) for (let x = B.x0 + 3; x < B.x1 - 3; x += pas) {
    const px = x + (r() - .5) * pas * .95, pz = z + (r() - .5) * pas * .95, d = distR(px, pz), a = Math.abs(d), n = dens(px, pz);
    let p = .20 + .30 * n; if (a < 4.9) p = 0; else if (a < 10) p *= .62;
    const vue = R.ouverture(px, pz); p *= Math.max(0, 1 - .94 * vue);      // trouées côté vallée
    if (r() > p) continue;
    const feu = r() < .18 + .42 * liss(.55, .9, dens(pz * 1.3 + 40, px * 1.1)) ;
    let t = feu ? 4 + (r() * 3 | 0) : r() * 4 | 0; if (t === 4 && a < 9) t = 6;
    const e = (feu ? .72 + r() * .5 : .85 + r() * .75);
    arbres.push({ x: px, z: pz, y: solY(px, pz) - .12, t, e, h: 0, rot: r() * 6.283, tx: (r() - .5) * .07, tz: (r() - .5) * .07, c: r() });
  }
}

// carte d'ombrage de la canopée : R lumière du ciel, G lumière du soleil (hors carte d'ombres)
{
  const B = R.boite, N = 1024, c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d'); const sx = N / (B.x1 - B.x0), sz = N / (B.z1 - B.z0);
  g.fillStyle = '#fff'; g.fillRect(0, 0, N, N); g.globalCompositeOperation = 'multiply';
  const tache = (x, z, ray, f) => { const X = (x - B.x0) * sx, Z = (z - B.z0) * sz, q = ray * sx, G = g.createRadialGradient(X, Z, 0, X, Z, q); G.addColorStop(0, f(1)); G.addColorStop(.5, f(.7)); G.addColorStop(1, f(0)); g.fillStyle = G; g.beginPath(); g.arc(X, Z, q, 0, 7); g.fill(); };
  const dec = 10 / Math.tan(SOLEIL_HAUT), ux = -SOL.x / Math.cos(SOLEIL_HAUT) * dec, uz = -SOL.z / Math.cos(SOLEIL_HAUT) * dec;
  for (const a of arbres) { tache(a.x, a.z, 6.5 * a.e, k => `rgb(${255 * (1 - .36 * k) | 0},255,255)`); tache(a.x + ux, a.z + uz, 3.8 * a.e, k => `rgb(255,${255 * (1 - .8 * k) | 0},255)`); }
  T.canopee = new THREE.CanvasTexture(c); T.canopee.flipY = false; T.canopee.colorSpace = THREE.NoColorSpace;
}

// uniformes communs à toute la scène
const U = {
  uCiel: { value: CIEL.ciel }, uCielF: { value: CIEL.flou }, uSoleil: { value: SOL }, uSolCoul: { value: CIEL.soleil }, uPano: { value: null }, uPanoM: { value: null }, uPanoOk: { value: 0 }, uMoi: { value: new THREE.Vector3(0, -9999, 0) }, uDisque: { value: 1 },
  uCanopee: { value: T.canopee }, uBoite: { value: new THREE.Vector4(R.boite.x0, R.boite.z0, 1 / (R.boite.x1 - R.boite.x0), 1 / (R.boite.z1 - R.boite.z0)) },
  uBruit: { value: T.bruit }, uT: { value: 0 }, uOmbre: { value: new THREE.Vector4(0, 0, 60, 0) }
};

// ---------------------------------------------------------------- lumière
const soleil = new THREE.DirectionalLight(0xffffff, 1); soleil.color.copy(U.uSolCoul.value); soleil.castShadow = true;
const DEMI = 58; Object.assign(soleil.shadow.camera, { left: -DEMI, right: DEMI, top: DEMI, bottom: -DEMI, near: 5, far: 330 });
{ const n = petit ? 3072 : 4096, d = new THREE.DepthTexture(n, n, THREE.UnsignedIntType); soleil.shadow.mapSize.set(n, n); d.compareFunction = THREE.LessEqualCompare; d.minFilter = d.magFilter = THREE.LinearFilter; soleil.shadow.map = new THREE.WebGLRenderTarget(n, n, { format: THREE.RedFormat, depthTexture: d, generateMipmaps: false }); soleil.shadow.camera.updateProjectionMatrix(); } /* seule la profondeur sert : la couleur, obligatoire, tient sur un octet au lieu de quatre */ soleil.shadow.bias = -.0004; soleil.shadow.normalBias = .035; soleil.shadow.radius = 1.6;
scene.add(soleil, soleil.target);

const ciel = new THREE.Mesh(new THREE.SphereGeometry(8000, 48, 24), new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, uniforms: U,
  vertexShader: 'varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);}',
  fragmentShader: GLSL + 'uniform float uDisque;varying vec3 d;void main(){vec3 n=normalize(d);vec3 c=cielPhoto(n);gl_FragColor=vec4(c+soleilDisque(n)*uDisque,1.);}'
})); ciel.frustumCulled = false; ciel.renderOrder = -1;

function environnement() {
  const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: U, depthTest: false, vertexShader: 'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader: GLSL + `varying vec2 v;void main(){float a=(v.x-.5)*6.28318,b=(v.y-.5)*3.14159;vec3 d=vec3(cos(b)*cos(a),sin(b),cos(b)*sin(a));vec3 c=min(cielPhoto(vec3(d.x,max(d.y,.03),d.z)),vec3(4.));
      float l=dot(c,vec3(.25,.6,.15));c=mix(c,vec3(l)*vec3(1.06,1.,.90),.42);vec3 foret=vec3(.075,.09,.040);c=mix(c,foret,smoothstep(.22,-.02,d.y));gl_FragColor=vec4(c,1.);}` }));
  const rt = new THREE.WebGLRenderTarget(512, 256, { type: THREE.HalfFloatType }); rt.texture.mapping = THREE.EquirectangularReflectionMapping; const s = new THREE.Scene(); s.add(q);
  rendu.setRenderTarget(rt); rendu.render(s, new THREE.Camera()); rendu.setRenderTarget(null);
  const p = new THREE.PMREMGenerator(rendu), e = p.fromEquirectangular(rt.texture).texture; rt.dispose(); return e;
}

// ---------------------------------------------------------------- instances tirées d'une grille
class Semis {
  constructor(liste, r0, r1, lots, opt = {}) { // lots : [[geometrie, materiau], ...] par espèce
    this.r0 = r0; this.r1 = r1; this.grille = opt.grille?.grille || new Map(); const partage = !!opt.grille; /* deux niveaux de détail peuvent lire la même grille */ this.lots = lots; this.opt = opt; const C = this.C = opt.maille || 12;
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new V3(), s = new V3(), cpt = lots.map(() => 0);
    for (const o of liste) { cpt[o.t]++; if (partage) continue; e.set(o.tx || 0, o.rot, o.tz || 0, 'YXZ'); q.setFromEuler(e); if (o.n) q.premultiply(new THREE.Quaternion().setFromUnitVectors(new V3(0, 1, 0), o.n)); s.setScalar(o.e); if (o.ey) s.y *= o.ey; m.compose(p.set(o.x, o.y, o.z), q, s); const k = Math.floor(o.x / C) + ',' + Math.floor(o.z / C); let g = this.grille.get(k); if (!g) this.grille.set(k, g = []); g.push({ o, m: Float32Array.from(m.elements) }); }
    this.im = lots.map((l, i) => { const max = Math.min(cpt[i], opt.max || 4000) || 1, mat = new THREE.InstancedBufferAttribute(new Float32Array(max * 16), 16), col = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3); mat.setUsage(THREE.DynamicDrawUsage); col.setUsage(THREE.DynamicDrawUsage);
      const ms = l.map(([g, a]) => { const x = new THREE.InstancedMesh(g, a, 1); x.instanceMatrix = mat; x.instanceColor = col; x.frustumCulled = false; x.castShadow = !!opt.ombre; x.receiveShadow = opt.recoit !== false; x.count = 0; scene.add(x); return x; }); return { ms, mat, col, max }; });
    this.px = 1e9; this.pz = 1e9;
  }
  maj(x, z, force) {
    if (!force && Math.hypot(x - this.px, z - this.pz) < (this.opt.seuil || 2)) return; this.px = x; this.pz = z;
    const n = this.lots.map(() => 0), C = this.C, k = Math.ceil(this.r1 / C), X = Math.floor(x / C), Z = Math.floor(z / C), a2 = this.r0 * this.r0, b2 = this.r1 * this.r1;
    for (let j = -k; j <= k; j++) for (let i = -k; i <= k; i++) { const g = this.grille.get(X + i + ',' + (Z + j)); if (!g) continue; for (const { o, m } of g) { const d = (o.x - x) ** 2 + (o.z - z) ** 2; if (d < a2 || d >= b2) continue; const l = this.im[o.t]; if (n[o.t] >= l.max) continue; const w = n[o.t]++; l.mat.array.set(m, w * 16); const c = o.c ?? .5; l.col.array[w * 3] = .86 + .3 * c; l.col.array[w * 3 + 1] = .94 + .12 * c; l.col.array[w * 3 + 2] = .92 + .08 * c; } }
    this.im.forEach((l, i) => { l.mat.needsUpdate = l.col.needsUpdate = true; l.ms.forEach(m => m.count = n[i]); });
  }
  visible(v) { this.im.forEach(l => l.ms.forEach(m => m.visible = v)); }
}

// touffe d'herbe : brins effilés et courbés
function touffe(n, h, l, ray, s) {
  const r = alea(s), p = [], no = [], c = [], ix = [], uv = [];
  for (let b = 0; b < n; b++) { const a = r() * 6.283, d = Math.sqrt(r()) * ray, x = Math.cos(a) * d, z = Math.sin(a) * d, H = h * (.45 + r() * .75), an = r() * 6.283, co = (.25 + r() * .75) * H * .75, w = l * (.6 + r() * .8), ux = Math.cos(an), uz = Math.sin(an), sec = r() < .13, t0 = .75 + r() * .5, i0 = p.length / 3;
    for (let k = 0; k <= 3; k++) { const t = k / 3, W = w * (1 - t * t * .95), cx = x + ux * co * t * t, cz = z + uz * co * t * t, y = H * (t - .18 * t * t); for (const q of k === 3 ? [0] : [-1, 1]) { p.push(cx - uz * W * q, y, cz + ux * W * q); no.push(ux * .35 - uz * q * .3, 1, uz * .35 + ux * q * .3); const g = (.28 + .72 * t) * t0; c.push(...(sec ? [.52 * g, .43 * g, .20 * g] : [(.105 + .06 * t) * g, (.185 + .05 * t) * g, .035 * g])); uv.push(q * .5 + .5, t); } }
    ix.push(i0, i0 + 1, i0 + 2, i0 + 1, i0 + 3, i0 + 2, i0 + 2, i0 + 3, i0 + 4, i0 + 3, i0 + 5, i0 + 4, i0 + 4, i0 + 5, i0 + 6); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(no, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix); return g;
}

let semis = [], porteurs, billes;
function planter(foret) {
  const G = {}; foret.scene.updateMatrixWorld(true);
  foret.scene.traverse(o => { if (!o.isMesh) return; let n = o; while (n && !n.parent?.parent) n = n.parent; let e = o; while (e.parent && e.parent !== foret.scene) e = e.parent; const g = o.geometry.clone(); // déquantifie
    for (const k of ['position', 'normal', 'uv']) { const a = g.attributes[k], f = new Float32Array(a.count * a.itemSize); for (let i = 0; i < a.count; i++) for (let c = 0; c < a.itemSize; c++) f[i * a.itemSize + c] = a.getComponent(i, c); g.setAttribute(k, new THREE.BufferAttribute(f, a.itemSize)); }
    g.applyMatrix4(o.matrixWorld); (G[e.name] ??= []).push([g, o.material.name]); });
  const M = {}, std = (n, o = {}, f = {}) => { const m = new THREE.MeshStandardMaterial({ roughness: .92, metalness: 0, ...o }); m.name = n; return habille(m, U, f); };
  const ecorce = { bosse: 1, arbre: 1 };
  const bois = (n, arbre, f = n) => std(n, { map: gltf(tex(f)), normalMap: gltf(tex(f + '_n', false)), vertexColors: arbre }, arbre ? ecorce : {});
  M['fir_bark'] = bois('fir_bark', true); M['fir_trunk_01'] = bois('fir_trunk_01', true); M['fir_trunk_03'] = bois('fir_trunk_03', true); M['pine_trunk_02001'] = M['pine_trunk_02.001'] = bois('pine_trunk_02.001', true);
  M['fir_dead_branches'] = M['fir_bark']; M['ecorce'] = std('ecorce', { map: gltf(tex('ecorce')), vertexColors: true }, ecorce);
  const f = (n, carte, tr, extra = {}, relief) => std(n, { map: carte, side: THREE.DoubleSide, alphaTest: .38, roughness: .72, ...extra }, { feuille: tr, arbre: extra.vertexColors ? 1 : 0, vent: 1, ...(relief ? { relief: relief[1], uniformes: { tRelief: { value: tex(relief[0], false, false) } } } : {}) });
  T.sapin = tex('sapin', true, false); T.hetre = tex('hetre', true, false);
  M['sapin'] = f('sapin', T.sapin, .75, { vertexColors: true, roughness: .60 }, ['sapin_n', 2048]); M['hetre'] = f('hetre', T.hetre, 1.35, { vertexColors: true, roughness: .52 }, ['hetre_n', 2048]); M['fougere'] = f('fougere', tex('fougere', true, false), 1.05, { roughness: .60 }, ['fougere_n', 1024]);
  // détail rapproché : cartes de feuilles pliées, vraies touffes de fougère, rochers arrondis
  for (const k of ['a', 'b', 'c']) { G['hetre_' + k].forEach(q => { if (q[1] === 'hetre') q[0] = plier(q[0]); }); }
  ['a', 'b', 'c', 'd'].forEach((k, i) => { const n = `fern_01_${k}_lod1`; G[n] = [[fougere(i, true), 'fougere']]; G[n + '_loin'] = [[fougere(i, false), 'fougere']]; });
  for (const n of Object.keys(G)) if (/^rock_moss/.test(n) && !/_loin/.test(n)) { G[n + '_loin'] = G[n]; G[n] = G[n].map(([g, m]) => [arrondir(g, g.index.count / 3 < 60 ? 2 : 1), m]); }
  M['fern_02'] = f('fern_02', gltf(tex('fern_02')), .9); M['grass_medium_01'] = f('grass', gltf(tex('grass_medium_01')), .8); M['fir_twig'] = f('fir_twig', gltf(tex('fir_twig')), .5); M['fir_sapling_branches'] = M['fir_bark_nu'] = std('b', { map: gltf(tex('fir_bark')) });
  M['pine_cover'] = f('cover', gltf(tex('pine_cover_01')), 0, { roughness: .95 });
  for (const n of ['rock_moss_set_01', 'rock_moss_set_02', 'dry_branches_medium_01', 'dead_tree', 'tree_trunk', 'tree_roots_01', 'tree_roots_02']) M[n] = bois(n, false);
  const lot = (n, brut) => G[n].map(([g, m]) => { if (brut && m === 'fir_bark' || brut && m === 'fir_dead_branches') m = 'fir_bark_nu'; if (!M[m]) throw Error('matériau ' + m); return [g, M[m]]; });

  // arbres
  const box = {}; ESP.forEach((n, i) => { const b = new THREE.Box3(); G[n].forEach(([g]) => { g.computeBoundingBox(); b.union(g.boundingBox); }); box[i] = [Math.max(b.max.x, -b.min.x, b.max.z, -b.min.z), b.max.y]; });
  const P1 = +Q.get('l0') || 32, P2 = 92;
  semis.push(new Semis(arbres, 0, P1, ESP.map(n => lot(n)), { maille: 16, seuil: 3 }), new Semis(arbres, P1, P2, ESP.map(n => lot(n + '_L1')), { maille: 16, seuil: 3 }));
  const mo = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  const muet = new Map(), silence = m => { if (!muet.has(m)) { const c = new THREE.MeshBasicMaterial({ map: m.map, alphaTest: m.alphaTest, side: m.alphaTest ? THREE.DoubleSide : THREE.FrontSide }); c.shadowSide = THREE.DoubleSide; c.colorWrite = false; c.depthWrite = false; muet.set(m, c); } return muet.get(m); };
  porteurs = new Semis(arbres, 0, 100, ESP.map(n => lot(n + '_L1').map(([g, m]) => [g, silence(m)])), { maille: 16, ombre: true, recoit: false, seuil: 0 });
  billes = imposteurs(box, P2);

  // sous-bois
  const r = alea(77), B = R.boite, bas = [], herbe = [], sols = [];
  const types = {}, noms = []; const ty = n => types[n] ??= (noms.push(n), noms.length - 1);
  const ajoute = (n, x, z, e, o = {}) => { const nn = o.plat ? R.normale(x, z) : null; bas.push({ t: ty(n), x, z, y: solY(x, z) + (o.dy || 0), e, rot: r() * 6.283, n: nn, c: r(), ey: o.ey }); };
  const pic = a => a[r() * a.length | 0];
  const FOU = ['a', 'b', 'c', 'd'].map(k => `fern_01_${k}_lod1`), HER = ['small_a', 'large_b', 'large_c', 'small_b', 'mid_c', 'mid_a', 'mid_b', 'large_a'].map(k => `grass_medium_01_${k}_lod1`), R1 = ['01', '02', '03', '04', '05', '06'].map(k => `rock_moss_set_01_rock${k}_lod1`), R2 = ['07', '08', '09', '10', '11', '12', '13'].map(k => `rock_moss_set_02_rock${k}_lod1`), BR = ['a', 'b', 'c'].map(k => `dry_branches_medium_01_${k}_lod1`), CO = ['cover_01_lod1', 'cover_02_lod1'], PS = ['fir_sapling_small_01', 'fir_sapling_small_02', 'fir_sapling_small_03'], PM = ['fir_sapling_medium_a', 'fir_sapling_medium_b', 'fir_sapling_medium_c'];
  const LARG = 34;
  for (let i = 0; i < R.n; i += 1) { const q = R.pts[i], nx = -q.tz, nz = q.tx; // le long du tracé
    const jet = (k, a, b, f) => { let c = Math.floor(k) + (r() < k % 1 ? 1 : 0); while (c--) { const co = r() < .5 ? -1 : 1, u = a + (b - a) * r(), x = q.x + nx * co * u + (r() - .5), z = q.z + nz * co * u + (r() - .5); const d = Math.abs(distR(x, z)); if (d >= a - .3) f(x, z, d); } };
    const nap = (x, z) => .5 + .5 * Math.sin(x * .23 + 2 * Math.sin(z * .11)) * Math.sin(z * .19 + 1.5 * Math.sin(x * .13));
    jet(62, 3.7, 19, (x, z, d) => { if (r() < .12 + .95 * nap(x, z) * (d > 13 ? .5 : 1)) ajoute(pic(FOU), x, z, .75 + r() * .9, { dy: .16 }); });
    jet(30, 3.3, 14, (x, z) => ajoute(pic(HER), x, z, 1.1 + r() * 1.2, { dy: .08 }));
    jet(1.4, 3.8, 22, (x, z) => { const g = r(); ajoute(pic(R2), x, z, .5 + g * g * 1.7, { dy: .02 }); });
    jet(1.8, 3.1, 14, (x, z) => ajoute(pic(R1), x, z, .5 + r() * .9, { dy: .02 }));
    jet(9, 2.6, 15, (x, z) => ajoute(pic(BR), x, z, .9 + r() * 1.3, { dy: .02, plat: 1 }));
    jet(16, 2.2, 12, (x, z) => ajoute(pic(CO), x, z, .5 + r() * .9, { dy: .025, plat: 1 }));
    jet(.55, 4.6, 26, (x, z) => ajoute(pic(PS), x, z, .8 + r() * .9, { dy: .48 }));
    jet(.09, 6.5, LARG + 10, (x, z) => ajoute(pic(PM), x, z, .7 + r() * .6, { dy: 2.05 }));
    jet(.035, 5.5, LARG, (x, z) => ajoute('dead_tree_lod1', x, z, .9 + r() * .8, { dy: .1, plat: 1 }));
    jet(.045, 5, LARG, (x, z) => ajoute('tree_trunk_lod1', x, z, .7 + r() * .6, { dy: .1, plat: 1 }));
    // herbe d'accotement
    const lum = (x, z) => R.ouverture(x, z);
    for (const co of [-1, 1]) { let c = 40; while (c--) { const g = r(), u = 2.55 + g * g * 6.2, x = q.x + nx * co * u + (r() - .5), z = q.z + nz * co * u + (r() - .5), d = Math.abs(distR(x, z)); if (d < 2.5) continue; const m = nap(x * 2.2, z * 2.2); if (d > 2.75 && r() > .35 + .75 * m) continue; herbe.push({ t: r() * 3 | 0, x, z, y: solY(x, z) - .015, e: (d < 2.8 ? .45 : .7 + .6 * m) * (.7 + r() * .6), rot: r() * 6.283, c: r(), n: null }); } }
    jet(16 * lum(q.x + nx * 9, q.z + nz * 9) + 16 * lum(q.x - nx * 9, q.z - nz * 9), 4, 20, (x, z) => { if (r() < lum(x, z)) herbe.push({ t: r() * 3 | 0, x, z, y: solY(x, z) - .015, e: .8 + r() * .9, rot: r() * 6.283, c: r() }); });
  }
  const loin = n => /sapling_medium/.test(n);
  const idx = noms.map((_, i) => i), sel = f => { const k = noms.filter(f), m = Object.fromEntries(k.map((n, i) => [types[n], i])); return [bas.filter(o => o.t in m).map(o => ({ ...o, t: m[o.t] })), k.map(n => lot(n, true)), k.map(n => lot(G[n + '_loin'] ? n + '_loin' : n, true))]; };
  { const [l, g, h] = sel(n => /fern|sapling|rock_moss_set_02|dead_tree|tree_trunk/.test(n)), pres = new Semis(l, 0, 15, g, { ombre: true, max: 900 }); semis.push(pres, new Semis(l, 15, 46, h, { ombre: true, max: 1800, grille: pres })); }
  { const [l, g] = sel(n => /grass|rock_moss_set_01|dry|cover/.test(n)); semis.push(new Semis(l, 0, 26, g, { max: 1600 })); }
  const mh = std('herbe', { vertexColors: true, side: THREE.DoubleSide, roughness: .62 }, { feuille: .8, vent: 2 });
  { const pres = new Semis(herbe, 0, 13, [touffe(34, .30, .0042, .17, 5), touffe(30, .34, .0045, .2, 8), touffe(38, .22, .004, .2, 13)].map(g => [[g, mh]]), { maille: 8, max: 3000 }); // au-delà de 13 m : moitié moins de brins, deux fois plus larges
    semis.push(pres, new Semis(herbe, 13, 34, [touffe(15, .30, .0084, .17, 5), touffe(14, .34, .009, .2, 8), touffe(16, .22, .0082, .2, 13)].map(g => [[g, mh]]), { maille: 8, max: 6000, grille: pres })); }
}

function imposteurs(box, r0) {
  const g = new THREE.InstancedBufferGeometry(); const b = new THREE.PlaneGeometry(1, 1).translate(0, .5, 0); g.index = b.index; g.attributes.position = b.attributes.position; g.attributes.uv = b.attributes.uv; g.attributes.normal = b.attributes.normal;
  const n = arbres.length, A = new Float32Array(n * 4), C = new Float32Array(n * 4); arbres.forEach((a, i) => { A.set([a.x, a.y, a.z, a.rot], i * 4); C.set([box[a.t][0] * 2 * a.e, box[a.t][1] * a.e, a.t, a.c], i * 4); });
  g.setAttribute('aP', new THREE.InstancedBufferAttribute(A, 4)); g.setAttribute('aD', new THREE.InstancedBufferAttribute(C, 4)); g.instanceCount = n;
  const m = new THREE.ShaderMaterial({ uniforms: { ...U, c: { value: T.imp_c }, nm: { value: T.imp_n }, r0: { value: r0 } }, side: THREE.DoubleSide,
    vertexShader: `attribute vec4 aP,aD;varying vec2 v;varying vec3 vW,vE,vD;varying float vC;uniform float r0;void main(){vec2 k=cameraPosition.xz-aP.xz;float d=length(k);k/=max(d,.01);vec3 e=vec3(k.y,0.,-k.x);vE=e;vD=vec3(k.x,0.,k.y);
      vec3 p=aP.xyz+e*position.x*aD.x+vec3(0.,position.y*aD.y,0.);vW=p;float f=step(.5,fract(aP.w));vec2 q=vec2(f>.5?1.-uv.x:uv.x,uv.y);float c=mod(aD.z,4.);float l=floor(aD.z/4.);v=vec2((c+.002+q.x*.996)/4.,(1.-l+.002+q.y*.996)/2.);v.y=v.y;vC=aD.w;
      gl_Position=d<r0?vec4(2.,2.,2.,1.):projectionMatrix*viewMatrix*vec4(p,1.);}`,
    fragmentShader: GLSL + `varying vec2 v;varying vec3 vW,vE,vD;varying float vC;uniform sampler2D c,nm;void main(){vec4 t=texture2D(c,v);if(t.a<.36)discard;t.rgb=min(t.rgb/max(t.a,.3),vec3(.6));vec3 n=texture2D(nm,v).xyz*2.-1.;n=normalize(vE*n.x+vec3(0.,n.y,0.)+vD*n.z);
      float h=fract(v.y*2.);float ex=mix(.12,1.,smoothstep(.15,.85,h));vec3 a=t.rgb*(.50+.32*vC)*vec3(1.04,1.,.86);float l=max(0.,dot(n,uSoleil))*.75+.35*pow(max(0.,dot(-vD,uSoleil)*.5+.5),2.);
      vec3 col=a*(uSolCoul*l*ex/3.14159+vec3(.62,.70,.72)*(.42+.58*max(0.,n.y*.5+.5))*mix(.36,1.,h));gl_FragColor=vec4(perspective(col,vW),1.);}` });
  const x = new THREE.Mesh(g, m); x.frustumCulled = false; scene.add(x); return x;
}

// ---------------------------------------------------------------- mise en place
const [foret] = await Promise.all([foretP, prets]); $('msg').textContent = 'Préparation de la forêt.'; await new Promise(r => setTimeout(r, 30));
scene.add(ciel); scene.environment = environnement(); scene.environmentIntensity = 1.62;
{ const m = materiauSol(U, T, R); for (const g of R.geometries()) { const x = new THREE.Mesh(g, m); x.receiveShadow = true; scene.add(x); } const x = new THREE.Mesh(R.ruban(), materiauSol(U, T, R, true)); x.receiveShadow = true; scene.add(x);
  const l = new THREE.Mesh(R.lointain(), new THREE.ShaderMaterial({ uniforms: U, vertexShader: 'uniform float uPanoOk;varying vec3 vW,vN;void main(){vW=position;vN=normal;vW.y-=uPanoOk*70.*smoothstep(1500.,3200.,length(position.xz-cameraPosition.xz));gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.);}', fragmentShader: GLSL + PANO + `varying vec3 vW,vN;void main(){if(uPanoOk>.5){vec3 v=vW-cameraPosition;float d=length(v);gl_FragColor=vec4(perspective(solPano(vW,uvPano(vW.xz),v/d,d),vW),1.);return;}vec3 n=normalize(vN);float a=texture2D(uBruit,vW.xz*.0011).r,b=texture2D(uBruit,vW.xz*.013).g,e=texture2D(uBruit,vW.xz*.05).a;vec3 c=mix(vec3(.018,.034,.014),vec3(.05,.075,.024),b*.7+e*.4);c=mix(c,vec3(.12,.14,.05),smoothstep(.62,.72,a)*smoothstep(.75,.9,n.y));c=mix(c,vec3(.28,.26,.23),smoothstep(.62,.5,n.y)*.8);float l=max(0.,dot(normalize(n+vec3(b-.5,0.,e-.5)*.9),uSoleil));gl_FragColor=vec4(perspective(c*(uSolCoul*l/3.14159+vec3(.4,.5,.6)),vW),1.);}` })); scene.add(l); }
const reste = new Promise(r => { suivi.onLoad = r; }); planter(foret); await reste;
const P = post(rendu, U, soleil, Q);

// ---------------------------------------------------------------- cycliste (caméra embarquée)
const etat = { s: +Q.get('s') || 6, v: 2.6, w: 220, pause: false, lacet: 0, tang: 0, cad: 0, tour: 0 };
const regard = new V3(), pos = new V3(); let cap = null, incl = 0;
function placer(dt) {
  const q = R.en(etat.s), a = R.en(etat.s + 5.5); const c = Math.atan2(a.x - q.x, a.z - q.z); if (cap === null) cap = c; let e = c - cap; e = Math.atan2(Math.sin(e), Math.cos(e)); cap += e * (1 - Math.exp(-dt * 2.6)); incl += (borne(-e * etat.v * .12, -.16, .16) - incl) * (1 - Math.exp(-dt * 3));
  const b = Math.sin(etat.cad), lat = .95; pos.set(q.x - q.tz * lat, q.y + 1.56 + Math.abs(Math.cos(etat.cad)) * .008, q.z + q.tx * lat); camera.position.copy(pos);
  const pente = Math.atan2(a.y - q.y, 5.5) * .85, cy = cap + etat.lacet + b * .003, ta = pente - .035 + etat.tang; regard.set(pos.x + Math.sin(cy) * Math.cos(ta), pos.y + Math.sin(ta), pos.z + Math.cos(cy) * Math.cos(ta)); camera.up.set(0, 1, 0); camera.lookAt(regard); camera.rotateZ(incl + b * .006);
}
let ox = 1e9, oz = 1e9;
function ombres(force) {
  const d = camera.getWorldDirection(new V3()); d.y = 0; d.normalize(); const cx = pos.x + d.x * 36, cz = pos.z + d.z * 36; if (!force && Math.hypot(cx - ox, cz - oz) < 7) return; ox = cx; oz = cz;
  soleil.target.position.set(cx, solY(cx, cz), cz); soleil.position.copy(soleil.target.position).addScaledVector(SOL, 170); soleil.target.updateMatrixWorld(); soleil.updateMatrixWorld(); U.uOmbre.value.set(cx, cz, DEMI - 6, 0);
  porteurs.maj(cx, cz, true); porteurs.visible(true); rendu.shadowMap.needsUpdate = true;
}
// reflets : la scène elle-même, prise un peu devant la caméra, une face par image, tous les 45 m environ
const cubeR = new THREE.WebGLCubeRenderTarget(128, { type: THREE.HalfFloatType }), camR = new THREE.CubeCamera(.3, 190000, cubeR), pR = new V3(1e9, 0, 0), pmR = new THREE.PMREMGenerator(rendu); let faceR = 7, envR = null, brillants = null;
camR.coordinateSystem = rendu.coordinateSystem; camR.updateCoordinateSystem(); camR.children.forEach(c => { c.userData.reflet = 1; });
function reflets() {
  if (allege) return; if (faceR > 6) { if (camera.position.distanceToSquared(pR) < 2025) return; faceR = 0; pR.copy(camera.position); camR.position.copy(camera.position).addScaledVector(camera.getWorldDirection(new V3()), 1.5); camR.position.y += .4; camR.updateMatrixWorld(true); }
  if (faceR < 6) { const cache = []; for (const o of scene.children) if (o.visible && (/^(cycliste|velo|spectateur|b$|bidon|casque)/.test(o.material?.name || '') || o.userData.vivant)) { o.visible = false; cache.push(o); } semis.slice(2).forEach(s => s.visible(false)); U.uDisque.value = 0; const t = rendu.getRenderTarget(); rendu.setRenderTarget(cubeR, faceR); rendu.clear(); rendu.render(scene, camR.children[faceR]); rendu.setRenderTarget(t); U.uDisque.value = 1; semis.slice(2).forEach(s => s.visible(true)); for (const o of cache) o.visible = true; faceR++; return; }
  envR = pmR.fromCubemap(cubeR.texture, envR); if (!brillants || brillants.n !== scene.children.length) { brillants = new Set(); scene.traverse(o => { if (/^(acier|ferrure|email|arche|velo|panneau|poteau|catadioptre)/.test(o.material?.name || '')) brillants.add(o.material); }); brillants.n = scene.children.length; } else scene.traverse(o => { if (/^(acier|panneau)/.test(o.material?.name || '')) brillants.add(o.material); });
  for (const m of brillants) { m.envMap = envR.texture; m.envMapIntensity = 1.9; } faceR = 7;
}
function image(force) { const v = !force && window.VUE_LIBRE?.(); if (v) { P.rend(v.scene, v.camera, true); return; } /* accueil : tour du sommet */ if (!force) reflets(); const f = rendu.shadowMap.needsUpdate; P.rend(scene, camera); if (f) porteurs.visible(false); }
function taille() { const l = innerWidth, h = innerHeight; camera.aspect = l / h; camera.fov = l < h ? 78 : 62; camera.updateProjectionMatrix(); rendu.setPixelRatio(1); const e = Math.max(1, devicePixelRatio), o = doigt ? qual : Math.max(qual, Math.min(e, qual * 2, Math.sqrt(5e6 / (l * h)))); /* sur téléphone, la mémoire manque pour une image pleine définition : iOS ferme la page */ P.taille(l, h, qual, +Q.get('o') || (Q.has('q') ? qual : o)); }
// machine modeste : moins de détail au loin
let allege = false; function alleger() { allege = true; semis[0].r1 = semis[1].r0 = 18; semis[1].r1 = 70; billes.material.uniforms.r0.value = 70; semis.slice(2).forEach(s => { s.r1 *= .6; }); semis[3].r0 = semis[2].r1; semis[6].r0 = semis[5].r1; semis.forEach(s => { s.px = 1e9; }); }
const doigt = matchMedia('(any-pointer:coarse)').matches && Math.min(screen.width, screen.height) < 1100; let qual = +Q.get('q') || Math.min(devicePixelRatio, doigt ? 1.5 : 1.25); let retailler = false; addEventListener('resize', () => { retailler = true; }); taille(); // changer de taille efface l'image : toujours en début d'image, jamais entre deux dessins

const HUD = { v: $('v'), w: $('w'), g: $('g'), d: $('d') };
function avance(dt) {
  if (!etat.pause) { const g = R.pente(etat.s), F = 80 * 9.81 * (g + .005) + .5 * 1.1 * .36 * etat.v * etat.v, ac = (etat.w / Math.max(etat.v, 1) - F) / 84; etat.v = borne(etat.v + ac * dt, 0, 16); etat.s += etat.v * dt; etat.cad += dt * (etat.w > 0 ? 7.6 : 0); if (etat.s > R.long - 40) { etat.s = 6; etat.tour++; cap = null; ox = 1e9; } }
  HUD.v.textContent = (etat.pause ? 0 : etat.v * 3.6).toFixed(1).replace('.', ','); HUD.w.textContent = etat.pause ? 0 : etat.w; HUD.g.textContent = (R.pente(etat.s) * 100).toFixed(1).replace('.', ','); HUD.d.textContent = Math.round(etat.s + etat.tour * (R.long - 46));
}
const watt = k => { etat.w = borne(etat.w + k, 0, 600); };
const pauser = () => { etat.pause = !etat.pause; $('pause').textContent = etat.pause ? 'Reprendre' : 'Pause'; };
$('plus').onclick = () => watt(25); $('moins').onclick = () => watt(-25); $('pause').onclick = pauser;
addEventListener('keydown', e => { if (e.key === 'ArrowUp') watt(25); else if (e.key === 'ArrowDown') watt(-25); else if (e.key === ' ' && e.target === document.body) pauser(); else return; e.preventDefault(); });
let sou = null; rendu.domElement.addEventListener('pointerdown', e => { sou = [e.clientX, e.clientY, etat.lacet, etat.tang]; rendu.domElement.setPointerCapture(e.pointerId); });
rendu.domElement.addEventListener('pointermove', e => { if (sou) { etat.lacet = borne(sou[2] + (e.clientX - sou[0]) * .004, -2.4, 2.4); etat.tang = borne(sou[3] + (e.clientY - sou[1]) * .003, -.6, .7); } }); for (const n of ['pointerup', 'pointercancel']) rendu.domElement.addEventListener(n, () => { sou = null; });

function tout(dt, force) { placer(dt); for (const s of semis) s.maj(pos.x, pos.z, force); ombres(force); image(force); }
window.VIEW = (s, y = 0, p = 0) => { etat.s = s; etat.lacet = y; etat.tang = p; cap = null; incl = 0; tout(1, true); const g = rendu.getContext(); g.finish(); };
window.INFO = () => ({ sans: (tout(0), rendu.info.render.triangles), arbres: arbres.length, tris: rendu.info.render.triangles, appels: rendu.info.render.calls, long: R.long });
$('hud').hidden = false; $('load').style.opacity = 0; setTimeout(() => $('load').remove(), 900);
if (Q.has('fixe')) { tout(1, true); window.DONE = 1; }
else {
  let t0 = performance.now(), moy = 16, cpt = 0, avant = null, gel = 0, haut = Math.min(devicePixelRatio, doigt ? 1.75 : 1.5); const bas = Math.min(devicePixelRatio, doigt ? .85 : .5), poser = n => { n = borne(n, bas, haut); if (Math.abs(n - qual) < .02) return false; qual = n; taille(); return true; };
  function regler(t) { // la résolution suit la fluidité mesurée ; un essai qui n'apporte rien est annulé
    if (avant) { const { q, m, monte } = avant; avant = null; if (monte && moy > m * 1.12 && moy > 18.5) { haut = Math.max(bas, q); poser(q); return; } if (!monte && moy > m * .93 && moy < 37) { poser(q); gel = t + 45000; return; } } // image plafonnée à 30 par seconde par le téléphone : inutile de perdre en netteté
    if (moy > 24 && !(moy < 37 && t < gel)) { const q = qual; if (poser(qual * .85)) avant = { q, m: moy, monte: false }; else if (!allege) alleger(); }
    else if (moy < 18.2 && qual < haut - .02) { const q = qual; if (poser(qual * 1.12)) avant = { q, m: moy, monte: true }; }
  }
  rendu.setAnimationLoop(t => { const dt = Math.min(.05, (t - t0) / 1000); moy += (borne(t - t0, 4, 100) - moy) * .04; t0 = t; U.uT.value = t / 1000; avance(dt); if (!sou) { etat.lacet *= Math.exp(-dt * .9); etat.tang *= Math.exp(-dt * .9); } if (retailler) { retailler = false; taille(); } if (++cpt % 90 === 0 && !Q.has('q')) regler(t); tout(dt); });
  window.DONE = 1;
}
