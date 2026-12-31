// Grand Challenge : lecture du grand classement et envoi d'un résultat. Tout ce qui vient du service est borné avant affichage.
import { SERVICE, CONTACT, PAGE } from './classement-config.js';
export { CONTACT, PAGE };
export const DISTANCE = 3000, CATEGORIES = { clavier: 'Clavier et écran tactile', trainer: 'Home trainer' };
export const chrono = t => { t = Math.round(Math.max(0, t) * 10); const s = Math.floor(t / 10); return `${s / 60 | 0}:${String(s % 60).padStart(2, '0')},${t % 10}`; };
const adresse = () => window.CLASSEMENT_SERVICE || SERVICE; // la variable sert aux essais
const net = v => String(v ?? '').replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069<>]/g, '').trim().slice(0, 24);
export const ouvert = () => window.claude?.use ? 'ailleurs' : adresse() ? 'oui' : 'bientot';
export const RAISON = { ailleurs: 'Le grand classement se joue sur la version publique du jeu.', bientot: 'Le grand classement n’est pas encore ouvert. Votre temps est gardé sur cet appareil.' };
async function appel(corps) {
  const k = ouvert(); if (k !== 'oui') throw Object.assign(Error(RAISON[k]), { attendu: true }); const c = new AbortController(), t = setTimeout(() => c.abort(), 25000); let r;
  try { r = await (await fetch(adresse(), corps ? { method: 'POST', body: JSON.stringify(corps), signal: c.signal } : { signal: c.signal, cache: 'no-store' })).json(); } catch { throw Error('Le classement ne répond pas. Vérifiez votre connexion, puis réessayez.'); } finally { clearTimeout(t); }
  if (!r?.ok) throw Error(String(r?.erreur || 'Le classement a refusé la demande.').slice(0, 160)); return r;
}
export async function lire() { const r = await appel(), L = (Array.isArray(r.resultats) ? r.resultats : []).map(q => ({ id: String(q.id || ''), nom: net(q.nom) || 'Coureur', temps: +q.temps, categorie: q.categorie === 'trainer' ? 'trainer' : 'clavier', date: /^\d{4}-\d\d-\d\d$/.test(q.date) ? q.date : '' })).filter(q => q.temps > 0 && q.temps < 36000); return L.sort((a, b) => a.temps - b.temps); }
export async function valider(d) { const r = await appel({ action: 'valider', ...d }); return { id: String(r.id || ''), rang: Math.max(1, r.rang | 0), total: Math.max(1, r.total | 0), temps: +r.temps || d.temps, ameliore: r.ameliore !== false }; }
