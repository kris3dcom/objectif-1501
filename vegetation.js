// Végétation rapprochée : rameaux pliés, fougères à frondes arquées, rochers arrondis
import * as THREE from 'three';
const alea = s => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const V = THREE.Vector3;
const fini = (A, ix) => { const g = new THREE.BufferGeometry(); for (const [k, [t, n]] of Object.entries(A)) g.setAttribute(k, new THREE.Float32BufferAttribute(t, n)); g.setIndex(ix); return g; };

// chaque carte de feuilles devient une nappe pliée le long de sa tige, qui retombe à son extrémité
export function plier(g, nu = 2, nv = 2, force = 1) {
  const P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv, C = g.attributes.color, r = alea(9), p = [], n = [], u = [], c = [], ix = [], a = new V(), b = new V(), d = new V(), e = new V(), k = new V(), w = new V(), L = C?.itemSize || 3; let o = 0;
  for (let q = 0; q + 3 < P.count; q += 4) {
    const f = [0, 1, 2, 3].map(i => q + i), v0 = Math.min(...f.map(i => U.getY(i))), u0 = Math.min(...f.map(i => U.getX(i))), coin = (x, y) => f.find(i => (U.getX(i) - u0 > .2) === !!x && (U.getY(i) - v0 > .2) === !!y), I = [coin(0, 0), coin(1, 0), coin(0, 1), coin(1, 1)]; if (I.some(i => i === undefined)) return g;
    [a, b, d, e].forEach((t, i) => t.fromBufferAttribute(P, I[i])); const T = w.copy(d).sub(a).length(); k.copy(b).sub(a).cross(w).normalize(); if (k.y < 0) k.negate(); const pli = (.10 + r() * .16) * T * force * (r() < .82 ? 1 : -.6), tombe = (.06 + r() * .20) * T * force, tors = (r() - .5) * .16 * T * force;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const x = i / nu, y = j / nv, W = [(1 - x) * (1 - y), x * (1 - y), (1 - x) * y, x * y], l = A => I.reduce((s, m, z) => s + A.getX(m) * W[z], 0), h = pli * (Math.abs(x - .5) * 2 - .5) - tombe * y * y + tors * (x - .5) * 2 * y;
      p.push(l(P) + k.x * h, I.reduce((s, m, z) => s + P.getY(m) * W[z], 0) + k.y * h, I.reduce((s, m, z) => s + P.getZ(m) * W[z], 0) + k.z * h); n.push(l(N), I.reduce((s, m, z) => s + N.getY(m) * W[z], 0), I.reduce((s, m, z) => s + N.getZ(m) * W[z], 0)); u.push(l(U), I.reduce((s, m, z) => s + U.getY(m) * W[z], 0)); if (C) for (let z = 0; z < L; z++) c.push(I.reduce((s, m, y) => s + C.getComponent(m, z) * W[y], 0)); }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const z = o + j * (nu + 1) + i; ix.push(z, z + 1, z + nu + 2, z, z + nu + 2, z + nu + 1); } o += (nu + 1) * (nv + 1);
  }
  return fini({ position: [p, 3], normal: [n, 3], uv: [u, 2], ...(C ? { color: [c, L] } : {}) }, ix);
}

// touffe de fougère : frondes en entonnoir, pliées sur leur nervure, qui s'arquent jusqu'au sol
export function fougere(graine, detail) {
  const r = alea(graine * 131 + 7), p = [], n = [], u = [], ix = [], nb = detail ? 9 + (r() * 4 | 0) : 7, S = detail ? 6 : 3, col = detail ? [-1, 0, 1] : [-1, 1]; let o = 0; const a0 = r() * 6.28;
  for (let f = 0; f < nb; f++) { const a = a0 + f / nb * 6.283 + (r() - .5) * .5, L = .46 + r() * .24, W = L * .175, cu = 1.15 + r() * .9, e0 = .28 + r() * .34, k = r() * 3 | 0, dx = Math.cos(a), dz = Math.sin(a), tw = (r() - .5) * .5; let x = .02, y = -.17;
    for (let j = 0; j <= S; j++) { const t = j / S, an = Math.PI / 2 - e0 - cu * t, tl = tw * t; if (j) { const am = Math.PI / 2 - e0 - cu * (t - .5 / S); x += Math.cos(am) * L / S; y += Math.sin(am) * L / S; }
      for (const c of col) { const cl = c * W, up = Math.abs(c) * W * .30; p.push(dx * (x - Math.sin(an) * up) - dz * cl, y + Math.cos(an) * up + cl * tl, dz * (x - Math.sin(an) * up) + dx * cl); const ny = Math.cos(an) * .7 + .45; n.push(-dx * Math.sin(an) * .6 + dz * c * -.25, ny, -dz * Math.sin(an) * .6 - dx * c * -.25); u.push((k + .5 + c * .47) / 3, .004 + t * .985); } }
    const m = col.length; for (let j = 0; j < S; j++) for (let c = 0; c < m - 1; c++) { const z = o + j * m + c; ix.push(z, z + 1, z + m, z + 1, z + m + 1, z + m); } o += (S + 1) * m; }
  return fini({ position: [p, 3], normal: [n, 3], uv: [u, 2] }, ix);
}

