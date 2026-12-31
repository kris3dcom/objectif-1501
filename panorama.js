// Tour du sommet : le Grand Colombier vu du ciel, le Rhône à ses pieds, les Alpes et le mont Blanc derrière.
// Relief en grille polaire centrée sur le col (IGN près du col, SRTM complété au loin), sol peint et éclairé d'avance.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { GLSL, PANO } from './shaders.js';
import { CAP } from './ciel.js';

const pi = Math.PI, borne = (x, a, b) => Math.min(b, Math.max(a, x)), liss = (a, b, x) => { x = borne((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
const V3 = THREE.Vector3, RT = 6371000 * 1.15; // rayon terrestre, réfraction comprise
const SA = 246 * pi / 180, SH = 21 * pi / 180, SOLEIL = new V3(Math.sin(SA) * Math.cos(SH), Math.sin(SH), -Math.cos(SA) * Math.cos(SH));
// même paramétrage que la peinture du sol : azimut resserré vers les Alpes, distance logarithmique puis plus régulière
const AE0 = 15, AE1 = 175, PO = 2.4, TOT = 360 + (AE1 - AE0) * (PO - 1);
const uDe = a => { a = ((a % 360) + 360) % 360; return (a + (PO - 1) * (borne(a, AE0, AE1) - AE0)) / TOT; };
const aDe = u => { const t = u * TOT, b = AE0 + (AE1 - AE0) * PO; return t < AE0 ? t : t < b ? AE0 + (t - AE0) / PO : AE1 + t - b; };
const rayon = v => { if (v < .012) return v / .012 * 30; if (v < .585) return 30 * Math.pow(22000 / 30, (v - .012) / .573); const t = (v - .585) / .415; return 22000 + 113000 * (.62 * t + .38 * t * t); };
const vDe = r => { if (r < 30) return r / 30 * .012; if (r < 22000) return .012 + .573 * Math.log(r / 30) / Math.log(22000 / 30); const q = (r - 22000) / 113000; return .585 + .415 * (-.62 + Math.sqrt(.3844 + 1.52 * q)) / .76; };
const chute = d => d * d / (2 * RT);

const AIR = /* glsl */`
uniform vec3 uS;uniform float uT;uniform sampler2D uB;
vec3 fond(vec3 d){float y=max(d.y,0.),c=dot(d,uS),h=exp(-y*6.4),a=c*.5+.5;
  vec3 z=mix(vec3(.060,.190,.560),vec3(.016,.070,.300),smoothstep(0.,.5,y)),o=mix(vec3(.60,.70,.97),vec3(1.62,1.05,.58),pow(a,2.4));
  vec3 k=mix(z,o,h*.93);k+=vec3(1.7,1.08,.55)*(pow(max(c,0.),6.)*.32+pow(max(c,0.),50.)*.7)*(.35+.65*h);return k;}
vec3 voile(vec3 col,vec3 w){vec3 v=w-cameraPosition;float d=length(v);v/=d;float y0=cameraPosition.y,y1=max(w.y,150.),H=1300.,q=(y1-y0)/H;
  float m=abs(q)<.01?exp(-y0/H):(exp(-y0/H)-exp(-y1/H))/q;float ou=smoothstep(.15,-.65,v.x)*smoothstep(5000.,26000.,d),su=smoothstep(.45,.95,v.z)*smoothstep(9000.,30000.,d);
  float t=d/60000.*m*(1.+1.5*ou+1.3*su)+max(0.,d-3000.)/330000.;vec3 e=exp(-t*vec3(.80,.98,1.30));vec3 f=fond(normalize(vec3(v.x,max(v.y,.012),v.z)));f=mix(f,f*vec3(.62,.78,1.02),.75*(1.-smoothstep(7000.,60000.,d)));f*=mix(vec3(1.),vec3(.80,.84,.90),smoothstep(-.012,-.045,v.y));vec3 r=col*e+f*(1.-e);float br=smoothstep(560.,300.,w.y+(texture2D(uB,w.xz*.00006).r-.5)*260.)*smoothstep(8500.,15000.,d)*smoothstep(95000.,50000.,d);if(br>.002){float g=texture2D(uB,w.xz*.000075+uT*.00006).r*.6+texture2D(uB,w.xz*.00031-uT*.0001).b*.4;r=mix(r,mix(f,vec3(1.30,1.16,1.02),.55),br*smoothstep(.42,.68,g)*.62);}return r;}
`;

export function creerPanorama({ bruit, impC, impN, tailles, leger, dossier = './assets/' }) {
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(42, 1, 25, 190000); scene.matrixWorldAutoUpdate = true;
  const U = { uS: { value: SOLEIL }, uT: { value: 0 }, uB: { value: bruit } }, P = { scene, camera, pret: false, libre: false, auto: true, az: 268, haut: 0, zoom: 1, erreur: null };
  let HA, HB, HC; const NA = 1025, RA = 301, NB = 1641, RB = 261, NC = 491, RC = 131;
  const lire = (g, n, m, u, v) => { u = borne(u, 0, n - 1.001); v = borne(v, 0, m - 1.001); const i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * n + i; return ((g[k] * (1 - a) + g[k + 1] * a) * (1 - b) + (g[k + n] * (1 - a) + g[k + n + 1] * a) * b) * .25; };
  const hauteur = (e, n) => { const r = Math.hypot(e, n), a = ((Math.atan2(e, n) * 180 / pi) + 360) % 360, v = vDe(r); if (v < .585) return lire(HA, NA, RA, uDe(a) * (NA - 1), v / .585 * (RA - 1)); const w = (v - .585) / .415; return a > 12 && a < 176 ? lire(HB, NB, RB, (a - 12) * 10, w * (RB - 1)) : lire(HC, NC, RC, ((a < 12 ? a + 360 : a) - 176) / .4, w * (RC - 1)); };
  P.hauteur = hauteur;

  function maille(H, n, m, az, vv, cache) { // sommets, coordonnées de peinture, et triangles visibles depuis le tour du sommet
    const p = new Float32Array(n * m * 3), t = new Float32Array(n * m * 2), S = [], C = [], uu = []; for (let i = 0; i < n; i++) { const a = az(i); S[i] = Math.sin(a * pi / 180); C[i] = Math.cos(a * pi / 180); let u = uDe(a); if (a >= 360) u += 1; uu[i] = u; }
    const vu = new Uint8Array(n * m), hor = new Float32Array(n).fill(-9), hor2 = new Float32Array(n).fill(-9);
    for (let j = 0; j < m; j++) { const v = vv(j), r = rayon(v), d = chute(r); for (let i = 0; i < n; i++) { const k = j * n + i, h = H[k] * .25; p[k * 3] = r * S[i]; p[k * 3 + 1] = h - d; p[k * 3 + 2] = -r * C[i]; t[k * 2] = uu[i]; t[k * 2 + 1] = 1 - v;
      if (cache) { const s = (h - d - 3300) / (r - 2600), s2 = (h - d - 3300) / (r + 2600); if (s > hor[i] - .0012 || s2 > hor2[i] - .0012) vu[k] = 1; hor[i] = Math.max(hor[i], s); hor2[i] = Math.max(hor2[i], s2); } } }
    const ix = []; for (let j = 0; j < m - 1; j++) for (let i = 0; i < n - 1; i++) { const a = j * n + i, b = a + 1, c = a + n, d = c + 1; if (cache && !(vu[a] | vu[b] | vu[c] | vu[d])) continue; ix.push(a, b, c, b, d, c); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.BufferAttribute(t, 2)); g.setIndex(new THREE.BufferAttribute(new Uint32Array(ix), 1)); return g;
  }

  const ciel = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), new THREE.ShaderMaterial({ uniforms: U, side: THREE.BackSide, depthWrite: false, depthTest: false, vertexShader: 'varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position*1000.,1.);}',
    fragmentShader: AIR + `varying vec3 d;
      float nu(vec2 p){float a=texture2D(uB,p).r*.5+texture2D(uB,p*2.3+.31).b*.27+texture2D(uB,p*5.1+.7).g*.15+texture2D(uB,p*11.+.2).a*.08;return a;}
      void main(){vec3 v=normalize(d),c=fond(v);float k=dot(v,uS);if(v.y>.004){
        vec2 q=v.xz/(v.y+.09);float e=nu(q*vec2(.055,.022)+uT*.00009)*.62+nu(q*vec2(.021,.09)+3.)*.38;float a=smoothstep(.50,.78,e)*smoothstep(.02,.16,v.y)*.62;c=mix(c,vec3(1.45,1.26,1.10)+vec3(1.6,.95,.45)*pow(max(k,0.),8.),a);
        vec2 s=v.xz/(v.y+.030);float b=nu(s*.030+vec2(uT*.00016,0.)),b2=nu((s+uS.xz*.9)*.030+vec2(uT*.00016,0.));float m=smoothstep(.555,.66,b)*smoothstep(.012,.05,v.y)*(1.-smoothstep(.17,.34,v.y));vec3 l=mix(vec3(.50,.56,.74),vec3(2.0,1.62,1.22),clamp(.5+(b-b2)*7.,0.,1.));l+=vec3(1.4,1.05,.65)*pow(max(k,0.),12.);c=mix(c,mix(fond(vec3(v.x,.01,v.z)),l,smoothstep(.0,.11,v.y)),m*.86);}
      c+=vec3(1.,.86,.66)*26.*smoothstep(.99988,.99996,k);gl_FragColor=vec4(c,1.);}` })); ciel.frustumCulled = false; ciel.renderOrder = -5; scene.add(ciel);

  const tex = (n, srgb) => new Promise((ok, non) => new THREE.TextureLoader().load(dossier + n + '.webp', t => { t.colorSpace = THREE.NoColorSpace; t.wrapS = THREE.RepeatWrapping; t.anisotropy = 8; ok(t); }, undefined, () => non(new Error(n + '.webp introuvable'))));
  const relief = () => { // altitude vue du col, courbure comprise, pour que l'eau reflète les vraies montagnes
    const l = leger ? 1024 : 2048, h = leger ? 384 : 768, t = new Uint16Array(l * h); for (let j = 0; j < h; j++) { const r = rayon((j + .5) / h), d = chute(r); for (let i = 0; i < l; i++) { const a = aDe((i + .5) / l) * pi / 180; t[j * l + i] = THREE.DataUtils.toHalfFloat(hauteur(r * Math.sin(a), r * Math.cos(a)) - d); } }
    const x = new THREE.DataTexture(t, l, h, THREE.RedFormat, THREE.HalfFloatType); x.wrapS = THREE.RepeatWrapping; x.minFilter = x.magFilter = THREE.LinearFilter; x.needsUpdate = true; return x; };
  const sol = (c, m) => new THREE.ShaderMaterial({ defines: { PAS: leger ? 9 : 14, RAI: leger ? '1.86' : '1.52' }, uniforms: { ...U, c: { value: c }, m: { value: m }, uH: { value: relief() } }, vertexShader: 'varying vec3 w;varying vec2 v;void main(){w=position;v=uv;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}',
    fragmentShader: AIR + `varying vec3 w;varying vec2 v;uniform sampler2D c,m,uH;
      vec2 uvP(vec2 p){float r=length(p),a=mod(degrees(atan(p.x,-p.y))+360.,360.);return vec2((a+1.4*(clamp(a,15.,175.)-15.))/584.,r<30.?r/30.*.012:r<22000.?.012+.573*log(r/30.)/6.597508:.585+.415*(-.62+sqrt(.3844+1.52*(r-22000.)/113000.))/.76);}
      void main(){vec3 a=texture2D(c,v).rgb;a=pow(a,vec3(2.2))*3.;vec4 k=texture2D(m,v);vec3 e=w-cameraPosition;float d=length(e);e/=d;
        float n=texture2D(uB,w.xz*.013).a*.5+texture2D(uB,w.xz*.061).a*.5;a*=1.+(n-.5)*.75*smoothstep(5200.,1200.,d);float g=texture2D(uB,w.xz*.021).a*.55+texture2D(uB,w.xz*.0071+.3).b*.45;a*=1.+(g-.5)*(.35+.95*k.b)*smoothstep(1500.,3000.,d)*smoothstep(30000.,9000.,d);
        if(k.r>.08){ // eau : fond teinté par la vraie couleur, risées, reflet des montagnes et du ciel, éclats du soleil
          float ri=texture2D(uB,w.xz*.00021+vec2(uT*.0007,uT*.0004)).r*.6+texture2D(uB,w.xz*.00083-uT*.0011).b*.4;ri=smoothstep(.40,.62,ri);
          vec2 q=w.xz*mat2(.8,.6,-.6,.8),o=(texture2D(uB,w.xz*.0031+uT*.0021).rg-.5)*.9+(texture2D(uB,q*.0107-uT*.0043).ba-.5)*.8*smoothstep(16000.,3000.,d)+(texture2D(uB,q*.041+uT*.011).rg-.5)*.7*smoothstep(5200.,1500.,d);o*=mix(.010,.040,ri);
          vec3 N=normalize(vec3(o.x,1.,o.y)),r=reflect(e,N);r.y=max(abs(r.y),.012);r=normalize(r);float cs=max(.0,dot(-e,N)),f=.02+.98*pow(1.-cs,5.);f=mix(f,f*.72+.03,ri);
          float prof=smoothstep(.46,.97,k.r);vec3 fd=a*mix(vec3(1.42,1.52,1.34),vec3(.70,.90,1.02),prof)*mix(1.,1.14,ri)+vec3(.003,.014,.019);
          vec3 re=fond(normalize(vec3(r.x,r.y*1.25+.03,r.z)));re=mix(re,re*vec3(.46,.92,1.06),.62);
          float s=140.,s0=0.,vu=0.;vec3 p;for(int i=0;i<PAS;i++){p=w+r*s;float h=texture2D(uH,uvP(p.xz)).r;if(h>p.y){vu=1.;break;}s0=s;s*=RAI;}
          if(vu>.5){for(int i=0;i<4;i++){float m2=(s0+s)*.5;p=w+r*m2;if(texture2D(uH,uvP(p.xz)).r>p.y)s=m2;else s0=m2;}vec2 u2=uvP(p.xz);vec3 m3=pow(texture2DLodEXT(c,vec2(u2.x,1.-u2.y),2.+ri*1.5).rgb,vec3(2.2))*3.;float loin=1.-exp(-s/14000.);re=mix(re,mix(m3*.92,re,loin*.75),mix(.94,.62,ri));}
          vec3 b=mix(fd,re,clamp(f*1.45+.07-.05*ri,0.,.92));
          float so=max(0.,dot(r,uS));vec2 g2=texture2D(uB,q*.083+uT*.021).rg*texture2D(uB,w.xz*.061-uT*.017).ba;float ec=smoothstep(.30,.52,g2.x+g2.y*.6)*smoothstep(9000.,1200.,d);
          b+=vec3(3.6,2.8,1.8)*k.g*(pow(so,mix(620.,140.,ri))*1.1+pow(so,18.)*.055*(1.+3.*ri)+pow(so,26.)*ec*1.3);
          float fr=texture2D(uB,q*.0052+vec2(uT*.0031,-uT*.0013)).a*.55+texture2D(uB,w.xz*.0147-uT*.0037).r*.45;b*=1.+(fr-.5)*mix(.22,.75,ri)*smoothstep(15000.,2500.,d);b+=vec3(.95,.98,1.)*ec*k.g*smoothstep(.55,.80,fr+ri*.16)*.55;a=mix(a,b,smoothstep(.10,.40,k.r));}
        gl_FragColor=vec4(voile(a,w),1.);}` });

  function arbres(masque) { // forêt autour du sommet, avec les images d'arbres du jeu
    const N = 1024, c = document.createElement('canvas'); c.width = c.height = N; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(masque.image, 0, 0, N, N); const D = x.getImageData(0, 0, N, N).data;
    const h = (a, b) => { let q = Math.imul(a, 374761393) + Math.imul(b, 668265263) | 0; q = Math.imul(q ^ q >>> 13, 1274126177); return ((q ^ q >>> 16) >>> 0) / 4294967296; }, A = [], B = [], pas = leger ? 12.5 : 7.6, R = leger ? 2100 : 2700, n = Math.ceil(R / pas);
    for (let j = -n; j <= n; j++) for (let i = -n; i <= n; i++) { const e = (i + h(i, j) * .9) * pas, o = (j + h(i + 911, j) * .9) * pas, r = Math.hypot(e, o); if (r > R || r > R - 700 && h(i, j + 77) < (r - R + 700) / 700) continue; const u = uDe(Math.atan2(e, o) * 180 / pi), v = vDe(r), k = (borne(v * N | 0, 0, N - 1) * N + borne(u * N | 0, 0, N - 1)) * 4, f = D[k + 2] / 255; if (h(i + 5, j + 13) > f * 1.05 - .22) continue;
      const z = hauteur(e, o), sap = h(i >> 3, j >> 3) * .5 + h(i, j + 3) * .5 < .12 + .62 * liss(700, 1350, z), t = sap ? h(i + 2, j) * 4 | 0 : 4 + (h(i + 2, j) * 3 | 0), T = tailles[t] || [9, 20], g = (sap ? 19 : 15) * (.72 + h(i, j + 9) * .6) * (1 - .35 * liss(1380, 1480, z)) * (leger ? 1.25 : 1), l = T[0] / T[1] * g * (sap ? 1 : 1.12);
      A.push(e, z - chute(r) - .8, -o, h(i, j + 21)); B.push(l, g, t, D[k + 1] / 255); }
    const q = new THREE.PlaneGeometry(1, 1).translate(0, .5, 0), G = new THREE.InstancedBufferGeometry(); G.index = q.index; G.attributes.position = q.attributes.position; G.attributes.uv = q.attributes.uv; G.setAttribute('aP', new THREE.InstancedBufferAttribute(new Float32Array(A), 4)); G.setAttribute('aD', new THREE.InstancedBufferAttribute(new Float32Array(B), 4)); G.instanceCount = A.length / 4; P.arbres = A.length / 4;
    const M = new THREE.ShaderMaterial({ uniforms: { ...U, c: { value: impC }, nm: { value: impN } }, side: THREE.DoubleSide,
      vertexShader: `attribute vec4 aP,aD;varying vec2 v;varying vec3 w,vE,vD;varying vec3 k;void main(){vec2 g=cameraPosition.xz-aP.xz;g/=max(length(g),.01);vE=vec3(g.y,0.,-g.x);vD=vec3(g.x,0.,g.y);w=aP.xyz+vE*position.x*aD.x+vec3(0.,position.y*aD.y,0.)-vD*(position.y*aD.y*.22);
        vec2 q=vec2(fract(aP.w*7.)>.5?1.-uv.x:uv.x,uv.y);v=vec2((mod(aD.z,4.)+.002+q.x*.996)/4.,(1.-floor(aD.z/4.)+.002+q.y*.996)/2.);k=vec3(aP.w,aD.w,uv.y);gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);}`,
      fragmentShader: AIR + `varying vec2 v;varying vec3 w,vE,vD,k;uniform sampler2D c,nm;void main(){vec4 t=texture2D(c,v);if(t.a<.34)discard;t.rgb=min(t.rgb/max(t.a,.3),vec3(.6));vec3 n=texture2D(nm,v).xyz*2.-1.;n=normalize(vE*n.x+vec3(0.,n.y+.35,0.)+vD*n.z);float l=max(0.,dot(n,uS))*.85+.22;
        vec3 a=t.rgb*(.50+.80*k.x)*vec3(1.05,1.,.78);vec3 q=a*(vec3(3.75,2.75,1.75)*l*k.y*mix(.22,1.,smoothstep(.15,.75,k.z))+vec3(.34,.48,.76)*(.45+.55*max(0.,n.y))*mix(.35,1.,k.z));gl_FragColor=vec4(voile(q,w),1.);}` });
    const o = new THREE.Mesh(G, M); o.frustumCulled = false; scene.add(o);
  }

  P.charge = Promise.all([new GLTFLoader().loadAsync(dossier + 'pano.glb'), tex(leger ? 'pano_sol_m' : 'pano_sol'), tex('pano_masque')]).then(([g, c, m]) => {
    let h; g.scene.traverse(o => { if (o.isMesh) h = o.geometry.attributes._hauteur; }); const t = h.array, a = NA * RA, b = a + NB * RB; HA = t.subarray(0, a); HB = t.subarray(a, b); HC = t.subarray(b); const M = sol(c, m); P.peinture = { c, m }; P.mailles = [];
    for (const [H, n, r, az, vv, k] of [[HA, NA, RA, i => i === NA - 1 ? 360 : aDe(i / (NA - 1)), j => j / (RA - 1) * .585, false], [HB, NB, RB, i => 12 + i / 10, j => .585 + j / (RB - 1) * .415, true], [HC, NC, RC, i => 176 + i * .4, j => .585 + j / (RC - 1) * .415, false]]) { const o = new THREE.Mesh(maille(H, n, r, az, vv, k), M); o.frustumCulled = false; scene.add(o); P.mailles.push(o.geometry); }
    arbres(m); for (const l of P.lieux) if (l.ville || l.site) { l.alt = hauteur(l.e, l.n) + 8; l.p.y = l.alt - chute(Math.hypot(l.e, l.n)); } P.pret = true;
  }).catch(e => { P.erreur = e; console.warn('Vue du sommet indisponible :', e.message); });

  // le même relief, posé derrière la route pendant la course : il s'enfonce sous le terrain détaillé près du coureur
  P.lointain = U => { U.uPano.value = P.peinture.c; U.uPanoM.value = P.peinture.m; U.uPanoOk.value = 1; const G = new THREE.Group(); G.rotation.y = 0; const c = Math.cos(CAP), s = Math.sin(CAP);
    const M = new THREE.ShaderMaterial({ uniforms: U, vertexShader: `varying vec3 w;varying vec2 v;void main(){v=uv;w=vec3(${c.toFixed(7)}*position.x-${s.toFixed(7)}*position.z,position.y,${s.toFixed(7)}*position.x+${c.toFixed(7)}*position.z);float d=length(w.xz-cameraPosition.xz);w.y-=70.*(1.-smoothstep(900.,2600.,d))+90.*(1.-smoothstep(200.,900.,d));gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);
      float a=1500.;if(gl_Position.w>a){float n=2.*projectionMatrix[3][2]/(projectionMatrix[2][2]-1.)*.5,z0=-projectionMatrix[2][2]+projectionMatrix[3][2]/a;gl_Position.z=gl_Position.w*(z0+(.9999999-z0)*min(1.,log(gl_Position.w/a)/log(200000./a)));}}`,
      fragmentShader: GLSL + PANO + 'varying vec3 w;varying vec2 v;void main(){vec3 e=w-cameraPosition;float d=length(e);if(d<850.)discard;gl_FragColor=vec4(perspective(solPano(w,v,e/d,d),w),1.);}' });
    for (const [i, h] of P.mailles.entries()) { let g = h; if (!i) { const ix = []; for (let j = 70; j < RA - 2; j += 2) for (let k = 0; k < NA - 2; k += 2) { const a = j * NA + k, b = a + 2, c = a + 2 * NA, d = c + 2; ix.push(a, b, c, b, d, c); } g = new THREE.BufferGeometry(); g.setAttribute('position', h.attributes.position); g.setAttribute('uv', h.attributes.uv); g.setIndex(new THREE.BufferAttribute(new Uint32Array(ix), 1)); } /* quatre fois moins de triangles que dans la vue du sommet */ const o = new THREE.Mesh(g, M); o.frustumCulled = false; G.add(o); } return G; };

  // points remarquables : position réelle, altitude
  const KX = 77602, KY = 111147, lieu = (nom, lat, lon, alt, sous, rang = 1) => { const l0 = 45.9035 * pi / 180, l = lat * pi / 180, dl = (lon - 5.7617) * pi / 180, d = Math.acos(Math.sin(l0) * Math.sin(l) + Math.cos(l0) * Math.cos(l) * Math.cos(dl)) * 6371000, a = Math.atan2(Math.sin(dl) * Math.cos(l), Math.cos(l0) * Math.sin(l) - Math.sin(l0) * Math.cos(l) * Math.cos(dl)); return { nom, sous, alt, rang, e: d * Math.sin(a), n: d * Math.cos(a) }; };
  P.lieux = [lieu('Mont Blanc', 45.8326, 6.8652, 4806, '4 806 m, à 86 km', 0), { nom: 'Le Rhône', sous: '', alt: 238, rang: 0, e: 4720, n: 900 }, { nom: 'Col du Grand Colombier', sous: '1 501 m', alt: 1501, rang: 0, e: 0, n: 0 }, lieu('Grandes Jorasses', 45.8689, 6.9881, 4208, '4 208 m'), lieu('La Tournette', 45.8283, 6.2856, 2351, '2 351 m'), lieu('Pointe Percée', 45.9556, 6.5558, 2750, '2 750 m'), lieu('Lac d’Annecy', 45.878, 6.158, 447, ''), lieu('Léman', 46.33, 6.27, 372, ''), lieu('Dents du Midi', 46.161, 6.9235, 3257, '3 257 m'), lieu('Grande Casse', 45.4053, 6.8275, 3855, '3 855 m'), { nom: 'Lac du Bourget', sous: '', alt: 232, rang: 1, e: 6100, n: -12600 }];
  for (const [nom, la, lo, acc] of [['Lyon', 45.764, 4.836, 1], ['Genève', 46.204, 6.143, 1], ['Annecy', 45.899, 6.129, 1], ['Chambéry', 45.566, 5.921, 1], ['Lausanne', 46.52, 6.633, 1], ['Bourg-en-Bresse', 46.206, 5.225, 1]]) { const v = lieu(nom, la, lo, 0, '', acc ? 1 : 2); v.ville = 1; v.accueil = !!acc; const d = Math.hypot(v.e, v.n) / 1000; if (d > 14) v.sous = 'à ' + Math.round(d) + ' km'; P.lieux.push(v); }
  const loin = v => Math.round(Math.hypot(v.e, v.n) / 1000);
  // villes de l'Ain et vignobles du Bugey : position de la mairie (geo.api.gouv.fr), Manicle et Vongnes pour le secteur de Belley
  for (const [nom, quoi, la, lo] of [['Belley', '', 45.7608, 5.6864], ['Oyonnax', '', 46.2576, 5.6555], ['Gex', '', 46.334, 6.0582], ['Divonne-les-Bains', '', 46.3582, 6.1361], ['Ambérieu-en-Bugey', '', 45.9584, 5.3596], ['Ambronay', 'abbaye et musique baroque, ', 46.0078, 5.3611]]) { const v = lieu(nom, la, lo, 0, '', 1); v.ville = v.leve = 1; v.detail = quoi; v.sous = 'à ' + loin(v) + ' km'; P.lieux.push(v); }
  for (const [nom, quoi, la, lo] of [['Vignoble de Cerdon', 'rosé pétillant', 46.0806, 5.4649], ['Vignoble de Montagnieu', 'mondeuse et pétillants', 45.7932, 5.4687], ['Vignoble de Manicle', 'chardonnay et pinot noir', 45.8264, 5.6097], ['Vignoble de Vongnes', 'secteur de Belley', 45.815, 5.7256]]) { const v = lieu(nom, la, lo, 0, '', 1); v.site = v.vigne = v.leve = 1; v.detail = quoi + ', '; v.sous = 'Bugey AOC, à ' + loin(v) + ' km'; P.lieux.push(v); }
  // sites touristiques de l'Ain : positions relevées sur les fiches des offices de tourisme et de Wikipédia
  for (const [nom, quoi, la, lo] of [['Marais de Lavours', 'réserve naturelle', 45.832447, 5.747266], ['Cascade de Cerveyrieu', '60 m de haut', 45.879344, 5.678734], ['Musée du Bugey-Valromey', 'Lochieu', 45.929659, 5.726695], ['Observatoire de la Lèbe', 'astronomie', 45.915579, 5.62654], ['Plateau de Retord', 'ski nordique et randonnée', 46.038862, 5.701578], ['Grottes du Cerdon', 'préhistoire', 46.09761, 5.4799], ['Pérouges', 'cité médiévale', 45.902948, 5.179409], ['Parc des Oiseaux', 'Villars-les-Dombes', 45.99325, 5.02665], ['Monastère royal de Brou', 'gothique flamboyant', 46.19778, 5.23611], ['Maison d’Izieu', 'mémorial', 45.649031, 5.632366], ['Fort l’Écluse', 'Pays de Gex', 46.12066, 5.89269], ['Crêt de la Neige', '1 720 m, toit du Jura', 46.27083, 5.93944], ['Lac de Nantua', 'Haut-Bugey', 46.16212, 5.58826]]) { const v = lieu(nom, la, lo, 0, '', 1); v.site = v.leve = 1; v.sous = quoi + ', à ' + loin(v) + ' km'; P.lieux.push(v); }
  P.lieux.sort((a, b) => a.rang - b.rang || (b.ville || 0) - (a.ville || 0));
  for (const l of P.lieux) l.p = new V3(l.e, l.alt - chute(Math.hypot(l.e, l.n)), -l.n);

  /* caméra : tour complet en trois minutes environ, plus lent quand les Alpes sont en face */
  const centre = new V3(-60, 1500, 60), vise = new V3(); let vaz = 0, vh = 0, temps = 0, az = P.az, haut = 0, zoom = 1, repos = 0;
  P.tourner = (dx, dy) => { P.but = null; P.az += dx; P.haut = borne(P.haut + dy, -1, 1.4); repos = 5; };
  P.approcher = k => { P.zoom = borne(P.zoom * k, .42, 1.9); };
  P.reculer = () => { P.haut = 0; P.zoom = 1; };
  P.image = (dt, l, h, marge = [0, 0]) => { // marge : place prise par le menu, à gauche et en bas
    temps += dt; U.uT.value = temps; repos = Math.max(0, repos - dt); if (P.but != null) { const d = P.but - P.az; P.az += borne(d * 1.4, -55, 55) * Math.min(dt, .1); if (Math.abs(d) < 1.5) P.but = null; } else if (P.auto && !repos) { const face = Math.cos((P.az - 268) * pi / 180); P.az += dt * 2.6 * (1 - .62 * Math.max(liss(.45, .95, face), P.sites ? liss(.35, .9, -face) : 0)); }
    const k = 1 - Math.exp(-dt * 5); az += (P.az - az) * k; haut += (P.haut - haut) * k; zoom += (P.zoom - zoom) * k;
    const a = az * pi / 180, R = 1700 * zoom, e = centre.x + Math.sin(a) * R, z = centre.z - Math.cos(a) * R; let y = 1500 + (740 + 26 * Math.sin(temps * .11)) * Math.pow(zoom, .8) + haut * 420; y = Math.max(y, hauteur(e, -z) + 60);
    camera.position.set(e, y, z); const etroit = l - marge[0] < (h - marge[1]) * .9; camera.fov = 2 * Math.atan(Math.tan((etroit ? 26 : 16.5) * pi / 180) * h / (h - marge[1])) * 180 / pi; const pente = (etroit ? .15 : .165) + haut * .13 - (1 - Math.min(1, zoom)) * .10; vise.set(centre.x - e, 0, centre.z - z).normalize(); vise.y = -Math.tan(pente); camera.lookAt(e + vise.x * 1000, y + vise.y * 1000, z + vise.z * 1000);
    camera.aspect = l / h; if (marge[0] || marge[1]) camera.setViewOffset(l, h, -marge[0] / 2, marge[1] / 2, l, h); else camera.clearViewOffset(); camera.updateProjectionMatrix(); camera.updateMatrixWorld();
  };
  const q = new V3(); P.visible = l => { const c = camera.position, dx = l.p.x - c.x, dz = l.p.z - c.z, d = Math.hypot(dx, dz), n = 70; for (let i = 1; i < n; i++) { const f = Math.pow(i / n, 1.7); if (d * (1 - f) < 260) break; const x = c.x + dx * f, z = c.z + dz * f, y = c.y + (l.p.y + (l.alt > 2000 ? 90 : l.ville ? 12 + d * .0016 : 12) - c.y) * f; if (hauteur(x, -z) - chute(Math.hypot(x, z)) > y) return false; } return true; };
  // un site caché par une crête se lit au-dessus d'elle, comme sur une table d'orientation
  P.lever = l => { const c = camera.position, dx = l.p.x - c.x, dz = l.p.z - c.z, d = Math.hypot(dx, dz), n = 90; let pente = -9; for (let i = 1; i < n; i++) { const f = Math.pow(i / n, 1.6); if (d * (1 - f) < 400) break; const x = c.x + dx * f, z = c.z + dz * f; pente = Math.max(pente, (hauteur(x, -z) - chute(Math.hypot(x, z)) + 10 - c.y) / (d * f)); } const y = c.y + pente * d, base = l.alt - chute(Math.hypot(l.e, l.n)); l.cache = y > base; l.p.y = Math.max(base, y); };
  // tourner la vue vers l'Ain ou vers les Alpes, sans à-coup
  P.viser = cap => { P.but = P.az + ((cap - P.az) % 360 + 540) % 360 - 180; repos = 0; };
  P.ecran = (l, w, h) => { q.copy(l.p).project(camera); return q.z < 1 && Math.abs(q.x) < 1.02 && Math.abs(q.y) < 1 ? [(q.x * .5 + .5) * w, (.5 - q.y * .5) * h] : null; };
  return P;
}
