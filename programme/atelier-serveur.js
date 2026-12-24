// Atelier tactique : une page à part, avec le vrai jeu dedans, relié à un faux serveur de ce PC. Aucun lien avec le serveur de jeu ni avec une partie en cours.
// Seule la lecture des fichiers publics du jeu sort du PC, une fois chacun, gardés dans donnees/atelier/site. Jamais de son.
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { Sky, pickHour, pickSky } from './meteo.mjs';
import { bonTactique } from './tactique.mjs';

const RACINE = fileURLToPath(new URL('../', import.meta.url)), lireTexte = (f) => readFileSync(join(RACINE, f), 'utf8');
const Plateau = new Function(lireTexte('script/plateau.js') + ';return Plateau;')();
// Facultatif : sans ce fichier, l'atelier marche seul.
const LIEN = new URL('./atelier-lien.mjs', import.meta.url), lien = existsSync(fileURLToPath(LIEN)) ? await import(LIEN) : null;
const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', mjs: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', json: 'application/json', webp: 'image/webp', png: 'image/png', jpg: 'image/jpeg', wasm: 'application/wasm', txt: 'text/plain; charset=utf-8', svg: 'image/svg+xml', woff2: 'font/woff2' };
const B64 = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-_', code = (c) => B64[c >> 6] + B64[c & 63];
const SON = /\/audio\/|\.(?:mp3|ogg|wav|m4a|mp4|webm)$/i, PERMIS = /^\/(?:[\w~@ +-][\w.~@ +-]*\/)*[\w~@ +-][\w.~@ +-]*$/;

// ---------- Fichiers publics du jeu ----------
export class Site {
  constructor(disque, site, lire = fetch) { Object.assign(this, { disque, site, lire, enCours: new Map(), absents: new Set() }); }
  chemin(u) { return join(this.disque, u === '/' ? 'index.html' : u.slice(1)); }
  async donner(u) {
    if (u !== '/' && (!PERMIS.test(u) || SON.test(u))) return null; const f = this.chemin(u); if (existsSync(f)) return readFileSync(f); if (this.absents.has(u)) return null;
    if (!this.enCours.has(u)) this.enCours.set(u, this.prendre(u, f).finally(() => this.enCours.delete(u))); return this.enCours.get(u);
  }
  async prendre(u, f) {
    const r = await this.lire(this.site + u, { signal: AbortSignal.timeout(60000) }).catch(() => null); if (r?.status === 404) this.absents.add(u); if (!r?.ok) return null;
    const b = Buffer.from(await r.arrayBuffer().catch(() => Buffer.alloc(0))); if (!b.length) return null; mkdirSync(dirname(f), { recursive: true }); writeFileSync(f + '.tmp', b); renameSync(f + '.tmp', f); return b;
  }
  async json(u) { const b = await this.donner(u); if (!b) throw new Error('fichier du jeu introuvable : ' + u); return JSON.parse(b.toString()); }
  // Le jeu a changé de version : on reprend son code, mais on garde les images du décor et les cartes, de loin le plus gros.
  async rafraichir() {
    const r = await this.lire(this.site + '/client-version.json', { signal: AbortSignal.timeout(5000), cache: 'no-store' }).catch(() => null), neuf = r?.ok ? (await r.json().catch(() => null))?.release : null, f = join(this.disque, 'client-version.json');
    let vieux = null; try { vieux = JSON.parse(readFileSync(f, 'utf8')).release; } catch {} if (!neuf || neuf === vieux) return false;
    const vider = (d, garder) => { if (existsSync(d)) for (const n of readdirSync(d)) if (!garder.includes(n)) rmSync(join(d, n), { recursive: true, force: true }); };
    vider(this.disque, ['converted']); vider(join(this.disque, 'converted'), ['terrain', 'world']); vider(join(this.disque, 'converted/terrain'), ['tiles']); vider(join(this.disque, 'converted/world'), ['cells']);
    mkdirSync(this.disque, { recursive: true }); writeFileSync(f, JSON.stringify({ release: neuf })); return true;
  }
}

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

const trame = (t) => { const d = Buffer.from(t + '\0'), n = d.length; let h; if (n < 126) h = Buffer.from([0x81, n]); else if (n < 65536) h = Buffer.from([0x81, 126, n >> 8, n & 255]); else { h = Buffer.alloc(10); h[0] = 0x81; h[1] = 127; h.writeBigUInt64BE(BigInt(n), 2); } h[0] = 0x82; return Buffer.concat([h, d]); };

