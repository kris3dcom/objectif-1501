// Spectateurs : douze personnes Microsoft Rocketbox (licence MIT), cinq animations chacune, dessinées en série.
import * as THREE from 'three';
import { greffer, habillerPeau, PEAU, Serie, osTexture, profondeur } from './peloton.js';

export async function chargerFoule({ scene, ombre, habille, U, dossier = './assets/' }) {
  const [b, tx] = await Promise.all([fetch(dossier + 'foule.glb').then(r => { if (!r.ok) throw Error('foule.glb introuvable'); return r.arrayBuffer(); }), new THREE.TextureLoader().loadAsync(dossier + 'foule.webp')]);
  tx.flipY = false; tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 4;
  const lg = new DataView(b).getUint32(12, true), ex = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 20, lg))).extras, o0 = 28 + lg, lire = ([o, k], C) => new C(b.slice(o0 + o, o0 + o + k * C.BYTES_PER_ELEMENT)), OS = ex.os;
  const gens = ex.gens.map((g, k) => {
    const F = lire(g.f, Uint16Array), niveaux = g.l.map(l => { const N = lire(l.no, Int8Array), u16 = lire(l.uv, Uint16Array), W8 = lire(l.w, Uint8Array), ge = new THREE.BufferGeometry(), no = new Float32Array(l.v * 3), uv = new Float32Array(l.v * 2);
    for (let i = 0; i < l.v; i++) { for (let q = 0; q < 3; q++) no[i * 3 + q] = N[i * 4 + q] / 127; uv[i * 2] = (k % 4 + u16[i * 2] / 65535) / 4; uv[i * 2 + 1] = ((k / 4 | 0) + 1 - u16[i * 2 + 1] / 65535) / 3; }
    ge.setAttribute('position', new THREE.BufferAttribute(lire(l.p, Float32Array), 3)); ge.setAttribute('normal', new THREE.BufferAttribute(no, 3)); ge.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); ge.setAttribute('aJ', new THREE.BufferAttribute(new Uint8Array(lire(l.j, Uint8Array)), 4)); ge.setAttribute('aW', new THREE.BufferAttribute(W8, 4, true)); ge.setIndex(new THREE.BufferAttribute(lire(l.i, Uint16Array), 1)); return ge; });
    const lignes = F.length / (OS * 12), f = new Float32Array(F.length); for (let i = 0; i < f.length; i++) f[i] = THREE.DataUtils.fromHalfFloat(F[i]); const uns = { uOs: { value: osTexture(f, OS * 3, lignes) }, uOsT: { value: new THREE.Vector2(OS * 3, lignes) } };
    const m = habille(new THREE.MeshStandardMaterial({ map: tx, alphaTest: .4, side: THREE.DoubleSide, roughness: .82 }), U, {}); m.name = 'spectateur'; greffer(m, 'foule', s => { Object.assign(s.uniforms, uns); habillerPeau(s); });
    const mo = profondeur(s => { Object.assign(s.uniforms, uns); s.vertexShader = PEAU + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed=(peau()*vec4(transformed,1.)).xyz;'); });
    return { series: [new Serie(niveaux[0], m, 12, { iA: 4 }, scene, ombre, mo), new Serie(niveaux[1], m, 40, { iA: 4 }, scene, null, null), new Serie(niveaux[1], m, 40, { iA: 4 }, scene, ombre, mo)], clips: g.c, f, h: g.h };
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
    main(p, t, out) { const g = gens[p.qui], l = Math.round(ligne(g, p.clip, t + p.t0)), o = (l * OS + 13) * 12, F = g.f, r = [-.62, 1.02, .02]; const h = g.h / 1.75; const v = [r[0] * h, r[1] * h, r[2]]; const w = i => F[o + i * 4] * v[0] + F[o + i * 4 + 1] * v[1] + F[o + i * 4 + 2] * v[2] + F[o + i * 4 + 3]; out.set(w(0), w(1), w(2)).multiplyScalar(p.taille).applyAxisAngle(Y, p.cap); return out.add(e.set(p.x, p.y, p.z)); },
    fin() { gens.forEach(g => g.series.forEach(s => s.fin())); } };
}
