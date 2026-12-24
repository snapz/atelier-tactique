// La recherche de l'atelier : « dj bouftou », « donjon bouftou royal », « hdv boulanger », « astrub »… Une faute de frappe, un pluriel ou un mot en trop ne gênent pas.
const VIDES = new Set('le la les l de du des d un une au aux a en et sur vers chez va vas aller go tp map maps carte zone moi je veux'.split(' ')), PAREIL = { dj: 'donjon', donj: 'donjon', djon: 'donjon', dungeon: 'donjon', hdv: 'hotel vente', ile: 'ile', gd: 'grand' };
export const plat = (t) => String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/œ/g, 'oe').replace(/[^a-z0-9]+/g, ' ').trim();
export const mots = (t) => plat(t).split(' ').flatMap((m) => (PAREIL[m] ?? m).split(' ')).filter((m) => m && !VIDES.has(m));
const seul = (m) => (m.length > 3 ? m.replace(/[sx]$/, '') : m);
// Nombre de lettres à changer, ajouter, retirer ou échanger ; s'arrête au-delà de « max ».
function ecart(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return 9; let avant = [], ligne = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) { const n = [i]; for (let j = 1; j <= b.length; j++) { n[j] = Math.min(ligne[j] + 1, n[j - 1] + 1, ligne[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) n[j] = Math.min(n[j], avant[j - 2] + 1); } avant = ligne; ligne = n; } return ligne[b.length];
}
function valeur(m, liste) {
  let v = 0; const s = seul(m); for (const x of liste) { const y = seul(x); if (x === m) return 1; if (y === s) v = Math.max(v, 0.98); else if (m.length > 2 && x.startsWith(s)) v = Math.max(v, 0.8 + 0.15 * m.length / x.length); else if (m.length > 4) { const max = m.length > 7 ? 2 : 1, e = ecart(s, y, max); if (e <= max) v = Math.max(v, 0.85 - 0.5 * e / m.length); } } return v;
}
// choses : { nom, mots (ceux qui permettent de la trouver), poids }. Tous les mots demandés doivent correspondre. Rend [chose, note], la meilleure d'abord.
export function trouver(texte, choses, max = 8) {
  const q = mots(texte); if (!q.length) return []; const l = [];
  for (const c of choses) { let n = 0; for (const m of q) { const v = valeur(m, c.mots); if (!v) { n = -1; break; } n += v; } if (n < 0) continue; const nom = c.net ??= mots(c.nom), dedans = q.filter((m) => valeur(m, nom) > 0.9).length; l.push([c, n / q.length + (c.poids ?? 0) + 0.25 * dedans / Math.max(q.length, nom.length)]); }
  return l.sort((a, b) => b[1] - a[1]).slice(0, max);
}
