// Le faux serveur de jeu de l'atelier. Tout se passe dans la page : aucun compte, aucune liaison avec le vrai serveur.
// Plateau (script/plateau.js) est chargé avant, en script classique.
/* global Plateau */
import { Sky, pickHour, pickSky } from '../programme/meteo.mjs';

// ---------- Cases de départ ----------
// Connues : « a b c | d e f », vues en jeu. Sinon celles de StarLoco, à vérifier. Sinon on en invente, sur du sol libre et relié, de part et d'autre de la carte.
export function lirePlaces(texte) { const l = String(texte ?? '').split('|').map((x) => x.trim().split(/\s+/).filter(Boolean).map(Number)); return l.length === 2 && l.every((x) => x.length && x.every((c) => Number.isInteger(c) && c >= 0 && c < 4096)) ? l : null; }
export function inventer(cellules, largeur, taille = 8) {
  const cases = Plateau.lire(cellules, largeur), libre = (c) => cases[c]?.genre === Plateau.SOL, pas = [[largeur, 1], [largeur - 1, -1], [-largeur, -1], [1 - largeur, 1]];
  const voisines = (c) => pas.map(([p, sx]) => [c + p, sx]).filter(([v, sx]) => libre(v) && Math.abs(cases[v].x - cases[c].x - sx * 26.5) < 1).map(([v]) => v);
  const large = (depart, max = Infinity) => { const vus = new Set([depart]), file = [depart]; for (let i = 0; i < file.length && vus.size < max; i++) for (const v of voisines(file[i])) if (vus.size < max && !vus.has(v)) { vus.add(v); file.push(v); } return file; };
  let ile = []; const vus = new Set(); cases.forEach((_, c) => { if (!libre(c) || vus.has(c)) return; const l = large(c); for (const x of l) vus.add(x); if (l.length > ile.length) ile = l; });
  if (ile.length < 4) return null; const n = Math.min(taille, Math.floor(ile.length / 2)), xs = ile.map((c) => cases[c].x), ys = ile.map((c) => cases[c].y0), milieu = (Math.min(...ys) + Math.max(...ys)) / 2, l = Math.max(...xs) - Math.min(...xs);
  const pres = (x) => ile.reduce((m, c) => { const d = Math.hypot(cases[c].x - x, (cases[c].y0 - milieu) * 2); return d < m[1] ? [c, d] : m; }, [-1, Infinity])[0];
  const a = large(pres(Math.min(...xs) + l * 0.22), n), pris = new Set(a), b = large(pres(Math.min(...xs) + l * 0.78)).filter((c) => !pris.has(c)).slice(0, n); return [a, b];
}

