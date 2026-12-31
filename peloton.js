// Cyclistes et spectateurs : modèles animés, dessinés en série par la carte graphique.
// Cyclistes et vélo : projet On Your Left (CC0, corps MakeHuman). Spectateurs : Microsoft Rocketbox (MIT).
import * as THREE from 'three';
import { polices, ORANGE, NUIT, COMPTEUR } from './charte.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), pi = Math.PI, X = V(1), Y = V(0, 1), Z = V(0, 0, 1);
const quat = (axe, a) => new THREE.Quaternion().setFromAxisAngle(axe, a);
export const PHASES = 32, POSES = { assis: 0, danseuse: 1, aero: 2, victoire: 3, saisir: 4, boire: 5 }, NP = 6;

/* ------------------------------------------------------------------ peau animée lue dans une texture
   Chaque ligne de la texture est une image de l'animation, chaque os tient sur trois pixels. */
export const PEAU = /* glsl */`
uniform highp sampler2D uOs;uniform vec2 uOsT;attribute vec4 aJ,aW;attribute vec4 iA;
mat4 osL(float j,float l){float y=(l+.5)/uOsT.y,x=j*3.;vec4 a=texture2D(uOs,vec2((x+.5)/uOsT.x,y)),b=texture2D(uOs,vec2((x+1.5)/uOsT.x,y)),c=texture2D(uOs,vec2((x+2.5)/uOsT.x,y));return mat4(a.x,b.x,c.x,0.,a.y,b.y,c.y,0.,a.z,b.z,c.z,0.,a.w,b.w,c.w,1.);}
mat4 osP(float l){return osL(aJ.x,l)*aW.x+osL(aJ.y,l)*aW.y+osL(aJ.z,l)*aW.z+osL(aJ.w,l)*aW.w;}
mat4 peau(){mat4 m=osP(iA.x);if(iA.z>.001)m=m*(1.-iA.z)+osP(iA.y)*iA.z;return m;}
`;
export const osTexture = (d, l, h) => { const t = new THREE.DataTexture(d, l, h, THREE.RGBAFormat, THREE.FloatType); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t; };
export function greffer(m, avant, extra) { // ajoute du code au matériau après celui de shaders.js
  const f = m.onBeforeCompile, k = m.customProgramCacheKey; m.onBeforeCompile = (s, r) => { f.call(m, s, r); extra(s); }; m.customProgramCacheKey = () => k.call(m) + avant; return m;
}
export const habillerPeau = s => { s.vertexShader = PEAU + s.vertexShader.replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nmat4 mPeau=peau();objectNormal=mat3(mPeau)*objectNormal;').replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed=(mPeau*vec4(transformed,1.)).xyz;'); };

