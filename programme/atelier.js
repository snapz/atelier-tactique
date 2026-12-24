// Page de l'atelier : choisir une carte, régler le thème, bouger les pions. Le dessin est celui du vrai jeu, dans la fenêtre du milieu.
import { IDEES, STYLES, completer } from '/atelier/tactique.mjs';
import { SKIES, hourText } from '/atelier/meteo.mjs';

const $ = (id) => document.getElementById(id), jeu = () => $('jeu').contentWindow.atelier, jeu2 = () => (compare2 ? $('jeu2').contentWindow.atelier : null);
let compare2 = false, autre = 'style:officiel';
const h = (nom, props, ...enfants) => { const n = document.createElement(nom); for (const [k, v] of Object.entries(props ?? {})) if (k.startsWith('on') || ['checked', 'value', 'disabled', 'className', 'textContent'].includes(k)) n[k] = v; else if (v !== null && v !== undefined && v !== false) n.setAttribute(k, v === true ? '' : v); n.append(...enfants.flat().filter((x) => x !== null && x !== undefined && x !== false)); return n; };
const dire = (texte, rouge = false) => { $('dit').textContent = texte; $('dit').className = rouge ? 'rouge' : 'doux'; };
const faire = async (quoi, x) => { const r = await fetch('/atelier/' + quoi, { method: 'POST', headers: { 'X-Atelier': '1' }, body: JSON.stringify(x) }).catch(() => { throw new Error('L’atelier est arrêté : recharge la page (F5).'); }), d = await r.json(); if (!r.ok) throw new Error(d.erreur); return d; };
const sansAccent = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(), nb = (n) => n.toLocaleString('fr-FR');

const donnees = await (await fetch('/atelier/cartes')).json(), { memoire } = donnees, favoris = new Set(memoire.favoris);
let reglage = donnees.reglage ?? { style: 'fondu', options: {} }, ici = null, voulue = null, enCours = false, pions = [], actif = 1, ciel = null, heure = null;

// ---------- Cartes ----------
const noms = (z) => { const m = /^(.*?) \((.*)\)$/.exec(donnees.zones[z] ?? ''); return m ? [m[1], m[2]] : [donnees.zones[z] || donnees.sousZones[z] || 'Sans nom', donnees.sousZones[z] || donnees.zones[z] || 'Sans nom']; };
const cartes = donnees.cartes.map(([id, x, y, z, dehors, connus]) => { const [zone, sous] = noms(z); return { id, x, y, dehors, connus, zone: dehors ? zone : 'Donjons et intérieurs', sous: dehors ? sous : zone === sous ? zone : zone + ', ' + sous, texte: sansAccent(zone + ' ' + sous) }; });
const compare = new Intl.Collator('fr').compare; cartes.sort((a, b) => b.dehors - a.dehors || compare(a.zone, b.zone) || compare(a.sous, b.sous) || a.x - b.x || a.y - b.y || a.id - b.id);
const parId = new Map(cartes.map((c) => [c.id, c])); let montrees = cartes; const ouverts = new Set();
const ligne = (c) => h('div', { class: 'carte' + (c.id === ici ? ' ici' : ''), 'data-id': c.id }, h('button', { class: 'aller', onclick: () => aller(c.id) }, h('span', {}, c.x + ', ' + c.y + (c.connus === 1 ? ' ⚔' : c.connus === 2 ? ' 🔎' : '')), h('small', {}, 'n° ' + c.id)),
  h('button', { class: 'etoile', 'aria-label': 'Favori', 'aria-pressed': null, title: 'Favori', onclick: () => { if (!favoris.delete(c.id)) favoris.add(c.id); garder(); lister(); } }, favoris.has(c.id) ? '★' : '☆'));
