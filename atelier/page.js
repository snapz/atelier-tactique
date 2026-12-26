// La page de l'atelier : choisir une carte, régler le style, placer les persos. Le dessin est celui du vrai jeu, dans la fenêtre du milieu ; son serveur est dans la page (serveur.js).
import { BORDS, COULEURS_MAP, DEPART as STYLE_DEPART, IDEES, REGLAGES_BORD, RENDUS, STYLES, bonTactique, carteEnCouleurs, completer, visible } from '../programme/tactique.mjs';
import { SKIES, hourText } from '../programme/meteo.mjs';
import { Monde, Vue } from './monde.js';
import { DONJONS } from './donjons.js';
import { mots, plat, trouver } from './recherche.js';
import { creerServeur } from './serveur.js';

const BASE = new URL('../', import.meta.url).pathname, GARDE = 'atelier:memoire', DEPART = 7766, MIDI = { ciel: 'day', heure: 840 }; // carte 2,-9, en journée, 14 h
const $ = (id) => document.getElementById(id), jeu = () => $('jeu').contentWindow.atelier, jeu2 = () => (compare2 ? $('jeu2').contentWindow.atelier : null), pause = (ms) => new Promise((r) => setTimeout(r, ms));
const NUE = 'Map à nu'; let compare2 = false, autre = 'style:officiel', nue = false; // nue : la carte sans aucun mode tactique
const h = (nom, props, ...enfants) => { const n = document.createElement(nom); for (const [k, v] of Object.entries(props ?? {})) if (k.startsWith('on') || ['checked', 'value', 'disabled', 'className', 'textContent'].includes(k)) n[k] = v; else if (v !== null && v !== undefined && v !== false) n.setAttribute(k, v === true ? '' : v); n.append(...enfants.flat().filter((x) => x !== null && x !== undefined && x !== false)); return n; };
const dire = (texte, rouge = false) => { $('dit').textContent = texte; $('dit').className = rouge ? 'rouge' : 'doux'; };
const sansAccent = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(), nb = (n) => n.toLocaleString('fr-FR'), fermerMenus = () => { for (const m of document.querySelectorAll('.menu[open]')) m.open = false; };
addEventListener('pointerdown', (e) => { for (const m of document.querySelectorAll('.menu[open]')) if (!m.contains(e.target)) m.open = false; });

// ---------- Chargement ----------
// Ce que le jeu télécharge, compté par sw.js.
const compte = { lances: 0, finis: 0, octets: 0 }, remettre = () => { compte.lances = Math.max(0, compte.lances - compte.finis); compte.finis = compte.octets = 0; }, poids = () => (compte.octets > 5e4 ? ' · ' + (compte.octets / 1e6).toLocaleString('fr-FR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + ' Mo' : '');
const FICHIERS_OUVERTURE = 310; // environ ce que le jeu demande avant d'être prêt
let part = 0; const avancer = (p, texte) => { part = Math.max(part, Math.min(100, p)); $('ouverture').querySelector('i').style.width = part + '%'; $('ouverture').querySelector('.barre').setAttribute('aria-valuenow', Math.round(part)); if (texte) $('attente').textContent = texte + ' ' + Math.round(part) + ' %'; };
const rater = (texte) => { $('attente').textContent = texte; $('recharger').hidden = false; $('ouverture').classList.remove('parti'); }; $('recharger').onclick = () => location.reload();
if (location.protocol === 'file:') throw new Error('page ouverte sans adresse web');
if (!navigator.serviceWorker) { rater('Ce navigateur bloque l’atelier. Ouvre la page dans une fenêtre normale (pas privée), avec un navigateur à jour.'); throw new Error('service worker absent'); }
navigator.serviceWorker.onmessage = (e) => { for (const k in compte) compte[k] += e.data[k] ?? 0; };
// Nouvelle version : le site donne son numéro dans donnees/version.json, jamais gardé par le navigateur. À l'ouverture, elle s'installe toute seule ; ensuite, la page la propose.
const VERSION = '1.5.0', rang = (v) => String(v).split('.').reduce((s, n) => s * 1000 + Number(n), 0); let majVue = 0, majRefusee = '';
const majTentee = (v) => { try { if (v) sessionStorage.setItem('atelier:maj', v); return sessionStorage.getItem('atelier:maj'); } catch { return null; } };
async function derniere() { majVue = Date.now(); const r = await fetch(BASE + 'donnees/version.json?t=' + majVue, { cache: 'no-store', signal: AbortSignal.timeout(4000) }), v = r.ok ? (await r.json()).version : ''; return rang(v) > rang(VERSION) ? v : null; }
// Comme un Ctrl+F5 : les images gardées sont jetées et la page est reprise sur le site. Favoris et styles ne bougent pas.
async function mettreAJour() { try { for (const n of await caches.keys()) if (n.startsWith('jeu-')) await caches.delete(n); await fetch(location.pathname, { cache: 'reload' }); } catch {} location.reload(); }
function proposerMaj(v) {
  if (v === majRefusee) return; const force = majTentee() === v; $('maj-texte').replaceChildren(h('b', {}, 'Version ' + v + ' disponible. '), force ? 'Le rechargement n’a pas suffi : cette fois, Ctrl+F5 est obligatoire.' : 'Pas besoin de Ctrl+F5, le bouton suffit.');
  $('maj-oui').textContent = force ? 'Réessayer' : 'Recharger maintenant'; $('maj-oui').onclick = () => { $('maj-oui').disabled = true; majTentee(v); mettreAJour(); }; $('maj-non').onclick = () => { majRefusee = v; $('maj').hidden = true; }; $('maj').hidden = false;
}
const verifierMaj = async () => { const v = await derniere().catch(() => null); if (v) proposerMaj(v); return v; };
setInterval(() => { if (!document.hidden) verifierMaj(); }, 6e5); document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - majVue > 12e4) verifierMaj(); });
avancer(3, 'Lecture des cartes…'); const neuve = await derniere().catch(() => null);
if (neuve && majTentee() !== neuve && majTentee(neuve) === neuve) { $('attente').textContent = 'Mise à jour vers la version ' + neuve + '…'; await mettreAJour(); await new Promise(() => {}); } // une seule fois par version : jamais en boucle
const donnees = await fetch(BASE + 'donnees/cartes.json?v=' + VERSION, { cache: 'no-cache' }).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); }).catch((e) => { rater('Les cartes n’arrivent pas. Vérifie ta connexion, puis réessaie.'); throw e; });
const textes = new Map(), lire = async (id) => { if (!textes.has(String(id))) { const r = await fetch(BASE + 'jeu/converted/world/cells/' + id + '.txt', { cache: 'no-cache' }).catch(() => null); if (!r?.ok) throw new Error('Cette carte n’arrive pas. Vérifie ta connexion.'); textes.set(String(id), (await r.text()).trim()); } return textes.get(String(id)); };
const serveur = creerServeur(donnees, lire);

// Favoris et styles : seulement dans ce navigateur.
const memoire = (() => { let m = null; try { m = JSON.parse(localStorage.getItem(GARDE)); } catch {} m ??= donnees.memoire ?? {}; return { favoris: (m.favoris ?? []).filter((i) => donnees.cartes[i]), themes: (m.themes ?? []).filter((t) => bonTactique(t?.reglage)) }; })(), favoris = new Set(memoire.favoris);
// L'adresse de la page retient la carte, le style et le ciel : F5 et « Partager » retrouvent la même chose.
const coder = (x) => btoa(encodeURIComponent(JSON.stringify(x))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''), decoder = (t) => JSON.parse(decodeURIComponent(atob(t.replace(/-/g, '+').replace(/_/g, '/'))));
const lien = new URLSearchParams(location.hash.slice(1)); let reglage = donnees.reglage ?? structuredClone(STYLE_DEPART); try { const r = decoder(lien.get('style')); if (bonTactique(r)) reglage = r; } catch {} nue = lien.has('nue');
let ici = null, voulue = null, enCours = false, pions = [], actif = 5, ciel = null, heure = null;
let attenteLien = 0; const adresse = () => { const p = new URLSearchParams({ carte: ici ?? DEPART, style: coder({ style: reglage.style, options: reglage.options[reglage.style] ? { [reglage.style]: reglage.options[reglage.style] } : {} }) }); if (ciel !== MIDI.ciel || heure !== MIDI.heure) { p.set('ciel', ciel ?? 'auto'); p.set('heure', heure ?? 720); } if (nue) p.set('nue', 1); return location.href.split('#')[0] + '#' + p; };
// Écrit dès le premier changement, puis au plus toutes les 300 ms : un F5 juste après un clic ne perd rien.
let lienEcrit = 0; const ecrireLien = () => { clearTimeout(attenteLien); lienEcrit = Date.now(); history.replaceState(null, '', adresse()); }, retenir = () => { clearTimeout(attenteLien); const reste = 300 - (Date.now() - lienEcrit); if (reste > 0) attenteLien = setTimeout(ecrireLien, reste); else { lienEcrit = Date.now(); queueMicrotask(ecrireLien); } }; addEventListener('hashchange', () => location.reload());
$('partager').onclick = async () => { const a = adresse(), b = $('partager'); try { await navigator.clipboard.writeText(a); b.textContent = 'Lien copié !'; setTimeout(() => { b.textContent = 'Partager'; }, 1800); } catch { prompt('Copie ce lien :', a); } };