/* ------------------------------------------------------------------ poses de pédalage, calculées sur le squelette du modèle */
const VELO = { boitier: V(0, .27, -.06), manivelle: .1725, pedaleX: .098, selle: V(0, .975, -.2), cocotte: V(.195, .918, .488), bas: V(.195, .80, .43), roue: .34, arriere: V(0, .34, -.5), avant: V(0, .34, .52), pivotY: V(0, .7, .41), incl: .29 };
const aligner = (R, de, vers) => new THREE.Quaternion().setFromUnitVectors(de.clone().applyQuaternion(R).normalize(), vers.clone().normalize()).multiply(R);
export const penche = (pose, phase) => pose === 1 ? Math.sin(phase * 2 * pi + .35) * .11 : 0; // le vélo balance sous le grimpeur en danseuse
function poses(os, repos, pieds, mains) { // os : noms ; repos : position de chaque articulation
  const J = Object.fromEntries(os.map((n, i) => [n, repos[i]])), out = new Float32Array(os.length * 3 * 4 * NP * (PHASES + 1)); let ligne = 0;
  const jambe = J['lowerleg01.L'].distanceTo(J['upperleg01.L']) + J['foot.L'].distanceTo(J['lowerleg01.L']);
  for (let pose = 0; pose < NP; pose++) for (let f = 0; f <= PHASES; f++, ligne++) {
    const ph = f / PHASES % 1, w = ph * 2 * pi, P = {}, R = {}, roul = quat(Z, penche(pose, ph)), Q = 0;
    const reg = [{ dos: .62, dos2: .30, h: .068, z: .055 }, { dos: .56, dos2: .34, h: .165, z: .235 }, { dos: .98, dos2: .34, h: .045, z: .03 }, { dos: .12, dos2: -.12, h: .07, z: .07 }, { dos: .58, dos2: .26, h: .068, z: .055 }, { dos: .54, dos2: .20, h: .068, z: .055 }][pose];
    const danse = pose === 1 ? Math.sin(w + .35) : 0, bassin = V(danse * -.028, VELO.selle.y + reg.h + (pose === 1 ? .018 * Math.cos(2 * w) : 0), VELO.selle.z + reg.z);
    const lib = (n, p, r) => { P[n] = p; R[n] = r; }, suit = (n, pere, r) => lib(n, J[n].clone().sub(J[pere]).applyQuaternion(R[pere]).add(P[pere]), r || R[pere]);
    // bassin et dos : la courbe se répartit sur les vertèbres
    const tor = quat(Y, (pose === 1 ? .05 : .025) * Math.sin(w)), dans = quat(Z, (pose === 1 ? -.05 : .02) * Math.sin(w)); lib('root', bassin, dans.clone().multiply(tor).multiply(quat(X, reg.dos * .75)));
    let pere = 'root'; ['spine05', 'spine04', 'spine03', 'spine02', 'spine01'].forEach((n, i) => { suit(n, pere, quat(Z, -.35 * (pose === 1 ? -.05 : .02) * Math.sin(w) * i).multiply(quat(X, reg.dos * .75 + (reg.dos * .25 + reg.dos2) * (i + 1) / 5))); pere = n; });
    const tete = [-.02, -.05, .28, -.45, .02, -.30][pose]; suit('neck01', 'spine01', quat(X, (reg.dos + reg.dos2) * .5 + tete * .5)); suit('head', 'neck01', quat(X, tete + .12));
    for (const [c, s] of [['L', 1], ['R', -1]]) {
      // bras
      suit('clavicle.' + c, 'spine01', pose === 3 ? quat(Z, s * .14).multiply(R.spine01) : quat(Y, -s * .12).multiply(R.spine01)); suit('upperarm01.' + c, 'clavicle.' + c); const ep = P['upperarm01.' + c];
      const M = mains[c], axe = M.axe, pouce = M.pouce, rep = (a, b) => { const x = a.clone().normalize(), y = b.clone().sub(x.clone().multiplyScalar(b.dot(x))).normalize(); return new THREE.Matrix4().makeBasis(x, y, x.clone().cross(y)); };
      const versMain = (a, b) => new THREE.Quaternion().setFromRotationMatrix(rep(a, b).multiply(rep(axe, pouce).transpose()));
      let cible, Rm, coude; if (pose === 4 && s < 0) { cible = V(-.60, 1.13, .36); Rm = versMain(V(-.75, .05, .62), V(.12, 1, .10)); coude = V(-.3, -1, -.3); } else if (pose === 5 && s < 0) { const b = V(0, .035, .115).applyQuaternion(R.head).add(P.head); Rm = versMain(V(.62, .55, .30), V(.25, -.30, -1)); cible = b.clone().add(V(-.04, -.035, .165)).sub(M.prise.clone().applyQuaternion(Rm)); coude = V(-1, -.95, .1); } else if (pose === 3) { cible = V(s * .64, 1.80, -.02); Rm = versMain(V(s * .45, 1, .05), V(s * -.4, .1, .9)); coude = V(s, -.5, -.4); }
      else { const pt = pose === 2 ? VELO.bas : VELO.cocotte; Rm = versMain(pose === 2 ? V(-s * .08, -.32, 1) : V(-s * .12, -.05, 1), pose === 2 ? V(-s * .25, 1, .3) : V(-s * .5, 1, .1)); Rm.premultiply(roul); cible = V(s * pt.x, pt.y, pt.z).applyQuaternion(roul).sub(M.prise.clone().applyQuaternion(Rm)); coude = pose === 2 ? V(s * .7, -1, -.3) : V(s * .55, -1, -.35); }
      deux('upperarm01.' + c, 'lowerarm01.' + c, 'wrist.' + c, ep, cible, coude); R['wrist.' + c] = Rm;
      // jambes
      suit('pelvis.' + c, 'root'); suit('upperleg01.' + c, 'pelvis.' + c); const a = w + (s > 0 ? pi : 0), pied = pieds[c], ang = pose === 2 ? .12 : .20 + .16 * Math.sin(a - .5) + (pose === 1 ? .1 : 0);
      const pd = V(s * (VELO.pedaleX + .012), VELO.boitier.y - Math.sin(a) * VELO.manivelle, VELO.boitier.z + Math.cos(a) * VELO.manivelle).applyQuaternion(roul), Rf = quat(Y, s * .05).multiply(quat(X, ang)).premultiply(roul);
      const chev = pd.clone().add(V(0, .012, 0)).sub(pied.clone().applyQuaternion(Rf)); deux('upperleg01.' + c, 'lowerleg01.' + c, 'foot.' + c, P['upperleg01.' + c], chev, V(s * .10, .12, 1)); R['foot.' + c] = Rf;
    }
    function deux(a, b, c, A, T, pole) { const l1 = J[a].distanceTo(J[b]), l2 = J[b].distanceTo(J[c]), d = T.clone().sub(A), L = Math.min(d.length(), (l1 + l2) * .9985); d.normalize(); const x = (L * L + l1 * l1 - l2 * l2) / (2 * L), h = Math.sqrt(Math.max(0, l1 * l1 - x * x)), n = pole.clone().sub(d.clone().multiplyScalar(pole.dot(d))).normalize(), E = A.clone().addScaledVector(d, x).addScaledVector(n, h), C = A.clone().addScaledVector(d, L), R0 = R[a] || R.root;
      R[a] = aligner(R0, J[b].clone().sub(J[a]), E.clone().sub(A)); P[b] = E; R[b] = aligner(R[a], J[c].clone().sub(J[b]), C.clone().sub(E)); P[c] = C; }
    os.forEach((n, i) => { const m = new THREE.Matrix4().compose(P[n], R[n], V(1, 1, 1)).multiply(new THREE.Matrix4().makeTranslation(-J[n].x, -J[n].y, -J[n].z)).elements, o = (ligne * os.length + i) * 12; for (let y = 0; y < 3; y++) for (let x = 0; x < 4; x++) out[o + y * 4 + x] = m[x * 4 + y]; });
  }
  const jm = os.indexOf('wrist.R'); return Object.assign(osTexture(out, os.length * 3, NP * (PHASES + 1)), { jm, nOs: os.length, paume: J['wrist.R'].clone().add(mains.R.prise), pouce: mains.R.pouce.clone().normalize() });
}