// ---------- Le faux combat ----------
const B64 = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-_', code = (c) => B64[c >> 6] + B64[c & 63];
const NOMS = ['', 'Féca', 'Osamodas', 'Énutrof', 'Sram', 'Xélor', 'Écaflip', 'Eniripsa', 'Iop', 'Crâ', 'Sadida', 'Sacrieur', 'Pandawa'];
export function tirerPions(places, hasard = Math.random) {
  const n = (x) => Math.floor(hasard() * x), classes = [], libres = places.map((l) => [...l]);
  return [0, 0, 1, 1].flatMap((camp, i) => { if (!libres[camp].length) return []; let classe; do classe = 1 + n(12); while (classes.includes(classe)); classes.push(classe); const sexe = n(2); return [{ id: i + 1, camp, classe, sexe, nom: NOMS[classe], cellule: libres[camp].splice(n(libres[camp].length), 1)[0], couleurs: [0, 0, 0].map(() => n(0xffffff).toString(16)) }]; });
}
// Le cinquième perso : il va sur toutes les cases où l'on marche, pas seulement celles de départ. Il commence au milieu du plateau.
export const marchables = (cellules, largeur) => new Set(Plateau.lire(cellules, largeur).flatMap((k, c) => (k.genre === Plateau.SOL ? [c] : [])));
export function pionLibre(cellules, largeur, pions, hasard = Math.random) {
  const cases = Plateau.lire(cellules, largeur), l = [...marchables(cellules, largeur)].filter((c) => !pions.some((p) => p.cellule === c)); if (!l.length || !pions.length) return null; const m = [0, 1].map((i) => l.reduce((t, c) => t + (i ? cases[c].y0 : cases[c].x), 0) / l.length), n = (x) => Math.floor(hasard() * x);
  let classe; do classe = 1 + n(12); while (pions.some((p) => p.classe === classe)); return { id: 5, camp: 0, libre: true, classe, sexe: n(2), nom: NOMS[classe], cellule: l.reduce((a, c) => { const d = Math.hypot(cases[c].x - m[0], (cases[c].y0 - m[1]) * 2); return d < a[1] ? [c, d] : a; }, [-1, Infinity])[0], couleurs: [0, 0, 0].map(() => n(0xffffff).toString(16)) };
}
const fiche = (p) => `+${p.cellule};${p.camp ? 5 : 1};0;${p.id};${p.nom};${p.classe};${p.classe * 10 + p.sexe}^100;${p.sexe};50;0,0,0,0;${p.couleurs.join(';')};,,,,;500;11;3;0;0;0;0;0;0;0;${p.camp};;`;
export const paquetCarte = (id, m, cellules) => `GDM|${id}|0706131721||${m[0]}|${m[1]}|${m[2]}|0|0|${m[3]}|0|${cellules}`;
// Ce que le jeu reçoit pour arriver sur la carte, déjà en préparation de combat. camp : celui dont on peut bouger les pions.
const paquetPlaces = (places, camp) => 'GP' + places.map((l) => l.map(code).join('')).join('|') + '|' + camp;
export const preparation = (carte, places, pions, camp = 0) => ['GV', carte, 'GM|' + pions.filter((p) => p.id === 1).map((p) => `+${p.cellule};1;0;1;${p.nom};${p.classe};${p.classe * 10 + p.sexe}^100;${p.sexe};0,0,0,0;${p.couleurs.join(';')};,,,,;0;;;;;0;;0;`).join('|'), 'GDK', 'GJK2|0|1|0|0|4', paquetPlaces(places, camp), 'GM|' + pions.map(fiche).join('|')];