// ---------- Cartes ----------
const noms = (z) => { const m = /^(.*?) \((.*)\)$/.exec(donnees.zones[z] ?? ''); return m ? [m[1], m[2]] : [donnees.zones[z] || donnees.sousZones[z] || 'Sans nom', donnees.sousZones[z] || donnees.zones[z] || 'Sans nom']; };
const ailleurs = new Set(donnees.ailleurs); // zones hors de la carte du monde (Incarnam)
const lieuxA = new Map(); for (const [x, y, nom] of donnees.lieux) { const k = x + ',' + y; lieuxA.set(k, [...(lieuxA.get(k) ?? []), nom]); }
const donjons = DONJONS.map(([nom, niveau, boss, salles, alias]) => ({ nom, niveau, boss: boss.filter(([, id]) => donnees.cartes[id]), salles: salles.filter((id) => donnees.cartes[id]), alias })).filter((d) => d.boss.length), salleDe = new Map(); // la carte → [donjon, place, boss]
for (const d of donjons) for (const [i, id] of d.salles.entries()) if (!salleDe.has(id)) salleDe.set(id, [d, i + 1, d.boss.find((b) => b[1] === id)?.[0]]);
const niv = (d) => (d.niveau ? 'niv. ' + d.niveau : ''), avecNiv = (t, d) => [t, niv(d)].filter(Boolean).join(' · ');
// Les zones, rangées par grands coins du monde.
const COINS = [['Continent', /./], ['Pandala', /^Pandala/], ['Îles', /^(L'île|Ile |Zone arctique|Village des Zoths)/], ['Zones de donjons', /^(Donjon|Caverne|Repaire|Le labyrinthe|La bibliothèque|Sanctuaire)/], ['Autres', /^(Prison|Sans nom)/]], coinDe = (z) => Math.max(...COINS.map(([, r], i) => (r.test(z) ? i : 0)));
const cartes = Object.entries(donnees.cartes).map(([n, [, , , dehors, x, y, z]]) => { const id = Number(n), [zone, sous] = noms(z), place = !ailleurs.has(z), dj = salleDe.get(id); return { id, x, y, z, dehors: dehors === 1, monde: dehors === 1 && place, place, connus: !!donnees.places[n], zone, sous, coin: coinDe(zone), texte: plat([zone, sous, dehors === 1 && place ? (lieuxA.get(x + ',' + y) ?? []).join(' ') : '', dj ? 'donjon ' + dj[0].nom + ' ' + dj[0].alias + ' ' + (dj[2] ?? '') : ''].join(' ')) }; }); // on trouve aussi une carte par ses lieux : banque, donjon, temple…
const compare = new Intl.Collator('fr').compare; cartes.sort((a, b) => a.coin - b.coin || compare(a.zone, b.zone) || compare(a.sous, b.sous) || b.dehors - a.dehors || a.y - b.y || a.x - b.x || a.id - b.id);
const parId = new Map(cartes.map((c) => [c.id, c])); let montrees = cartes;
const nomCarte = (c) => { const dj = salleDe.get(c.id); return dj ? dj[0].nom + (dj[2] ? ' · ' + dj[2] : ' · salle ' + dj[1] + ' sur ' + dj[0].salles.length) : (c.zone === c.sous ? c.zone : c.zone + ' · ' + c.sous) + (c.dehors ? '' : ' (intérieur)'); }, ou = (c) => c.x + ', ' + c.y;
const lireListe = (cle, d) => { try { const l = JSON.parse(localStorage.getItem(cle)); return Array.isArray(l) ? l : d; } catch { return d; } }, ecrireListe = (cle, l) => { try { localStorage.setItem(cle, JSON.stringify(l)); } catch {} };
const ouverts = new Set(lireListe('atelier:ouverts', ['*fav'])); let recentes = lireListe('atelier:vues', []).filter((i) => parId.has(i)).slice(0, 20); // la plus récente d'abord
const grouper = (l, cle) => { const m = new Map(); for (const c of l) { const k = cle(c); if (!m.has(k)) m.set(k, []); m.get(k).push(c); } return m; };
// Un groupe n'est rempli que quand on l'ouvre : 9 237 cartes d'un coup rendraient la page lourde.
function groupe(cle, nom, n, remplir, sorte = '') { const d = h('details', { class: sorte, 'data-cle': cle }, h('summary', {}, nom + ' ', h('small', {}, nb(n)))), emplir = () => { if (d.open && d.children.length === 1) d.append(...remplir()); }; d.ontoggle = () => { if (d.open) ouverts.add(cle); else ouverts.delete(cle); ecrireListe('atelier:ouverts', [...ouverts]); emplir(); }; if (ouverts.has(cle)) { d.open = true; emplir(); } return d; }
const classe = (id, c = '') => (c + (id === ici ? ' ici' : '')).trim();
const puce = (id, nom, sorte) => h('button', { class: classe(id, sorte), 'data-id': id, title: nomCarte(parId.get(id)) + ', n° ' + id, onclick: () => aller(id) }, (favoris.has(id) ? '★ ' : '') + nom);
const rangee = (id, nom, detail) => h('div', { class: 'rangee' }, h('button', { class: classe(id, 'aller'), 'data-id': id, onclick: () => aller(id) }, nom, h('small', {}, detail)));
// Les cartes d'un même endroit, en petites étiquettes : dehors par position, dedans par numéro.
const puces = (l) => { const dehors = l.filter((c) => c.dehors), dedans = l.filter((c) => !c.dehors); return h('div', { class: 'puces' }, dehors.map((c) => puce(c.id, ou(c))), dedans.length ? h('small', {}, 'Intérieurs') : null, dedans.map((c) => puce(c.id, 'n° ' + c.id))); };
const lesSalles = (d) => h('div', { class: 'puces' }, d.salles.map((id, i) => { const b = d.boss.find((x) => x[1] === id); return puce(id, b ? b[0] : 'Salle ' + (i + 1), b ? 'fort' : ''); }));
function rangeeDonjon(d) { const l = rangee(d.boss.at(0)[1], d.nom, avecNiv(d.boss.length > 1 ? d.boss.length + ' boss' : d.boss[0][0], d)), cle = 'dj:' + d.nom; if (d.salles.length < 2) return l; const b = h('button', { class: 'plus', 'aria-expanded': String(ouverts.has(cle)), onclick: () => { if (!ouverts.delete(cle)) ouverts.add(cle); ecrireListe('atelier:ouverts', [...ouverts]); lister(); } }, d.salles.length + ' salles'); l.append(b); return ouverts.has(cle) ? h('div', {}, l, lesSalles(d)) : l; }
const rangeeCarte = (id) => { const c = parId.get(id); return rangee(id, nomCarte(c), ou(c) + ' · n° ' + id); };

// Tout ce qu'on peut demander par écrit, dans le chat du jeu ou dans une recherche : donjons, boss, lieux, zones, temps et styles.
const milieu = (l) => { const d = l.some((c) => c.dehors) ? l.filter((c) => c.dehors) : l, x = d.reduce((s, c) => s + c.x, 0) / d.length, y = d.reduce((s, c) => s + c.y, 0) / d.length; return d.reduce((a, c) => ((c.x - x) ** 2 + (c.y - y) ** 2 < (a.x - x) ** 2 + (a.y - y) ** 2 ? c : a)).id; };
const choses = (() => {
  const l = [], poser = (sorte, nom, detail, carte, poids, plus = '', faire = null) => l.push({ sorte, nom, detail, carte, poids, mots: mots(nom + ' ' + plus), faire: faire ?? (() => aller(carte)) });
  for (const d of donjons) { const un = d.boss.length === 1; poser('donjon', d.nom, avecNiv(un ? d.boss[0][0] : d.boss.length + ' boss', d), d.boss[0][1], 0.2, 'donjon boss ' + d.alias + (un ? ' ' + d.boss[0][0] : '')); if (!un) for (const [b, id] of d.boss) poser('donjon', b, d.nom, id, 0.18, 'donjon boss ' + d.nom + ' ' + d.alias); }
  const dehors = new Map(); for (const c of cartes) if (c.monde && !dehors.has(ou(c))) dehors.set(ou(c), c.id); for (const [x, y, nom] of donnees.lieux) { const id = dehors.get(x + ', ' + y); if (id && !/^donjon/i.test(nom)) poser('lieu', nom, 'Lieu · ' + nomCarte(parId.get(id)) + ' [' + x + ', ' + y + ']', id, 0.08); }
  for (const [z, m] of grouper(cartes, (c) => c.zone)) { poser('zone', z, 'Zone · ' + nb(m.length) + ' cartes', milieu(m), 0.1); for (const [s, q] of grouper(m, (c) => c.sous)) if (s !== z) poser('zone', s, z + ' · ' + nb(q.length) + (q.length > 1 ? ' cartes' : ' carte'), milieu(q), 0.05, z); }
  return l;
})();
const ordres = () => [...Object.entries(SKIES).map(([k, s]) => ({ nom: s.name, detail: 'Météo', poids: 0.15, faire: () => changerCiel({ ciel: k }) })), { nom: 'Temps normal', detail: 'Météo', faire: () => changerCiel({ ciel: 'auto' }) }, { nom: 'Hasard', detail: 'Une carte au hasard', poids: 0.2, faire: () => $('hasard').click() }, { nom: 'Retour', detail: 'La carte d’avant', poids: 0.2, faire: revenir }, { nom: 'Favori', detail: 'Garder cette carte', poids: 0.2, faire: () => basculer(ici) },
  ...STYLES.map((s) => ({ nom: s.nom, detail: 'Style', faire: () => changer({ ...reglage, style: s.id }) })), { nom: NUE, detail: 'Style', faire: () => changer(reglage, true, true) }, ...[...memoire.themes, ...IDEES].map((t) => ({ nom: t.nom, detail: 'Style', faire: () => changer(structuredClone(t.reglage)) }))].map((x) => ({ ...x, mots: mots(x.nom) }));
const enPlace = (t) => /^\[?\s*(-?\d+)\s*[,; ]\s*(-?\d+)\s*\]?$/.exec(t.trim()), CIELS = { nuit: 'night', jour: 'day', soleil: 'day', pluie: 'rain', neige: 'snow', orage: 'storm', vent: 'gust', nuages: 'overcast' };
// Ce qu'on propose pour un texte, le plus probable d'abord. tout : aussi la météo, l'heure et les styles.
function proposer(texte, tout = true, max = 7) {
  const t = texte.trim(), p = plat(t), hm = /^(\d{1,2}) ?[h:] ?(\d{2})?$/i.exec(t); if (t.length < 2) return [];
  if (hm) return tout && +hm[1] < 24 && +(hm[2] ?? 0) < 60 ? [{ nom: 'Mettre ' + hourText(+hm[1] * 60 + +(hm[2] ?? 0)), detail: 'Heure', faire: () => changerCiel({ heure: +hm[1] * 60 + +(hm[2] ?? 0) }) }] : [];
  if (enPlace(t) || /^\d+$/.test(t)) return chercher(t).slice(0, max).map((c) => ({ nom: nomCarte(c), detail: ou(c) + ' · n° ' + c.id, carte: c.id, faire: () => aller(c.id) }));
  const l = trouver(t, tout ? [...choses, ...ordres()] : choses, max).map(([c]) => c); if (tout && Object.hasOwn(CIELS, p)) l.unshift({ nom: SKIES[CIELS[p]].name, detail: 'Météo', faire: () => changerCiel({ ciel: CIELS[p] }) }); const vus = new Set(); return l.filter((c) => { const k = c.nom + '|' + (c.carte ?? c.detail); return !vus.has(k) && vus.add(k); }).slice(0, max);
}
// Les cartes elles-mêmes : par position (« 2,-9 »), par numéro, ou par les mots de leur zone et de leurs lieux.
function chercher(t, l = cartes) { const xy = enPlace(t); if (xy) return l.filter((c) => c.x === +xy[1] && c.y === +xy[2]); if (/^\d+$/.test(t.trim())) return l.filter((c) => String(c.id) === t.trim()); const q = mots(t).map((m) => (m.length > 3 ? m.replace(/[sx]$/, '') : m)); return q.length ? l.filter((c) => q.every((m) => c.texte.includes(m))) : []; }

function lister() {
  const t = $('cherche').value.trim(), base = $('connus').checked ? cartes.filter((c) => c.connus) : cartes, n = [], haut = $('liste').scrollTop; montrees = t ? chercher(t, base) : base;
  if (t) {
    const props = proposer(t, false, 8).filter((x) => !enPlace(t) && !/^\d+$/.test(t)); if (!montrees.length && props.length) montrees = props.map((x) => parId.get(x.carte));
    if (props.length) n.push(h('h2', {}, 'Le plus probable'), ...props.map((x) => rangee(x.carte, x.nom, x.detail)));
    const m = chercher(t, base); if (m.length) { n.push(h('h2', {}, nb(m.length) + (m.length > 1 ? ' cartes' : ' carte'))); if (m.length <= 12) n.push(...m.map((c) => rangeeCarte(c.id))); else for (const [s, l] of [...grouper(m, (c) => (c.zone === c.sous ? c.zone : c.zone + ' · ' + c.sous))]) n.push(groupe('q|' + s, s, l.length, () => [puces(l)])); }
    if (!n.length) n.push(h('p', { class: 'doux', style: 'padding:0 .8rem' }, 'Rien trouvé. Essaie un donjon, un boss, une zone, une position (2,-9) ou un numéro.'));
  } else {
    const fav = [...favoris].filter((i) => parId.has(i)), rec = recentes.filter((i) => i !== ici).slice(0, 12);
    if (fav.length) n.push(groupe('*fav', '★ Favoris', fav.length, () => fav.map(rangeeCarte), 'section fav')); if (rec.length) n.push(groupe('*vues', 'Vues récemment', rec.length, () => rec.map(rangeeCarte), 'section'));
    n.push(groupe('*boss', 'Donjons et boss', donjons.length, () => donjons.map(rangeeDonjon), 'section boss'));
    for (const [k, l] of grouper(base, (c) => c.coin)) { n.push(h('h2', {}, COINS[k][0])); for (const [z, m] of grouper(l, (c) => c.zone)) { const sous = grouper(m, (c) => c.sous); n.push(groupe(z, z, m.length, () => (sous.size > 1 ? [...sous].map(([s, q]) => groupe(z + '|' + s, s, q.length, () => [puces(q)])) : [puces(m)]))); } }
  }
  $('liste').replaceChildren(...n); $('liste').scrollTop = haut;
}
$('replier').onclick = () => { $('cherche').value = ''; ouverts.clear(); ecrireListe('atelier:ouverts', []); lister(); $('liste').scrollTop = 0; };
$('situer').onclick = () => { const c = parId.get(ici); if (!c) return; $('cherche').value = ''; if ($('connus').checked && !c.connus) $('connus').checked = false; const dj = salleDe.get(ici); if (dj) { ouverts.add('*boss'); if (dj[0].salles.length > 1) ouverts.add('dj:' + dj[0].nom); } else { ouverts.add(c.zone); ouverts.add(c.zone + '|' + c.sous); } ecrireListe('atelier:ouverts', [...ouverts]); lister(); [...$('liste').querySelectorAll('.ici')].at(-1)?.scrollIntoView({ block: 'center' }); };
// L'étoile du haut : garder la carte affichée, d'où qu'on vienne.
function montrerEtoile() { const oui = favoris.has(ici); $('etoile').setAttribute('aria-pressed', String(oui)); $('etoile').firstChild.textContent = oui ? '★' : '☆'; $('etoile').title = (oui ? 'Retirer cette carte de tes favoris' : 'Garder cette carte dans tes favoris') + ' (touche F)'; }
function basculer(id) { if (!id) return; const oui = !favoris.delete(id); if (oui) { favoris.add(id); ouverts.add('*fav'); } garder(); montrerEtoile(); lister(); ecrire(nomCarte(parId.get(id)) + (oui ? ' : gardée dans tes favoris.' : ' : retirée de tes favoris.')); }
$('etoile').onclick = () => basculer(ici);
const revenir = () => { const id = recentes.find((i) => i !== ici); if (id) aller(id); };
const garder = () => { try { localStorage.setItem(GARDE, JSON.stringify({ favoris: [...favoris], themes: memoire.themes })); } catch { dire('Ce navigateur refuse de garder tes favoris.', true); } };
$('cherche').oninput = lister; $('connus').onchange = lister;
const pas = (n) => { if (!montrees.length) return; const i = montrees.findIndex((c) => c.id === (voulue ?? ici)); aller(montrees[i < 0 ? 0 : (i + n + montrees.length) % montrees.length].id); };
$('avant').onclick = () => pas(-1); $('apres').onclick = () => pas(1); $('hasard').onclick = () => { if (montrees.length) aller(montrees[Math.floor(Math.random() * montrees.length)].id); };
const touche = (e) => { if (/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName) || document.querySelector('dialog[open]') || e.ctrlKey || e.altKey) return; if (e.key === 'ArrowLeft') pas(-1); else if (e.key === 'ArrowRight') pas(1); else if (e.metaKey) return; else if (e.key.toLowerCase() === 'f') basculer(ici); else if (e.key.toLowerCase() === 'n') basculerNue(); }; addEventListener('keydown', touche);


// Clics rapides : on ne charge que la dernière carte demandée.
const SOURCES = ['cases de départ inventées', 'cases de départ du jeu', 'cases de départ probables'];
async function aller(id) {
  if (!parId.has(id)) return; voulue = id; if (enCours) return; enCours = true;
  try {
    while (voulue !== null) {
      const but = voulue, c = parId.get(but); delete document.body.dataset.carte; $('titre').firstChild.textContent = nomCarte(c); $('titre').lastChild.textContent = 'Chargement…'; remettre(); annoncer(c);
      let r; try { r = await serveur.carte({ id: but }); } catch (e) { if (voulue === but) { voulue = null; $('titre').lastChild.textContent = e.message; $('charge').hidden = true; if (part < 100) rater(e.message); } continue; }
      jeu().carte(r.gdm); r.jouer(); ici = but; pions = r.pions; actif = r.actif; const g = r.gdm.split('|'); terrain = [(g[4] - 1) * 53, (g[5] - 1) * 27]; if (ecran === 'entiere') cadrer(); if (jeu2()?.pret) await suivre2(); if (voulue === but) voulue = null;
      $('titre').lastChild.textContent = c.x + ', ' + c.y + ' · n° ' + c.id + ' · ' + (r.pions.length ? SOURCES[r.source] : 'pas de place pour un combat'); montrerPions(); retenir(); montrerMonde();
      recentes = [ici, ...recentes.filter((i) => i !== ici)].slice(0, 20); ecrireListe('atelier:vues', recentes); montrerEtoile(); lister(); guetter(but, c); if (zone) { coin = 0; coins = 1; montrerTheme(); } else refaireCouleurs();
    }
  } finally { enCours = false; }
}
let debutCarte = 0; function annoncer(c) { debutCarte = performance.now(); $('charge').querySelector('b').textContent = nomCarte(c); $('charge').querySelector('i').style.width = '6%'; $('charge').querySelector('span').textContent = 'Chargement de la carte…'; }
// Suit la carte jusqu'à ce qu'elle soit vraiment dessinée.
async function guetter(but, c) {
  let calme = 0, p = 6, a = 'non', vue = 0;
  for (;;) {
    await pause(80); if (ici !== but || voulue !== null) return; const t = performance.now() - debutCarte, reste = compte.lances - compte.finis; a = jeu()?.affichee?.() ?? 'non'; vue = a === 'non' ? 0 : vue || t; calme = t > 500 && vue && (reste <= 0 || t - vue > 2500) ? calme + 1 : 0; if (calme >= 4) break; // le jeu prend ensuite les cartes voisines : on ne les attend pas
    p = Math.max(p, compte.lances ? 10 + 78 * Math.min(1, compte.finis / Math.max(6, compte.lances)) : Math.min(60, 6 + t / 40)); const texte = t > 60000 ? 'La carte ne s’affiche pas. Essaie-en une autre, ou recharge la page.' : t > 15000 && reste > 0 ? 'Connexion lente, encore un peu…' + poids() : reste > 0 ? `Décor : ${compte.finis} sur ${compte.lances}` + poids() : 'Dessin du style…';
    $('charge').querySelector('i').style.width = p + '%'; $('charge').querySelector('span').textContent = texte; if (part < 100) avancer(88 + p * 0.11, 'Première carte…'); else $('charge').hidden = t < 300; if (t > 60000) { if (part < 100) rater(texte); return; }
  }
  $('charge').hidden = true; document.body.dataset.carte = but; if (part < 100) { avancer(100, 'Prêt !'); $('ouverture').classList.add('parti'); setTimeout(() => { $('ouverture').hidden = true; }, 600); }
  // En haut du chat : les cartes vues, une seule fois chacune. Un clic y ramène.
  ecrire('', true, [[nomCarte(c) + ' [' + ou(c) + ']', () => aller(but), 'Revenir sur cette carte']], 'carte-' + but); if (a === 'officiel') ecrire('Ce style ne peut pas se dessiner sur cette carte : c’est le mode officiel qui est affiché.');
}
function montrerPions() { $('pions').replaceChildren(...pions.map((p) => h('button', { class: 'pion' + (p.libre ? ' libre' : p.camp ? ' bleu' : ''), 'aria-pressed': String(p.id === actif), title: p.libre ? 'Va sur toutes les cases' : 'Va sur les cases de départ de sa couleur', onclick: () => prendrePion(p.id) }, h('i'), p.nom + (p.libre ? ' (libre)' : '')))); }
function prendrePion(id) { actif = id; serveur.pion({ id }); montrerPions(); }
$('relancer').onclick = () => { if (ici) aller(ici); };

// ---------- Carte du monde ----------
const monde = new Monde(cartes, donnees.lieux, BASE + 'jeu/converted/minimap/'), petites = new Map(); let grande = null, trouvees = [];
const nomLieu = (x, y, l, lieux) => x + ', ' + y + (l.length ? ' · ' + nomCarte(l[0]) + (l.length > 1 ? ' (' + l.length + ' cartes)' : '') : '') + (lieux.length ? ' · ' + [...new Set(lieux.map((v) => v.nom))].join(', ') : '') + (l.length || !monde.marquer ? '' : ' · pas encore dans l’atelier');
// La petite, dans le jeu : à la place d'origine de la mini-carte.
function montrerMonde() {
  const c = parId.get(ici), la = c?.place ? c : null;
  for (const j of [jeu(), jeu2()]) {
    const p = j?.carteMonde?.(); if (!p) continue; if (petites.get(j)?.toile !== p.toile) petites.set(j, new Vue(monde, p.toile, { k: 1.35, discret: true, survoler: (x, y, l, lieux) => p.dire(x === null ? '' : nomLieu(x, y, l, lieux)), choisir: (x, y, l) => { if (l.length === 1) aller(l[0].id); else if (l.length) { ouvrirMonde(); choisir(l); } } }));
    const v = petites.get(j); v.ici = la; if (la) v.centrer(la.x, la.y); else v.centrer(0, 0);
  }
  if (grande) grande.ici = la; monde.redessiner();
}
function ouvrirMonde(recherche = '') {
  const c = parId.get(ici); fermerMenus(); if (!$('monde').open) $('monde').showModal();
  grande ??= new Vue(monde, $('monde').querySelector('canvas'), { k: innerWidth < 900 ? 0.8 : 1.1, survoler: (x, y, l, lieux) => { $('monde-nom').textContent = x === null ? '' : nomLieu(x, y, l, lieux); }, choisir: (x, y, l) => { if (l.length === 1) allerMonde(l[0]); else choisir(l, l.length ? '' : `Rien en ${x}, ${y}.` + (monde.marquer ? ' Les cartes de l’atelier sont en jaune.' : '')); } });
  grande.ici = c?.place ? c : null; if (c?.place) grande.centrer(c.x, c.y); $('monde-cherche').value = recherche; chercherMonde();
}
const allerMonde = (c) => { $('monde').close(); aller(c.id); };
const bouton = (c, nom, detail, faire) => h('button', { onclick: faire, onmouseenter: () => { if (c?.place) { grande.survol = [c.x, c.y]; monde.redessiner(); } } }, nom + ' ', h('small', {}, detail));
function choisir(l, vide = '', props = []) { $('monde-choix').hidden = !l.length && !props.length && !vide; $('monde-choix').replaceChildren(...props.map((x) => bouton(parId.get(x.carte), x.nom, x.detail, () => allerMonde(parId.get(x.carte)))), ...l.slice(0, 60).map((c) => bouton(c, nomCarte(c), [ou(c), ...(c.monde ? new Set(lieuxA.get(c.x + ',' + c.y)) : [])].join(' · '), () => allerMonde(c))), ...(vide ? [h('small', {}, vide)] : [])); }
function chercherMonde() { const t = $('monde-cherche').value.trim(), props = t ? proposer(t, false, 6) : [], l = t ? chercher(t) : []; trouvees = props.length ? props.map((x) => parId.get(x.carte)) : l; grande.trouvees = l.length ? l : trouvees; choisir(props.length ? [] : l, t && !props.length && !l.length ? 'Rien trouvé.' : '', props); const but = trouvees.find((c) => c.place); if (but) grande.centrer(but.x, but.y); monde.redessiner(); }
$('monde-cherche').oninput = chercherMonde; $('monde-cherche').onkeydown = (e) => { if (e.key === 'Enter' && trouvees.length) allerMonde(trouvees[0]); };
$('monde-plus').onclick = () => grande.zoomer(1.4); $('monde-moins').onclick = () => grande.zoomer(1 / 1.4); $('monde-ouvrir').onclick = () => ouvrirMonde(); $('monde-fermer').onclick = () => $('monde').close(); addEventListener('resize', () => monde.redessiner());
const sortesLa = new Set(donnees.lieux.map((l) => l[3])); $('monde-sortes').replaceChildren(...Object.entries(donnees.sortes).filter(([k]) => sortesLa.has(+k)).map(([k, n]) => h('label', {}, h('input', { type: 'checkbox', checked: true, onchange: (e) => { if (e.target.checked) monde.cachees.delete(+k); else monde.cachees.add(+k); monde.redessiner(); } }), n)));

// ---------- Le chat du jeu ----------
// En haut, les cartes vues ; en bas, on écrit où aller, l'heure, le temps ou un style. Tout le reste est dit par le perso choisi.
const ecrire = (texte, journal = false, liens = [], cle = '') => { for (const j of [jeu(), jeu2()]) j?.ecrire?.(texte, journal, liens, cle); };
const AIDE = 'Écris où aller : « dj bouftou », « Astrub », « 2,-9 ». Ou bien « nuit », « 14h », « hasard », « favori », « retour ». Sinon, ton perso dit ton message.';
function demander(texte) {
  return proposer(texte).map((x, i, l) => ({ nom: x.nom, detail: x.detail, faire() {
    x.faire(); const d = x.sorte === 'donjon' && salleDe.get(x.carte)?.[0], autres = l.filter((y) => y !== x && y.carte && y.carte !== x.carte).slice(0, 4); if (!x.carte) return;
    const liens = [...(d && d.salles[0] !== x.carte ? [['Première salle', () => aller(d.salles[0])]] : []), ...(d ? d.boss.filter((b) => b[1] !== x.carte).map(([n, id]) => ['Boss : ' + n, () => aller(id)]) : autres.map((y) => [y.nom + ' (' + y.detail + ')', y.faire]))]; ecrire('→ ' + x.nom + (d ? ', ' + x.detail : '') + (liens.length ? (d ? ' :' : '. Ou bien :') : ''), false, liens);
  } }));
}
function commande(texte) { const t = plat(texte); if (texte.trim() === '?' || t === 'aide') return ecrire(AIDE); const l = demander(texte); if (l.length) return l[0].faire(); if (enPlace(texte)) return ecrire('Aucune carte en ' + texte.trim() + '.'); if (texte.trim()) serveur.parler({ texte }); }

// ---------- Comparaison ----------
// Un deuxième jeu à droite, même carte, mêmes persos, autre style. Il n'existe que pendant la comparaison : deux moteurs, c'est deux fois plus lourd.
const nue2 = () => autre === 'style:nue', reglage2 = () => { const [t, k] = [autre.slice(0, 5), autre.slice(6)]; return t === 'theme' ? memoire.themes[+k]?.reglage ?? { style: 'officiel', options: {} } : { style: nue2() ? 'officiel' : k, options: {} }; };
const poser2 = () => { const j = jeu2(); if (j?.pret) { j.regler(completer(reglage2())); j.nue(nue2()); } };
async function suivre2() { try { const r = await serveur.carte({ jeu: 'b', id: ici, comme: 'a' }); jeu2()?.carte(r.gdm); r.jouer(); } catch (e) { dire(e.message, true); } }
function montrerAutres() { $('autre').replaceChildren(...memoire.themes.map((t, i) => h('option', { value: 'theme:' + i }, t.nom)), ...STYLES.map((s) => h('option', { value: 'style:' + s.id }, s.nom + (s.options.length ? ' (de départ)' : ''))), h('option', { value: 'style:nue' }, NUE)); if (![...$('autre').options].some((o) => o.value === autre)) autre = 'style:officiel'; $('autre').value = autre; poser2(); }
$('autre').onchange = (e) => { autre = e.target.value; poser2(); };
$('comparer').onclick = async () => {
  compare2 = !compare2; $('comparer').setAttribute('aria-pressed', String(compare2)); $('jeu2').hidden = $('choix2').hidden = !compare2; cadrer(); if (!compare2) { $('jeu2').src = 'about:blank'; $('charge').hidden = true; return; }
  $('charge').querySelector('b').textContent = 'Deuxième fenêtre'; $('charge').querySelector('span').textContent = 'Ouverture du jeu à droite…'; $('charge').hidden = false; remettre(); montrerAutres(); $('jeu2').src = 'jeu.html?jeu=b';
  while (compare2 && !jeu2()?.pret) { $('charge').querySelector('i').style.width = Math.min(95, 8 + 87 * compte.finis / FICHIERS_OUVERTURE) + '%'; await pause(100); } if (!compare2) return;
  jeu2().seule(seule()); montrerAutres(); serveur.ciel({ jeu: 'b', ciel: ciel ?? 'auto', heure: heure ?? 720 }); if (ici) await suivre2(); $('charge').hidden = true; montrerMonde();
};

// ---------- Captures ----------
// Une belle image à coller dans Discord : une ou plusieurs vues, chacune avec son nom.
const pareil = (a, b) => JSON.stringify(completer(a)) === JSON.stringify(completer(b));
function nomTheme(r) { const t = [...memoire.themes, ...IDEES].find((x) => pareil(x.reglage, r)); if (t) return t.nom; const s = STYLES.find((x) => x.id === r.style) ?? STYLES[0], m = s.options.find((o) => o.id === 'teinte'), v = m && completer(r).options.teinte; return s.nom + (v && v !== m.defaut ? ' · ' + m.choix.find(([k]) => k === v)[1] : ''); }
// Ce qui a été changé dans un style, par rapport à son départ : de quoi le refaire à l'identique.
function detailler(r) { const s = STYLES.find((x) => x.id === r.style), plein = completer(r).options, l = s.options.filter((o) => plein[o.id] !== o.defaut && visible(o, plein)).map((o) => o.nom + ' : ' + (o.choix ? o.choix.find(([k]) => k === plein[o.id])[1] : typeof o.defaut === 'boolean' ? (plein[o.id] ? 'oui' : 'non') : plein[o.id] + (o.unite ?? ''))); return [...(nomTheme(r).startsWith(s.nom) ? [] : ['Base : ' + s.nom]), ...(l.length ? l : s.options.length ? ['Réglages de départ'] : [])]; }
function composer(vues) {
  const seule1 = vues.length === 1, bord = 36, ecart = 28, tete = 104, H = Math.min(seule1 ? 1200 : 760, Math.max(...vues.map((v) => v.image.height))), l = vues.map((v) => Math.round(v.image.width * H / v.image.height)), c = document.createElement('canvas'), g = c.getContext('2d'), police = (t, gras = 700) => gras + ' ' + t + 'px "Trebuchet MS", sans-serif', q = parId.get(ici);
  // Les réglages, à la suite, coupés entre deux et jamais au milieu.
  g.font = police(22, 400); const lignes = vues.map((v, i) => { const x = []; for (const d of v.details ?? []) { const suite = x.length ? x.at(-1) + '   ·   ' + d : d; if (x.length && g.measureText(suite).width < l[i] - 40) x[x.length - 1] = suite; else x.push(d); } return x; }), detail = Math.max(...lignes.map((x) => x.length)), pied = 92 + (detail ? 16 + detail * 32 : 0);
  c.width = l.reduce((a, b) => a + b, 0) + ecart * (vues.length - 1) + 2 * bord; c.height = tete + H + pied + 26;
  // Le fond : la première vue, très floue et assombrie, donc toujours aux couleurs de la carte.
  g.fillStyle = '#0c2a3c'; g.fillRect(0, 0, c.width, c.height); g.save(); g.filter = 'blur(60px) saturate(1.3)'; g.drawImage(vues[0].image, -120, -120, c.width + 240, c.height + 240); g.restore(); g.fillStyle = 'rgb(8 26 38 / .72)'; g.fillRect(0, 0, c.width, c.height);
  // Un texte trop long rapetisse, il ne déborde jamais.
  const ecrire = (t, x, y, taille, max, gras, couleur) => { g.fillStyle = couleur; do g.font = police(taille, gras); while (g.measureText(t).width > max && --taille > 12); g.fillText(t, x, y); return g.measureText(t).width; };
  g.textBaseline = 'middle'; g.textAlign = 'right'; const signe = ecrire(vues.some((v) => v.details) ? (SKIES[ciel]?.name ?? 'Temps normal') + ', ' + hourText(heure ?? 720) + ' · Dofus Retro Forever' : 'Dofus Retro Forever', c.width - bord, 54, 26, c.width * 0.3, 400, '#cfe6ec'); g.textAlign = 'left'; ecrire(nomCarte(q) + '   [' + q.x + ', ' + q.y + ']', bord, 54, 42, c.width - 2 * bord - signe - 40, 700, '#fffaea');
  let x = bord; vues.forEach((v, i) => {
    const nous = v.nous, cadre = () => { g.beginPath(); g.roundRect(x, tete, l[i], H, 18); }; g.save(); g.shadowColor = 'rgb(0 0 0 / .55)'; g.shadowBlur = 30; g.shadowOffsetY = 8; cadre(); g.fillStyle = '#14181a'; g.fill(); g.restore();
    g.save(); cadre(); g.clip(); g.imageSmoothingQuality = 'high'; g.drawImage(v.image, x, tete, l[i], H); g.restore(); cadre(); g.lineWidth = nous ? 5 : 2; g.strokeStyle = nous ? '#ffc83d' : 'rgb(255 255 255 / .4)'; g.stroke();
    g.textAlign = 'center'; ecrire(v.nom[0], x + l[i] / 2, tete + H + 38, 34, l[i] - 20, 700, nous ? '#ffc83d' : '#fff'); ecrire(v.nom[1], x + l[i] / 2, tete + H + 78, 24, l[i] - 20, 400, '#d5e9ee'); lignes[i].forEach((t, n) => ecrire(t, x + l[i] / 2, tete + H + 122 + n * 32, 22, l[i] - 20, 400, '#fffaea')); x += l[i] + ecart;
  }); return c;
}
let cliche = null; const ditCliche = (t) => { $('cliche').querySelector('p').textContent = t; };
async function montrerCliche(vues, sorte) {
  const b = await new Promise((r) => composer(vues).toBlob(r, 'image/png')), q = parId.get(ici), i = $('cliche').querySelector('img'); if (!b) throw new Error('image trop grande'); if (cliche) URL.revokeObjectURL(cliche.adresse);
  cliche = { b, adresse: URL.createObjectURL(b), nom: 'atelier-tactique-' + sansAccent(q.sous).replace(/[^a-z0-9]+/g, '-') + '-' + q.id + '-' + sorte + '.png' }; i.src = cliche.adresse; ditCliche('Prête à partager.'); $('cliche').showModal();
}
// Le choix des maps à photographier : au départ, la map à nu, le mode du jeu, puis le style affiché. Retenu d'une fois sur l'autre, dans ce navigateur.
const compo = (() => { let x = {}; try { x = JSON.parse(localStorage.getItem('atelier:image')) ?? {}; } catch {} return { n: [1, 2, 3].includes(x.n) ? x.n : 3, choix: [0, 1, 2].map((i) => (typeof x.choix?.[i] === 'string' ? x.choix[i] : ['nue', 'style:officiel', 'ici'][i])), reglages: x.reglages === true }; })();
const ditCompo = (t, rouge = false) => { $('compo-dit').textContent = t; $('compo-dit').classList.toggle('rouge', rouge); };
// Chaque choix du menu devient un réglage complet, ou « nue ».
function lireChoix(k) { const [sorte, n] = [k.split(':')[0], k.slice(k.indexOf(':') + 1)]; if (k === 'ici') return nue ? 'nue' : reglage; if (sorte === 'theme') return memoire.themes.find((t) => t.nom === n)?.reglage; if (sorte === 'idee') return IDEES.find((t) => t.nom === n)?.reglage; return k === 'nue' ? 'nue' : STYLES.some((s) => s.id === n) ? { style: n, options: {} } : undefined; }
function montrerCompo() {
  for (const r of $('compo-n').querySelectorAll('input')) { r.checked = +r.value === compo.n; r.onchange = () => { compo.n = +r.value; montrerCompo(); }; } $('compo-reglages').checked = compo.reglages;
  const groupe = (nom, l) => (l.length ? h('optgroup', { label: nom }, l.map(([k, n]) => h('option', { value: k }, n))) : null);
  $('compo-choix').replaceChildren(...Array.from({ length: compo.n }, (_, i) => { if (!lireChoix(compo.choix[i])) compo.choix[i] = 'ici'; const s = h('select', { onchange: (e) => { compo.choix[i] = e.target.value; } }, h('option', { value: 'ici' }, 'Le style affiché (' + (nue ? NUE : nomTheme(reglage)) + ')'), groupe('Mes styles', memoire.themes.map((t) => ['theme:' + t.nom, t.nom])), groupe('Styles', [...STYLES.map((x) => ['style:' + x.id, x.nom]), ['nue', NUE]]), groupe('Idées toutes prêtes', IDEES.map((t) => ['idee:' + t.nom, t.nom]))); s.value = compo.choix[i]; return h('label', {}, 'Map ' + (i + 1), s); }));
}
$('photo').onclick = () => { if (!ici || enCours) return dire('Attends que la carte soit affichée.', true); fermerMenus(); ditCompo(''); montrerCompo(); $('compo').showModal(); };
$('compo-fermer').onclick = () => $('compo').close(); $('compo-reglages').onchange = (e) => { compo.reglages = e.target.checked; };
$('compo').querySelector('form').onsubmit = async (e) => {
  e.preventDefault(); if ($('compo-ok').disabled) return; $('compo-ok').disabled = true; ditCompo(compo.n > 1 ? 'Je prends les ' + compo.n + ' maps, quelques secondes…' : 'Je prends la map…'); try { localStorage.setItem('atelier:image', JSON.stringify(compo)); } catch {}
  try {
    const la = ici, l = compo.choix.slice(0, compo.n).map((k) => lireChoix(k)), images = await jeu().vues(l.map((r) => (r === 'nue' ? r : completer(r))), compo.n > 1); if (ici !== la || enCours) throw new Error('la carte a changé pendant les photos');
    const nous = l.filter((r) => r !== 'nue' && r.style !== 'officiel').length; await montrerCliche(l.map((r, i) => ({ image: images[i], nous: r !== 'nue' && r.style !== 'officiel', nom: r === 'nue' ? [NUE, 'Sans mode tactique'] : r.style === 'officiel' ? ['Mode tactique officiel', 'Celui du jeu'] : nous > 1 ? [nomTheme(r), 'Atelier tactique'] : ['Atelier tactique', nomTheme(r)], details: compo.reglages ? (r === 'nue' ? [] : detailler(r)) : null })), compo.n + (compo.n > 1 ? '-maps' : '-map')); $('compo').close();
  } catch (x) { ditCompo('Screenshot raté : ' + x.message, true); } $('compo-ok').disabled = false;
};
$('refaire').onclick = () => { $('cliche').close(); $('photo').onclick(); };
$('copier').onclick = async () => { try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': cliche.b })]); ditCliche('Copiée : colle-la dans Discord avec Ctrl + V.'); } catch (e) { ditCliche('Copie refusée par le navigateur : utilise Enregistrer. (' + e.message + ')'); } };
$('enregistrer').onclick = () => { h('a', { href: cliche.adresse, download: cliche.nom }).click(); ditCliche('Enregistrée dans tes téléchargements : ' + cliche.nom); };
$('fermer').onclick = () => $('cliche').close();

// ---------- Forme de l'écran ----------
// Le jeu est dessiné à la taille d'une vraie fenêtre, puis réduit d'un bloc pour tenir ici : c'est lui qui cadre sa carte, comme en vrai, et rien n'est jamais étiré.
// « Par défaut » : une page de navigateur agrandie sur un écran 2560 × 1440. Le deuxième nombre : la carte seule, sans l'interface du jeu.
const ECRANS = { '2k': ['Par défaut', [2560, 1305]], remplir: ['Remplir l’espace', null], '2kcarte': ['Carte seule', [2097, 1010], true], entiere: ['Carte seule, en entier', null, true], '1080p': ['Large (16:9)', [1920, 1080]], '2kplein': ['Très grand (2560 × 1440)', [2560, 1440]], '16:10': ['16:10', [1920, 1200]], '4:3': ['4:3', [1600, 1200]], '21:9': ['Ultra-large (21:9)', [3440, 1440]], libre: ['À ma taille…', null] };
const garde = (() => { try { return JSON.parse(localStorage.getItem('atelier:ecran')) ?? {}; } catch { return {}; } })(), borne = (v, d) => (v >= 400 && v <= 5120 ? Math.round(v) : d);
let ecran = Object.hasOwn(ECRANS, garde.ecran) ? garde.ecran : innerWidth < 900 ? '2kcarte' : '2k', libre = [borne(garde.libre?.[0], 1600), borne(garde.libre?.[1], 900)], terrain = [742, 432]; const seule = () => !!ECRANS[ecran][2];
function cadrer() {
  const v = $('vue').getBoundingClientRect(), large = compare2 ? v.width / 2 : v.width, [L, H] = ecran === 'libre' ? libre : ecran === 'remplir' ? [2560, Math.round(2560 * Math.max(0.45, Math.min(0.75, v.height / large)))] : ecran === 'entiere' ? [1600, Math.round(1600 * terrain[1] / terrain[0])] : ECRANS[ecran][1], k = Math.min(large / L, v.height / H);
  for (const [i, n] of [$('jeu'), $('jeu2')].entries()) Object.assign(n.style, { width: L + 'px', height: H + 'px', transform: `translate(${i * large + (large - L * k) / 2}px,${(v.height - H * k) / 2}px) scale(${k})` });
  $('libre').hidden = ecran !== 'libre';
  // « Map à nu / Mon style » : à droite, posé sur la bande sombre sous le jeu ; sans bande, au bout de la ligne des persos. Il ne change jamais la taille du jeu.
  const b = $('bascule'), bande = (v.height - H * k) / 2, sous = bande >= 38 || innerWidth < 900 || document.body.classList.contains('grand'), maison = sous ? $('vue') : $('pions').parentElement; if (b.parentElement !== maison) maison.append(b); b.style.bottom = sous ? Math.max(4, (bande - b.offsetHeight) / 2) + 'px' : '';
}
function choisirEcran() { cadrer(); for (const j of [jeu(), jeu2()]) j?.seule?.(seule()); try { localStorage.setItem('atelier:ecran', JSON.stringify({ ecran, libre })); } catch {} }
$('ecran').append(...Object.entries(ECRANS).map(([k, [n]]) => h('option', { value: k }, n))); $('ecran').value = ecran; $('ecran').onchange = (e) => { ecran = e.target.value; choisirEcran(); };
[$('large'), $('haut')].forEach((n, i) => { n.value = libre[i]; n.onchange = () => { libre[i] = borne(+n.value, libre[i]); n.value = libre[i]; choisirEcran(); }; });
$('grand').onclick = () => { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen().catch((e) => dire(e.message, true)); };
document.onfullscreenchange = () => { const oui = !!document.fullscreenElement; document.body.classList.toggle('grand', oui); $('grand').lastChild.textContent = oui ? 'Quitter le plein écran' : 'Plein écran'; fermerMenus(); $('grand').setAttribute('aria-pressed', String(oui)); cadrer(); };
new ResizeObserver(cadrer).observe($('vue')); cadrer();

// ---------- Heure et météo ----------
const changerCiel = (x) => { const r = serveur.ciel(x); if (compare2) serveur.ciel({ ...x, jeu: 'b' }); ciel = r.kind; heure = r.hour; montrerCiels(); retenir(); };
let attenteHeure = 0;
function montrerCiels() {
  const m = heure ?? 720, sortie = h('output', {}, hourText(m)), eau = !nue && STYLES.find((s) => s.id === reglage.style)?.options.find((o) => o.id === 'flaques'), v = eau && completer(reglage).options.flaques, niveau = h('output', {}, v + ' %');
  $('ciels').replaceChildren(h('b', {}, 'Météo'), h('button', { 'aria-pressed': String(!ciel), onclick: () => changerCiel({ ciel: 'auto' }) }, 'Normal'), ...Object.entries(SKIES).map(([k, s]) => h('button', { 'aria-pressed': String(ciel === k), onclick: () => changerCiel({ ciel: k }) }, s.icon + ' ' + s.name)),
    h('span', { class: 'curseurs' }, h('label', {}, 'Heure', h('input', { type: 'range', min: 0, max: 1439, step: 15, value: m, oninput: (e) => { sortie.textContent = hourText(+e.target.value); clearTimeout(attenteHeure); const x = +e.target.value; attenteHeure = setTimeout(() => changerCiel({ heure: x }), 150); } }), sortie),
    eau ? h('label', { title: eau.aide }, 'Flaques', h('input', { id: 'flaques', type: 'range', min: eau.min, max: eau.max, step: eau.pas, value: v, oninput: (e) => { niveau.textContent = e.target.value + ' %'; changer(avec('flaques', Number(e.target.value)), false); } }), niveau) : null));
}

// ---------- Style ----------
// Le bouton toujours visible en bas : la map à nu, ou le style avec ses réglages du moment.
const montrerBascule = () => { [...$('bascule').children].forEach((n, i) => n.classList.toggle('la', nue === (i === 0))); $('bascule').setAttribute('aria-label', nue ? 'Map à nu affichée. Passer à mon style' : 'Mon style affiché. Passer à la map à nu'); }, basculerNue = () => changer(reglage, true, !nue);
$('bascule').onclick = basculerNue; montrerBascule();
const appliquer = () => { montrerBascule(); jeu()?.regler?.(completer(reglage)); if (jeu()?.pret) jeu().nue(nue); $('utiliser').disabled = $('garder').querySelector('button').disabled = nue; dire(''); retenir(); };
function changer(x, redessiner = true, nu = false) { reglage = x; nue = nu; appliquer(); if (redessiner) { montrerTheme(); montrerCiels(); } else { clearTimeout(attenteCouleurs); attenteCouleurs = setTimeout(refaireCouleurs, 700); } }
const avec = (id, v) => ({ ...reglage, options: { ...reglage.options, [reglage.style]: { ...reglage.options[reglage.style], [id]: v } } }), replies = new Set((() => { try { return JSON.parse(localStorage.getItem('atelier:replies')) ?? []; } catch { return []; } })()); // groupes repliés ou dépliés à la main
function pliable(cle, nom, ouvert, contenu, sorte = 'volet') { const d = h('details', { class: sorte, 'data-g': nom, open: ouvert !== replies.has(cle), ontoggle: () => { if (d.open === ouvert) replies.delete(cle); else replies.add(cle); try { localStorage.setItem('atelier:replies', JSON.stringify([...replies])); } catch {} } }, h('summary', {}, nom), contenu); return d; }
// Un réglage et son aide. faire : ce qui change le style, avec ou sans redessin du panneau.
function ligneReglage(o, plein, style, faire = changer) {
  const id = 'o-' + o.id, v = plein[o.id], aide = o.aide && h('small', {}, o.aide);
  if (o.choix) return h('div', { class: 'reglage' }, h('label', { for: id }, o.nom), (() => { const s = h('select', { id, onchange: (e) => faire(avec(o.id, e.target.value), style.options.some((x) => x.si?.id === o.id)) }, o.choix.map(([k, n]) => h('option', { value: k }, n))); s.value = v; return s; })(), aide);
  if (typeof o.defaut === 'boolean') return h('div', { class: 'reglage' }, h('label', { style: 'justify-content:flex-start' }, h('input', { id, type: 'checkbox', checked: v, onchange: (e) => faire(avec(o.id, e.target.checked), false) }), o.nom), aide);
  const s = h('output', {}, v + (o.unite ?? '')), n = h('input', { id, class: o.arc ? 'arc' : null, type: 'range', min: o.min, max: o.max, step: o.pas, oninput: (e) => { s.textContent = e.target.value + (o.unite ?? ''); faire(avec(o.id, Number(e.target.value)), false); } }); n.value = v; return h('div', { class: 'reglage' }, h('label', { for: id }, o.nom, s), n, aide);
}
function montrerTheme() {
  const style = STYLES.find((s) => s.id === reglage.style) ?? STYLES[0], plein = completer(reglage).options, bords = !nue && aBords(style), couleurs = !nue && aCouleurs(style); if (zone && !nue) return montrerBords(style, plein); zone = false;
  const haut = $('reglages').scrollTop, foyer = document.activeElement?.id;
  const options = nue ? [] : style.options.filter((o) => o.id !== 'flaques' && o.groupe !== COULEURS_MAP && !(bords && DU_BORD.has(o.id)) && visible(o, plein)); // les flaques sont avec la météo, les couleurs de la map tout en haut, les bords dans leur zone
  const teintes = couleurs && style.options.find((o) => o.id === 'renduForce');
  $('reglages').replaceChildren(couleurs ? h('section', { id: 'couleurs' }, h('h2', {}, COULEURS_MAP), h('small', {}, plein.rendu === 'aucun' ? 'Cinq techniques, calculées pour chaque map. Clique pour essayer.' : RENDUS.find(([k]) => k === plein.rendu).slice(1).join(' : ')), vignettesCouleurs(), visible(teintes, plein) && ligneReglage(teintes, plein, style)) : '', bords ? h('div', {}, h('button', { id: 'vers-bords', class: 'large', onclick: () => { zone = true; variations = null; passe.length = 0; montrerTheme(); $('reglages').scrollTop = 0; } }, h('b', {}, 'Travailler les bords'), h('small', {}, 'Des bords tout prêts en images, et tous leurs réglages.'))) : '', h('section', {}, h('h2', {}, 'Style'), h('div', { class: 'styles', role: 'radiogroup', 'aria-label': 'Style' }, STYLES.map((s) => h('label', {}, h('input', { id: 's-' + s.id, type: 'radio', name: 'style', checked: !nue && s.id === style.id, onchange: () => changer({ ...reglage, style: s.id }) }), h('span', {}, s.nom), h('small', {}, s.aide))), h('label', {}, h('input', { id: 's-nue', type: 'radio', name: 'style', checked: nue, onchange: () => changer(reglage, true, true) }), h('span', {}, NUE), h('small', {}, 'La carte comme en dehors des combats, sans aucun mode tactique.')))),
    h('section', {}, h('h2', {}, 'Idées toutes prêtes'), [...grouper(IDEES, (t) => t.groupe)].map(([g, l], i) => pliable('idees:' + g, g, i < 3, h('div', { class: 'idees' }, l.map((t) => h('button', { 'aria-pressed': String(!nue && pareil(t.reglage, reglage)), onclick: () => changer({ style: t.reglage.style, options: { ...reglage.options, ...structuredClone(t.reglage.options) } }) }, t.nom)))))),
    ...(options.length ? [h('section', {}, h('h2', {}, 'Régler les détails'), h('div', { class: 'groupes' }, [...new Set(options.map((o) => o.groupe))].map((g) => pliable(g, g, true, h('div', {}, options.filter((o) => o.groupe === g).map((o) => ligneReglage(o, plein, style))), 'groupe')))), h('button', { onclick: () => changer({ ...reglage, options: { ...reglage.options, [style.id]: {} } }) }, 'Remettre ce style comme au départ')] : []));
  $('reglages').scrollTop = haut; if (foyer) $(foyer)?.focus({ preventScroll: true }); peindreVignettes();
}
// « Couleurs de la map » : la même carte avec chaque technique. En choisir une retire la couleur fixe, qui les cacherait.
let attenteCouleurs; const aCouleurs = (s) => s.options.some((o) => o.id === 'rendu');
function vignettesCouleurs() {
  const plein = completer(reglage).options, pris = new Set(), carte = carteEnCouleurs(plein), autre = (k) => ({ rendu: k, ...(carte || k === 'aucun' ? {} : { teinte: 'carte' }) });
  return h('div', { class: 'vignettes' }, RENDUS.map(([k, nom, aide]) => uneVignette('r-' + k, nom, aide, avecBord(autre(k)), 0, plein.rendu === k && (carte || k === 'aucun'), () => changer(avecBord(autre(k))), pris)));
}
function refaireCouleurs() { const l = $('couleurs')?.querySelector('.vignettes'); if (!l) return; const foyer = l.contains(document.activeElement) && document.activeElement.id; l.replaceWith(vignettesCouleurs()); if (foyer) $(foyer)?.focus({ preventScroll: true }); peindreVignettes(); }
// Un bouton avec son image, gardée d'une fois sur l'autre. pris : les images déjà placées, une image ne peut pas être à deux endroits.
function uneVignette(id, nom, aide, x, ou, choisie, choisir, pris) {
  const r = completer(x), cle = ici + '|' + ou + '|' + JSON.stringify(r); let c = images.get(cle); if (!c || pris.has(cle)) { c = document.createElement('canvas'); c.width = 424; c.height = 248; c.attente = { cle, r, ou }; } pris.add(cle);
  return h('button', { id, class: 'vignette', title: aide, 'aria-pressed': String(choisie), onclick: choisir }, c, h('span', {}, nom));
}
// La zone « Bords » : elle prend la place des réglages, à droite. Seul le bord change, le reste du style ne bouge pas.
const DU_BORD = new Set(REGLAGES_BORD.flatMap(([, l]) => l)), aBords = (s) => s.options.some((o) => o.id === 'fondu'), avecBord = (b) => ({ ...reglage, options: { ...reglage.options, [reglage.style]: { ...reglage.options[reglage.style], ...b } } }), memeBord = (b, plein) => Object.entries(b).every(([k, v]) => plein[k] === v);
let zone = false, coin = 0, coins = 1, variations = null, tirage = Date.now() % 1000, geste = 0, tourVignettes = 0; const passe = [], images = new Map();
// Des cousins du bord affiché, du plus proche au plus osé. Les cases du bord y restent toujours lisibles.
function cousins(style, plein) {
  let n = (tirage += 7) * 2654435761 >>> 0; const r = () => { n = Math.imul(n ^ n >>> 15, n | 1); n ^= n + Math.imul(n ^ n >>> 7, n | 61); return ((n ^ n >>> 14) >>> 0) / 4294967296; }, l = style.options.filter((o) => DU_BORD.has(o.id) && !o.choix && visible(o, plein)), forts = new Set(['bordLoin', 'bordDehors', 'bordSemis', 'bordGarde']), rares = new Set(['halo', 'brume', 'bordEclats', 'bordTrait', 'bordParCase']);
  return Array.from({ length: 6 }, (_, i) => { const b = { fondu: plein.fondu }; for (const o of l) { let v = plein[o.id]; if (r() < (forts.has(o.id) ? 0.85 : rares.has(o.id) ? 0.15 + 0.05 * i : 0.5)) v += (r() * 2 - 1) * (0.2 + 0.07 * i) * (o.max - o.min); v = Math.max(o.id === 'bordCases' ? 60 : o.min, Math.min(o.max, Math.round(v / o.pas) * o.pas)); b[o.id] = v; } return b; });
}
function changerBord(x, redessiner = true) { if (Date.now() - geste > 900) { passe.push(reglage); if (passe.length > 40) passe.shift(); $('bords-annuler').disabled = false; } geste = Date.now(); changer(x, redessiner); if (!redessiner) marquerBords(); }
const marquerBords = () => { const plein = completer(reglage).options; for (const b of $('reglages').querySelectorAll('.vignette')) b.setAttribute('aria-pressed', String(memeBord(b.bord, plein))); };
function montrerBords(style, plein) {
  const dedans = aBords(style), haut = $('reglages').scrollTop, foyer = document.activeElement?.id, pris = new Set(), retour = h('button', { id: 'bords-retour', onclick: () => { zone = false; tourVignettes++; montrerTheme(); $('reglages').scrollTop = 0; $('vers-bords')?.focus(); } }, '◀ Tous les réglages');
  if (!dedans) return $('reglages').replaceChildren(retour, h('h2', {}, 'Travailler les bords'), h('p', { class: 'doux' }, 'Le style « ' + style.nom + ' » a son propre bord. Cette zone sert aux carreaux.'), h('button', { class: 'fort', onclick: () => changer(structuredClone(STYLE_DEPART)) }, 'Prendre le style de l’atelier'));
  variations ??= cousins(style, plein);
  const une = (id, nom, aide, b, choisir) => { const n = uneVignette(id, nom, aide, avecBord(b), coin, memeBord(b, plein), choisir, pris); n.bord = b; return n; };
  const groupes = [...grouper(BORDS, (b) => b.groupe)].map(([g, l], i) => { const d = pliable('bords:' + g, g, i === 0, h('div', { class: 'vignettes' }, l.map((b) => une('b-' + BORDS.indexOf(b), b.nom, b.aide, b.bord, () => { variations = null; changerBord(avecBord(b.bord)); })))); d.addEventListener('toggle', peindreVignettes); return d; });
  $('reglages').replaceChildren(h('div', { class: 'ligne tete-bords' }, retour, h('button', { id: 'bords-annuler', disabled: !passe.length, title: 'Revenir au bord d’avant', onclick: () => { const x = passe.pop(); if (x) { geste = 0; changer(x); } } }, 'Annuler')), h('div', {}, h('h2', {}, 'Travailler les bords'), h('small', {}, 'Seul le bord change, le reste de ton style ne bouge pas. Les images montrent un coin de cette carte.')),
    h('button', { id: 'bords-coin', onclick: () => { coin = (coin + 1) % coins; montrerTheme(); } }, 'Voir un autre coin de la carte'), ...groupes,
    h('section', {}, h('h2', {}, 'Variations autour de ce bord'), h('div', { class: 'vignettes' }, variations.map((b, i) => une('v-' + i, ['Très proche', 'Proche', 'Différent', 'Plus différent', 'Osé', 'Très osé'][i], 'Un cousin du bord affiché', b, () => changerBord(avecBord(b))))), h('button', { id: 'bords-autres', class: 'large', onclick: () => { variations = null; montrerTheme(); } }, 'D’autres variations')),
    h('section', {}, h('h2', {}, 'Régler ce bord'), h('div', { class: 'groupes' }, REGLAGES_BORD.map(([g, ids]) => [g, ids.map((id) => style.options.find((o) => o.id === id)).filter((o) => o && visible(o, plein))]).filter(([, l]) => l.length).map(([g, l]) => { const d = pliable('bord:' + g, g, true, h('div', {}, l.map((o) => ligneReglage(o, plein, style, changerBord))), 'groupe'); d.dataset.g = 'Bord'; return d; }))));
  $('reglages').scrollTop = haut; if (foyer) $(foyer)?.focus({ preventScroll: true }); peindreVignettes();
}
// Les vignettes se dessinent une par une, quand la carte est posée et que personne ne touche aux réglages : le jeu reste fluide.
async function peindreVignettes() {
  const moi = ++tourVignettes, la = () => moi === tourVignettes; await pause(60); let rate = 0;
  while (la()) {
    const c = [...$('reglages').querySelectorAll('.vignette canvas')].find((n) => n.attente && n.offsetParent); if (!c) return; if (enCours || Date.now() - geste < 500 || document.hidden || !jeu()?.pret || jeu().affichee() !== 'oui') { await pause(150); continue; }
    let v = null; try { v = jeu().vignette(c.attente.r, c.attente.ou); } catch {} if (!v) { if (++rate > 20) return; await pause(200); continue; } coins = v.coins; c.getContext('2d').drawImage(v.c, 0, 0, c.width, c.height); images.set(c.attente.cle, c); c.attente = null; if (images.size > 70) images.delete(images.keys().next().value); await pause(40);
  }
}
const montrerThemes = () => { $('themes').replaceChildren(...memoire.themes.map((t, i) => h('div', { class: 'ligne' }, h('button', { title: 'Essayer ce style', onclick: () => changer(structuredClone(t.reglage)) }, t.nom), h('button', { 'aria-label': 'Effacer ' + t.nom, title: 'Effacer', onclick: () => { if (confirm('Effacer le style « ' + t.nom + ' » ?')) { memoire.themes.splice(i, 1); garder(); montrerThemes(); } } }, '×')))); montrerAutres(); };
$('garder').onsubmit = (e) => { e.preventDefault(); const nom = $('nom').value.trim(); if (!nom) return; const t = { nom, reglage: structuredClone(reglage) }, i = memoire.themes.findIndex((x) => x.nom === nom); if (i < 0) memoire.themes.push(t); else memoire.themes[i] = t; $('nom').value = ''; garder(); montrerThemes(); dire('« ' + nom + ' » est gardé dans ce navigateur.'); };
$('utiliser').onclick = async () => { $('utiliser').disabled = true; try { const r = await fetch(BASE + 'local/utiliser', { method: 'POST', headers: { 'X-Atelier': '1' }, body: JSON.stringify(reglage) }); if (!r.ok) throw new Error((await r.json().catch(() => ({}))).erreur ?? 'refusé'); dire('C’est fait : ce style est maintenant celui du jeu.'); } catch (e) { dire('Pas enregistré : ' + e.message, true); } $('utiliser').disabled = false; };


// ---------- Ouverture ----------
for (const b of document.querySelectorAll('nav button')) b.onclick = () => { document.body.dataset.onglet = b.dataset.vers; for (const x of document.querySelectorAll('nav button')) x.setAttribute('aria-pressed', String(x === b)); }; document.querySelector('nav [data-vers=reglages]').setAttribute('aria-pressed', 'true');
$('aide-ouvrir').onclick = () => $('aide').showModal(); $('aide-fermer').onclick = () => $('aide').close(); for (const d of document.querySelectorAll('dialog')) d.addEventListener('click', (e) => { if (e.target === d) d.close(); }); $('utiliser').hidden = !donnees.local;
{ const k = lien.get('ciel'), m = Number(lien.get('heure')), depart = k === 'auto' || SKIES[k] ? { ciel: k, heure: Number.isFinite(m) && lien.has('heure') ? m : undefined } : MIDI, r = serveur.ciel(depart); ciel = r.kind; heure = r.hour; }
// Le jeu, dans sa fenêtre, parle à la page par ici. toucher : une case sous la souris ou le doigt.
window.atelierPage = { serveur, commande, proposer: demander, touche, verifierMaj, version: VERSION, nombre: cartes.length, ouvrirMonde: () => ouvrirMonde(), toucher(nom, cellule, traine) { const p = !traine && pions.find((x) => x.cellule === cellule); if (p) { if (p.id !== actif) prendrePion(p.id); return; } if (!serveur.aller({ jeu: nom, cellule }) && !traine) dire(pions.find((x) => x.id === actif)?.libre ? 'Cette case est prise.' : 'Ce perso va seulement sur les cases de départ de sa couleur.'); else dire(''); } };
montrerTheme(); montrerThemes(); montrerCiels(); lister(); avancer(6, 'Préparation du jeu…');
try { const r = await navigator.serviceWorker.register(BASE + 'sw.js?v=' + VERSION, { updateViaCache: 'none' }), n = r.installing ?? r.waiting;
  if (n) await Promise.race([pause(8000), new Promise((bien) => { const voir = () => { if (['activated', 'redundant'].includes(n.state)) bien(); }; n.onstatechange = voir; voir(); })]); await navigator.serviceWorker.ready; // le jeu attend le sw.js de cette version, pas celui d'avant
  } catch (e) { rater('Ce navigateur bloque l’atelier (' + e.message + '). Essaie dans une fenêtre normale, pas privée.'); throw e; }
$('jeu').src = 'jeu.html?jeu=a'; const debut = performance.now();
while (!jeu()?.pret) { await pause(100); const t = performance.now() - debut; avancer(8 + 78 * Math.min(1, compte.finis / FICHIERS_OUVERTURE), 'Téléchargement du jeu' + poids() + ' ·'); if (t > 90000 && compte.finis === compte.lances) { rater('Le jeu ne s’ouvre pas. Réessaie, ou change de navigateur.'); throw new Error('jeu pas prêt'); } }
avancer(88, 'Première carte…'); jeu().seule(seule()); appliquer(); const demandee = Number(lien.get('carte')); await aller(parId.has(demandee) ? demandee : parId.has(DEPART) ? DEPART : cartes[0].id);
ecrire('Bienvenue dans l’atelier ! ' + AIDE);
if (neuve) proposerMaj(neuve); else if (majTentee() === VERSION) { ecrire('Atelier mis à jour : version ' + VERSION + '.'); try { sessionStorage.removeItem('atelier:maj'); } catch {} }