/* ------------------------------------------------------------------ cycliste : corps et casque réunis */
function lireCycliste(g, modele) { // modele : version légère, qui reprend les poses du modèle détaillé
  let corps, casque; g.scene.updateMatrixWorld(true); g.scene.traverse(o => { if (!o.isMesh) return; if (/helmet/.test(o.name)) casque = o; else if (o.isSkinnedMesh) corps = o; }); const sq = corps.skeleton, os = sq.bones.map(b => b.name.replace(/(\d|t|m|g|s|e)([LR])$/, '$1.$2')), G = corps.geometry, H = casque.geometry, n = G.attributes.position.count, h = H.attributes.position.count;
  const repos = sq.boneInverses.map(m => new THREE.Vector3().setFromMatrixPosition(m.clone().invert())), P = new Float32Array((n + h) * 3), N = new Float32Array((n + h) * 3), U = new Float32Array((n + h) * 2), J = new Uint8Array((n + h) * 4), W = new Float32Array((n + h) * 4), C = new Float32Array((n + h) * 4), tete = os.indexOf('head');
  { // le casque est livré à facettes : normales lissées, arêtes vives conservées
    const p = H.attributes.position, m = H.attributes.normal, c = new Map(), k = i => [0, 1, 2].map(q => p.getComponent(i, q).toFixed(4)).join(); for (let i = 0; i < h; i++) { const q = k(i); c.has(q) ? c.get(q).push(i) : c.set(q, [i]); } const o = m.array.slice(); for (const l of c.values()) for (const i of l) { let x = 0, y = 0, z = 0; for (const j of l) if (o[i * 3] * o[j * 3] + o[i * 3 + 1] * o[j * 3 + 1] + o[i * 3 + 2] * o[j * 3 + 2] > .72) { x += o[j * 3]; y += o[j * 3 + 1]; z += o[j * 3 + 2]; } const l2 = Math.hypot(x, y, z) || 1; m.setXYZ(i, x / l2, y / l2, z / l2); } }
  P.set(G.attributes.position.array); N.set(G.attributes.normal.array); U.set(G.attributes.uv.array); J.set(G.attributes.skinIndex.array); W.set(G.attributes.skinWeight.array); P.set(H.attributes.position.array, n * 3); N.set(H.attributes.normal.array, n * 3); for (let i = 0; i < h; i++) { J[(n + i) * 4] = tete; W[(n + i) * 4] = 1; for (let k = 0; k < 3; k++) C[(n + i) * 4 + k] = H.attributes.color.getComponent(i, k); C[(n + i) * 4 + 3] = 1; }
  const ge = new THREE.BufferGeometry(), at = (k, a, t) => ge.setAttribute(k, new THREE.BufferAttribute(a, t)); at('position', P, 3); at('normal', N, 3); at('uv', U, 2); at('aJ', J, 4); at('aW', W, 4); at('aC', C, 4); const ix = [...G.index.array, ...[...H.index.array].map(i => i + n)]; ge.setIndex(ix); H.computeBoundingBox(); const bc = H.boundingBox.getCenter(new THREE.Vector3()), bh = H.boundingBox.getSize(new THREE.Vector3()).multiplyScalar(.5), po0 = repos[os.indexOf('wrist.L')], co0 = repos[os.indexOf('lowerarm01.L')], repere = { casqueC: bc, casqueH: bh, poignet: po0, avant: po0.clone().sub(co0).normalize() };
  if (modele) return { ge, repere, os: modele.os, nOs: modele.nOs, memes: os.join() === modele.noms };
  const pt = i => V(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]), pieds = {}, mains = {};
  for (const [c, s] of [['L', 1], ['R', -1]]) { const ch = repos[os.indexOf('foot.' + c)], po = repos[os.indexOf('wrist.' + c)]; let bas = 9, av = -9; const jf = os.indexOf('foot.' + c), jw = os.indexOf('wrist.' + c), m = V(); let q = 0, bout = V(), dmax = 0; for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) if (W[i * 4 + k] > .5) { if (J[i * 4 + k] === jf) { bas = Math.min(bas, P[i * 3 + 1]); av = Math.max(av, P[i * 3 + 2]); } else if (J[i * 4 + k] === jw) { m.add(pt(i)); q++; const d = pt(i).distanceTo(po); if (d > dmax) { dmax = d; bout = pt(i); } } }
    m.multiplyScalar(1 / q); pieds[c] = V(0, bas - ch.y, (av - ch.z) * .60); const dg = corps.userData.fingertips || G.userData.fingertips || [], bt = k => pt(dg.find(d => d.side === c && d.finger === k).vertex); const axe = m.clone().sub(po).normalize(), pouce = dg.length ? bt(1).sub(bt(5)).normalize() : V(0, 0, 1); mains[c] = { axe, pouce, prise: m.clone().sub(po) }; }
  return { ge, repere, os: poses(os, repos, pieds, mains), nOs: os.length, mains, pieds, noms: os.join() };
}