const grouper = (l, cle) => { const m = new Map(); for (const c of l) { const k = cle(c); if (!m.has(k)) m.set(k, []); m.get(k).push(c); } return m; };
// Un groupe n'est rempli que quand on l'ouvre : 9 237 lignes d'un coup rendraient la page lourde.
function groupe(cle, nom, l, remplir) { const d = h('details', {}, h('summary', {}, nom + ' ', h('small', {}, nb(l.length)))), emplir = () => { if (d.open && d.children.length === 1) d.append(...remplir()); }; d.ontoggle = () => { if (d.open) ouverts.add(cle); else ouverts.delete(cle); emplir(); }; if (ouverts.has(cle)) { d.open = true; emplir(); } return d; }
function lister() {
  const t = sansAccent($('cherche').value.trim()), xy = /^(-?\d+)\s*[,; ]\s*(-?\d+)$/.exec(t), base = $('connus').checked ? cartes.filter((c) => c.connus) : cartes;
  montrees = !t ? base : base.filter((c) => (xy ? c.x === +xy[1] && c.y === +xy[2] : /^\d+$/.test(t) ? String(c.id) === t : c.texte.includes(t)));
  const plat = t && montrees.length <= 60, fav = base.filter((c) => favoris.has(c.id)), n = [];
  if (!t && fav.length) n.push(groupe('*', '★ Favoris', fav, () => fav.map(ligne)));
  if (!montrees.length) n.push(h('p', { class: 'doux', style: 'padding:0 .8rem' }, 'Aucune carte trouvée.'));
  else if (plat) for (const c of montrees) n.push(h('div', { class: 'plat' }, h('small', { style: 'padding:.3rem .8rem 0;display:block' }, c.zone === c.sous ? c.zone : c.zone + ' · ' + c.sous), ligne(c)));
  else for (const [z, l] of grouper(montrees, (c) => c.zone)) n.push(groupe(z, z, l, () => [...grouper(l, (c) => c.sous)].map(([s, m]) => groupe(z + '|' + s, s, m, () => m.map(ligne)))));
  $('liste').replaceChildren(...n);
}
const garder = () => faire('memoire', { favoris: [...favoris], themes: memoire.themes }).catch((e) => dire(e.message, true));
$('cherche').oninput = lister; $('connus').onchange = lister;
const pas = (n) => { if (!montrees.length) return; const i = montrees.findIndex((c) => c.id === (voulue ?? ici)); aller(montrees[i < 0 ? 0 : (i + n + montrees.length) % montrees.length].id); };
$('avant').onclick = () => pas(-1); $('apres').onclick = () => pas(1); $('hasard').onclick = () => { if (montrees.length) aller(montrees[Math.floor(Math.random() * montrees.length)].id); };
addEventListener('keydown', (e) => { if (/^(INPUT|SELECT)$/.test(e.target.tagName) || e.ctrlKey || e.altKey) return; if (e.key === 'ArrowLeft') pas(-1); else if (e.key === 'ArrowRight') pas(1); });

