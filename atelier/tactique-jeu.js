// Pose notre mode tactique dans le jeu. Affichage seulement : rien n'est envoyé, rien ne touche aux décisions de jeu.
// La carte normale du jeu reste en place, vivante (eau, nuit, météo, lumières) ; une seule image se glisse entre son sol et ses ombres, dessinée une fois par carte.
// Trois images : le terrain sous les ombres, les cases de départ, et les obstacles au-dessus des surlignages du jeu, qui passent ainsi sous les blocs. Le dessin est préparé dès l'arrivée sur la carte : au combat, il n'y a plus qu'à le poser.
// Au moindre imprévu (le jeu a changé), tout se retire et le mode tactique du jeu revient, sans message d'erreur à l'écran.
// eslint-disable-next-line no-unused-vars -- mis à la suite de plateau.js dans l'extension
const Tactique = (W, Plateau, direEtat) => {
  const applis = []; let reglages = { style: 'officiel', options: {} }, cle = '', gdm = '', minuterie = 0, pose = null, casse = false, eteint = false, visible = true, clicJoueur = false, attend = 0, dernierDecor = 0, dit = '', pret = null, calme = [0, ''], guet = null, peinture = '', recu = false, apercu = 0, dernierSuivi = 0, prevu = 0, tri = { carte: '', vus: new WeakMap() }, grand = null, garni = null;
  // Réglages qui ne touchent pas au dessin du terrain : les changer ne le refait pas.
  const HORS_DESSIN = ['decor', 'herbe', 'ombres', 'rayons', 'combler', 'densite', 'flaques', 'ambiance', 'salles', 'lueurs', 'ameOmbres'], APERCU = 20000;
  const noter = (t) => { if (t !== dit) { dit = t; direEtat(t); } };
  // PixiJS, le moteur d'affichage du jeu, appelle cette fonction (prévue pour ses outils) quand il démarre. On garde celle qui serait déjà là.
  const avant = W.__PIXI_APP_INIT__; W.__PIXI_APP_INIT__ = (a, v) => { applis.push(a); return avant?.(a, v); };
  const bouton = () => W.document.querySelector('#tactical'), enCombat = () => { const n = W.document.querySelector('#fight-controls'); return !!n && !n.hidden && !!bouton(); };
  const allume = () => bouton()?.getAttribute('aria-pressed') === 'true';
  const chercher = (n, nom) => { if (n.label === nom) return n; for (const x of n.children ?? []) { const r = chercher(x, nom); if (r) return r; } return null; };

  // Les morceaux de la scène du jeu dont on a besoin, ou null s'ils ne sont pas (encore) là.
  function scene() {
    const toile = W.document.querySelector('canvas[data-terrain-mode]'), a = toile && applis.find((x) => x.stage && x.renderer && x.canvas === toile); if (!a) return null;
    const monde = a.stage.children[0]?.children[0], fond = monde?.children[0], sols = fond?.children[1], devant = monde?.children.find((x) => x.children.some((y) => y.zIndex > 1000));
    return sols?.children.some((s) => s.texture?.source?.resource) && devant ? { monde, fond, sols, devant } : null;
  }
  // Nos propres ajouts parmi le décor du jeu.
  const AJOUT = 'plateau-ajout';
  // Ce qui va et vient pendant un combat n'est pas du décor : l'image d'un sort (créée vide, au rang 0), ce qui suit un combattant ou un projectile (un rang à virgule, entre deux cases), et l'ombre d'un combattant couchée sur un objet.
  // Vu le 24/12 en rejouant un vrai combat : les compter refaisait tout le tri du décor à chaque coup, juste quand les chiffres s'affichent, et certains sorts étaient rangés avec les hautes herbes.
  const DRAPE = 'draped-shadow', passager = (x) => x.label === DRAPE || (x.label === 'Sprite' && !x.zIndex && !(x.texture.frame?.width > 1)) || (!Number.isInteger(x.zIndex) && x.zIndex % 100 > 10 && x.zIndex % 100 < 98);
  // Arbres, murs et plantes : jamais un combattant, dont le rang est case × 100 + 30.
  const estDecor = (x) => !!x.texture?.source && x.label !== AJOUT && !passager(x) && (x.label === 'rooted-plant' || !Number.isInteger(x.zIndex) || x.zIndex % 100 < 10);
  // Dans les grottes et les cryptes, le jeu éclaire chaque objet, et chaque combattant, par un calque à part, rangé juste après lui.
  const LUEUR = /^(?:grotto|crypt)-(?:relief|slab|glow|backlight|bloom|kindle)$/;
  // Le jeu calcule lui-même où est son eau, pour l'animer : une petite image, rouge sur l'eau. Absente s'il n'y a pas d'eau, ou pas encore. Le sol éclairé des grottes a aussi un masque, qui n'est pas de l'eau.
  const eauDuJeu = (s) => { for (const n of s.fond.children) for (const m of [n, ...(n.children ?? [])]) { const c = /floor$/.test(m.label ?? '') ? null : m.shader?.resources?.uMask?.resource; if (c?.width && c.getContext) return { c, x: m.x + (m === n ? 0 : n.x), y: m.y + (m === n ? 0 : n.y) }; } return null; };
  // Le ciel du jeu : heure, pluie, orage et neige passent par un filtre de couleur sur son sol. On reprend le même, un peu adouci pour garder le terrain lisible.
  const FORCE = { tactique: 0.6, fondu: 0.82, peinture: 0.82, maquette: 0.82, dalles: 0.78, jardin: 0.82 }, NEUTRE = [1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0];
  const lumiere = (s) => { const f = (Array.isArray(s.sols.filters) ? s.sols.filters : []).find((x) => x?.matrix?.length === 20 && x.enabled !== false); return f ? f.matrix : null; };
  const neige = (s) => ['village-snow-ground', 'village-moon-snow'].some((n) => { const x = chercher(s.fond, n); return !!x && x.visible !== false && x.alpha > 0.05; });
  // La végétation du jeu : ses herbes, et tout ce qu'il fait onduler (fleurs, buissons, arbres). Un décor existe jusqu'à trois fois (jour, soir, nuit) : le premier, celui du jour, suffit. Ni maison, ni mur, ni rocher.
  const ici = (x) => x.zIndex + '|' + x.x + '|' + x.y, vivants = (s) => { const l = new Set(); for (const x of s.devant.children) if (x.label === 'rooted-plant' || x.label === 'harvest-plant') l.add(ici(x)); return l; };
  function flore(s) { const vus = new Set(), un = (l, cle) => l.filter((x) => { const r = x.texture?.source?.resource; if (!r || ArrayBuffer.isView(r)) return false; const k = cle(x); return !vus.has(k) && !!vus.add(k); }), v = vivants(s); return { herbes: un([...(chercher(s.fond, 'grass-under-shadows')?.children ?? [])], (x) => 'h' + ici(x) + x.texture.frame.width + 'x' + x.texture.frame.height), plantes: un(s.devant.children.filter((x) => x.zIndex && x.blendMode !== 'add' && estDecor(x) && !LUEUR.test(x.label ?? '') && v.has(ici(x))), ici) }; }
  // Le dessin s'en sert-il ? Les compter dit si le jeu a fini de les charger. Posé depuis un moment, on ne recompte plus : une plante qui change en plein combat ne refait pas tout le dessin.
  const besoin = (o) => (o.ame ?? 'aucune') !== 'aucune' || ((o.motif ?? 'aucun') !== 'aucun' && (o.motifQuoi ?? 'sol') !== 'sol') || o.tachesCouleurs === 'carte' || o.bordFlore > 0 || (o.joints > 0 && (o.jointsGenre === 'vraie' || o.jointsGenre === 'fleurs')), compter = (s) => { if (!besoin(reglages.options)) return 0; if (pose && pose.sols === s.sols && Date.now() - pose.ne > 4000 && pose.flore) return pose.flore; const f = flore(s); return f.herbes.length + f.plantes.length; };
  // Ce qui change le dessin, et ce qui change seulement le décor à cacher.
  // « draped-shadow » : ombres d'un combattant sur un muret, posées et retirées par le jeu en plein combat. Comptées, elles faisaient refaire tout le dessin à chaque pas (nuit du 24/12).
  const cleDessin = (s) => [gdm, peinture, s.sols.children.filter((x) => x.label !== 'draped-shadow' && x.texture?.source?.resource).length, !!eauDuJeu(s), neige(s), neige(s) && !!chercher(s.fond, 'village-moon-snow'), compter(s)].join('|'), cleDecor = (s) => s.devant.children.filter(estDecor).length;

  function lacher(p) { for (const x of p.parts) if (x.u[x.k] === x.mis) x.u[x.k] = x.base; p.parts.length = 0; for (const x of p.touches) if (!x.o.destroyed) { x.o.renderable = x.rendu; if (x.o.alpha === x.mis) x.o.alpha = x.alpha; } p.touches.length = 0; for (const c of p.herbes ?? []) c.couche.detachAll(); p.pieds?.(); p.pieds = null; p.drapes?.(); p.drapes = null; decombler(p); }
  const oter = (i) => { if (i && !i.destroyed) { i.onRender = null; i.filters = null; i.destroy({ texture: true, textureSource: true }); } };
  function retirer() { const p = pose; pose = null; if (!p) return; lacher(p); rendreZones(p); for (const i of [p.image, p.relief, p.ombres]) oter(i); for (const c of p.herbes ?? []) if (!c.boite.destroyed) { c.boite.mask = null; c.boite.destroy({ children: true }); } p.masque?.destroy(true); p.grille?.source?.destroy(); for (const f of p.filtres) f?.destroy?.(); }
  // Dessine le terrain et les obstacles de la carte. Gardé tant que rien ne change : le combat suivant sur la même carte ne redessine rien.
  const MARGE = 80, FIN = 2;
  function dessiner(s) {
    const k = cleDessin(s); if (pret?.cle === k) return pret;
    const o = reglages.options, m = gdm.split('|'), largeur = +m[4], cases = Plateau.lire(m[11], largeur);
    const toile = (q) => { const c = W.document.createElement('canvas'); c.width = ((largeur - 1) * 53 + 2 * MARGE) * q; c.height = ((+m[5] - 1) * 27 + 40) * q; const g = c.getContext('2d', { willReadFrequently: q < 1 }); g.setTransform(q, 0, 0, q, MARGE * q, 0); return g; };
    // Le vrai sol du jeu, relu en petit, donne sa couleur à chaque case.
    const petit = toile(0.25), copier = (g, x) => { const t = x.texture, r = t?.source?.resource; if (!r) return; const f = t.frame, q = t.source.resolution || 1; g.save(); g.translate(x.x, x.y); g.rotate(x.rotation); g.scale(x.scale.x, x.scale.y); try { g.drawImage(r, f.x * q, f.y * q, f.width * q, f.height * q, -x.anchor.x * f.width, -x.anchor.y * f.height, f.width, f.height); } catch {} g.restore(); };
    for (const x of s.sols.children) if (x.zIndex >= -1e9) copier(petit, x);
    // Le même en grand, sans les lumières du jeu, quand on veut son relief dans les cases. Gardé d'un réglage à l'autre.
    const ks = k.replace(peinture, ''); if ((o.motif ?? 'aucun') === 'aucun') grand = null; else if (grand?.cle !== ks) { const g = toile(FIN); for (const x of s.sols.children) if (x.zIndex >= -1e9 && x.zIndex < 5998) copier(g, x); grand = { cle: ks, c: g.canvas }; }
    // La végétation, en trois images : couleurs et dessins que le combat retire. Un arbre y est couché autour de son pied, comme ses feuilles tombées : debout, il colorerait des cases loin derrière lui.
    let vert = null; if (besoin(o)) { const kf = gdm + '|' + compter(s); if (garni?.cle !== kf) { const f = flore(s), coller = (g, x, k, dy) => { const f = x.texture.frame, q = x.texture.source.resolution || 1, b = x.getLocalBounds(); g.save(); g.translate(x.x, x.y + dy); g.rotate(x.rotation); g.scale(x.scale.x, x.scale.y * k); try { g.drawImage(x.texture.source.resource, f.x * q, f.y * q, f.width * q, f.height * q, b.minX, b.minY, b.maxX - b.minX, b.maxY - b.minY); } catch {} g.restore(); }, faire = (l, k = () => 1) => { const g = toile(FIN); for (const x of l) { const p = k(x); coller(g, x, p, p < 0.7 ? 13 : 0); } return g.canvas; }, haut = (x) => { const b = x.getLocalBounds(); return (b.maxY - b.minY) * Math.abs(x.scale.y); }, arbre = (x) => { const b = x.getLocalBounds(), h = haut(x); return h > 95 && h > 1.1 * (b.maxX - b.minX) * Math.abs(x.scale.x); }, etale = (x) => { const b = x.getLocalBounds(); return b.maxY > 0.3 * (b.maxY - b.minY); }; /* une grande touffe d'herbe est plus large que haute : elle est déjà à plat */ garni = { cle: kf, f: { herbes: faire(f.herbes), plantes: faire(f.plantes.filter((x) => !arbre(x)).sort((a, b) => a.zIndex - b.zIndex), (x) => (etale(x) ? 1 : 0.75)), arbres: faire(f.plantes.filter(arbre), (x) => Math.min(0.9, 50 / haut(x))) } }; } vert = garni.f; } else garni = null;
    // Le vrai sol seulement : ni les dalles que le jeu ajoute pour boucher le noir (rang entre -1001 et -1000), ni ses calques de lumière (5998 et plus). Un mur ou une paroi n'est pas un sol : rien n'y tiendrait.
    const ferme = toile(0.25); for (const x of s.sols.children) if (x.zIndex < 5998 && (x.zIndex === -1001 || x.zIndex >= -1000)) { const b = x.zIndex >= 0 && x.texture?.source?.resource ? x.getLocalBounds() : null; ferme.globalCompositeOperation = b && (b.maxY - b.minY) * Math.abs(x.scale.y) > 90 ? 'destination-out' : 'source-over'; copier(ferme, x); }
    let sol = null; const terre = (x, y) => { sol ??= ferme.getImageData(0, 0, ferme.canvas.width, ferme.canvas.height); const X = Math.round((x + MARGE) / 4), Y = Math.round(y / 4); return X >= 0 && Y >= 0 && X < sol.width && Y < sol.height && sol.data[4 * (Y * sol.width + X) + 3] > 120; };
    // La neige du jeu déborde sur l'eau en losanges : on la recopie pour la découper sur la vraie rive.
    let manteau = null; if (neige(s) && eauDuJeu(s)) { const n = chercher(s.fond, 'village-snow-ground'); if (n?.texture?.source?.resource) { manteau = toile(1); copier(manteau, n); } }
    let eau = null; const jeu = eauDuJeu(s); if (jeu) { eau = toile(0.5); eau.drawImage(jeu.c, jeu.x, jeu.y, jeu.c.width * 2, jeu.c.height * 2); }
    Plateau.etangs(cases, largeur, eau); const g = toile(FIN), relief = toile(FIN), z = Plateau.dessiner(g, cases, largeur, { style: reglages.style, sol: petit, fin: grand?.c, flore: vert, eau, neige: neige(s), manteau: manteau?.canvas, toile: () => toile(FIN), relief, o });
    return (pret = { cle: k, manteau: !!manteau, neige: neige(s), sol: g.canvas, relief: relief.canvas, z, cases, toile, terre, /* une salle fermée : ses murs et le noir autour ne portent rien */ porte: s.sols.children.some((x) => x.label === 'crypt-depth') ? () => false : terre });
  }
  const enImage = (c, nom) => { const i = new W.PIXI.Sprite(W.PIXI.Texture.from(c)); i.label = nom; i.x = -MARGE; i.scale.set(1 / FIN); return i; };
  function poser(s) {
    const d = dessiner(s); retirer(); const image = enImage(d.sol, 'plateau'), relief = enImage(d.relief, 'plateau-relief');
    const p = pose = { image, relief, d, touches: [], parts: [], ajouts: [], coiffes: [], filtres: [], zones: null, vues: '', cle: d.cle, sols: s.sols, decor: -1, ne: Date.now(), flore: 0 }; p.flore = compter(s);
    // Sous les flaques, les lueurs de la nuit et les ombres ; au-dessus de la neige du jeu.
    const n = ['village-night-floor', 'village-wet-ground', 'village-actor-shadows'].map((x) => chercher(s.fond, x)).find(Boolean); if (n) n.parent.addChildAt(image, n.parent.getChildIndex(n)); else s.fond.addChildAt(image, Math.min(2, s.fond.children.length));
    s.monde.addChildAt(relief, s.monde.getChildIndex(s.devant)); decorer(s);
    // À chaque image : la lumière du jeu, sa part d'ombres, et les cases de départ si elles changent. Ce qui bouge n'était pas du décor : on le remontre aussitôt.
    image.onRender = () => { try { eclairer(s, p); zonesDuJeu(s, p); ombrager(p); suivreAjouts(p); for (const x of p.touches) { const n = x.o; if (n.destroyed || x.libre) continue; if (x.decor && (n.x !== x.x || n.y !== x.y)) { x.libre = true; n.renderable = x.rendu; if (n.alpha === x.mis) n.alpha = x.alpha; } else if (x.part && n.alpha !== x.mis) { x.alpha = n.alpha; n.alpha = x.alpha * x.part; x.mis = n.alpha; } } } catch { image.onRender = null; } };
    image.on?.('removed', () => { if (pose !== p) return; try { decombler(p); } catch {} setTimeout(suivre, 0); }); // le jeu reconstruit sa carte et jette ses images, que nos copies partagent : elles partent tout de suite, sinon son affichage plante un instant. On se repose aussitôt après
    eclairer(s, p); zonesDuJeu(s, p);
  }
  // Même filtre que le sol du jeu. Les cases de départ n'en prennent qu'un peu : elles doivent sauter aux yeux, même la nuit.
  function eclairer(s, p) {
    const m = lumiere(s), voile = s.devant.tint ?? 0xffffff, trace = (m ? Array.from(m).join() : '') + '|' + voile; if (trace === p.lumiere && !p.neuf) return; p.lumiere = trace; p.neuf = false;
    // Les obstacles remis devant sont rangés avec le décor, que le jeu teinte la nuit : on enlève cette teinte, pour qu'ils restent pareils aux autres.
    const coiffer2 = (base) => { const t = [voile >> 16 & 255, voile >> 8 & 255, voile & 255].map((v) => Math.max(0.2, v / 255)), l = p.coiffes.filter((i) => !i.destroyed); if (!l.length) return; if (!base && voile === 0xffffff) { for (const i of l) i.filters = null; return; } let x = p.filtres[3]; if (!x) { x = p.filtres[3] = new W.PIXI.ColorMatrixFilter(); x.resolution = 'inherit'; } x.matrix = (base ?? NEUTRE).map((v, k) => (k % 5 < 3 && k < 15 ? v / t[k % 5] : v)); for (const i of l) i.filters = [x]; };
    if (!m) { for (const i of [p.image, p.relief, p.zones]) if (i) i.filters = null; return coiffer2(null); }
    const clair = Math.min(1, m[5] + m[6] + m[7] + m[9]), force = p.d.neige ? 0.2 + 0.7 * (1 - clair) : (FORCE[reglages.style] ?? 0.8) * (0.5 + 0.5 * clair); // la nuit, on garde de quoi lire les cases
    [[p.image, force], [p.relief, force * 0.92], [p.zones, 0.3]].forEach(([i, f], n) => { if (!i) return; let x = p.filtres[n]; if (!x) { x = p.filtres[n] = new W.PIXI.ColorMatrixFilter(); x.resolution = 'inherit'; } x.matrix = NEUTRE.map((v, k) => v + (m[k] - v) * f); i.filters = [x]; }); coiffer2(p.filtres[1].matrix);
  }
  // Cases de départ : on lit celles que le jeu affiche, on cache ses losanges bruts et on dessine les nôtres sous les obstacles. Si on ne les reconnaît pas, les siennes restent.
  const ROUGE = 0xff0000, BLEU = 0x0000ff;
  function rendreZones(p) { if (p.brut && !p.brut.o.destroyed) p.brut.o.renderable = p.brut.rendu; p.brut = null; oter(p.zones); p.zones = null; }
  function zonesDuJeu(s, p) {
    const liste = W.document.querySelector('canvas[data-terrain-mode]')?.dataset.placementCells ?? ''; if (liste === p.vues) return; p.vues = liste; rendreZones(p); if (!liste) return;
    const couleurs = (n) => (n.context?.instructions ?? []).filter((x) => x.action === 'fill').map((x) => x.data?.style?.color), brut = s.monde.children.find((n) => { const c = couleurs(n); return c.length && c.every((x) => x === ROUGE || x === BLEU); }), ids = liste.split(',').map(Number);
    if (!brut || couleurs(brut).length !== ids.length || ids.some((c) => !p.d.cases[c]?.genre)) return;
    const rouges = couleurs(brut).filter((x) => x === ROUGE).length, g = p.d.toile(FIN); Plateau.zones(p.d.z, g, ids.map((c, n) => [c, n < rouges ? 0 : 1]));
    p.zones = enImage(g.canvas, 'plateau-zones'); s.monde.addChildAt(p.zones, s.monde.getChildIndex(brut)); p.brut = { o: brut, rendu: brut.renderable }; brut.renderable = false; p.neuf = true;
  }
  // Ombres adoucies et décor retiré.
  function decorer(s) {
    const p = pose, o = reglages.options, cases = p.d.cases; lacher(p); p.decor = cleDecor(s); p.regle = cle; dernierDecor = Date.now();
    // part : ce qui reste visible, de 0 à 1.
    const toucher = (n, part, decor) => { const x = { o: n, part, rendu: n.renderable, alpha: n.alpha, mis: NaN, x: n.x, y: n.y, decor }; p.touches.push(x); if (part === 0) n.renderable = false; else { x.mis = n.alpha * part; n.alpha = x.mis; x.mis = n.alpha; } };
    if (p.d.manteau) for (const nom of ['village-snow-ground', 'village-moon-snow']) { const n = chercher(s.fond, nom); if (n) toucher(n, 0, false); }
    // Les flaques de la pluie et leurs reflets : un seul calque du jeu, dont il règle la force à chaque image.
    const flaques = o.flaques < 100 && chercher(s.fond, 'village-wet-ground'); if (flaques) toucher(flaques, o.flaques / 100, false);
    // Deux sortes de décor. Celui qui gêne : posé sur une case de combat (ou sur l'obstacle qui la touche, où notre bloc prend sa place), ou dont les pixels cachent une case jouable derrière lui. Le reste borde la carte.
    const jouables = cases.filter((c) => c.genre === Plateau.SOL), touche = (c) => !!c?.genre && (c.genre === Plateau.SOL || jouables.some((k) => Math.abs(k.x - c.x) < 30 && Math.abs(k.y0 - c.y0) < 16)), masques = new Map();
    const sous = (x, d = 20) => touche(cases.reduce((m, c) => { const e = Math.hypot(c.x - x.x, (c.y0 - x.y) * 2); return e < m[1] ? [c, e] : m; }, [null, d])[0]);
    // Une case compte comme cachée quand deux de ses cinq repères le sont : une feuille qui dépasse ne suffit pas.
    const REPERES = [[0, 0], [-13, 0], [13, 0], [0, -6], [0, 6]];
    const masque = (t) => { if (!masques.has(t.uid)) { let d = null; try { const f = t.frame, q = t.source.resolution || 1, c = W.document.createElement('canvas'); c.width = c.height = 48; const z = c.getContext('2d', { willReadFrequently: true }); z.drawImage(t.source.resource, f.x * q, f.y * q, f.width * q, f.height * q, 0, 0, 48, 48); d = z.getImageData(0, 0, 48, 48).data; } catch {} masques.set(t.uid, d); } return masques.get(t.uid); };
    // Les pixels de x cachent-ils une case jouable ? max : seulement les cases plus hautes que ce y.
    const cache = (x, max = Infinity) => {
      const a = x.texture && masque(x.texture); if (!a) return false; const b = x.getLocalBounds(), voit = (px, py) => { const l = x.toLocal({ x: px, y: py }, s.devant), u = (l.x - b.minX) / (b.maxX - b.minX), v = (l.y - b.minY) / (b.maxY - b.minY); return u > 0 && u < 1 && v > 0 && v < 1 && a[4 * ((v * 48 | 0) * 48 + (u * 48 | 0)) + 3] > 90; };
      // Son cadre d'abord : la plupart des objets sont loin des cases, et le calcul fin de tous figeait le jeu près d'une seconde au premier combat d'une carte.
      const droit = !x.rotation && !x.skew?.x && !x.skew?.y, [x0, x1] = [b.minX, b.maxX].map((v) => x.x + (v - (x.pivot?.x ?? 0)) * x.scale.x).sort((i, j) => i - j), [y0, y1] = [b.minY, b.maxY].map((v) => x.y + (v - (x.pivot?.y ?? 0)) * x.scale.y).sort((i, j) => i - j);
      return jouables.some((c) => c.y0 <= max && (!droit || (c.x + 13 > x0 && c.x - 13 < x1 && c.y + 6 > y0 && c.y - 6 < y1)) && REPERES.reduce((n, [u, v]) => n + voit(c.x + u, c.y + v), 0) > 1);
    };
    // Ce tri coûte cher : il est gardé pour chaque élément tant que la carte ne change pas et qu'il ne bouge pas.
    if (tri.carte !== gdm) tri = { carte: gdm, vus: new WeakMap() };
    const gene = (x, f) => { const v = tri.vus.get(x); if (v && v.x === x.x && v.y === x.y && v.uid === x.texture?.uid) return v.gene; const g = f(); tri.vus.set(x, { x: x.x, y: x.y, uid: x.texture?.uid, gene: g, ombre: null }); return g; }, couches = [], tries = new Map(), place = (x) => x.zIndex + '|' + x.x + '|' + x.y;
    // Hautes herbes : elles restent autour du terrain et s'effacent en touchant les cases, sous un même masque. Sans les outils qu'il faut dans PixiJS, partage simple : sur les cases ou sur les côtés.
    const fondre = !o.herbe && W.PIXI.RenderLayer && W.PIXI.Container ? couchesHerbes(s, p) : null, herbe = (x, decor) => { if (fondre) { if (o.autour < 100) toucher(x, o.autour / 100, decor); if (o.autour > 0) fondre[1].attach(x); return; } const part = gene(x, () => sous(x, 34) || cache(x)) ? (o.herbe ? 100 : 0) : o.autour; if (part < 100) toucher(x, part / 100, decor); };
    // L'ombre d'un décor : son image couchée au sol depuis son pied, comme le jeu le fait pour les combattants. Les plantes basses n'en ont pas.
    const [SX, SY] = Plateau.SOLEIL, coucher = (x, part, vu = tri.vus.get(x)) => {
      if (vu.ombre) return void (vu.ombre.length && couches.push([...vu.ombre, part])); vu.ombre = [];
      // Le cadre vient de l'élément lui-même : beaucoup d'arbres du jeu sont des formes qui ondulent, pas de simples images.
      const t = x.texture, f = t.frame, q = t.source.resolution || 1, r = t.source.resource, sy = Math.abs(x.scale.y), b = x.getLocalBounds(), l = b.maxX - b.minX, h = b.maxY - b.minY; if (!r || ArrayBuffer.isView(r) || !(h * sy >= 26)) return; // des octets bruts : une forme sans image, rien à coucher
     
      const a = masque(t); let bas = 47; if (a) while (bas > 0 && !a.slice(bas * 192, bas * 192 + 192).some((v, i) => i % 4 === 3 && v > 90)) bas--; // dernière ligne pleine de l'image
      const pied = Math.max(0, Math.min(14, (b.minY + (bas + 1) / 48 * h) * sy)) * 0.7;
      vu.ombre = [r, [f.x * q, f.y * q, f.width * q, f.height * q, b.minX, b.minY, l, h], [x.scale.x, 0, -SX * sy, -SY * sy, x.x + SX * pied, x.y + pied + SY * pied]]; couches.push([...vu.ombre, part]);
    };
    for (const x of chercher(s.fond, 'grass-under-shadows')?.children ?? []) herbe(x, false);
    if (!o.herbe) {
      // La nuit, le jeu redessine ses herbes par-dessus notre terrain ; et il en met devant les pieds des combattants.
      if (fondre) for (const n of s.fond.children) { if (n === s.sols) continue; const voir = (x) => { if (x.label === 'village-grass' || x.label === 'village-night-grass') { if (o.autour < 100) toucher(x, o.autour / 100, false); if (o.autour > 0) fondre[0].attach(x); } else if (x !== p.image && x.label !== 'grass-under-shadows') for (const y of x.children ?? []) voir(y); }; voir(n); }
      const pied = (x) => { if (x.label === 'grass-at-feet' && !p.touches.some((t) => t.o === x)) toucher(x, 0, false); }; s.devant.children.forEach(pied); if (s.devant.on) { s.devant.on('childAdded', pied); p.pieds = () => s.devant.off('childAdded', pied); }
    }
    // Un pan de falaise pend sous son point d'attache, au bord du terrain. Ce n'est pas du décor posé là, mais le terrain lui-même : retiré, il laisserait un trou noir. On le garde, découpé au bord des cases.
    const pend = (x) => { if (!x.anchor || /plant/.test(x.label ?? '')) return false; const b = x.getLocalBounds(), h = (b.maxY - b.minY) * Math.abs(x.scale.y); return h >= 100 && b.minY * Math.abs(x.scale.y) > -0.1 * h; }, pans = [];
    const hotes = [], lueurs = [], fantomes = o.ameOmbres > 0 ? vivants(s) : null; // un arbre retiré peut laisser son ombre
    for (const x of s.devant.children) {
      if (!estDecor(x) || !x.renderable) continue; if (LUEUR.test(x.label ?? '')) { lueurs.push(x); continue; } if (!x.zIndex) { herbe(x, true); continue; }
      const g = gene(x, () => sous(x) || cache(x, x.y + 4)), part = g ? o.decor : o.autour; if (g && pend(x)) { pans.push(x); toucher(x, 0, true); continue; } if (!tries.has(place(x))) tries.set(place(x), g); if (part > 0 && x.visible !== false && x.blendMode !== 'add') coucher(x, part / 100); else if (g && fantomes?.has(ici(x)) && x.visible !== false && x.blendMode !== 'add') coucher(x, o.ameOmbres / 100); if (part < 100) toucher(x, part / 100, true); hotes.push([x, part, g]);
    }
    // Une lueur suit son objet, sinon il en reste un fantôme. Au choix, elle reste un peu visible si elle ne passe devant aucune case jouable. Celle d'un combattant n'est jamais touchée.
    for (const x of lueurs) { const l = hotes.filter(([h]) => x.zIndex >= h.zIndex && x.zIndex - h.zIndex < 0.3); if (!l.length) continue; const [h, part, g] = l.reduce((a, b) => (b[0].zIndex > a[0].zIndex ? b : a)), reste = g && o.decor === 0 && o.lueurs > 0 && !cache(h) ? o.lueurs : part; if (reste < 100) toucher(x, reste / 100, false); }
    // L'ombre d'un combattant couchée sur un objet suit cet objet : caché, elle l'est aussi. Le jeu en crée pendant le combat, et leur donne leur nom juste après.
    const draper = (x) => { if (x.destroyed || x.label !== DRAPE || p.touches.some((t) => t.o === x)) return; const h = hotes.find(([h]) => x.zIndex >= h.zIndex && x.zIndex - h.zIndex < 0.3); if (h && h[1] < 100) toucher(x, h[1] / 100, false); };
    s.devant.children.forEach(draper); if (s.devant.on) { const arrive = (x) => { if (x.label !== AJOUT) setTimeout(() => { if (pose === p && p.drapes === fin) draper(x); }, 0); }, fin = () => s.devant.off('childAdded', arrive); s.devant.on('childAdded', arrive); p.drapes = fin; }
    if (o.autour > 0) for (const x of pans) ajouter(s, p, x, [x.x, x.y], 1, x.zIndex, true, o.autour / 100); suivreAjouts(p);
    if (o.decor === 0 && ((o.autour > 0 && (o.combler !== 'rien' || o.salles !== 'rien')) || o.ambiance > 0)) combler(s, p, tries, place, masque, pans, (x, part) => coucher(x, part, { ombre: null }));
    coiffer(s, p, masque);
    ombrer(s, p, couches);
  }
  // Deux couches pour les hautes herbes, sous le même masque : celles de la nuit juste au-dessus de notre terrain, les autres juste sous nos obstacles. Les herbes restent à leur place dans la scène du jeu, qui continue de les faire onduler.
  function couchesHerbes(s, p) {
    if (!p.herbes) {
      const X = 1500, Y = 400, q = 0.5, { cases } = p.d, L = Math.max(...cases.map((c) => c.x)) + 2 * X, H = Math.max(...cases.map((c) => c.y)) + 2 * Y, c = W.document.createElement('canvas'); c.width = Math.ceil(L * q); c.height = Math.ceil(H * q); const g = c.getContext('2d'); g.setTransform(q, 0, 0, q, X * q, Y * q); Plateau.masqueHerbes(g, cases, reglages.options.blocs, 7 * q * 2, -X, -Y, L, H); p.masque = W.PIXI.Texture.from(c);
      const faire = (nom, parent, rang) => { const boite = new W.PIXI.Container(), couche = new W.PIXI.RenderLayer(), m = new W.PIXI.Sprite(p.masque); boite.label = nom; boite.eventMode = 'none'; m.x = -X; m.y = -Y; m.scale.set(1 / q); boite.addChild(m); boite.addChild(couche); boite.mask = m; parent.addChildAt(boite, rang); return { boite, couche }; };
      const sol = p.image.parent, nuit = chercher(s.fond, 'village-night-floor'); p.herbes = [faire('plateau-herbes', sol, (nuit?.parent === sol ? sol.getChildIndex(nuit) : sol.getChildIndex(p.image)) + 1), faire('plateau-herbes', s.monde, s.monde.getChildIndex(p.relief))];
    }
    return p.herbes.map((c) => c.couche);
  }
  // Un obstacle passe devant tout décor planté derrière lui, celui du jeu comme le nôtre. On ne remet devant que ceux que quelque chose recouvre : les combattants restent toujours au-dessus des autres.
  function coiffer(s, p, masque) {
    const o = reglages.options, h = o.blocs, blocs = p.d.cases.map((k, c) => [k, c]).filter(([k]) => k.genre === Plateau.BLOC); if (!blocs.length || !W.PIXI.Rectangle) return; const couverts = new Set(), POINTS = [[0, 0], [-13, 0], [13, 0], [0, 8], [-20, 0], [20, 0], [-13, 6], [13, 6], [0, -h], [-13, -h], [13, -h], [0, -h - 9], [-22, -h], [22, -h], [-9, -h - 6], [9, -h - 6]];
    for (const x of s.devant.children) {
      if (!x.zIndex || !x.renderable || !x.texture?.source || x.blendMode === 'add' || LUEUR.test(x.label ?? '') || !(x.label === AJOUT || estDecor(x))) continue; const vu = x.label === AJOUT ? null : tri.vus.get(x); let l = vu?.h === h ? vu.sur : null;
      if (!l) { l = []; const a = masque(x.texture), b = x.getLocalBounds(), w = b.maxX - b.minX, t = b.maxY - b.minY; if (a && w && t) { const [x0, x1] = [b.minX, b.maxX].map((v) => x.x + (v - (x.pivot?.x ?? 0)) * x.scale.x).sort((i, j) => i - j), [y0, y1] = [b.minY, b.maxY].map((v) => x.y + (v - (x.pivot?.y ?? 0)) * x.scale.y).sort((i, j) => i - j);
          for (const [k, c] of blocs) { if (x.zIndex >= c * 100 + 1 || (!x.rotation && (k.x + 27 < x0 || k.x - 27 > x1 || k.y + 14 < y0 || k.y - h - 14 > y1))) continue; if (POINTS.some(([u, v]) => { const q = x.toLocal({ x: k.x + u, y: k.y + v }, s.devant), i = (q.x - b.minX) / w, j = (q.y - b.minY) / t; return i > 0 && i < 1 && j > 0 && j < 1 && a[4 * ((j * 48 | 0) * 48 + (i * 48 | 0)) + 3] > 60; })) l.push(c); } } if (vu) { vu.h = h; vu.sur = l; } }
      for (const c of l) couverts.add(c);
    }
    if (!couverts.size) return;
    if (!p.grille) { const n = blocs.length, c = W.document.createElement('canvas'); c.width = 8 * 60 * FIN; c.height = Math.ceil(n / 8) * (h + 34) * FIN; const g = c.getContext('2d'); g.setTransform(FIN, 0, 0, FIN, 0, 0); p.grille = { ...Plateau.decoupes(g, p.d.relief, p.d.cases, blocs.map(([, c]) => c), h, MARGE, FIN), source: W.PIXI.Texture.from(c).source }; }
    blocs.forEach(([k, c], n) => { if (!couverts.has(c)) return; const { l, h: t, col, source } = p.grille, i = new W.PIXI.Sprite(new W.PIXI.Texture({ source, frame: new W.PIXI.Rectangle((n % col) * l * FIN, (n / col | 0) * t * FIN, l * FIN, t * FIN) })); i.label = AJOUT; i.eventMode = 'none'; i.scale.set(1 / FIN); i.x = k.x - l / 2; i.y = k.y + 17 - t; i.zIndex = c * 100 + 1; p.coiffes.push(i); s.devant.addChild(i); }); p.neuf = true;
  }
  // Le vide laissé par le décor caché. Le choix des places est dans plateau.js ; ici, on copie les images du jeu. Chacune existe jusqu'à trois fois (jour, soir, nuit), et le jeu montre la bonne : nos copies suivent la leur, donc aussi l'heure et le ciel.
  function decombler(p) { for (const x of p.ajouts ?? []) if (!x.i.destroyed) x.i.destroy(); p.ajouts = []; for (const i of p.coiffes ?? []) if (!i.destroyed) { i.filters = null; i.destroy(); } p.coiffes = []; for (const t of p.decoupes?.values() ?? []) t.destroy(true); p.decoupes = null; }
  // Copie d'une image du jeu, à une autre place ou une autre taille. coupe : sans ce qui passe sur les cases.
  function ajouter(s, p, x, [px, py], k, rang, coupe, part) { const i = new W.PIXI.Sprite(x.texture); i.label = AJOUT; i.eventMode = 'none'; i.anchor.x = x.anchor.x; i.anchor.y = x.anchor.y; i.scale.x = x.scale.x * k; i.scale.y = x.scale.y * k; i.x = px; i.y = py; i.zIndex = rang; p.ajouts.push({ i, x, coupe, part, uid: null }); s.devant.addChild(i); return i; }
  function combler(s, p, tries, place, masque, pans, coucher) {
    const o = reglages.options, groupes = new Map(), plantes = new Set(), recoltes = new Set();
    for (const x of s.devant.children) { if (!estDecor(x) || !x.zIndex) continue; const k = place(x); if (x.label === 'rooted-plant') plantes.add(k); else if (x.label === 'harvest-plant') recoltes.add(k); else if (x.anchor && x.blendMode !== 'add') { if (!groupes.has(k)) groupes.set(k, []); groupes.get(k).push(x); } }
    // Silhouette d'une image : ses points pleins, écarts depuis son pied.
    const silhouette = (x) => { const a = x.texture && masque(x.texture), b = x.getLocalBounds(), w = (b.maxX - b.minX) / 48, h = (b.maxY - b.minY) / 48, points = []; if (a) for (let n = 0; n < 2304; n++) if (a[4 * n + 3] > 90) points.push([(b.minX + (n % 48 + 0.5) * w) * x.scale.x, (b.minY + ((n / 48 | 0) + 0.5) * h) * x.scale.y]); return { points, b, w, h }; };
    // Les falaises sont des tranches hautes parmi les sols. Leurs 30 premiers pixels sont l'herbe du dessus, où une plante peut pousser.
    const falaises = s.sols.children.filter((x) => x.zIndex >= 0 && x.texture?.source?.resource).flatMap((x) => { const b = x.getLocalBounds(), h = (b.maxY - b.minY) * Math.abs(x.scale.y); if (!(h > 100 && h < 300)) return []; const { points } = silhouette(x), haut = points.reduce((m, [, v]) => Math.min(m, v), Infinity); return [{ x: x.x, y: x.y, points: points.filter(([, v]) => v > haut + 30) }]; });
    for (const x of pans) falaises.push({ x: x.x, y: x.y, points: silhouette(x).points });
    const sources = [...groupes].filter(([k]) => tries.has(k)).map(([k, l]) => {
      const x = l[0], { points, b, w, h } = silhouette(x);
      return { l, x: x.x, y: x.y, image: x.texture.uid, rang: x.zIndex, points, aire: points.length * Math.abs(w * h * x.scale.x * x.scale.y), haut: Math.abs((b.maxY - b.minY) * x.scale.y), cache: tries.get(k), plante: plantes.has(k), seule: recoltes.has(k) || x.zIndex % 100 !== 0 };
    });
    const copier = (x, ou, k, rang, coupe, part = o.autour / 100) => ajouter(s, p, x, ou, k, rang, coupe, part);
    let poses = []; const poser = (l, part, rangs) => { for (const q of l) { let ombre = null; for (const x of sources[q.n].l) { const i = copier(x, [q.x, q.y], q.k, rangs(q.rang), false, part); ombre ??= i; } if (ombre && q.bloc === undefined) coucher(ombre, part); } }, rangs = (r) => Math.floor(r) * 100 + 5 + r % 1;
    if (o.autour === 0) {} else if (o.combler === 'coupe') { for (const q of sources) if (q.cache && q.aire >= Plateau.GRAND) for (const x of q.l) copier(x, [x.x, x.y], 1, x.zIndex, true); }
    else poser(poses = Plateau.combler(p.d.cases, sources, { genre: o.combler, densite: o.densite, blocs: o.blocs, eau: p.d.z.rive, falaises, terre: p.d.porte }), o.autour / 100, rangs);
    if (o.ambiance > 0) poser(Plateau.ambiance(p.d.cases, sources, { force: o.ambiance, blocs: o.blocs, eau: p.d.z.rive, falaises, deja: poses, terre: p.d.porte }), 1, rangs);
    if (o.autour > 0) for (const q of Plateau.salle(p.d.cases, sources, { genre: o.salles, blocs: o.blocs, eau: p.d.z.rive, terre: p.d.terre })) for (const x of sources[q.n].l) copier(x, [q.x, q.y], q.k, rangs(q.rang), false, q.part * o.autour / 100); // sans ombre : il n'y a pas de sol
    suivreAjouts(p);
  }
  // L'image d'un grand décor sans ce qui passe sur les cases, faite une fois par image du jeu et par place.
  function decoupe(p, x) {
    p.decoupes ??= new Map(); const t = x.texture, id = [t.uid, x.x, x.y, x.scale.x].join(); if (p.decoupes.has(id)) return p.decoupes.get(id);
    const b = x.getLocalBounds(), e = Math.abs(x.scale.x), c = W.document.createElement('canvas'), f = t.frame, r = t.source.resolution || 1, q = Math.min(1, FIN * e); c.width = Math.ceil((b.maxX - b.minX) * q); c.height = Math.ceil((b.maxY - b.minY) * q); const g = c.getContext('2d');
    g.drawImage(t.source.resource, f.x * r, f.y * r, f.width * r, f.height * r, 0, 0, c.width, c.height); const kx = q / x.scale.x, ky = q / x.scale.y; g.setTransform(kx, 0, 0, ky, -x.x * kx - b.minX * q, -x.y * ky - b.minY * q); Plateau.decouper(g, p.d.cases, reglages.options.blocs);
    const n = W.PIXI.Texture.from(c); n.part = q; p.decoupes.set(id, n); return n;
  }
  function suivreAjouts(p) {
    for (const n of p.ajouts) { const { i, x, part } = n; if (i.destroyed) continue; if (x.destroyed || !x.texture?.source) { i.visible = false; continue; } i.visible = x.visible; i.alpha = x.alpha * part; if (x.tint !== undefined && i.tint !== x.tint) i.tint = x.tint; if (!x.visible || n.uid === x.texture.uid) continue; n.uid = x.texture.uid; if (n.coupe) { const t = decoupe(p, x), b = x.getLocalBounds(); i.texture = t; i.scale.x = x.scale.x / t.part; i.scale.y = x.scale.y / t.part; i.anchor.x = -b.minX / (b.maxX - b.minX); i.anchor.y = -b.minY / (b.maxY - b.minY); } else i.texture = x.texture; }
  }
  // Le jeu a une seule image pour toutes les ombres de son décor, caché ou non : on la remplace par la nôtre, et on suit sa force selon l'heure et le ciel.
  function ombrer(s, p, couches) {
    const o = reglages.options, trouver = (l) => l.map((n) => chercher(s.fond, n)).filter(Boolean), jour = trouver(['village-day-shadow', 'astrub-day-shadow', 'astrub-night-shadow']);
    for (const n of [...jour, ...trouver(['tree-contrast', 'astrub-tree-shadows'])]) { p.touches.push({ o: n, part: 0, rendu: n.renderable, alpha: n.alpha, mis: NaN }); n.renderable = false; }
    p.force = jour.length ? () => jour.reduce((v, n) => v + (n.destroyed ? 0 : n.alpha), 0) : ((n) => () => (n && !n.destroyed ? n.alpha : 0.36))(chercher(s.fond, 'actor-shadows'));
    // Les herbes et l'eau du jeu reçoivent aussi ces ombres, et ses rayons percent un feuillage : chacun a sa force, remise à chaque image.
    const part = (u, k, v) => p.parts.push({ u, k, part: v, base: u[k], mis: NaN }), voir = (n) => { const r = n.shader?.resources; if (r) for (const k of Object.getOwnPropertyNames(r)) { const u = r[k]?.uniforms; if (!u) continue; if ('uStrength' in u && 'uNightMix' in u) { part(u, 'uStrength', 0); part(u, 'uContrast', 0); } if (o.rayons < 100 && 'uTrees' in u && 'uHaze' in u) { part(u, 'uTrees', o.rayons / 100); part(u, 'uHaze', o.rayons / 100); } } for (const x of n.children ?? []) voir(x); }; voir(s.monde.parent ?? s.monde);
    if (o.ombres > 0) {
      p.toileOmbres ??= p.d.toile(1); Plateau.ombres(p.toileOmbres, p.d.cases, couches, o);
      if (!p.ombres) { p.ombres = enImage(p.toileOmbres.canvas, 'plateau-ombres'); p.ombres.scale.set(1); p.image.parent.addChildAt(p.ombres, p.image.parent.getChildIndex(p.image) + 1); p.ombres.filters = [new W.PIXI.BlurFilter({ strength: 1.3, quality: 2, resolution: 'inherit' })]; } else p.ombres.texture.source.update();
    }
    if (p.ombres) p.ombres.visible = o.ombres > 0; ombrager(p);
  }
  function ombrager(p) {
    if (p.ombres) p.ombres.alpha = Math.min(0.75, p.force() * 1.6) * reglages.options.ombres / 100;
    for (const x of p.parts) if (x.u[x.k] !== x.mis) { x.base = x.u[x.k]; x.mis = x.u[x.k] = Math.fround(x.base * x.part); }
  }
  // Le jeu garde son propre mode tactique « allumé » d'un combat à l'autre : on l'éteint pour le nôtre, par son bouton, et on le rallume en revenant à l'officiel.
  function officiel(oui) { if (allume() !== oui) bouton().click(); }
  function suivre() {
    clearTimeout(prevu); prevu = 0;
    try {
      const nous = reglages.style !== 'officiel' && !casse;
      const combat = enCombat(), essai = !combat && nous && !!gdm && Date.now() < apercu;
      if ((!combat && !essai) || !gdm) { retirer(); attend = 0; if (nous) { preparer(); guetter(); } if (nous) noter('Prêt : il s’affichera au prochain combat.'); else if (!eteint) arreter(); return; }
      if (!nous) { retirer(); if (eteint) { eteint = false; if (visible) officiel(true); visible = true; } return arreter(); }
      if (combat && allume()) { if (clicJoueur && eteint) visible = !visible; clicJoueur = false; eteint = true; retirer(); officiel(false); return; } clicJoueur = false;
      if (combat && !visible) { retirer(); return noter('Éteint avec le bouton du jeu. Le même bouton le rallume.'); }
      if (combat) eteint = true; if (W.document.querySelector('canvas[data-terrain-mode]')?.dataset.terrainMode === 'tactical') return;
      const s = scene();
      if (!s) { retirer(); if (essai) return noter('Prêt : il s’affichera au prochain combat.'); attend ||= Date.now(); if (Date.now() - attend > 8000) couper(applis.length ? 'Le jeu a changé : son mode officiel est revenu.' : 'Recharge la page du jeu pour l’activer.'); return; } attend = 0;
      if (!pose || pose.image.destroyed || !pose.image.parent || pose.relief.destroyed || !pose.relief.parent || pose.sols !== s.sols || pose.cle !== cleDessin(s)) poser(s); else if (pose.regle !== cle || (pose.decor !== cleDecor(s) && Date.now() - dernierDecor > 700)) decorer(s); noter(essai ? 'Aperçu dans le jeu, hors combat, pendant 20 secondes.' : 'Affiché dans le jeu.');
    } catch (e) { couper('Le jeu a changé : son mode officiel est revenu. (' + String(e?.message ?? e).slice(0, 80) + ')'); }
    dernierSuivi = Date.now();
  }
  // Hors combat, quand la carte est posée depuis un instant : le dessin est fait d'avance, pendant un temps mort de la page.
  function preparer() {
    if (!gdm || W.document.querySelector('canvas[data-terrain-mode]')?.dataset.terrainMode === 'tactical') return; const s = scene(); if (!s) return; const k = cleDessin(s);
    if (pret?.cle === k) return; if (calme[1] !== k) { calme = [Date.now(), k]; return; } if (Date.now() - calme[0] < 450) return; calme = [Infinity, k];
    (W.requestIdleCallback ?? ((f) => setTimeout(f, 0)))(() => { try { const x = scene(); if (x && !enCombat() && gdm && cleDessin(x) === k) dessiner(x); } catch { pret = null; } }, { timeout: 1500 });
  }
  // Le début du combat est vu tout de suite, sans attendre le prochain passage.
  function guetter() { const n = W.document.querySelector('#fight-controls'); if (!n || guet?.n === n || !W.MutationObserver) return; guet?.o.disconnect(); const o = new W.MutationObserver(suivre); o.observe(n, { attributes: true, attributeFilter: ['hidden'] }); guet = { n, o }; }
  function couper(raison) { casse = true; noter(raison); try { retirer(); } catch { pose = null; } if (eteint) try { suivre(); } catch { arreter(); } }
  function arreter() { clearInterval(minuterie); minuterie = 0; guet?.o.disconnect(); guet = null; pret = grand = garni = null; }
  W.document.addEventListener('click', (e) => { if (minuterie && e.isTrusted && e.target?.closest?.('#tactical')) { clicJoueur = true; setTimeout(suivre, 0); } }, true);
  return {
    regler(r) { const c = JSON.stringify(r ?? null); if (!r || c === cle) return; if (r.style !== reglages.style) { casse = false; dit = ''; } cle = c; reglages = r; peinture = JSON.stringify([r.style, Object.entries(r.options ?? {}).filter(([k]) => !HORS_DESSIN.includes(k) && (k !== 'autour' || r.style === 'tactique'))]); if (recu) apercu = Date.now() + APERCU; recu = true; // changé en direct : visible tout de suite, même hors combat
       if (r.style === 'officiel') noter(''); if (r.style !== 'officiel' || eteint || pose) { minuterie ||= setInterval(suivre, 250); /* tout de suite : une minuterie attendrait une seconde dans une fenêtre cachée. Pendant qu'on glisse un curseur, douze fois par seconde au plus. */ if (Date.now() - dernierSuivi > 80) suivre(); else prevu ||= setTimeout(suivre, 80); } },
    carte(p) { if (casse && p && p !== gdm) { casse = false; dit = ''; } /* une panne ne vaut que pour sa carte */ gdm = p; if (!p) { try { retirer(); } catch { pose = null; } } else if (minuterie) setTimeout(suivre, 0); },
    etat: () => dit,
  };
};