// rocher : le maillage grossier est arrondi (tessellation de Phong) puis bosselé
export function arrondir(g, niveaux = 2, rude = .045) {
  g = g.index ? g.toNonIndexed() : g; let P = [...g.attributes.position.array], N = [...g.attributes.normal.array], U = [...g.attributes.uv.array]; const lisse = () => { const m = new Map(), cle = i => P.slice(i, i + 3).map(v => Math.round(v * 2e3)).join(); for (let i = 0; i < P.length; i += 3) { const k = cle(i), v = m.get(k) || m.set(k, [0, 0, 0]).get(k); for (let c = 0; c < 3; c++) v[c] += N[i + c]; } for (let i = 0; i < P.length; i += 3) { const v = m.get(cle(i)), l = Math.hypot(...v) || 1; for (let c = 0; c < 3; c++) N[i + c] = v[c] / l; } }; lisse();
  for (let q = 0; q < niveaux; q++) { const p2 = [], n2 = [], u2 = []; for (let t = 0; t < P.length; t += 9) { const v = [0, 1, 2].map(i => ({ p: P.slice(t + i * 3, t + i * 3 + 3), n: N.slice(t + i * 3, t + i * 3 + 3), u: U.slice(t / 3 * 2 + i * 2, t / 3 * 2 + i * 2 + 2) })), mi = (a, b) => { const p = a.p.map((x, i) => (x + b.p[i]) / 2), pr = s => { const d = s.n.reduce((q, x, i) => q + x * (p[i] - s.p[i]), 0); return p.map((x, i) => x - d * s.n[i]); }, A = pr(a), B = pr(b), n = a.n.map((x, i) => x + b.n[i]), l = Math.hypot(...n) || 1; return { p: p.map((x, i) => x * .42 + (A[i] + B[i]) / 2 * .58), n: n.map(x => x / l), u: a.u.map((x, i) => (x + b.u[i]) / 2) }; }, [a, b, c] = v, d = mi(a, b), e = mi(b, c), f = mi(c, a); for (const s of [a, d, f, d, b, e, f, e, c, d, e, f]) { p2.push(...s.p); n2.push(...s.n); u2.push(...s.u); } } P = p2; N = n2; U = u2; }
  let R = 0; for (let i = 0; i < P.length; i += 3) R = Math.max(R, Math.hypot(P[i], P[i + 1], P[i + 2])); for (let i = 0; i < P.length; i += 3) { const [x, y, z] = [P[i] / R, P[i + 1] / R, P[i + 2] / R], b = Math.sin(x * 7.1 + Math.sin(z * 5.3) * 1.7) * Math.sin(y * 6.3 + Math.sin(x * 4.1) * 1.9) * .6 + Math.sin(z * 13.7 + y * 9) * Math.sin(x * 15.1 - z * 7) * .4; for (let c = 0; c < 3; c++) P[i + c] += N[i + c] * b * R * rude; }
  for (let t = 0; t < P.length; t += 9) { const a = new V(...P.slice(t, t + 3)), b = new V(...P.slice(t + 3, t + 6)).sub(a), c = new V(...P.slice(t + 6, t + 9)).sub(a).cross(b).negate(); for (let i = 0; i < 9; i += 3) { N[t + i] = c.x; N[t + i + 1] = c.y; N[t + i + 2] = c.z; } } lisse(); // normales pondérées par les surfaces
  return fini({ position: [P, 3], normal: [N, 3], uv: [U, 2] }, null);
}