export const PORT = 7418;
export async function ouvrirAtelier({ port = PORT, dossier = RACINE, site = 'https://dofusretroforever.com', porte, lire = fetch } = {}) {
  const donnees = join(dossier, 'donnees'), disque = join(donnees, 'atelier'), fichiers = new Site(join(disque, 'site'), site, lire); mkdirSync(disque, { recursive: true }); await fichiers.rafraichir();
  const monde = await fichiers.json('/converted/world/index.json'), lieux = await fichiers.json('/converted/minimap/index.json').catch(() => ({ zones: {}, subareas: {} }));
  const relire = (f, sinon) => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return sinon; } }, connues = () => relire(join(donnees, 'cartes.json'), {}).cartes ?? {}, base = relire(join(dossier, 'reglages/places.json'), {});
  // D'où viennent les cases d'une carte : 1 vues en jeu, 2 StarLoco (à vérifier), 0 inconnues.
  const trouver = (c, id) => { const vues = lirePlaces(c[id]?.places), prevues = vues ? null : lirePlaces(base[id]); return { places: vues ?? prevues, source: vues ? 1 : prevues ? 2 : 0 }; };
  const seances = new Map(), prises = new Set(), recus = [];
  const seance = (n) => { if (!seances.has(n)) seances.set(n, { dire: null, ciel: new Sky(), meteo: { kind: null, hour: null, hourAuto: false }, pions: [], places: null, actif: 1 }); return seances.get(n); };
  const cielActuel = (s) => s.ciel.lines(s.meteo.kind, s.meteo.hour);

  // Le jeu demande une case de départ : le pion choisi y va, et échange sa place si elle est prise.
  function deplacer(s, cellule) {
    const p = s.pions.find((x) => x.id === s.actif); if (!p || !(p.libre ? s.sol?.has(cellule) : s.places?.[p.camp].includes(cellule))) return false; const autre = s.pions.find((x) => x.cellule === cellule && x !== p); if (p.libre && autre) return false; /* les autres restent sur leurs cases de départ */ if (autre) autre.cellule = p.cellule; p.cellule = cellule;
    for (const x of jumeaux(s)) x.dire?.('GIC|' + [p, autre].filter(Boolean).map((y) => y.id + ';' + y.cellule + ';1').join('|')); return true;
  }
  // Le jeu ne laisse cliquer que les cases de notre camp : on change de camp avec le pion choisi.
  const jumeaux = (s) => [...seances.values()].filter((x) => x.pions === s.pions); // les deux côtés d'une comparaison partagent leurs pions
  const montrerPlaces = (s) => { const p = s.pions.find((x) => x.id === s.actif), camp = p?.libre ? s.campMontre : p?.camp ?? 0; if (s.campMontre !== camp) { s.campMontre = camp; s.dire?.(paquetPlaces(s.places, camp)); } };
  // Entrée normale, hors combat : le jeu ne ferme son écran d'accueil que si rien ne vient redessiner la carte à ce moment-là.
  async function entrer(s) {
    const id = 7841, c = await fichiers.donner('/converted/world/cells/' + id + '.txt').catch(() => null); s.entre = true; if (!c || !s.dire) return; const places = [[204], []], [p] = tirerPions(places);
    s.suite = preparation('', places, [p]).slice(2, 4); s.dire(paquetCarte(id, monde[id], c.toString().trim()));
  }
  function surJeu(s, x) {
    if (recus.length < 500) recus.push(x);
    if (x.startsWith('AT')) s.dire('ATK0'); else if (x === 'ping') s.dire('pong'); else if (x === 'GC1') entrer(s); else if (x === 'GI') { for (const y of s.suite ?? []) s.dire(y); s.suite = null; } // la carte est chargée : les pions et le combat peuvent suivre
    else if (x === 'Agfr') s.dire('Rx0'), s.dire('ASK|1|Atelier|50|8|0|80|-1|-1|-1|'); else if (x === 'AL') s.dire('ALK31536000000|1|1;Atelier;50;80;-1;-1;-1;,,,,;0;1;;;');
    else if (/^Gp\d+/.test(x)) deplacer(s, Number(/\d+/.exec(x)[0]));
  }
  const NEUTRE = { 'Cross-Origin-Resource-Policy': 'same-origin', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' };
  const json = (r, x, n = 200) => { r.writeHead(n, { ...NEUTRE, 'Content-Type': TYPES.json, 'Cache-Control': 'no-store' }); r.end(JSON.stringify(x)); };
  const hoteBon = (q) => [`localhost:${serveur.address().port}`, `127.0.0.1:${serveur.address().port}`].includes(q.headers.host), corps = async (q) => { let t = ''; for await (const x of q) { t += x; if (t.length > 2e6) throw new Error('trop long'); } return JSON.parse(t || '{}'); };

  const ACTIONS = {
    async carte({ jeu = 'a', id, comme = null }) {
      const s = seance(jeu), m = monde[id]; if (!m) throw new Error('carte inconnue'); const c = await fichiers.donner('/converted/world/cells/' + Number(id) + '.txt'); if (!c) throw new Error('cette carte n’a pas pu être téléchargée');
      const texte = c.toString().trim(), { places: vraies, source } = trouver(connues(), id); s.places = vraies ?? inventer(texte, m[0]) ?? [[], []]; s.sol = marchables(texte, m[0]); if (comme && seances.get(comme)?.id === id) s.pions = seances.get(comme).pions; else { s.pions = tirerPions(s.places); const libre = pionLibre(texte, m[0], s.pions); if (libre) s.pions.push(libre); } s.id = id; s.actif = 1; s.campMontre = 0; s.gdm = paquetCarte(id, m, texte);
      for (let i = 0; i < 100 && !s.entre; i++) await new Promise((x) => setTimeout(x, 50)); if (!s.entre) throw new Error('le jeu s’ouvre encore'); return { gdm: s.gdm, source, pions: s.pions, jouer: () => { s.suite = [...preparation(s.gdm, s.places, s.pions).slice(2), ...cielActuel(s)]; s.dire('GV'); s.dire(s.gdm); } };
    },
    async pion({ jeu = 'a', id }) { const s = seance(jeu), p = s.pions.find((x) => x.id === Number(id)); if (!p) throw new Error('pion inconnu'); for (const x of jumeaux(s)) { x.actif = p.id; montrerPlaces(x); } return {}; },
    async aller({ jeu = 'a', cellule }) { return { bouge: deplacer(seance(jeu), Number(cellule)), pions: seance(jeu).pions }; },
    async ciel({ jeu = 'a', ciel, heure }) { const s = seance(jeu); s.meteo = ciel === 'auto' ? { kind: null, hour: 720, hourAuto: false } : heure !== undefined ? pickHour(s.meteo, Math.max(0, Math.min(1439, Number(heure) || 0))) : pickSky(s.meteo, String(ciel)); if (s.dire) for (const x of cielActuel(s)) s.dire(x); return s.meteo; },
    async memoire(x) { const f = join(disque, 'memoire.json'), v = { favoris: (x.favoris ?? []).filter((i) => monde[i]).slice(0, 2000), themes: (x.themes ?? []).filter((t) => bonTactique(t.reglage)).map((t) => ({ nom: String(t.nom).slice(0, 40), reglage: t.reglage })).slice(0, 100) }; writeFileSync(f + '.tmp', JSON.stringify(v)); renameSync(f + '.tmp', f); return v; },
    async utiliser({ reglage }) { if (!lien) throw new Error('indisponible ici'); if (!bonTactique(reglage)) throw new Error('réglage refusé'); await lien.utiliser(reglage, donnees, porte); return {}; },
  };
  const PAGES = { '/atelier/': 'programme/atelier.html', '/atelier/atelier.js': 'programme/atelier.js', '/atelier/tactique.mjs': 'programme/tactique.mjs', '/atelier/meteo.mjs': 'programme/meteo.mjs' };
  const serveur = createServer(async (q, r) => {
    try {
      if (!hoteBon(q)) return json(r, { erreur: 'refusé' }, 403); const url = new URL(q.url, 'http://localhost'), u = decodeURIComponent(url.pathname);
      if (q.method === 'POST') {
        const nom = /^\/atelier\/(\w+)$/.exec(u)?.[1]; if (!nom) { r.writeHead(204); return r.end(); } // le jeu envoie des mesures à son site : rien ne sort d'ici
        if (q.headers['x-atelier'] !== '1' || !Object.hasOwn(ACTIONS, nom)) return json(r, { erreur: 'refusé' }, 403); const { jouer, ...x } = await ACTIONS[nom](await corps(q)); json(r, x); if (jouer) setTimeout(jouer, 0); return;
      }
      if (u === '/atelier/cartes') { const c = connues(); return json(r, { utilisable: !!lien, cartes: Object.entries(monde).map(([id, m]) => [Number(id), m[4], m[5], m[6], m[3] === 1 ? 1 : 0, trouver(c, id).source]), zones: Object.fromEntries(Object.entries(lieux.zones).map(([k, z]) => [k, z.label])), sousZones: lieux.subareas, reglage: relire(join(donnees, 'reglages.json'), {}).tactique ?? null, memoire: relire(join(disque, 'memoire.json'), { favoris: [], themes: [] }) }); }
      if (PAGES[u]) { r.writeHead(200, { ...NEUTRE, 'Content-Type': TYPES[PAGES[u].split('.').pop()], 'Cache-Control': 'no-store' }); return r.end(lireTexte(PAGES[u])); }
      if (u === '/atelier/dedans.js') { r.writeHead(200, { ...NEUTRE, 'Content-Type': TYPES.js, 'Cache-Control': 'no-store' }); return r.end([lireTexte('script/plateau.js'), lireTexte('script/tactique.js'), lireTexte('programme/atelier-jeu.js')].join('\n')); }
      if (u === '/') { if (!url.searchParams.has('jeu')) { r.writeHead(302, { Location: '/atelier/' }); return r.end(); } }
      const b = await fichiers.donner(u); if (!b) { r.writeHead(404, NEUTRE); return r.end(); } const html = u === '/';
      r.writeHead(200, { ...NEUTRE, 'Content-Type': TYPES[html ? 'html' : u.split('.').pop().toLowerCase()] ?? 'application/octet-stream', 'Cache-Control': u.startsWith('/converted/terrain/tiles/') ? 'private, max-age=604800' : 'no-cache', ...(html && { 'Content-Security-Policy': `default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self' ws://${q.headers.host}; media-src 'none'; worker-src 'self' blob:; object-src 'none'; frame-ancestors 'self'; base-uri 'none'; form-action 'self'` }) });
      r.end(html ? b.toString().replace('<head>', () => '<head><script src="/atelier/dedans.js"></script>') : b);
    } catch (e) { if (!r.headersSent) json(r, { erreur: e.message }, 400); else r.end(); }
  });
  // Les deux liaisons du jeu : connexion, puis partie. Le nom de la fenêtre (a ou b) est dans l'identifiant de connexion.
  serveur.on('upgrade', (q, p) => {
    p.on('error', () => {}); if (!hoteBon(q) || new URL(q.headers.origin ?? 'http://x').host !== q.headers.host) return p.destroy(); prises.add(p); const jeu = q.url.includes('game'); let s = null, qui = ''; p.on('close', () => { prises.delete(p); if (s?.prise === p) { s.dire = s.prise = null; s.entre = false; } });
    p.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + createHash('sha1').update(q.headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64') + '\r\n\r\n');
    const dire = (t) => { if (!p.destroyed) p.write(trame(t)); }; dire(jeu ? 'HG' : 'HCabcdefghijklmnopqrstuvwxyzabcdef'); let t = Buffer.alloc(0);
    const lireLigne = (x) => { if (jeu) { const b = /^AT.*?atelier-(\w)/.exec(x); if (b) { s = seance(b[1]); s.dire = dire; s.prise = p; } if (s) surJeu(s, x); return; } qui = /^atelier-(\w)/m.exec(x)?.[1] ?? qui; if (x === 'Af') { dire('AH3;1;75;1'); dire('AlK0'); } else if (/^AX/.test(x)) dire('AYKlocalhost;atelier-' + (qui || 'a')); };
    p.on('data', (c) => { t = Buffer.concat([t, c]); while (t.length >= 6) { let n = t[1] & 127, i = 2; if (n === 126) { if (t.length < 8) return; n = t.readUInt16BE(2); i = 4; } else if (n === 127) return p.destroy(); if (t.length < i + 4 + n) return; const m = t.subarray(i, i + 4), d = Buffer.from(t.subarray(i + 4, i + 4 + n)).map((x, k) => x ^ m[k % 4]), g = t[0] & 15; t = t.subarray(i + 4 + n); if (g === 8) return p.end(); if (g > 2) continue; for (const x of d.toString().split(/[\n\0]/)) if (x) lireLigne(x); } });
  });
  await new Promise((bien, mal) => { serveur.once('error', mal); serveur.listen(port, '127.0.0.1', bien); });
  return { adresse: `http://localhost:${serveur.address().port}/atelier/`, recus, seances, fermer: () => { for (const p of prises) p.destroy(); serveur.closeAllConnections(); return new Promise((x) => serveur.close(x)); } };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const montrer = (a) => { if (process.argv.includes('--ouvrir')) execFile(...({ win32: ['cmd', ['/c', 'start', '', a]], darwin: ['open', [a]] }[process.platform] ?? ['xdg-open', [a]]), () => {}); };
  try { console.log('Atelier tactique : préparation…'); const a = await ouvrirAtelier(); console.log('Atelier ouvert : ' + a.adresse + '\nFerme cette fenêtre pour l’arrêter.'); montrer(a.adresse); }
  catch (e) { if (e.code === 'EADDRINUSE') { console.log('L’atelier tourne déjà.'); montrer(`http://localhost:${PORT}/atelier/`); setTimeout(() => process.exit(0), 1000); } else { console.error(e.message); process.exit(1); } }
}
