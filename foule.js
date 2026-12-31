// Spectateurs : douze personnes Microsoft Rocketbox (licence MIT), cinq animations chacune, dessinées en série.
import * as THREE from 'three';
import { greffer, habillerPeau, PEAU, Serie, osTexture, profondeur } from './peloton.js';

// sixième pose, déduite de l'attente : le bras droit pivote à l'épaule et se tend vers la route, la main à hauteur de guidon
const TEND = 36, BRAS = [11, 12, 13], EPAULE = [10, 11];
function tendre(f, OS, d0, n, vers) {
  const A = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], B = [0, 0, 0]; for (let l = d0; l < d0 + n; l++) for (let r = 0; r < 3; r++) { const x = (l * OS + EPAULE[0]) * 12 + r * 4, y = (l * OS + EPAULE[1]) * 12 + r * 4, q = [0, 1, 2].map(k => f[x + k] - f[y + k]), e = f[y + 3] - f[x + 3]; for (let i = 0; i < 3; i++) { for (let j = 0; j < 3; j++) A[i][j] += q[i] * q[j]; B[i] += q[i] * e; } } for (let i = 0; i < 3; i++) A[i][i] += 1e-6;
  const ep = new THREE.Vector3(...B).applyMatrix3(new THREE.Matrix3().set(...A.flat()).invert()), main = new THREE.Vector3(-.58, 1.04, .03), M = new THREE.Matrix4(), T = new THREE.Matrix4(), lit = o => M.set(f[o], f[o + 1], f[o + 2], f[o + 3], f[o + 4], f[o + 5], f[o + 6], f[o + 7], f[o + 8], f[o + 9], f[o + 10], f[o + 11], 0, 0, 0, 1);
  for (let i = 0; i < TEND; i++) { const de = (d0 + Math.round(i / (TEND - 1) * (n - 1))) * OS * 12, a = (vers + i) * OS * 12; f.copyWithin(a, de, de + OS * 12); const E = ep.clone().applyMatrix4(lit(de + EPAULE[1] * 12)), H = main.clone().applyMatrix4(lit(de + 13 * 12)), w = i / (TEND - 1) * 2 * Math.PI, vise = new THREE.Vector3(-.16, -.14 + .05 * Math.sin(w), 1).normalize(), Q = new THREE.Quaternion().setFromUnitVectors(H.clone().sub(E).normalize(), vise); T.makeRotationFromQuaternion(Q); T.setPosition(E.clone().sub(E.clone().applyQuaternion(Q)));
    for (const b of BRAS) { const o = a + b * 12, e = T.clone().multiply(lit(de + b * 12)).elements; for (let y = 0; y < 3; y++) for (let x = 0; x < 4; x++) f[o + y * 4 + x] = e[x * 4 + y]; } }
}

