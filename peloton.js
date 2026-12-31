// Cyclistes et spectateurs : modèles animés, dessinés en série par la carte graphique.
// Cyclistes : modèles Higgsfield (Tripo) articulés sur le squelette MakeHuman du projet On Your Left (CC0), dont vient aussi le vélo. Spectateurs : Microsoft Rocketbox (MIT).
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
const VELO = { boitier: V(0, .27, -.06), manivelle: .1725, pedaleX: .098, selle: V(0, .975, -.2), cocotte: V(.195, .918, .488), bas: V(.195, .825, .43), roue: .34, arriere: V(0, .34, -.5), avant: V(0, .34, .52), pivotY: V(0, .7, .41), incl: .29 };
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
      else { const pt = pose === 2 ? VELO.bas : VELO.cocotte; Rm = versMain(pose === 2 ? V(-s * .08, -.32, 1) : V(-s * .12, -.05, 1), pose === 2 ? V(-s * .25, 1, .3) : V(-s, .62, .1)); Rm.premultiply(roul); cible = V(s * pt.x, pt.y, pt.z).applyQuaternion(roul).sub(M.prise.clone().applyQuaternion(Rm)); coude = pose === 2 ? V(s * .7, -1, -.3) : V(s * .55, -1, -.35); }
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

/* ------------------------------------------------------------------ cycliste : corps généré chez Higgsfield, articulé sur le squelette MakeHuman (outil peau.mjs) */
function lireCoureur(g) {
  const U = g.scene.userData, repos = U.repos.map(a => V(...a)), v3 = o => Object.fromEntries(Object.entries(o).map(([k, a]) => [k, V(...a)])), mains = Object.fromEntries(Object.entries(U.mains).map(([k, m]) => [k, v3(m)])), os = poses(U.os, repos, v3(U.pieds), mains), J = n => repos[U.os.indexOf(n)], ge = [];
  g.scene.traverse(o => { if (!o.isMesh) return; const G = o.geometry, h = new THREE.BufferGeometry(); for (const [k, n] of [['position', 'position'], ['normal', 'normal'], ['uv', 'uv'], ['skinIndex', 'aJ'], ['skinWeight', 'aW']]) h.setAttribute(n, G.attributes[k]); h.setIndex(G.index); ge[+o.name[1]] = h; });
  /* les motifs sont dessinés pour un corps dont la hanche est à 0,048 et l'épaule à 0,502 */ const y0 = J('upperleg01.L').y, y1 = J('upperarm01.L').y, e = .454 / (y1 - y0), po = J('wrist.L');
  return { ge, os, nOs: U.os.length, rep: new THREE.Vector4(e, .048 - y0 * e, y0 - .09, U.tete), poignet: po, avant: po.clone().sub(J('lowerarm01.L')).normalize() };
}

