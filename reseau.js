// Chargement qui tient bon : chaque fichier du jeu est redemandé s'il échoue (réseau mobile, serveur qui freine les visiteurs), et la vraie cause est gardée.
import * as THREE from 'three';
export const CHARGE = window.CHARGE = { t: performance.now(), souci: '', perdu: '' };
const court = u => String(u).split('?')[0].split('/').pop(), pause = n => new Promise(r => setTimeout(r, Math.min(9000, 500 * 2 ** n) * (.7 + Math.random() * .6))), ESSAIS = 6;
const bon = () => { CHARGE.t = performance.now(); }, rate = (u, e, fini) => { const m = `${court(u)} (${e})`; CHARGE.souci = m; if (fini) CHARGE.perdu = m; };
let libres = 8; const file = [], entrer = () => libres > 0 ? (libres--, Promise.resolve()) : new Promise(r => file.push(r)), sortir = () => { const f = file.shift(); if (f) f(); else libres++; }; // huit demandes à la fois
const brut = window.fetch.bind(window), nous = u => { try { const q = new URL(u, document.baseURI); return /^https?:$/.test(q.protocol) && /\/assets\//.test(q.pathname); } catch { return false; } };
window.fetch = async (q, o) => {
  const u = q?.url ?? q; if (!nous(u)) return brut(q, o);
  for (let n = 0; ; n++) { let e = ''; await entrer(); try { const r = await brut(q instanceof Request ? q.clone() : q, o); if (r.ok) { const b = await r.arrayBuffer(); bon(); return new Response(b, { status: 200, headers: { 'content-type': r.headers.get('content-type') || 'application/octet-stream' } }); } e = r.status; if (r.status === 404 || r.status === 403 && n > 0) n = ESSAIS; /* refus net : inutile d'insister */ } catch (x) { if (x?.name === 'AbortError') throw x; e = 'réseau'; } finally { sortir(); }
    rate(u, e, n >= ESSAIS); if (n >= ESSAIS) throw Error(CHARGE.perdu); await pause(n); }
};
THREE.ImageLoader.prototype.load = function (url, ok, _, non) {
  const m = this.manager, u = m.resolveURL((this.path || '') + url), im = document.createElementNS('http://www.w3.org/1999/xhtml', 'img'), suivi = nous(u); let n = 0; m.itemStart(url); if (this.crossOrigin !== undefined && !u.startsWith('data:')) im.crossOrigin = this.crossOrigin;
  im.onload = () => { im.onload = im.onerror = null; if (suivi) { sortir(); bon(); } ok?.(im); m.itemEnd(url); };
  im.onerror = async e => { if (suivi) { sortir(); rate(u, 'image', n >= ESSAIS); if (n < ESSAIS) { await pause(n++); await entrer(); im.src = u; return; } } im.onload = im.onerror = null; non?.(e); m.itemError(url); m.itemEnd(url); };
  if (suivi) entrer().then(() => { im.src = u; }); else im.src = u; return im;
};