// donnees.cartes : numéro → [largeur, hauteur, fond, dehors, x, y, zone]. donnees.places : numéro → [cases de départ, source] (1 vues en jeu, 2 StarLoco). lire(numéro) : les cases de la carte.
export function creerServeur(donnees, lire) {
  const seances = new Map(), seance = (n) => { if (!seances.has(n)) seances.set(n, { dire: null, ciel: new Sky(), meteo: { kind: null, hour: null, hourAuto: false }, pions: [], places: null, actif: 1 }); return seances.get(n); };
  const cielActuel = (s) => s.ciel.lines(s.meteo.kind, s.meteo.hour), jumeaux = (s) => [...seances.values()].filter((x) => x.pions === s.pions); // les deux côtés d'une comparaison partagent leurs persos
  // Le perso choisi va sur la case, et échange sa place si elle est prise. Le perso libre va partout où l'on marche ; les autres restent sur les cases de départ de leur camp.
  function deplacer(s, cellule) {
    const p = s.pions.find((x) => x.id === s.actif); if (!p || !(p.libre ? s.sol?.has(cellule) : s.places?.[p.camp].includes(cellule))) return false; const autre = s.pions.find((x) => x.cellule === cellule && x !== p); if (autre && (p.libre || autre.libre)) return false; if (autre) autre.cellule = p.cellule; p.cellule = cellule;
    for (const x of jumeaux(s)) x.dire?.('GIC|' + [p, autre].filter(Boolean).map((y) => y.id + ';' + y.cellule + ';1').join('|')); return true;
  }
  // Le perso choisi dit le message, dans une bulle.
  function parler({ jeu = 'a', texte }) { const s = seance(jeu), p = s.pions.find((x) => x.id === s.actif), t = String(texte).replace(/[|\n\0]/g, ' ').slice(0, 200); if (p) for (const x of jumeaux(s)) x.dire?.(`cMK|${p.id}|${p.nom}|${t}|`); }
  const montrerPlaces = (s) => { const p = s.pions.find((x) => x.id === s.actif), camp = p?.libre ? s.campMontre : p?.camp ?? 0; if (s.campMontre !== camp) { s.campMontre = camp; s.dire?.(paquetPlaces(s.places, camp)); } };
  // Entrée normale, hors combat : le jeu ne ferme son écran d'accueil que si rien ne vient redessiner la carte à ce moment-là.
  async function entrer(s) {
    const id = Object.keys(donnees.cartes).find((x) => x === '7841') ?? Object.keys(donnees.cartes)[0], c = await lire(id).catch(() => null); s.entre = true; if (!c || !s.dire) return; const places = [[204], []], [p] = tirerPions(places);
    s.suite = preparation('', places, [p]).slice(2, 4); s.dire(paquetCarte(id, donnees.cartes[id], c));
  }
  function surJeu(s, x) {
    if (x.startsWith('AT')) s.dire('ATK0'); else if (x === 'ping') s.dire('pong'); else if (x === 'GC1') entrer(s); else if (x === 'GI') { for (const y of s.suite ?? []) s.dire(y); s.suite = null; } // la carte est chargée : les persos et le combat peuvent suivre
    else if (x === 'Agfr') { s.dire('Rx0'); s.dire('ASK|1|Atelier|50|8|0|80|-1|-1|-1|'); } else if (x === 'AL') s.dire('ALK31536000000|1|1;Atelier;50;80;-1;-1;-1;,,,,;0;1;;;');
    else if (x === 'GR1') parler({ jeu: [...seances].find(([, y]) => y === s)[0], texte: 'Prêt !' });
    else if (/^Gp\d+/.test(x)) deplacer(s, Number(/\d+/.exec(x)[0]));
  }
  return {
    seances,
    async carte({ jeu = 'a', id, comme = null }) {
      const s = seance(jeu), m = donnees.cartes[id]; if (!m) throw new Error('Cette carte n’est pas dans l’atelier.'); const texte = await lire(id), [vues, source] = donnees.places[id] ?? [null, 0], vraies = lirePlaces(vues);
      const places = vraies ?? inventer(texte, m[0]) ?? [[], []], sol = marchables(texte, m[0]), modele = comme && seances.get(comme)?.id === id ? seances.get(comme) : null; let pions = modele?.pions; if (!pions) { pions = tirerPions(places); const libre = pionLibre(texte, m[0], pions); if (libre) pions.push(libre); }
      for (let i = 0; i < 200 && !s.entre; i++) await new Promise((x) => setTimeout(x, 50)); if (!s.entre || !s.dire) throw new Error('Le jeu n’a pas fini de s’ouvrir.');
      Object.assign(s, { places, sol, pions, id, campMontre: 0, actif: modele?.actif ?? (pions.some((p) => p.libre) ? 5 : 1), gdm: paquetCarte(id, m, texte) });
      return { gdm: s.gdm, source: vraies ? source : 0, pions, actif: s.actif, jouer: () => { s.suite = [...preparation(s.gdm, s.places, s.pions).slice(2), ...cielActuel(s)]; s.dire('GV'); s.dire(s.gdm); } };
    },
    pion({ jeu = 'a', id }) { const s = seance(jeu); if (!s.pions.some((x) => x.id === id)) return; for (const x of jumeaux(s)) { x.actif = id; montrerPlaces(x); } },
    parler,
    aller: ({ jeu = 'a', cellule }) => deplacer(seance(jeu), cellule),
    ciel({ jeu = 'a', ciel, heure }) { const s = seance(jeu); if (ciel !== undefined) s.meteo = ciel === 'auto' ? { kind: null, hour: 720, hourAuto: false } : pickSky(s.meteo, ciel); if (heure !== undefined) s.meteo = pickHour(s.meteo, Math.max(0, Math.min(1439, Number(heure) || 0))); if (s.dire) for (const x of cielActuel(s)) s.dire(x); return s.meteo; },
    // Les deux liaisons du jeu : connexion, puis partie. Le nom de la fenêtre (a ou b) est dans l'identifiant de connexion.
    brancher(chemin, dire) {
      const partie = chemin.includes('game'); let s = null, qui = 'a', ouverte = true; const parler = (x) => { if (ouverte) dire(x); }; parler(partie ? 'HG' : 'HCabcdefghijklmnopqrstuvwxyzabcdef');
      const lireLigne = (x) => {
        if (partie) { const b = /^AT.*?atelier-(\w)/.exec(x); if (b) { s = seance(b[1]); s.dire = parler; } if (s) surJeu(s, x); return; }
        qui = /^atelier-(\w)/m.exec(x)?.[1] ?? qui; if (x === 'Af') { parler('AH3;1;75;1'); parler('AlK0'); } else if (/^AX/.test(x)) parler('AYKlocalhost;atelier-' + qui);
      };
      return { envoyer(t) { for (const x of t.split(/[\n\0]/)) if (x) lireLigne(x); }, fermer() { ouverte = false; if (s?.dire === parler) { s.dire = null; s.entre = false; } } };
    },
  };
}