/* maillots : la carte de tenue du modèle, recolorée. Ses panneaux noirs sont ceux du maillot. */
export const MAILLOTS = [
  { nom: 'Jaune de Culoz', a: '#f2c414', b: '#23282a', c: '#f7f4ea', v: '#f2c414' }, { nom: 'À pois', a: '#f4f2ec', b: '#c81e2b', c: '#f4f2ec', v: '#c81e2b', pois: 1 }, { nom: 'Bugey', a: '#7a1f35', b: '#e8dcc0', c: '#e8dcc0', v: '#7a1f35' }, { nom: 'Rhône', a: '#1c5f9e', b: '#8fd0e8', c: '#f1f5f6', v: '#1c5f9e' },
  { nom: 'Sapinière', a: '#1f5a3c', b: '#b9cf52', c: '#eef0e2', v: '#1f5a3c' }, { nom: 'Valromey', a: '#e6632b', b: '#2b2f52', c: '#f6efe4', v: '#2b2f52' }, { nom: 'Nuit', a: '#20242c', b: '#36c1b0', c: '#dfe7e6', v: '#20242c' }, { nom: 'Arc-en-ciel', a: '#f3f3f0', b: '#2d6fb8', c: '#f3f3f0', v: '#e9e9e6', arc: 1 }
];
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
  const [gh, gf, gv, pe, pc, po, pn] = await Promise.all([L.loadAsync(dossier + 'coureur_h.glb'), L.loadAsync(dossier + 'coureur_f.glb'), L.loadAsync(dossier + 'velo.glb'), tx('velo_peinture', 1), tx('velo_pieces', 1), tx('velo_pieces_orm'), tx('velo_pieces_n')]), logoAin = await new THREE.ImageLoader().loadAsync(dossier + 'logo_ain.webp'); await polices(dossier);
  const cartes = await Promise.all(['coureur_h', 'coureur_f'].map(n => Promise.all([tx(n + '_c', 1), tx(n + '_n'), tx(n + '_r')])));
  const uDos = { value: dosImprime(logoAin) }, uNum = { value: dossards() }, corps = [gh, gf].map(lireCoureur), series = [];
  for (const lod of [0, 1]) for (const [q, C] of corps.entries()) { const uns = { uOs: { value: C.os }, uOsT: { value: new THREE.Vector2(C.nOs * 3, NP * (PHASES + 1)) } }, [cc, cn, cr] = cartes[q];
    const m = habille(new THREE.MeshStandardMaterial({ map: cc, normalMap: lod ? null : cn, roughnessMap: cr, roughness: 1, side: lod ? THREE.FrontSide : THREE.DoubleSide }), U, {}); m.name = 'cycliste' + (lod * 2 + q);
    greffer(m, 'peau' + lod, s => { Object.assign(s.uniforms, uns, { uDos, uNum, uRep: { value: C.rep }, uTon: { value: [.095, .37][q] }, uManche: { value: [.366, .345][q] }, uPo: { value: C.poignet }, uAv: { value: C.avant } }); habillerPeau(s); s.vertexShader = 'attribute vec4 iC;attribute vec3 iD,iE;varying vec4 vI;varying vec3 vD,vE,vQ;varying float vTe;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvI=iC;vD=iD;vE=iE;vQ=position;vTe=iA.w;');
      s.fragmentShader = /* glsl */`uniform sampler2D uNum,uDos;uniform vec4 uRep;uniform vec3 uPo,uAv;uniform float uTon,uManche;varying vec4 vI;varying vec3 vD,vE,vQ;varying float vTe;float gT,gPeau;
          ` + s.fragmentShader.replace('#include <map_fragment>', /* glsl */`if(vTe<-.5&&vQ.y>uRep.z&&dot(vec3(abs(vQ.x),vQ.yz)-uPo,uAv)<.024)discard;
        #include <map_fragment>
        {vec3 kc=diffuseColor.rgb;float mx=max(kc.r,max(kc.g,kc.b))+.004,mn=min(kc.r,min(kc.g,kc.b)),ax=abs(vQ.x),y=vQ.y*uRep.x+uRep.y,te=max(vTe,0.);
          gT=smoothstep(.10,.26,(min(kc.g,kc.b)-kc.r*1.12)/mx)*step(uRep.z,vQ.y)*step(ax,uManche+.03)*step(vQ.y,uRep.w-.03);gT=max(gT,smoothstep(.12,.14,y)*step(y,.47)*step(ax,.17)); /* fermetures et poches prennent la couleur du tissu */
          vec3 mj=vI.rgb;float st=vI.w,an=atan(vQ.x,vQ.z+.02),aa=fwidth(y)+.0015,ab=fwidth(ax)+.0015,manche=smoothstep(.20,.215,ax);
          #define BD(a,b) (smoothstep(a-aa,a+aa,y)-smoothstep(b-aa,b+aa,y))
          if(st<.5){mj=mix(mj,vD,BD(.215,.325));mj=mix(mj,vE,BD(.325,.337)+BD(.203,.215));}
          else if(st<1.5){vec2 g=manche>.5?vec2(atan(vQ.y-uPo.y,vQ.z+.05)*1.3,ax*20.):vec2(an*2.9,y*20.);g.x+=step(1.,mod(g.y,2.))*.5;vec2 q=fract(g)-.5;q.x*=1.25;mj=mix(mj,vD,smoothstep(.31,.27,length(q)));}
          else if(st<2.5){float k=(y-.20)/.115;if(k>0.&&k<1.){float n=floor(k*5.);mj=n<1.?vec3(.05,.30,.09):n<2.?vec3(.80,.55,.03):n<3.?vec3(.012):n<4.?vec3(.55,.03,.03):vec3(.03,.16,.50);}}
          else{float k=y-.10+.55*min(ax,.2);mj=mix(vD,mj,smoothstep(.10-aa,.10+aa,k));mj=mix(mj,vE,smoothstep(.10-aa,.10+aa,k)-smoothstep(.113-aa,.113+aa,k));}
          {float c=uManche-ax;mj=mix(mj,st>.5&&st<2.5?mj:vD,smoothstep(.030+ab,.030-ab,c));if(st<.5||st>2.5)mj=mix(mj,vE,smoothstep(.030-ab,.030+ab,c)*smoothstep(.038+ab,.038-ab,c));}
          mj*=clamp(dot(kc,vec3(.2126,.7152,.0722))/uTon,.30,1.30)*.35+.65;
          if(vQ.z<-.03&&ax<.14){vec2 u=vec2(.5-vQ.x/.236,(y-.352)/.1254);if(u.x>0.&&u.x<1.&&u.y>0.&&u.y<1.){vec4 lg=texture2D(uDos,u);mj=mix(mj,lg.rgb/max(lg.a,.01),lg.a);}
            u=vec2(.5-vQ.x/.118,(y-.222)/.062);if(u.x>0.&&u.x<1.&&u.y>0.&&u.y<1.){float n=floor(fract(dot(vI.rgb,vec3(3.7,9.1,5.3))+vD.g*4.3+vTe*6.1)*7.99);mj=texture2D(uNum,vec2((mod(n,4.)+u.x)/4.,(1.-floor(n/4.)+u.y)/2.)).rgb;}}
          gPeau=smoothstep(.22,.45,(kc.r-kc.b)/mx)*(1.-gT);kc*=mix(vec3(1.),mix(vec3(1.02,.96,.92),vec3(.33,.24,.20),te),gPeau);
          float cq=smoothstep(uRep.w+.005,uRep.w+.03,vQ.y+max(0.,-vQ.z)*.5)*smoothstep(.16,.34,mn)*smoothstep(.30,.16,(mx-mn)/mx);kc=mix(kc,vI.rgb*clamp(mn/.62,.4,1.15),cq); /* casque à la couleur du maillot */
          diffuseColor.rgb=mix(kc,mj,gT);if(!gl_FrontFacing){diffuseColor.rgb=vec3(.008);gT=gPeau=0.;}} /* l'intérieur du col et des gants reste sombre */`).replace('reflectedLight.indirectSpecular*=ca*ca*1.;', 'reflectedLight.indirectSpecular*=ca*ca*(1.-.45*gT);').replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=mix(max(roughnessFactor,.30),.74,gT);roughnessFactor=mix(roughnessFactor,max(roughnessFactor,.50),gPeau);')
          .replace('#include <aomap_fragment>', `#include <aomap_fragment>
          {float nv=saturate(dot(normal,normalize(vViewPosition)));reflectedLight.indirectDiffuse+=diffuseColor.rgb*pow(1.-nv,3.)*gT*vec3(.30,.33,.36);reflectedLight.directDiffuse+=diffuseColor.rgb*vec3(1.,.35,.22)*gPeau*.05*directionalLights[0].color*smoothstep(-.35,.15,dot(normal,directionalLights[0].direction))*(1.-smoothstep(.0,.5,dot(normal,directionalLights[0].direction)))*vive(vW);}`); });
    series.push(new Serie(C.ge[lod], m, 40, { iA: 4, iC: 4, iD: 3, iE: 3 }, scene, ombre, profondeur(s => { Object.assign(s.uniforms, uns); s.vertexShader = PEAU + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed=(peau()*vec4(transformed,1.)).xyz;'); })));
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
      if (c.corps !== false) series[(pres ? 0 : 2) + (c.femme ? 1 : 0)].pose(M, { iA: [lg(a), lg(b), k, c.teint || 0], iC: [m.a.r, m.a.g, m.a.b, m.s], iD: [m.b.r, m.b.g, m.b.b], iE: [m.c.r, m.c.g, m.c.b] });
      const inc = penche(a, ph) * (1 - k) + penche(b, ph) * k; B.copy(M).multiply(new THREE.Matrix4().makeRotationZ(inc)); const w = ph * 2 * pi, at = { iB: [w, c.roue || 0, .2 + .16 * Math.sin(w), c.guidon || 0], iP: [m.v.r, m.v.g, m.v.b] }; for (const s of velo[pres ? 'near' : 'mid']) s.pose(B, at); },
    // gourde tenue dans la main droite : dans le creux de la paume, le bouchon du côté du pouce
    main(c, out) { const O = corps[c.femme ? 1 : 0].os, D = O.image.data, ph = ((c.tour % 1) + 1) % 1, S = new Float32Array(12); for (const [p, k] of [[c.pose || 0, 1 - (c.mix || 0)], [c.pose2 ?? c.pose ?? 0, c.mix || 0]]) { if (k < .001) continue; const o = ((p * (PHASES + 1) + Math.round(ph * PHASES)) * O.nOs + O.jm) * 12; for (let i = 0; i < 12; i++) S[i] += k * D[o + i]; } B.set(S[0], S[1], S[2], S[3], S[4], S[5], S[6], S[7], S[8], S[9], S[10], S[11], 0, 0, 0, 1); const h = O.paume.clone().applyMatrix4(B), u = O.pouce.clone().transformDirection(B); return base(c, out).multiply(new THREE.Matrix4().compose(h.addScaledVector(u, -.09), new THREE.Quaternion().setFromUnitVectors(Y, u), un)); },
    // et dans son porte-bidon, sur le tube oblique
    cage(c, out) { const ph = ((c.tour % 1) + 1) % 1, k = c.mix || 0; return base(c, out).multiply(B.makeRotationZ(penche(c.pose || 0, ph) * (1 - k) + penche(c.pose2 ?? c.pose ?? 0, ph) * k)).multiply(new THREE.Matrix4().compose(V(0, .385, .02), quat(X, .88), un)); },
    fin() { tous.forEach(s => s.fin()); } };
  function base(c, out) { e.set(-c.pente, c.cap, c.roulis || 0, 'YXZ'); return out.compose(c.p, q.setFromEuler(e), un); }
}
