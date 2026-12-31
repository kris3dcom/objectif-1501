// Charte graphique « Objectif Grand Colombier », version 1 (30 décembre 2026) : couleurs, polices et tracés du logo.
export const ORANGE = '#E05207', TERRE = '#8C2D13', CREME = '#FCEFD3', NUIT = '#2A120A', CRAIE = '#FFFAF0', SAPIN = '#2F5D43', LAC = '#2C5F73';
export const PENTES = ['#F7C595', '#EE9550', '#E05207', '#B53F0C', '#8C2D13'];
export const couleurPente = g => PENTES[g < .03 ? 0 : g < .06 ? 1 : g < .09 ? 2 : g < .12 ? 3 : 4], encrePente = g => g < .09 ? NUIT : CREME; // le texte reste lisible sur les deux teintes foncées
export const TITRE = '"OGC Titre",Impact,"Arial Narrow",sans-serif', COMPTEUR = '"OGC Compteur",Impact,"Arial Narrow",sans-serif', ETIQUETTE = '"OGC Etiquette",Futura,sans-serif', TEXTE = '"OGC Texte",Arial,sans-serif';
let pol = null;
export const polices = (dossier = './assets/') => pol ??= Promise.all([['OGC Titre', 'titre', '400'], ['OGC Compteur', 'compteur', '400'], ['OGC Etiquette', 'etiquette', '600'], ['OGC Texte', 'texte', '400 800']].map(async ([nom, f, weight]) => { if ([...document.fonts].some(q => q.family.replace(/"/g, '') === nom && q.status === 'loaded')) return; try { const r = await fetch(`${dossier}charte/${f}.woff2`); if (!r.ok) throw Error(r.status); const p = new FontFace(nom, await r.arrayBuffer(), { weight }); await p.load(); document.fonts.add(p); } catch (e) { console.warn('Police de la charte absente :', nom, e?.message || e); } }));

/* tracés du logo : jamais retapés, jamais étirés, jamais inclinés */
export async function chargerCharte(charger, dossier = './assets/') {
  const [couleur, nuit, mono, cycliste, relief, trame] = await Promise.all(['lettrage_couleur', 'lettrage_nuit', 'lettrage_mono', 'cycliste', 'relief', 'trame'].map(n => charger(dossier + 'charte/' + n + '.webp')).concat(polices(dossier))), cache = new Map();
  const teint = (im, c) => { const k = im.src + c; if (cache.has(k)) return cache.get(k); const t = document.createElement('canvas'); t.width = im.width; t.height = im.height; const x = t.getContext('2d'); x.drawImage(im, 0, 0); x.globalCompositeOperation = 'source-in'; x.fillStyle = c; x.fillRect(0, 0, t.width, t.height); cache.set(k, t); return t; };
  const poser = (x, im, cx, cy, l) => { const h = l * im.height / im.width; x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high'; x.drawImage(im, cx - l / 2, cy - h / 2, l, h); return h; };
  // la version du nom qui convient au fond : couleur sur Crème et Craie, noms orange sur Nuit, tout Crème sur Terre, tout Nuit sur Orange
  const lettrage = fond => fond === NUIT ? nuit : fond === TERRE ? teint(mono, CREME) : fond === ORANGE ? teint(mono, NUIT) : couleur;
  const trait = fond => fond === NUIT ? ORANGE : fond === TERRE ? CREME : fond === ORANGE ? NUIT : TERRE, encre = fond => fond === NUIT || fond === TERRE ? CREME : fond === ORANGE ? NUIT : TERRE;
  // fond uni et trame qui monte vers la droite, de 8 à 15 degrés
  const fond = (x, X, Y, l, h, f, { force = 1, ech = 1, deg = 11 } = {}) => { x.save(); x.beginPath(); x.rect(X, Y, l, h); x.clip(); x.fillStyle = f; x.fillRect(X, Y, l, h); if (force) { const t = teint(trame, trait(f)), w = 600 * ech, H = 300 * ech, a = -deg * Math.PI / 180, R = Math.hypot(l, h); x.globalAlpha = force; x.translate(X + l / 2, Y + h / 2); x.rotate(a); for (let i = -Math.ceil(R / 2 / w) - 1; i <= R / 2 / w; i++) for (let j = -Math.ceil(R / 2 / H) - 1; j <= R / 2 / H; j++) x.drawImage(t, i * w, j * H, w + .5, H + .5); } x.restore(); };
  // plaque Craie, angles droits : un logo par plaque, avec sa zone de protection
  const plaque = (x, im, cx, cy, l, h, part = .74) => { x.fillStyle = CRAIE; x.fillRect(cx - l / 2, cy - h / 2, l, h); const k = Math.min(l * part / im.width, h * part / im.height); poser(x, im, cx, cy, im.width * k); };
  const titre = (x, t, cx, y, p, c, max, aligne = 'center') => { x.fillStyle = c; x.textAlign = aligne; x.textBaseline = 'alphabetic'; x.font = `400 ${p}px ${TITRE}`; if ('letterSpacing' in x) x.letterSpacing = p * .04 + 'px'; x.fillText(t, cx, y, max); if ('letterSpacing' in x) x.letterSpacing = '0px'; };
  return { couleur, nuit, mono, cycliste, relief, trame, teint, poser, lettrage, trait, encre, fond, plaque, titre };
}