/* maillots : la carte de tenue du modèle, recolorée. Ses panneaux noirs sont ceux du maillot. */
export const MAILLOTS = [
  { nom: 'Jaune de Culoz', a: '#f2c414', b: '#23282a', c: '#f7f4ea', v: '#f2c414' }, { nom: 'À pois', a: '#f4f2ec', b: '#c81e2b', c: '#f4f2ec', v: '#c81e2b', pois: 1 }, { nom: 'Bugey', a: '#7a1f35', b: '#e8dcc0', c: '#e8dcc0', v: '#7a1f35' }, { nom: 'Rhône', a: '#1c5f9e', b: '#8fd0e8', c: '#f1f5f6', v: '#1c5f9e' },
  { nom: 'Sapinière', a: '#1f5a3c', b: '#b9cf52', c: '#eef0e2', v: '#1f5a3c' }, { nom: 'Valromey', a: '#e6632b', b: '#2b2f52', c: '#f6efe4', v: '#2b2f52' }, { nom: 'Nuit', a: '#20242c', b: '#36c1b0', c: '#dfe7e6', v: '#20242c' }, { nom: 'Arc-en-ciel', a: '#f3f3f0', b: '#2d6fb8', c: '#f3f3f0', v: '#e9e9e6', arc: 1 }
];
function tenue(im) { // canal alpha : 1 sur les panneaux du maillot (noirs dans la carte d'origine)
  const N = 1024, c = document.createElement('canvas'); c.width = c.height = N; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(im, 0, 0, N, N); const k = x.getImageData(0, 0, N, N).data, d = new Uint8Array(N * N * 4);
  for (let i = 0; i < N * N; i++) { const px = i % N, py = i / N | 0, lum = Math.max(k[i * 4], k[i * 4 + 1], k[i * 4 + 2]), bleu = k[i * 4 + 2] > k[i * 4] + 12, zone = py > 325 && py < 445 && (px > 118 && px < 215 || px > 570 && px < 660); d[i * 4] = k[i * 4]; d[i * 4 + 1] = k[i * 4 + 1]; d[i * 4 + 2] = k[i * 4 + 2]; d[i * 4 + 3] = py < 480 && px < 700 ? zone && (bleu || px > 165 || !(k[i * 4] > 150 && k[i * 4] - k[i * 4 + 2] > 32 && k[i * 4 + 1] < k[i * 4] - 14)) ? 255 : 255 * THREE.MathUtils.smoothstep(75 - lum, 0, 60) : 0; }
  const t = new THREE.DataTexture(d, N, N, THREE.RGBAFormat); t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.needsUpdate = true; return t;
}
function dosImprime(logo) { /* cartouche « L'Ain », sans la signature, illisible à cette taille ; un filet blanc le détache des maillots verts */ const c = document.createElement('canvas'); c.width = 512; c.height = 272; const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.fillStyle = '#fff'; x.beginPath(); x.roundRect(4, 4, 504, 264, [60, 60, 8, 60]); x.fill(); x.drawImage(logo, 0, 0, 700, 363, 12, 9.5, 488, 253); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; }

function dossards() { const c = document.createElement('canvas'); c.width = 1024; c.height = 256; const x = c.getContext('2d'); x.textAlign = 'center'; [1, 15, 21, 38, 47, 69, 84, 101].forEach((n, i) => { const X = (i % 4) * 256, Y = (i >> 2) * 128; x.fillStyle = '#f6f5f0'; x.fillRect(X, Y, 256, 128); x.fillStyle = ORANGE; x.fillRect(X, Y, 256, 20); x.fillStyle = NUIT; x.font = `400 122px ${COMPTEUR}`; x.fillText(n, X + 128, Y + 118, 220); x.fillStyle = '#8d8d8d'; for (const [a, b] of [[14, 32], [242, 32], [14, 116], [242, 116]]) { x.beginPath(); x.arc(X + a, Y + b, 5, 0, 7); x.fill(); } }); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; }