// Clics rapides : on ne charge que la dernière carte demandée.
async function aller(id) {
  voulue = id; if (enCours) return; enCours = true;
  try {
    while (voulue !== null) {
      const but = voulue, c = parId.get(but); $('titre').firstChild.textContent = c.zone === c.sous ? c.zone : c.zone + ' · ' + c.sous; $('titre').lastChild.textContent = 'Chargement…';
      let r; try { r = await faire('carte', { id: but }); } catch (e) { if (voulue === but) { voulue = null; $('titre').lastChild.textContent = e.message; } continue; }
      jeu().carte(r.gdm); ici = but; const g = r.gdm.split('|'); terrain = [(g[4] - 1) * 53, (g[5] - 1) * 27]; if (ecran === 'entiere') cadrer(); if (jeu2()?.pret) await suivre2(); pions = r.pions; actif = 1; if (voulue === but) voulue = null;
      $('titre').lastChild.textContent = c.x + ', ' + c.y + ' · n° ' + c.id + ' · cases de départ ' + (r.source === 1 ? 'du vrai jeu' : r.source === 2 ? 'à vérifier (StarLoco)' : r.pions.length ? 'inventées' : 'impossibles ici'); montrerPions();
      for (const n of document.querySelectorAll('.carte')) n.classList.toggle('ici', Number(n.dataset.id) === ici); try { localStorage.setItem('atelier:carte', ici); } catch {}
    }
  } finally { enCours = false; }
}
const suivreLibre = () => { const oui = !!pions.find((p) => p.id === actif)?.libre; for (const j of [jeu(), jeu2()]) j?.libre?.(oui); };
function montrerPions() { suivreLibre(); $('pions').replaceChildren(...pions.map((p) => h('button', { class: 'pion' + (p.libre ? ' libre' : p.camp ? ' bleu' : ''), 'aria-pressed': String(p.id === actif), title: p.libre ? 'Choisis-le, puis clique ou glisse sur n’importe quelle case du combat' : 'Choisis ce pion, puis clique sur une case de sa couleur', onclick: () => { actif = p.id; montrerPions(); faire('pion', { id: p.id }).catch((e) => dire(e.message, true)); } }, h('i'), p.nom + (p.libre ? ' (libre)' : '')))); }
$('relancer').onclick = () => { if (ici) aller(ici); };
$('nue').onclick = (e) => { const oui = e.currentTarget.getAttribute('aria-pressed') !== 'true'; e.currentTarget.setAttribute('aria-pressed', String(oui)); for (const j of [jeu(), jeu2()]) j?.nue(oui); };

// ---------- Comparaison ----------
// Un deuxième jeu à droite, même carte, mêmes pions, autre thème. Il n'existe que pendant la comparaison : deux moteurs, c'est deux fois plus lourd.
const reglage2 = () => { const [t, k] = [autre.slice(0, 5), autre.slice(6)]; return t === 'theme' ? memoire.themes[+k]?.reglage ?? { style: 'officiel', options: {} } : { style: k, options: {} }; };
async function suivre2() { try { const r = await faire('carte', { jeu: 'b', id: ici, comme: 'a' }); jeu2()?.carte(r.gdm); } catch (e) { dire(e.message, true); } }
function montrerAutres() { $('autre').replaceChildren(...memoire.themes.map((t, i) => h('option', { value: 'theme:' + i }, t.nom)), ...STYLES.map((s) => h('option', { value: 'style:' + s.id }, s.nom + (s.options.length ? ' (de départ)' : '')))); if (![...$('autre').options].some((o) => o.value === autre)) autre = 'style:officiel'; $('autre').value = autre; jeu2()?.regler?.(completer(reglage2())); }
$('autre').onchange = (e) => { autre = e.target.value; jeu2()?.regler(completer(reglage2())); };
$('comparer').onclick = async () => {
  compare2 = !compare2; $('comparer').setAttribute('aria-pressed', String(compare2)); $('jeu2').hidden = $('choix2').hidden = !compare2; cadrer(); if (!compare2) { $('jeu2').src = 'about:blank'; return; }
  $('jeu2').src = 'jeu.html?jeu=b'; while (compare2 && !jeu2()?.pret) await new Promise((r) => setTimeout(r, 100)); if (!compare2) return;
  jeu2().seule(seule()); suivreLibre(); montrerAutres(); jeu2().nue($('nue').getAttribute('aria-pressed') === 'true'); await faire('ciel', { jeu: 'b', ciel: ciel ?? 'auto' }); if (ciel) await faire('ciel', { jeu: 'b', heure }); if (ici) await suivre2();
};

