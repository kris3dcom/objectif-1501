// Jeu en ligne. Dans un artefact Claude, la salle est celle de la page ; ailleurs, les joueurs se relient directement (WebRTC, PeerJS).
const net = (v, a, b, d = 0) => { v = +v; return Number.isFinite(v) ? Math.min(b, Math.max(a, v)) : d; };
const texte = v => String(v ?? '').replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069<>]/g, '').trim().slice(0, 18) || 'Coureur';
export const nouveauCode = () => Array.from(crypto.getRandomValues(new Uint8Array(4)), v => 'ABCDEFGHJKLMNPQRSTUVWXYZ'[v % 24]).join('');
// tout ce qui arrive des autres joueurs est borné avant d'entrer dans le jeu
export function lire(o) { if (!o || typeof o !== 'object') return null; return { nom: texte(o.n), m: String(o.m || '').slice(0, 12), d: String(o.d || '').slice(0, 12), s: net(o.s, 0, 60000), lat: net(o.l, -3.2, 3.2), v: net(o.v, 0, 25), P: net(o.w, 0, 2500), cad: net(o.c, 0, 200), pose: net(o.p, 0, 3) | 0, maillot: net(o.j, 0, 31) | 0, femme: !!o.f, etat: net(o.e, 0, 3) | 0, t: net(o.t, 0, 1e6), top: net(o.g, 0, 1e9) | 0, compte: net(o.k, -1, 20, -1) }; }

export class Salon extends EventTarget {
  static serveur = undefined; // options PeerJS, pour passer par son propre serveur de mise en relation : { host, port, path, secure }
  constructor() { super(); this.joueurs = new Map(); this.code = null; this.type = null; this.dernier = 0; }
  dit(t) { this.dispatchEvent(new CustomEvent('etat', { detail: t })); }
  recu(id, o) { const j = lire(o); if (!j) return; const a = this.joueurs.get(id); j.vu = performance.now(); j.id = id; j.neuf = !a; this.joueurs.set(id, j); if (!a) this.dispatchEvent(new CustomEvent('arrivee', { detail: j })); }
  parti(id) { const j = this.joueurs.get(id); if (this.joueurs.delete(id)) this.dispatchEvent(new CustomEvent('depart', { detail: j })); }
  static async mode() { if (Salon._m !== undefined) return Salon._m; let r = null; try { if (window.claude?.use) r = await Promise.race([window.claude.use('room'), new Promise(q => setTimeout(q, 20000, null))]); } catch { r = null; } Salon.room = r; return (Salon._m = r ? 'artefact' : 'direct'); }

  async rejoindre(code) {
    await this.quitter(); code = String(code).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8); if (code.length < 3) throw Error('Le code compte au moins trois lettres.'); this.dit('Connexion…'); const mode = await Salon.mode();
    if (mode === 'artefact') {
      const r = this.r = await Salon.room.join('colombier-' + code.toLowerCase()); this.type = 'artefact'; const vus = new Map();
      this.fin = r.onPeers(({ peers, left }) => { for (const p of peers) if (!p.sameTab && p.presence?.m && vus.get(p.peer) !== p.presence) { vus.set(p.peer, p.presence); this.recu(p.peer, p.presence); } for (const p of left) this.parti(p.peer); }, () => this.dit('Le salon s’est fermé. Rejoignez-le de nouveau.'));
    } else if (window.claude?.use) { Salon._m = undefined; throw Error('Le salon ne répond pas ici. Réessayez dans un instant, ou connectez-vous à Claude pour jouer à plusieurs. Les modes Libre et Course marchent sans compte.'); } else await this.direct(code);
    this.code = code; this.dit(`Salon ${code}`); return code;
  }
  // relais en étoile : le premier arrivé tient la salle, les autres passent par lui
  async direct(code) {
    let Peer; try { Peer = (await import(window.PEERJS || 'https://cdn.jsdelivr.net/npm/peerjs@1.5.4/+esm')).Peer; } catch { throw Error('Le service de mise en relation est injoignable depuis cette page.'); }
    const hote = 'grand-colombier-1501-' + code.toLowerCase(), attend = (p, ok, d = 9000) => new Promise((r, j) => { p.on(ok, r); p.on('error', j); setTimeout(() => j(Object.assign(Error('Pas de réponse'), { type: 'delai' })), d); });
    this.type = 'direct'; let p = new Peer(hote, Salon.serveur); try { await attend(p, 'open'); this.hote = true; } catch (e) { p.destroy(); if (e.type !== 'unavailable-id') throw Error('Connexion impossible : ' + (e.message || e.type)); this.hote = false; }
    if (this.hote) { this.p = p; this.liens = new Map(); p.on('connection', c => { if (this.liens.size >= 15) return c.on('open', () => c.close()); c.on('open', () => this.liens.set(c.peer, c)); c.on('data', d => this.recu(c.peer, d)); const f = () => { this.liens.delete(c.peer); this.parti(c.peer); }; c.on('close', f); c.on('error', f); }); }
    else { p = this.p = new Peer(undefined, Salon.serveur); await attend(p, 'open'); const c = this.c = p.connect(hote, { reliable: false, serialization: 'json' }); await attend(c, 'open'); c.on('data', d => { if (!d || typeof d !== 'object') return; const vus = new Set(); for (const [id, o] of Object.entries(d).slice(0, 24)) if (id !== p.id) { vus.add(id); this.recu(id, o); } for (const id of [...this.joueurs.keys()]) if (!vus.has(id)) this.parti(id); }); c.on('close', () => { if (this.code) this.dit('Celui qui tenait le salon est parti. Rejoignez-le pour le rouvrir.'); this.joueurs.clear(); }); }
  }
  // état du joueur : huit fois par seconde suffisent, les autres écrans prolongent le mouvement
  envoyer(e) {
    const t = performance.now(); if (!this.code || t - this.dernier < 120) return; this.dernier = t; const r = (v, k = 100) => Math.round(v * k) / k, o = { n: texte(e.nom), m: e.m, d: e.d, s: r(e.s), l: r(e.lat), v: r(e.v), w: Math.round(e.P), c: Math.round(e.cad), p: e.pose, j: e.maillot, f: e.femme ? 1 : 0, e: e.etat, t: r(e.t, 10), g: e.top, k: e.compte };
    if (this.type === 'artefact') this.r.presence(o).catch(() => {}); else if (this.hote) { for (const c of this.liens.values()) if (c.open) c.send(Object.assign({ hote: o }, this.table(c.peer))); } else if (this.c?.open) this.c.send(o);
    if (this.type === 'direct' && this.hote) for (const [id, j] of this.joueurs) if (t - j.vu > 9000) this.parti(id);
  }
  table(sauf) { const o = {}; for (const [id, j] of this.joueurs) if (id !== sauf) o[id] = { n: j.nom, m: j.m, d: j.d, s: j.s, l: j.lat, v: j.v, w: j.P, c: j.cad, p: j.pose, j: j.maillot, f: j.femme ? 1 : 0, e: j.etat, t: j.t, g: j.top, k: j.compte }; return o; }
  async quitter() { const { r, p, fin } = this; this.code = null; this.joueurs.clear(); fin?.(); this.r = this.p = this.c = this.fin = null; try { await r?.leave(); } catch { /* déjà parti */ } p?.destroy(); }
}