/* ------------------------------------------------------------------ une série d'exemplaires */
export const profondeur = extra => { const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.BasicDepthPacking, side: THREE.DoubleSide }); m.onBeforeCompile = extra; m.customProgramCacheKey = () => String(extra).length + ':' + String(extra).slice(0, 60) + (extra.cle || ''); return m; };
export class Serie {
  constructor(ge, mat, max, attrs, scene, ombre, matO) { this.max = max; const g = ge.clone(); this.at = {}; for (const [k, n] of Object.entries(attrs)) { this.at[k] = new THREE.InstancedBufferAttribute(new Float32Array(max * n), n); this.at[k].setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, this.at[k]); } this.m = new THREE.InstancedMesh(g, mat, max); this.m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.m.frustumCulled = false; this.m.count = 0; this.m.matrixAutoUpdate = false; scene.add(this.m); if (ombre) { this.o = new THREE.InstancedMesh(g, matO, max); this.o.instanceMatrix = this.m.instanceMatrix; this.o.frustumCulled = false; this.o.count = 0; this.o.matrixAutoUpdate = false; ombre.add(this.o); } this.n = 0; }
  debut() { this.n = 0; }
  pose(M, v) { if (this.n >= this.max) return; const i = this.n++; M.toArray(this.m.instanceMatrix.array, i * 16); for (const k in v) this.at[k].array.set(v[k], i * this.at[k].itemSize); }
  fin() { this.m.count = this.n; if (this.o) this.o.count = this.n; if (this.n) { this.m.instanceMatrix.needsUpdate = true; for (const k in this.at) this.at[k].needsUpdate = true; } }
}