// ---------- Captures ----------
// Une belle image à coller dans Discord : une ou plusieurs vues, chacune avec son nom.
const pareil = (a, b) => JSON.stringify(completer(a)) === JSON.stringify(completer(b));
function nomTheme(r) { const t = [...memoire.themes, ...IDEES].find((x) => pareil(x.reglage, r)); if (t) return t.nom; const s = STYLES.find((x) => x.id === r.style) ?? STYLES[0], m = s.options.find((o) => o.id === 'teinte'), v = m && completer(r).options.teinte; return s.nom + (v && v !== m.defaut ? ' · ' + m.choix.find(([k]) => k === v)[1] : ''); }
const nomVue = (r) => (r.style === 'officiel' ? ['Tactique du jeu', 'Mode officiel'] : ['Notre tactique', nomTheme(r)]);
function composer(vues) {
  const seule1 = vues.length === 1, bord = 36, ecart = 28, tete = 104, pied = 92, H = Math.min(seule1 ? 1200 : 760, Math.max(...vues.map((v) => v.image.height))), l = vues.map((v) => Math.round(v.image.width * H / v.image.height)), c = document.createElement('canvas'), g = c.getContext('2d');
  c.width = l.reduce((a, b) => a + b, 0) + ecart * (vues.length - 1) + 2 * bord; c.height = tete + H + pied + 26; const police = (t, gras = 700) => gras + ' ' + t + 'px "Trebuchet MS", sans-serif', q = parId.get(ici);
  // Le fond : la première vue, très floue et assombrie, donc toujours aux couleurs de la carte.
  g.fillStyle = '#0c2a3c'; g.fillRect(0, 0, c.width, c.height); g.save(); g.filter = 'blur(60px) saturate(1.3)'; g.drawImage(vues[0].image, -120, -120, c.width + 240, c.height + 240); g.restore(); g.fillStyle = 'rgb(8 26 38 / .72)'; g.fillRect(0, 0, c.width, c.height);
  // Un texte trop long rapetisse, il ne déborde jamais.
  const ecrire = (t, x, y, taille, max, gras, couleur) => { g.fillStyle = couleur; do g.font = police(taille, gras); while (g.measureText(t).width > max && --taille > 12); g.fillText(t, x, y); return g.measureText(t).width; };
  g.textBaseline = 'middle'; g.textAlign = 'right'; const signe = ecrire('Dofus Retro Forever', c.width - bord, 54, 26, c.width * 0.3, 400, '#cfe6ec'); g.textAlign = 'left'; ecrire((q.zone === q.sous ? q.zone : q.zone + ' · ' + q.sous) + '   [' + q.x + ', ' + q.y + ']', bord, 54, 42, c.width - 2 * bord - signe - 40, 700, '#fffaea');
  let x = bord; vues.forEach((v, i) => {
    const nous = v.nom[0] === 'Notre tactique', cadre = () => { g.beginPath(); g.roundRect(x, tete, l[i], H, 18); }; g.save(); g.shadowColor = 'rgb(0 0 0 / .55)'; g.shadowBlur = 30; g.shadowOffsetY = 8; cadre(); g.fillStyle = '#14181a'; g.fill(); g.restore();
    g.save(); cadre(); g.clip(); g.imageSmoothingQuality = 'high'; g.drawImage(v.image, x, tete, l[i], H); g.restore(); cadre(); g.lineWidth = nous ? 5 : 2; g.strokeStyle = nous ? '#ffc83d' : 'rgb(255 255 255 / .4)'; g.stroke();
    g.textAlign = 'center'; ecrire(v.nom[0], x + l[i] / 2, tete + H + 38, 34, l[i] - 20, 700, nous ? '#ffc83d' : '#fff'); ecrire(v.nom[1], x + l[i] / 2, tete + H + 78, 24, l[i] - 20, 400, '#d5e9ee'); x += l[i] + ecart;
  }); return c;
}
let cliche = null; const ditCliche = (t) => { $('cliche').querySelector('p').textContent = t; };
async function montrerCliche(vues, sorte) {
  const b = await new Promise((r) => composer(vues).toBlob(r, 'image/png')), q = parId.get(ici), i = $('cliche').querySelector('img'); if (!b) throw new Error('image trop grande'); if (cliche) URL.revokeObjectURL(cliche.adresse);
  cliche = { b, adresse: URL.createObjectURL(b), nom: 'tactique-' + sansAccent(q.sous).replace(/[^a-z0-9]+/g, '-') + '-' + q.id + '-' + sorte + '.png' }; i.src = cliche.adresse; ditCliche('Prête à partager.'); $('cliche').showModal();
}
const photographier = (f) => async () => {
  if (!ici || enCours) return dire('Attends que la carte soit affichée.', true); for (const n of [$('photo'), $('photo3')]) n.disabled = true;
  try { if (document.fullscreenElement) await document.exitFullscreen(); await f(); dire('Capture prête.'); } catch (e) { dire('Capture ratée : ' + e.message, true); } for (const n of [$('photo'), $('photo3')]) n.disabled = false;
};
$('photo').onclick = photographier(() => { const nue = $('nue').getAttribute('aria-pressed') === 'true', nom = (r) => (nue ? ['Carte normale', 'Sans mode tactique'] : nomVue(r)); return montrerCliche([{ image: jeu().photo(), nom: nom(reglage) }, ...(jeu2()?.pret ? [{ image: jeu2().photo(), nom: nom(reglage2()) }] : [])], 'capture'); });
$('photo3').onclick = photographier(async () => { dire('Je prends les trois vues…'); const la = ici, l = reglage.style === 'officiel' ? ['officiel', 'nue'] : ['nous', 'officiel', 'nue'], r = reglage, images = await jeu().vues(l); if (ici !== la || enCours) throw new Error('la carte a changé pendant les photos'); return montrerCliche(l.map((v, i) => ({ image: images[i], nom: v === 'nue' ? ['Carte normale', 'Sans mode tactique'] : v === 'officiel' ? ['Tactique du jeu', 'Mode officiel'] : nomVue(r) })), 'comparaison'); });
$('copier').onclick = async () => { try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': cliche.b })]); ditCliche('Copiée : colle-la dans Discord avec Ctrl + V.'); } catch (e) { ditCliche('Copie refusée par le navigateur : utilise Enregistrer. (' + e.message + ')'); } };
$('enregistrer').onclick = () => { h('a', { href: cliche.adresse, download: cliche.nom }).click(); ditCliche('Enregistrée dans tes téléchargements : ' + cliche.nom); };
$('fermer').onclick = () => $('cliche').close();

// ---------- Forme de l'écran ----------
// Le jeu est dessiné à la taille d'une vraie fenêtre, puis réduit d'un bloc pour tenir ici : c'est lui qui cadre sa carte, comme en vrai, et rien n'est jamais étiré.
// « Mon écran 2K » : la page de Chrome agrandi sur l'écran 2560 × 1440, barre des tâches et onglets enlevés. Le deuxième nombre : la carte seule, sans l'interface.
const ECRANS = { '2k': ['Mon écran 2K', [2560, 1305]], '2kcarte': ['Mon 2K, carte seule', [2097, 1010], true], '2kplein': ['2K plein écran (16:9)', [2560, 1440]], '1080p': ['1080p (16:9)', [1920, 1080]], '16:10': ['16:10', [1920, 1200]], '4:3': ['4:3', [1600, 1200]], '21:9': ['21:9', [3440, 1440]], entiere: ['Carte entière', null, true], libre: ['Taille libre', null] };
const garde = (() => { try { return JSON.parse(localStorage.getItem('atelier:ecran')) ?? {}; } catch { return {}; } })(), borne = (v, d) => (v >= 400 && v <= 5120 ? Math.round(v) : d);
let ecran = Object.hasOwn(ECRANS, garde.ecran) ? garde.ecran : '2k', libre = [borne(garde.libre?.[0], 1600), borne(garde.libre?.[1], 900)], terrain = [742, 432]; const seule = () => !!ECRANS[ecran][2];
function cadrer() {
  const v = $('vue').getBoundingClientRect(), large = compare2 ? v.width / 2 : v.width, [L, H] = ecran === 'libre' ? libre : ecran === 'entiere' ? [1600, Math.round(1600 * terrain[1] / terrain[0])] : ECRANS[ecran][1], k = Math.min(large / L, v.height / H);
  for (const [i, n] of [$('jeu'), $('jeu2')].entries()) Object.assign(n.style, { width: L + 'px', height: H + 'px', transform: `translate(${i * large + (large - L * k) / 2}px,${(v.height - H * k) / 2}px) scale(${k})` });
  $('libre').hidden = ecran !== 'libre';
}
function choisirEcran() { cadrer(); for (const j of [jeu(), jeu2()]) j?.seule?.(seule()); try { localStorage.setItem('atelier:ecran', JSON.stringify({ ecran, libre })); } catch {} }
$('ecran').append(...Object.entries(ECRANS).map(([k, [n]]) => h('option', { value: k }, n))); $('ecran').value = ecran; $('ecran').onchange = (e) => { ecran = e.target.value; choisirEcran(); };
[$('large'), $('haut')].forEach((n, i) => { n.value = libre[i]; n.onchange = () => { libre[i] = borne(+n.value, libre[i]); n.value = libre[i]; choisirEcran(); }; });
$('grand').onclick = () => { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen().catch((e) => dire(e.message, true)); };
document.onfullscreenchange = () => { const oui = !!document.fullscreenElement; document.body.classList.toggle('grand', oui); $('grand').textContent = oui ? 'Quitter le plein écran' : 'Plein écran'; $('grand').setAttribute('aria-pressed', String(oui)); cadrer(); };
new ResizeObserver(cadrer).observe($('vue')); cadrer();

// ---------- Heure et météo ----------
const changerCiel = async (x) => { try { const r = await faire('ciel', x); if (compare2) faire('ciel', { ...x, jeu: 'b' }).catch(() => {}); ciel = r.kind; heure = r.hour; montrerCiels(); } catch (e) { dire(e.message, true); } };
let attenteHeure = 0;
function montrerCiels() {
  const m = heure ?? 720, sortie = h('output', {}, hourText(m));
  $('ciels').replaceChildren(h('button', { 'aria-pressed': String(!ciel), onclick: () => changerCiel({ ciel: 'auto' }) }, 'Normal'), ...Object.entries(SKIES).map(([k, s]) => h('button', { 'aria-pressed': String(ciel === k), onclick: () => changerCiel({ ciel: k }) }, s.icon + ' ' + s.name)),
    h('label', {}, 'Heure', h('input', { type: 'range', min: 0, max: 1439, step: 15, value: m, oninput: (e) => { sortie.textContent = hourText(+e.target.value); clearTimeout(attenteHeure); const v = +e.target.value; attenteHeure = setTimeout(() => changerCiel({ heure: v }), 150); } }), sortie));
}

// ---------- Thème ----------
const REPOS = donnees.utilisable ? 'Tes essais restent ici tant que tu ne cliques pas.' : 'Garde un thème pour le retrouver plus tard.'; $('utiliser').hidden = !donnees.utilisable; dire(REPOS);
const appliquer = () => { jeu().regler(completer(reglage)); dire(REPOS); };
function changer(x, redessiner = true) { reglage = x; appliquer(); if (redessiner) montrerTheme(); }
function montrerTheme() {
  const style = STYLES.find((s) => s.id === reglage.style) ?? STYLES[0], plein = completer(reglage).options, avec = (id, v) => ({ ...reglage, options: { ...reglage.options, [style.id]: { ...reglage.options[style.id], [id]: v } } });
  const un = (o) => { const id = 'o-' + o.id, v = plein[o.id], aide = o.aide && h('small', {}, o.aide);
    if (o.choix) return h('div', { class: 'reglage' }, h('label', { for: id }, o.nom), (() => { const s = h('select', { id, onchange: (e) => changer(avec(o.id, e.target.value), false) }, o.choix.map(([k, n]) => h('option', { value: k }, n))); s.value = v; return s; })(), aide);
    if (typeof o.defaut === 'boolean') return h('div', { class: 'reglage' }, h('label', { style: 'justify-content:flex-start' }, h('input', { id, type: 'checkbox', checked: v, onchange: (e) => changer(avec(o.id, e.target.checked), false) }), o.nom), aide);
    const s = h('output', {}, v + (o.unite ?? '')), n = h('input', { id, type: 'range', min: o.min, max: o.max, step: o.pas, oninput: (e) => { s.textContent = e.target.value + (o.unite ?? ''); changer(avec(o.id, Number(e.target.value)), false); } }); n.value = v; return h('div', { class: 'reglage' }, h('label', { for: id }, o.nom, s), n, aide); };
  const haut = $('reglages').scrollTop, foyer = document.activeElement?.id;
  $('reglages').replaceChildren(h('div', { class: 'styles', role: 'radiogroup', 'aria-label': 'Style' }, STYLES.map((s) => h('label', { title: s.aide }, h('input', { id: 's-' + s.id, type: 'radio', name: 'style', checked: s.id === style.id, onchange: () => changer({ ...reglage, style: s.id }) }), s.nom))),
    h('fieldset', {}, h('legend', {}, 'Idées à essayer'), h('div', { class: 'idees' }, IDEES.map((t) => h('button', { onclick: () => changer({ style: t.reglage.style, options: { ...reglage.options, ...structuredClone(t.reglage.options) } }) }, t.nom)))),
    ...[...new Set(style.options.map((o) => o.groupe))].map((g) => h('fieldset', {}, h('legend', {}, g), style.options.filter((o) => o.groupe === g).map(un))),
    ...(style.options.length ? [h('button', { onclick: () => changer({ ...reglage, options: { ...reglage.options, [style.id]: {} } }) }, 'Remettre ce style au départ')] : []));
  $('reglages').scrollTop = haut; if (foyer) $(foyer)?.focus({ preventScroll: true });
}
const montrerThemes = () => { $('themes').replaceChildren(...memoire.themes.map((t, i) => h('div', { class: 'ligne' }, h('button', { title: 'Essayer ce thème', onclick: () => changer(structuredClone(t.reglage)) }, t.nom), h('button', { 'aria-label': 'Effacer ' + t.nom, title: 'Effacer', onclick: () => { if (confirm('Effacer le thème « ' + t.nom + ' » ?')) { memoire.themes.splice(i, 1); garder(); montrerThemes(); } } }, '×')))); montrerAutres(); };
$('garder').onsubmit = (e) => { e.preventDefault(); const nom = $('nom').value.trim(); if (!nom) return; const t = { nom, reglage: structuredClone(reglage) }, i = memoire.themes.findIndex((x) => x.nom === nom); if (i < 0) memoire.themes.push(t); else memoire.themes[i] = t; $('nom').value = ''; garder(); montrerThemes(); dire('Thème « ' + nom + ' » gardé.'); };
$('utiliser').onclick = async () => { $('utiliser').disabled = true; try { await faire('utiliser', { reglage }); dire('C’est fait : ce thème est maintenant celui du jeu.'); } catch (e) { dire('Pas enregistré : ' + e.message, true); } $('utiliser').disabled = false; };

montrerTheme(); montrerThemes(); montrerCiels(); lister();
const debut = Date.now(), veille = setInterval(() => { if (Date.now() - debut > 30000 && !jeu()?.pret) $('attente').textContent = 'Le jeu ne s’ouvre pas. Recharge la page (F5).'; if (!jeu()?.pret) return; clearInterval(veille); $('attente').hidden = true; jeu().seule(seule()); appliquer(); let d = 0; try { d = Number(localStorage.getItem('atelier:carte')); } catch {} aller(parId.has(d) ? d : 7841); }, 100);
