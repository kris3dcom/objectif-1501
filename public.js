// Le public au bord de la route : de petits groupes, chacun à sa place. On les devine au loin, ils grandissent, passent sur le côté, puis s'éloignent.
const liss = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); }, h = n => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); }, entre = (a, b) => a + (b - a) * Math.random();
export const CRIS = 18;
// réunit les spectateurs voisins, d'un même côté, en groupes de dix mètres au plus
export function groupes(gens) { const R = []; for (const c of [-1, 1]) { let g = null; for (const p of gens) { if (p.c !== c || p.bidon) continue; if (!g || p.s - g.fin > 3.2 || p.s - g.s0 > 10) R.push(g = { c, s0: p.s, fin: p.s, x: 0, z: 0, n: 0 }); g.fin = p.s; g.x += p.x; g.z += p.z; g.n++; } } R.forEach((g, i) => { g.x /= g.n; g.z /= g.n; g.s = (g.s0 + g.fin) / 2; g.i = i; const k = Math.round(g.s * 7) + g.c; g.cloche = h(k) < .34; g.sifflet = h(k + 5) < .22; g.air = .93 + h(k + 9) * .15; }); return R.sort((a, b) => a.s - b.s); }
export class Public {
  constructor(sons, table) { this.o = sons; this.T = table; this.voix = new Map(); this.joie = 0; this.passes = []; this.libre = 0; }
  // l'air libre : quelques retours épars sur les arbres et le talus, pas une salle
  dehors() { const c = this.o.ctx, n = c.sampleRate * .8 | 0, b = c.createBuffer(2, n, c.sampleRate); for (let k = 0; k < 2; k++) { const d = b.getChannelData(k); for (const [t, a] of [[.031, .5], [.058, .34], [.093, .30], [.149, .20], [.231, .13], [.34, .07]]) { const i = (t * (1 + k * .13)) * c.sampleRate | 0; for (let j = 0; j < 260; j++) d[i + j] += (Math.random() * 2 - 1) * a * Math.exp(-j / 70); } for (let i = c.sampleRate * .04 | 0; i < n; i++) d[i] += (Math.random() * 2 - 1) * .018 * Math.exp(-i / c.sampleRate / .16); } const v = c.createConvolver(), f = c.createBiquadFilter(); v.normalize = false; v.buffer = b; f.type = 'lowpass'; f.frequency.value = 3600; v.connect(f).connect(this.o.sortie); return v; }
  ouvrir(g) {
    const { ctx: c, bruits, sortie } = this.o, [d, l] = this.T[g.n < 3 ? 'mains1' : g.n < 7 ? 'mains2' : 'mains3'], e = c.createGain(), mains = c.createGain(), lp = c.createBiquadFilter(), vol = c.createGain(), pan = c.createStereoPanner ? c.createStereoPanner() : null, env = c.createGain(), s = c.createBufferSource();
    this.echo ??= this.dehors(); vol.gain.value = env.gain.value = 0; lp.type = 'lowpass'; lp.frequency.value = 1500; lp.Q.value = .3; s.buffer = bruits; s.loop = true; s.loopStart = d; s.loopEnd = d + l; s.playbackRate.value = g.air; s.connect(mains).connect(e).connect(lp).connect(vol); if (pan) vol.connect(pan).connect(sortie); else vol.connect(sortie); lp.connect(env).connect(this.echo); s.start(0, d + Math.random() * l);
    return { g, e, mains, lp, vol, pan, env, s, cri: entre(.3, 3), cloche: entre(0, 4), sifflet: entre(3, 18) };
  }
  fermer(v) { const t = this.o.ctx.currentTime; v.vol.gain.setTargetAtTime(0, t, .15); v.env.gain.setTargetAtTime(0, t, .15); v.s.stop(t + 1); setTimeout(() => { v.pan?.disconnect(); v.vol.disconnect(); v.env.disconnect(); }, 1300); }
  coup(v, nom, gain, vitesse = 1, quand = 0) { const c = this.o.ctx, [d, l] = this.T[nom], s = c.createBufferSource(), g = c.createGain(); s.buffer = this.o.bruits; s.playbackRate.value = vitesse; g.gain.value = gain; s.connect(g).connect(v.e); s.start(c.currentTime + quand, d, l); return l / vitesse; }
  fete() { this.joie = 1; for (const v of this.voix.values()) v.cri = Math.min(v.cri, entre(0, 1.2)); }
  // L : groupes proches { g, r (distance), pan (-1 à 1), vr (vitesse d'éloignement), av (devant) }
  maj(dt, L, actif) {
    const { ctx: c, bruits } = this.o; if (!c || !bruits) return; const t = c.currentTime, k = this.o.leger ? 4 : 6, m = (a, x, q = .1) => a.setTargetAtTime(x, t, q); this.joie = Math.max(0, this.joie - dt / 8); this.libre -= dt; L = actif ? L.sort((a, b) => a.r - b.r).slice(0, k) : []; const garde = new Set(L.map(q => q.g)); for (const [g, v] of this.voix) if (!garde.has(g)) { this.fermer(v); this.voix.delete(g); }
    for (const { g, r, pan, vr, av } of L) {
      let v = this.voix.get(g); if (!v) this.voix.set(g, v = this.ouvrir(g)); const vif = Math.min(1.2, (av ? .34 + .66 * liss(75, 16, r) : .16 + .84 * liss(48, 6, r)) + this.joie * .5), loin = Math.pow(5 / (4 + Math.max(1, r)), 1.3); // ils s'échauffent quand le coureur approche, se calment après son passage
      m(v.vol.gain, vif * loin * 1.15); m(v.mains.gain, (g.n < 3 ? .62 : g.n < 7 ? .82 : 1) * (.5 + .5 * vif)); m(v.lp.frequency, (1000 + 13500 * Math.exp(-r / 36)) * (av ? 1 : .8)); if (v.pan) m(v.pan.pan, pan * .85, .06); m(v.env.gain, vif * loin * (.22 + .75 * liss(6, 55, r))); m(v.s.playbackRate, g.air * 343 / (343 + vr), .05);
      if (r < 80 && vif > .3 && (v.cri -= dt) <= 0) { if (this.libre > 0) v.cri = .25; else { let i; do i = Math.random() * CRIS | 0; while (this.passes.includes(i)); this.passes.push(i); if (this.passes.length > 7) this.passes.shift(); const d = this.coup(v, 'cri' + i, entre(.55, 1.05), entre(.94, 1.07)); this.libre = r < 25 ? .35 : d * .6; v.cri = entre(2.6, 7.5) / Math.sqrt(Math.min(g.n, 9)) / (.6 + .4 * vif) + d * .7; } }
      if (g.cloche && r < 70 && (v.cloche -= dt) <= 0) { const n = 4 + Math.random() * 6 | 0, p = entre(.15, .22), q = 'sonnaille' + (g.i % 4), a = g.air * entre(.95, 1.02); for (let j = 0; j < n; j++) this.coup(v, q, entre(.20, .34), a * entre(.985, 1.015), j * p * entre(.93, 1.07)); v.cloche = n * p + entre(1.5, 6); }
      if (g.sifflet && r < 60 && (v.sifflet -= dt) <= 0) { this.coup(v, Math.random() < .7 ? 'sifflet' : 'sifflets', .22, entre(.95, 1.08)); v.sifflet = entre(9, 26); }
    }
  }
}