export async function chargerCyclistes({ scene, ombre, habille, U, dossier = './assets/' }) {
  const L = new GLTFLoader(), TL = new THREE.TextureLoader(), tx = async (n, s) => { const t = await TL.loadAsync(dossier + n + '.webp'); t.flipY = false; t.colorSpace = s ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = 4; return t; };
  const [gh, gf, gl, gv, kit, pe, pc, po, pn] = await Promise.all([L.loadAsync(dossier + 'cycliste.glb'), L.loadAsync(dossier + 'cycliste_f.glb'), L.loadAsync(dossier + 'cycliste_loin.glb'), L.loadAsync(dossier + 'velo.glb'), new THREE.ImageLoader().loadAsync(dossier + 'tenue.webp'), tx('velo_peinture', 1), tx('velo_pieces', 1), tx('velo_pieces_orm'), tx('velo_pieces_n')]), logoAin = await new THREE.ImageLoader().loadAsync(dossier + 'logo_ain.webp'); await polices(dossier);
  const uKit = { value: tenue(kit) }, uDos = { value: dosImprime(logoAin) }, uNum = { value: dossards() }, corps = [gh, gf].map(g => lireCycliste(g)), series = []; corps.push(lireCycliste(gl, corps[0]));
  for (const [q, C] of corps.entries()) { const uns = { uOs: { value: C.os }, uOsT: { value: new THREE.Vector2(C.nOs * 3, NP * (PHASES + 1)) } };
    const m = habille(new THREE.MeshStandardMaterial({ roughness: .72 }), U, {}); m.name = 'cycliste' + q;
    greffer(m, 'peau' + q, s => { Object.assign(s.uniforms, uns, { uKit, uDos, uNum, uCaC: { value: C.repere.casqueC }, uCaH: { value: C.repere.casqueH }, uPo: { value: C.repere.poignet }, uAv: { value: C.repere.avant } }); habillerPeau(s); s.vertexShader = 'attribute vec4 aC,iC;attribute vec3 iD,iE;varying vec4 vC,vI;varying vec3 vD,vE,vQ;varying vec2 vK;varying float vTe;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvC=aC;vI=iC;vD=iD;vE=iE;vK=uv;vQ=position;vTe=iA.w;');
      s.fragmentShader = /* glsl */`uniform sampler2D uNum;uniform vec3 uCaC,uCaH,uPo,uAv;float gT,gCq,gH,gPeau,gVi=0.;
          ` + 'uniform sampler2D uKit,uDos;varying vec4 vC,vI;varying vec3 vD,vE,vQ;varying vec2 vK;varying float vTe;\n' + s.fragmentShader.replace('void main() {', `float plis(vec3 q){float an=atan(q.x,q.z);vec2 a=vec2(an*.42+q.x*.5,q.y);float n1=texture2D(uBruit,a*vec2(.9,2.3)+q.z*.4).r,n2=texture2D(uBruit,a*vec2(1.7,5.1)+.3-q.z*.7).b,n3=texture2D(uBruit,vec2(q.x*2.1+q.y*1.3,q.y*2.4-q.x)+.6).g;return n1*.55+n2*.25+n3*.20;}
void main() {`).replace('#include <map_fragment>', /* glsl */`if(vTe<-.5&&vQ.y>-.04&&(abs(vQ.x)<.335||dot(vec3(abs(vQ.x),vQ.yz)-uPo,uAv)<-.010))discard;vec4 kc=texture2D(uKit,vK);vec3 mj=vI.rgb;{float y=vQ.y,st=vI.w,an=atan(vQ.x,vQ.z);float aa=fwidth(y)+.0015;
          #define BD(a,b) (smoothstep(a-aa,a+aa,y)-smoothstep(b-aa,b+aa,y))
          if(st<.5){mj=mix(mj,vD,BD(.215,.325));mj=mix(mj,vE,BD(.325,.337)+BD(.203,.215));}
          else if(st<1.5){vec2 g=vec2(an*2.9,y*20.);g.x+=step(1.,mod(g.y,2.))*.5;vec2 q=fract(g)-.5;q.x*=1.25;mj=mix(mj,vD,smoothstep(.31,.27,length(q)));}
          else if(st<2.5){float k=(y-.20)/.115;if(k>0.&&k<1.){float n=floor(k*5.);mj=n<1.?vec3(.05,.30,.09):n<2.?vec3(.80,.55,.03):n<3.?vec3(.012):n<4.?vec3(.55,.03,.03):vec3(.03,.16,.50);}}
          else{float k=y-.10+.55*abs(vQ.x);mj=mix(vD,mj,smoothstep(.10-aa,.10+aa,k));mj=mix(mj,vE,smoothstep(.10-aa,.10+aa,k)-smoothstep(.113-aa,.113+aa,k));}
          if(vQ.z<-.03&&abs(vQ.x)<.13){vec2 u=vec2(.5-vQ.x/.236,(y-.352)/.1254);if(u.x>0.&&u.x<1.&&u.y>0.&&u.y<1.){vec4 lg=texture2D(uDos,u);mj=mix(mj,lg.rgb/max(lg.a,.01),lg.a);}}}
        {float dos=smoothstep(-.02,-.05,vQ.z),aa2=fwidth(vQ.y)+.0008,ax=abs(vQ.x);float po=(smoothstep(aa2,0.,abs(vQ.y-.300)-.0016)*step(ax,.13)+smoothstep(aa2,0.,abs(ax-.047)-.0014)*step(vQ.y,.300)*step(.195,vQ.y))*dos;mj*=1.-.45*clamp(po,0.,1.); // poches du dos
          float co=smoothstep(aa2,0.,abs(abs(atan(vQ.x,vQ.z))-1.62)*.13-.0012)*step(vQ.y,.46);mj*=1.-.28*co;
          if(vQ.z<-.03){vec2 u=vec2(.5-vQ.x/.118,(vQ.y-.222)/.062);if(u.x>0.&&u.x<1.&&u.y>0.&&u.y<1.){float n=floor(fract(dot(vI.rgb,vec3(3.7,9.1,5.3))+vD.g*4.3+vTe*6.1)*7.99);mj=texture2D(uNum,vec2((mod(n,4.)+u.x)/4.,(1.-floor(n/4.)+u.y)/2.)).rgb;}}}
        vec3 hc=vC.rgb;float clair=smoothstep(.35,.7,min(hc.r,min(hc.g,hc.b)));hc=mix(hc,vI.rgb,clair);float pe=smoothstep(.10,.22,kc.r-kc.b)*(1.-kc.a)*step(vK.y,.95)*(1.-smoothstep(.6,.75,kc.r-kc.g));kc.rgb*=mix(vec3(1.),mix(vec3(.73,.58,.49),vec3(.27,.18,.135),vTe),pe);{ // casque : aérations sombres, filet de couleur
          vec3 q=(vQ-uCaC)/uCaH;float th=atan(q.z,q.y+.35),v=0.;for(int i=-2;i<=2;i++){float X=float(i)*.33;float d=abs(q.x-X*(1.-.18*abs(th)))/(.085+.02*float(1-(i&1)));float f=fract((th+1.4+.25*float(i&1))/.95),l=abs(f-.5)*2.;v=max(v,smoothstep(1.,.72,length(vec2(d,l/.80))));}v*=smoothstep(-.10,.12,q.y)*vC.a*clair;gCq=v;hc=mix(hc,vec3(.012),v);gVi=smoothstep(.09,.02,max(hc.r,max(hc.g,hc.b)))*vC.a;float fi=smoothstep(.030,.018,abs(abs(q.x)-.80+.10*q.z))*step(-.2,q.y)*clair;hc=mix(hc,vD,fi*(1.-v));}
        gT=max(kc.a,smoothstep(.16,.05,max(kc.r,max(kc.g,kc.b)))*step(vQ.y,.25))*(1.-vC.a);gPeau=pe*(1.-vC.a);
        {vec3 g=vec3(abs(vQ.x),vQ.yz)-uPo;float a=dot(g,uAv);float ga=smoothstep(-.012,-.006,a)*smoothstep(.090,.084,a)*step(length(g),.16)*(1.-vC.a);kc.rgb=mix(kc.rgb,mix(vec3(.02),vI.rgb*.75,smoothstep(.02,.03,a)*smoothstep(.066,.058,a)),ga);kc.a*=1.-ga;gT=max(gT,ga);gPeau*=1.-ga;}
        kc.rgb=mix(kc.rgb,kc.rgb*vec3(1.10,.93,.90),gPeau*texture2D(uBruit,vQ.xy*3.1).r*.8);
        diffuseColor.rgb=mix(mix(kc.rgb,mj,kc.a),hc,vC.a);gH=plis(vQ)*gT*.0105*(.45+.75*smoothstep(.36,.18,vQ.y)+.5*smoothstep(.12,.22,abs(vQ.x))*step(.2,vQ.y))-gCq*.006;`).replace('reflectedLight.indirectSpecular*=ca*ca*1.;', 'reflectedLight.indirectSpecular*=ca*ca*(1.-.78*gVi);').replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(mix(.70,.50,gPeau),mix(.20,.8,gCq),vC.a);').replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
          {vec3 sx=dFdx(-vViewPosition),sy=dFdy(-vViewPosition),r1=cross(sy,normal),r2=cross(normal,sx);float dt=dot(sx,r1);vec2 dh=vec2(dFdx(gH),dFdy(gH));dh=clamp(dh,-vec2(length(sx),length(sy))*.9,vec2(length(sx),length(sy))*.9);normal=normalize(abs(dt)*normal-sign(dt)*(dh.x*r1+dh.y*r2));}`)
          .replace('#include <aomap_fragment>', `#include <aomap_fragment>
          {float nv=saturate(dot(normal,normalize(vViewPosition)));reflectedLight.indirectDiffuse+=diffuseColor.rgb*pow(1.-nv,3.)*gT*vec3(.30,.33,.36);reflectedLight.indirectDiffuse*=1.-.6*gCq;reflectedLight.directDiffuse+=diffuseColor.rgb*vec3(1.,.35,.22)*gPeau*.05*directionalLights[0].color*smoothstep(-.35,.15,dot(normal,directionalLights[0].direction))*(1.-smoothstep(.0,.5,dot(normal,directionalLights[0].direction)))*vive(vW);}`); });
    series.push(new Serie(C.ge, m, 40, { iA: 4, iC: 4, iD: 3, iE: 3 }, scene, ombre, profondeur(s => { Object.assign(s.uniforms, uns); s.vertexShader = PEAU + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed=(peau()*vec4(transformed,1.)).xyz;'); })));
  }
  // vélo : chaque sommet sait à quelle pièce il appartient (cadre, direction, roues, manivelles, pédales)
  const TOURNE = /* glsl */`attribute float _part;attribute vec4 iB;
    vec3 tx(vec3 p,vec3 c,float a){p-=c;float s=sin(a),k=cos(a);return vec3(p.x,p.y*k-p.z*s,p.y*s+p.z*k)+c;}
    void piece(inout vec3 p,inout vec3 n){float q=floor(_part+.5);const vec3 O=vec3(0.),BB=vec3(0.,.27,-.06),AR=vec3(0.,.34,-.5),AV=vec3(0.,.34,.52);
      if(q==2.||q==11.){p=tx(p,AR,iB.y);n=tx(n,O,iB.y);}else if(q==3.||q==12.){p=tx(p,AV,iB.y);n=tx(n,O,iB.y);}else if(q==4.){p=tx(p,BB,iB.x);n=tx(n,O,iB.x);}else if(q==5.||q==6.){vec3 c=BB+vec3(0.,0.,q==5.?.1725:-.1725);vec3 e=tx(c,BB,iB.x);p=tx(p-c+e,e,iB.z);n=tx(n,O,iB.z);}
      if(q==1.||q==3.||q==12.){vec3 A=normalize(vec3(0.,1.,-.29)),C=vec3(0.,.7,.4);float a=iB.w,s=sin(a),k=cos(a);p-=C;p=p*k+cross(A,p)*s+A*dot(A,p)*(1.-k)+C;n=n*k+cross(A,n)*s+A*dot(A,n)*(1.-k);}}
`;
  const geoV = {}; gv.scene.traverse(o => { if (o.isMesh) { const g = new THREE.BufferGeometry(); for (const k of ['position', 'normal', 'uv', '_part']) if (o.geometry.attributes[k]) g.setAttribute(k, o.geometry.attributes[k]); g.setIndex(o.geometry.index); geoV[o.name] = g; } });
  const matV = (nom, o, frag) => greffer(habille(Object.assign(new THREE.MeshStandardMaterial(o), { name: nom }), U, {}), nom, s => { s.vertexShader = TOURNE + 'attribute vec3 iP;varying vec3 vP;\n' + s.vertexShader.replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nvec3 pV=position;piece(pV,objectNormal);').replace('#include <begin_vertex>', 'vec3 transformed=pV;vP=iP;'); s.fragmentShader = 'varying vec3 vP;\n' + s.fragmentShader; frag?.(s); });
  const mP = matV('veloP', { map: pe, roughness: .26, metalness: .05 }, s => { s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\nfloat vert=smoothstep(.06,.25,diffuseColor.g-diffuseColor.r);diffuseColor.rgb=mix(vP,vec3(.82),vert*.85);'); }), mQ = matV('veloQ', { map: pc, roughnessMap: po, metalnessMap: po, normalMap: pn, roughness: 1, metalness: 1 });
  const dV = () => profondeur(s => { s.vertexShader = TOURNE + s.vertexShader.replace('#include <begin_vertex>', 'vec3 transformed=position;vec3 nn=vec3(0.);piece(transformed,nn);'); });
  const velo = {}; for (const n of ['near', 'mid']) velo[n] = [new Serie(geoV[n + '-paint'], mP, 60, { iB: 4, iP: 3 }, scene, ombre, dV()), new Serie(geoV[n + '-parts'], mQ, 60, { iB: 4, iP: 3 }, scene, ombre, dV())];
  const tous = [...series, ...velo.near, ...velo.mid], M = new THREE.Matrix4(), B = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), un = V(1, 1, 1), couls = MAILLOTS.map((m, i) => ({ a: new THREE.Color(m.a), b: new THREE.Color(m.b), c: new THREE.Color(m.c), v: new THREE.Color(m.v), s: m.pois ? 1 : m.arc ? 2 : i % 2 ? 3 : 0 }));
  return { corps,
    debut() { tous.forEach(s => s.debut()); },
    // c : { p (contact au sol), cap, pente, roulis, tour (tours de pédale), roue (rad), pose, pose2, mix, maillot, femme, guidon, corps:false pour cacher le cycliste }
    ajouter(c, pres = true) { e.set(-c.pente, c.cap, c.roulis || 0, 'YXZ'); M.compose(c.p, q.setFromEuler(e), un); const ph = ((c.tour % 1) + 1) % 1, a = c.pose || 0, b = c.pose2 ?? a, k = c.mix || 0, m = couls[c.maillot % couls.length], lg = p => p * (PHASES + 1) + ph * PHASES;
      if (c.corps !== false) series[pres ? c.femme ? 1 : 0 : 2].pose(M, { iA: [lg(a), lg(b), k, c.teint || 0], iC: [m.a.r, m.a.g, m.a.b, m.s], iD: [m.b.r, m.b.g, m.b.b], iE: [m.c.r, m.c.g, m.c.b] });
      const inc = penche(a, ph) * (1 - k) + penche(b, ph) * k; B.copy(M).multiply(new THREE.Matrix4().makeRotationZ(inc)); const w = ph * 2 * pi, at = { iB: [w, c.roue || 0, .2 + .16 * Math.sin(w), c.guidon || 0], iP: [m.v.r, m.v.g, m.v.b] }; for (const s of velo[pres ? 'near' : 'mid']) s.pose(B, at); },
    // gourde tenue dans la main droite : dans le creux de la paume, le bouchon du côté du pouce
    main(c, out) { const O = corps[c.femme ? 1 : 0].os, D = O.image.data, ph = ((c.tour % 1) + 1) % 1, S = new Float32Array(12); for (const [p, k] of [[c.pose || 0, 1 - (c.mix || 0)], [c.pose2 ?? c.pose ?? 0, c.mix || 0]]) { if (k < .001) continue; const o = ((p * (PHASES + 1) + Math.round(ph * PHASES)) * O.nOs + O.jm) * 12; for (let i = 0; i < 12; i++) S[i] += k * D[o + i]; } B.set(S[0], S[1], S[2], S[3], S[4], S[5], S[6], S[7], S[8], S[9], S[10], S[11], 0, 0, 0, 1); const h = O.paume.clone().applyMatrix4(B), u = O.pouce.clone().transformDirection(B); return base(c, out).multiply(new THREE.Matrix4().compose(h.addScaledVector(u, -.09), new THREE.Quaternion().setFromUnitVectors(Y, u), un)); },
    // et dans son porte-bidon, sur le tube oblique
    cage(c, out) { const ph = ((c.tour % 1) + 1) % 1, k = c.mix || 0; return base(c, out).multiply(B.makeRotationZ(penche(c.pose || 0, ph) * (1 - k) + penche(c.pose2 ?? c.pose ?? 0, ph) * k)).multiply(new THREE.Matrix4().compose(V(0, .385, .02), quat(X, .88), un)); },
    fin() { tous.forEach(s => s.fin()); } };
  function base(c, out) { e.set(-c.pente, c.cap, c.roulis || 0, 'YXZ'); return out.compose(c.p, q.setFromEuler(e), un); }
}