export async function chargerFoule({ scene, ombre, habille, U, dossier = './assets/' }) {
  const [b, tx] = await Promise.all([fetch(dossier + 'foule.glb').then(r => { if (!r.ok) throw Error('foule.glb introuvable'); return r.arrayBuffer(); }), new THREE.TextureLoader().loadAsync(dossier + 'foule.webp')]);
  tx.flipY = false; tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 4;
  const lg = new DataView(b).getUint32(12, true), ex = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 20, lg))).extras, o0 = 28 + lg, lire = ([o, k], C) => new C(b.slice(o0 + o, o0 + o + k * C.BYTES_PER_ELEMENT)), OS = ex.os;
  const gens = ex.gens.map((g, k) => {
    const F = lire(g.f, Uint16Array), niveaux = g.l.map(l => { const N = lire(l.no, Int8Array), u16 = lire(l.uv, Uint16Array), W8 = lire(l.w, Uint8Array), ge = new THREE.BufferGeometry(), no = new Float32Array(l.v * 3), uv = new Float32Array(l.v * 2);
    for (let i = 0; i < l.v; i++) { for (let q = 0; q < 3; q++) no[i * 3 + q] = N[i * 4 + q] / 127; uv[i * 2] = (k % 4 + u16[i * 2] / 65535) / 4; uv[i * 2 + 1] = ((k / 4 | 0) + 1 - u16[i * 2 + 1] / 65535) / 3; }
    ge.setAttribute('position', new THREE.BufferAttribute(lire(l.p, Float32Array), 3)); ge.setAttribute('normal', new THREE.BufferAttribute(no, 3)); ge.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); ge.setAttribute('aJ', new THREE.BufferAttribute(new Uint8Array(lire(l.j, Uint8Array)), 4)); ge.setAttribute('aW', new THREE.BufferAttribute(W8, 4, true)); ge.setIndex(new THREE.BufferAttribute(lire(l.i, Uint16Array), 1)); return ge; });
    const n0 = F.length / (OS * 12), lignes = n0 + TEND, f = new Float32Array(lignes * OS * 12); for (let i = 0; i < F.length; i++) f[i] = THREE.DataUtils.fromHalfFloat(F[i]); tendre(f, OS, g.c[4][0], g.c[4][1], n0); const uns = { uOs: { value: osTexture(f, OS * 3, lignes) }, uOsT: { value: new THREE.Vector2(OS * 3, lignes) } };
    const m = habille(new THREE.MeshStandardMaterial({ map: tx, alphaTest: .4, side: THREE.DoubleSide, roughness: .82 }), U, {}); m.name = 'spectateur'; greffer(m, 'foule', s => { Object.assign(s.uniforms, uns); habillerPeau(s); });
    const mo = profondeur(s => { Object.assign(s.uniforms, uns); s.vertexShader = PEAU + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed=(peau()*vec4(transformed,1.)).xyz;'); });
    return { series: [new Serie(niveaux[0], m, 12, { iA: 4 }, scene, ombre, mo), new Serie(niveaux[1], m, 40, { iA: 4 }, scene, null, null), new Serie(niveaux[1], m, 40, { iA: 4 }, scene, ombre, mo)], clips: [...g.c, [n0, TEND]], f, h: g.h };
  });
  const M = new THREE.Matrix4(), q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), e = new THREE.Vector3(), H = new THREE.Vector3();
  // une image de l'animation « clip » d'une personne, au temps t : numéro de ligne, arrondi au milieu des lignes pour l'interpolation
  const ligne = (g, clip, t) => { const [d, n] = g.clips[clip], u = (t * ex.ips) % (n - 1); return d + u; };
  return { gens, n: gens.length,
    debut() { gens.forEach(g => g.series.forEach(s => s.debut())); },
    // p : { x, y, z, cap, qui, t0, taille, clip, clip2, mix }
    ajouter(p, t, r) { // r : distance à l'oeil. Détaillé de près, léger ensuite, sans ombre au loin
      const g = gens[p.qui]; M.compose(e.set(p.x, p.y, p.z), q.setFromAxisAngle(Y, p.cap), H.setScalar(p.taille)); g.series[r < 13 ? 0 : r < 34 ? 2 : 1].pose(M, { iA: [ligne(g, p.clip, t + p.t0), ligne(g, p.clip2, t + p.t0), p.mix, 0] }); },
    // position monde de la main droite, pour tendre un bidon
    main(p, t, out) { const g = gens[p.qui], F = g.f, h = g.h / 1.75, v = [-.605 * h, 1.035 * h, .035], S = [0, 0, 0]; for (const [clip, k] of [[p.clip, 1 - p.mix], [p.clip2, p.mix]]) { if (k < .001) continue; const o = (Math.round(ligne(g, clip, t + p.t0)) * OS + 13) * 12; for (let i = 0; i < 3; i++) S[i] += k * (F[o + i * 4] * v[0] + F[o + i * 4 + 1] * v[1] + F[o + i * 4 + 2] * v[2] + F[o + i * 4 + 3]); } out.set(...S).multiplyScalar(p.taille).applyAxisAngle(Y, p.cap); return out.add(e.set(p.x, p.y, p.z)); },
    fin() { gens.forEach(g => g.series.forEach(s => s.fin())); } };
}
