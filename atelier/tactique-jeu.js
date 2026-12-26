// Pose notre mode tactique dans le jeu. Affichage seulement : rien n'est envoyé, rien ne touche aux décisions de jeu.
// La carte normale du jeu reste en place, vivante (eau, nuit, météo, lumières) ; une seule image se glisse entre son sol et ses ombres, dessinée une fois par carte.
// Trois images : le terrain sous les ombres, les cases de départ, et les obstacles au-dessus des surlignages du jeu, qui passent ainsi sous les blocs. Le dessin est préparé dès l'arrivée sur la carte : au combat, il n'y a plus qu'à le poser.
// Au moindre imprévu (le jeu a changé), tout se retire et le mode tactique du jeu revient, sans message d'erreur à l'écran.
// eslint-disable-next-line no-unused-vars -- mis à la suite de plateau.js dans l'extension
const Tactique = (W, Plateau, direEtat) => {
  const applis = []; let reglages = { style: 'officiel', options: {} }, cle = '', gdm = '', minuterie = 0, pose = null, casse = false, eteint = false, visible = true, clicJoueur = false, attend = 0, dernierDecor = 0, dit = '', pret = null, calme = [0, ''], guet = null, peinture = '', recu = false, apercu = 0, dernierSuivi = 0, prevu = 0, tri = { carte: '', vus: new WeakMap() }, grand = null, garni = null;
  // Réglages qui ne touchent pas au dessin du terrain : les changer ne le refait pas.
  const HORS_DESSIN = ['decor', 'herbe', 'ombres', 'rayons', 'combler', 'densite', 'flaques', 'ambiance', 'ambianceQuoi', 'salles', 'lueurs', 'ameOmbres'], APERCU = 20000;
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
  const besoin = (o) => (o.ame ?? 'aucune') !== 'aucune' || ((o.motif ?? 'aucun') !== 'aucun' && (o.motifQuoi ?? 'sol') !== 'sol') || o.tachesCouleurs === 'carte' || (!!o.rendu && o.rendu !== 'aucun') || o.bordFlore > 0 || (o.joints > 0 && (o.jointsGenre === 'vraie' || o.jointsGenre === 'fleurs')), compter = (s) => { if (!besoin(reglages.options)) return 0; if (pose && pose.sols === s.sols && Date.now() - pose.ne > 4000 && pose.flore) return pose.flore; const f = flore(s); return f.herbes.length + f.plantes.length; };
  // Les roches des montagnes remplacent leurs blocs : le dessin attend qu'elles soient chargées. Compté comme la végétation.
  const roches = (s) => { if (pose && pose.sols === s.sols && Date.now() - pose.ne > 4000 && pose.roches !== undefined) return pose.roches; let n = 0; for (const x of s.devant.children) if (tranche(x)) n++; return n; };
  // Ce qui change le dessin, et ce qui change seulement le décor à cacher.
  // « draped-shadow » : ombres d'un combattant sur un muret, posées et retirées par le jeu en plein combat. Comptées, elles faisaient refaire tout le dessin à chaque pas (nuit du 24/12).
  const cleDessin = (s) => [gdm, peinture, s.sols.children.filter((x) => x.label !== 'draped-shadow' && x.texture?.source?.resource).length, !!eauDuJeu(s), neige(s), neige(s) && !!chercher(s.fond, 'village-moon-snow'), compter(s), debout(reglages.options) && roches(s)].join('|'), cleDecor = (s) => s.devant.children.filter(estDecor).length;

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
    const enGrand = () => { const g = toile(FIN); for (const x of s.sols.children) if (x.zIndex >= -1e9 && x.zIndex < 5998) copier(g, x); return g.canvas; };
    // Le même en grand, sans les lumières du jeu, quand on veut son relief dans les cases. Gardé d'un réglage à l'autre.
    const ks = k.replace(peinture, ''); if ((o.motif ?? 'aucun') === 'aucun') grand = null; else if (grand?.cle !== ks) grand = { cle: ks, c: enGrand() };
    // La végétation, en trois images : couleurs et dessins que le combat retire. Un arbre y est couché autour de son pied, comme ses feuilles tombées : debout, il colorerait des cases loin derrière lui.
    const enVert = () => { const f = flore(s), coller = (g, x, k, dy) => { const f = x.texture.frame, q = x.texture.source.resolution || 1, b = x.getLocalBounds(); g.save(); g.translate(x.x, x.y + dy); g.rotate(x.rotation); g.scale(x.scale.x, x.scale.y * k); try { g.drawImage(x.texture.source.resource, f.x * q, f.y * q, f.width * q, f.height * q, b.minX, b.minY, b.maxX - b.minX, b.maxY - b.minY); } catch {} g.restore(); }, faire = (l, k = () => 1) => { const g = toile(FIN); for (const x of l) { const p = k(x); coller(g, x, p, p < 0.7 ? 13 : 0); } return g.canvas; }, haut = (x) => { const b = x.getLocalBounds(); return (b.maxY - b.minY) * Math.abs(x.scale.y); }, arbre = (x) => { const b = x.getLocalBounds(), h = haut(x); return h > 95 && h > 1.1 * (b.maxX - b.minX) * Math.abs(x.scale.x); }, etale = (x) => { const b = x.getLocalBounds(); return b.maxY > 0.3 * (b.maxY - b.minY); }; /* une grande touffe d'herbe est plus large que haute : elle est déjà à plat */ return { herbes: faire(f.herbes), plantes: faire(f.plantes.filter((x) => !arbre(x)).sort((a, b) => a.zIndex - b.zIndex), (x) => (etale(x) ? 1 : 0.75)), arbres: faire(f.plantes.filter(arbre), (x) => Math.min(0.9, 50 / haut(x))) }; };
    let vert = null; if (besoin(o)) { const kf = gdm + '|' + compter(s); if (garni?.cle !== kf) garni = { cle: kf, f: enVert() }; vert = garni.f; } else garni = null;
    // Le vrai sol seulement : ni les dalles que le jeu ajoute pour boucher le noir (rang entre -1001 et -1000), ni ses calques de lumière (5998 et plus). Un mur ou une paroi n'est pas un sol : rien n'y tiendrait.
    const ferme = toile(0.25); for (const x of s.sols.children) if (x.zIndex < 5998 && (x.zIndex === -1001 || x.zIndex >= -1000)) { const b = x.zIndex >= 0 && x.texture?.source?.resource ? x.getLocalBounds() : null; ferme.globalCompositeOperation = b && (b.maxY - b.minY) * Math.abs(x.scale.y) > 90 ? 'destination-out' : 'source-over'; copier(ferme, x); }
    let sol = null; const terre = (x, y) => { sol ??= ferme.getImageData(0, 0, ferme.canvas.width, ferme.canvas.height); const X = Math.round((x + MARGE) / 4), Y = Math.round(y / 4); return X >= 0 && Y >= 0 && X < sol.width && Y < sol.height && sol.data[4 * (Y * sol.width + X) + 3] > 120; };
    // La neige du jeu déborde sur l'eau en losanges : on la recopie pour la découper sur la vraie rive.
    let manteau = null; if (neige(s) && eauDuJeu(s)) { const n = chercher(s.fond, 'village-snow-ground'); if (n?.texture?.source?.resource) { manteau = toile(1); copier(manteau, n); } }
    let eau = null; const jeu = eauDuJeu(s); if (jeu) { eau = toile(0.5); eau.drawImage(jeu.c, jeu.x, jeu.y, jeu.c.width * 2, jeu.c.height * 2); }
    Plateau.etangs(cases, largeur, eau); const monts = debout(o) ? montagnes(s, cases, largeur) : null; for (const c of monts?.corps ?? []) cases[c].genre = Plateau.DEHORS; const g = toile(FIN), relief = toile(FIN), commun = { sol: petit, eau, neige: neige(s), manteau: manteau?.canvas, toile: () => toile(FIN) }, z = Plateau.dessiner(g, cases, largeur, { ...commun, style: reglages.style, fin: grand?.c, flore: vert, relief, o });
    return (pret = { cle: k, essai: { commun, largeur, fin: grand?.c, vert, enGrand, enVert }, manteau: !!manteau, neige: neige(s), sol: g.canvas, relief: relief.canvas, z, cases, monts, toile, terre, /* une salle fermée : ses murs et le noir autour ne portent rien */ porte: s.sols.children.some((x) => x.label === 'crypt-depth') ? () => false : terre });
  }
  // Pour l'atelier : un coin du bord dessiné avec un autre réglage, à part, sans toucher à la carte affichée. coin : 0 pour le plus parlant, puis les suivants.
  const VIGNETTE = [174, 102], TOUR = 70; // TOUR : ce qu'on dessine autour, pour que le bord tombe juste. Un petit coin au lieu de toute la carte : bien plus rapide
  // Un bon coin montre les deux : des cases, et le décor juste à côté. Ni trou ni bloc au milieu.
  function coinsDuBord(d) {
    const P = 9, L = (d.essai.largeur - 1) * 53, H = Math.max(...d.cases.map((c) => c.y0)), [a, b] = VIGNETTE, X0 = 4 - MARGE, w = Math.ceil((L - 2 * X0) / P), h = Math.ceil(H / P), sorte = new Uint8Array(w * h); for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (d.terre(X0 + (i + 0.5) * P, (j + 0.5) * P)) sorte[j * w + i] = 2;
    for (const k of d.cases) if (k.genre !== Plateau.DEHORS) for (let j = Math.max(0, Math.floor((k.y - 14) / P)); j <= Math.min(h - 1, (k.y + 14) / P); j++) for (let i = Math.max(0, Math.floor((k.x - 27 - X0) / P)); i <= Math.min(w - 1, (k.x + 27 - X0) / P); i++) if (Math.abs(X0 + (i + 0.5) * P - k.x) / 26.5 + Math.abs((j + 0.5) * P - k.y) / 13.5 <= 1.05) sorte[j * w + i] = k.genre === Plateau.SOL ? 1 : 0;
    const l = [], A = Math.floor(a / P), B = Math.floor(b / P), N = A * B; for (let j = 0; j + B <= h; j += 2) for (let i = 0; i + A <= w; i += 2) { let sol = 0, bord = 0; for (let v = j; v < j + B; v++) for (let u = i; u < i + A; u++) { const t = sorte[v * w + u]; if (t === 1) sol++; else if (t === 2) bord++; } const note = Math.min(sol, N * 0.55) * Math.min(bord, N * 0.42) / N / N * ((sol + bord) / N); if (note > 0) l.push([X0 + i * P, j * P, note]); }
    l.sort((p, q) => q[2] - p[2]); const gardes = []; for (const c of l) if (c[2] > 0.3 * l[0][2] && gardes.every((g) => Math.abs(g[0] - c[0]) > a * 0.7 || Math.abs(g[1] - c[1]) > b * 0.7)) gardes.push(c); return gardes.slice(0, 12);
  }
  function vignette(r, coin = 0) {
    const d = pret, e = d?.essai; if (!e || !W.document) return null; d.coins ??= coinsDuBord(d); if (!d.coins.length) return null; const o = r.options, [x, y] = d.coins[coin % d.coins.length], [a, b] = VIGNETTE; e.fin ??= e.enGrand(); if (besoin(o)) e.vert ??= e.enVert();
    const x0 = x - TOUR, y0 = y - TOUR, toile = () => { const c = W.document.createElement('canvas'); c.width = (a + 2 * TOUR) * FIN; c.height = (b + 2 * TOUR) * FIN; const g = c.getContext('2d'); g.setTransform(FIN, 0, 0, FIN, -x0 * FIN, -y0 * FIN); return g; }, couper = (i) => { const g = toile(); g.drawImage(i, -MARGE, 0, i.width / FIN, i.height / FIN); return g.canvas; };
    if (d.coupe?.cle !== coin) d.coupe = { cle: coin, fin: couper(e.fin) }; if (besoin(o)) d.coupe.vert ??= Object.fromEntries(Object.entries(e.vert).map(([k, i]) => [k, couper(i)])); const manteau = e.commun.manteau ? couper(e.commun.manteau) : undefined;
    const g = toile(), relief = toile(); Plateau.dessiner(g, d.cases, e.largeur, { ...e.commun, manteau, toile, extrait: true, style: r.style, fin: (o.motif ?? 'aucun') === 'aucun' ? undefined : d.coupe.fin, flore: besoin(o) ? d.coupe.vert : null, relief, o }); const c = W.document.createElement('canvas'); c.width = a * FIN; c.height = b * FIN; const q = c.getContext('2d'); q.fillStyle = '#14181a'; q.fillRect(0, 0, c.width, c.height); for (const i of [d.coupe.fin, g.canvas, relief.canvas]) q.drawImage(i, (x - x0) * FIN, (y - y0) * FIN, a * FIN, b * FIN, 0, 0, c.width, c.height); return { c, coins: d.coins.length };
  }
  const enImage = (c, nom) => { const i = new W.PIXI.Sprite(W.PIXI.Texture.from(c)); i.label = nom; i.x = -MARGE; i.scale.set(1 / FIN); return i; };
  function poser(s) {
    const d = dessiner(s); retirer(); const image = enImage(d.sol, 'plateau'), relief = enImage(d.relief, 'plateau-relief');
    const p = pose = { image, relief, d, touches: [], parts: [], ajouts: [], coiffes: [], filtres: [], zones: null, vues: '', cle: d.cle, sols: s.sols, decor: -1, ne: Date.now(), flore: 0 }; p.flore = compter(s); p.roches = debout(reglages.options) ? roches(s) : undefined;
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
    const jouables = cases.filter((c) => c.genre === Plateau.SOL), touche = (c) => !!c?.genre && (c.genre === Plateau.SOL || jouables.some((k) => Math.abs(k.x - c.x) < 30 && Math.abs(k.y0 - c.y0) < 16));
    const sous = (x, d = 20) => touche(cases.reduce((m, c) => { const e = Math.hypot(c.x - x.x, (c.y0 - x.y) * 2); return e < m[1] ? [c, e] : m; }, [null, d])[0]);
    // Une case compte comme cachée quand deux de ses cinq repères le sont : une feuille qui dépasse ne suffit pas.
    const REPERES = [[0, 0], [-13, 0], [13, 0], [0, -6], [0, 6]];
    const masque = silhouetteDe;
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
    const pans = [];
    const monts = p.d.monts?.tranches ?? new Map(), tranches = []; // les montagnes gardées, un peu plus basses, à la place de leurs blocs
    const hotes = [], lueurs = [], fantomes = o.ameOmbres > 0 ? vivants(s) : null; // un arbre retiré peut laisser son ombre
    for (const x of s.devant.children) {
      if (!estDecor(x) || !x.renderable) continue; if (LUEUR.test(x.label ?? '')) { lueurs.push(x); continue; } if (!x.zIndex) { herbe(x, true); continue; }
      const g = gene(x, () => sous(x) || cache(x, x.y + 4)), part = g ? o.decor : o.autour; if (g && pend(x)) { pans.push(x); toucher(x, 0, true); continue; } const m = x.anchor && x.blendMode !== 'add' ? monts.get(rangee(x)) : undefined; if (m) { tries.set(place(x), false); toucher(x, 0, true); hotes.push([x, 0, true]); if (m.haut > 0) tranches.push([x, m]); continue; } if (!tries.has(place(x))) tries.set(place(x), g); if (part > 0 && x.visible !== false && x.blendMode !== 'add') coucher(x, part / 100); else if (g && fantomes?.has(ici(x)) && x.visible !== false && x.blendMode !== 'add') coucher(x, o.ameOmbres / 100); if (part < 100) toucher(x, part / 100, true); hotes.push([x, part, g]);
    }
    // Une lueur suit son objet, sinon il en reste un fantôme. Au choix, elle reste un peu visible si elle ne passe devant aucune case jouable. Celle d'un combattant n'est jamais touchée.
    for (const x of lueurs) { const l = hotes.filter(([h]) => x.zIndex >= h.zIndex && x.zIndex - h.zIndex < 0.3); if (!l.length) continue; const [h, part, g] = l.reduce((a, b) => (b[0].zIndex > a[0].zIndex ? b : a)), reste = g && o.decor === 0 && o.lueurs > 0 && !cache(h) ? o.lueurs : part; if (reste < 100) toucher(x, reste / 100, false); }
    // L'ombre d'un combattant couchée sur un objet suit cet objet : caché, elle l'est aussi. Le jeu en crée pendant le combat, et leur donne leur nom juste après.
    const draper = (x) => { if (x.destroyed || x.label !== DRAPE || p.touches.some((t) => t.o === x)) return; const h = hotes.find(([h]) => x.zIndex >= h.zIndex && x.zIndex - h.zIndex < 0.3); if (h && h[1] < 100) toucher(x, h[1] / 100, false); };
    s.devant.children.forEach(draper); if (s.devant.on) { const arrive = (x) => { if (x.label !== AJOUT) setTimeout(() => { if (pose === p && p.drapes === fin) draper(x); }, 0); }, fin = () => s.devant.off('childAdded', arrive); s.devant.on('childAdded', arrive); p.drapes = fin; }
    if (o.autour > 0) for (const x of pans) ajouter(s, p, x, [x.x, x.y], 1, x.zIndex, true, o.autour / 100); const roches = tranches.map(([x, m]) => { const i = ajouter(s, p, x, [x.x, x.y], 1, x.zIndex, true, o.autour / 100); p.ajouts.at(-1).mont = m; return [x, i]; }); for (const { c, de, m } of p.d.monts?.copies ?? []) { const k = cases[c]; for (const x of s.devant.children) if (tranche(x) && rangee(x) === de) { ajouter(s, p, x, [k.x, k.y0], 1, c * 100 + x.zIndex % 100, true, o.autour / 100); Object.assign(p.ajouts.at(-1), { mont: m, ici: [k.x, k.y0] }); } } suivreAjouts(p); for (const [x, i] of roches) if (x.visible !== false && x.alpha > 0.01 && x.zIndex % 100 === 0) coucher(i, o.autour / 100, { ombre: null });
    if (o.decor === 0 && ((o.autour > 0 && (o.combler !== 'rien' || o.salles !== 'rien')) || o.ambiance > 0)) combler(s, p, tries, place, masque, pans, (x, part) => coucher(x, part, { ombre: null }));
    coiffer(s, p, masque);
    ombrer(s, p, couches);
  }
  // Une montagne est faite de tranches de roche posées côte à côte, souvent sur des cases d'obstacle, entre un étage du haut et un étage du bas. Triées une à une, il n'en restait que celles du milieu, et nos blocs se battaient avec elles.
  // Ici, toute la montagne reste, à la place de ses blocs. Elle descend juste assez pour ne cacher aucune case jouable derrière elle : son herbe et sa roche restent, son pied ne bouge pas.
  const rangee = (x) => Math.floor(x.zIndex / 100) + '|' + x.x + '|' + x.y;
  const silhouetteDe = (t) => { if (tri.carte !== gdm) tri = { carte: gdm, vus: new WeakMap() }; const m = (tri.masques ??= new Map()); if (!m.has(t.uid)) { let d = null; try { const f = t.frame, q = t.source.resolution || 1, c = W.document.createElement('canvas'); c.width = c.height = 48; const z = c.getContext('2d', { willReadFrequently: true }); z.drawImage(t.source.resource, f.x * q, f.y * q, f.width * q, f.height * q, 0, 0, 48, 48); d = z.getImageData(0, 0, 48, 48).data; } catch {} m.set(t.uid, d); } return m.get(t.uid); };
  const pend = (x) => { if (!x.anchor || /plant/.test(x.label ?? '')) return false; const b = x.getLocalBounds(), h = (b.maxY - b.minY) * Math.abs(x.scale.y); return h >= 100 && b.minY * Math.abs(x.scale.y) > -0.1 * h; };
  // Une tranche de roche, d'après la taille de son image : haute, étroite, debout.
  const tranche = (x) => { const f = x.texture?.frame; if (!f || !x.zIndex || !x.anchor || x.rotation || x.blendMode === 'add') return false; const h = f.height * Math.abs(x.scale.y), w = f.width * Math.abs(x.scale.x); return h >= 120 && w <= 130 && h >= 1.6 * w && estDecor(x) && !LUEUR.test(x.label ?? '') && !/plant/.test(x.label ?? ''); };
  const debout = (o) => o.autour > 0 && o.decor < 100;
  // On tasse la roche entre l'herbe du dessus et le pied, qui gardent leur dessin. Des stries verticales tassées restent des stries. R : hauteur gardée, sur H.
  const CRETE = 44, PIED = 34, PENTE = 1.3, MORD = 10, tasser = (h, R, H) => { if (R >= H) return h; const c = Math.min(CRETE, 0.6 * R), f = Math.min(PIED, 0.25 * R); return h <= f ? h : h >= H - c ? h - H + R : f + (h - f) * (R - c - f) / (H - c - f); };
  // tranches : pour chaque place, la ligne de son pied (P) et la hauteur gardée à chaque colonne (R). corps : les cases d'obstacle et les trous que la montagne couvrait, et qu'elle couvre encore. copies : une roche de plus là où une case du corps restait à nu.
  function montagnes(s, cases, largeur) {
    const l = new Map(), plantes = new Set(), corps = new Set(), copies = [], tranches = new Map(); for (const x of s.devant.children) if (x.label === 'rooted-plant' || x.label === 'harvest-plant') plantes.add(rangee(x));
    for (const x of s.devant.children) {
      if (!tranche(x)) continue; const k = rangee(x); if (l.has(k) || plantes.has(k) || pend(x)) continue; const a = silhouetteDe(x.texture), b = x.getLocalBounds(); if (!a) continue;
      const col = [], rangs = new Map(); let plein = 0; for (let i = 0; i < 48; i++) { let j0 = 0; while (j0 < 48 && a[4 * (j0 * 48 + i) + 3] <= 90) j0++; if (j0 > 47) continue; let j1 = 47; while (a[4 * (j1 * 48 + i) + 3] <= 90) j1--; const u = (b.minX + (i + 0.5) / 48 * (b.maxX - b.minX)) * x.scale.x, V = (j) => (b.minY + j / 48 * (b.maxY - b.minY)) * x.scale.y; plein = Math.max(plein, V(j1 + 1) - V(j0)); col.push([u, V(j0), V(j1 + 1)]); for (let j = j0; j <= j1; j++) if (a[4 * (j * 48 + i) + 3] > 90) { const y = Math.round((x.y + V(j)) / 6), e = rangs.get(y), X = x.x + u; if (!e) rangs.set(y, [X, X]); else { e[0] = Math.min(e[0], X); e[1] = Math.max(e[1], X); } } }
      const n = Math.floor(x.zIndex / 100), c = cases[n]; if (!c || !col.length) continue; l.set(k, { k, x: x.x, y: x.y, n, obstacle: c.genre === Plateau.BLOC || c.genre === Plateau.TROU, col: col.sort((u, v) => u[0] - v[0]), rangs, plein });
    }
    const reste = new Set(l.keys()), COINS = [[0, 0], [-13, 0], [13, 0], [0, -6], [0, 6]], couvre = (a, c, haut) => COINS.filter(([u, v]) => a.col.some(([w, v0, v1]) => Math.abs(a.x + w - c.x - u) < 1.6 && c.y + v > haut(a, w, v0) && c.y + v < a.y + v1)).length > 2,
      // Deux tranches de la même roche se touchent sur presque toute leur hauteur. Deux arbres ou deux statues ne se touchent que par endroits.
      hauteur = (l) => Math.max(...l.map((a) => Math.max(...a.col.map(([u, v0]) => a.pied(u) - v0)))), autour = (n) => [largeur, largeur - 1, -largeur, 1 - largeur].map((p) => n + p).filter((v) => cases[v] && Math.abs(Math.abs(cases[v].x - cases[n].x) - 26.5) < 1), joints = new Map(), voisins = (a, b) => { if (Math.abs(a.x - b.x) > 54 || Math.abs(a.y - b.y) > 27.5) return false; const k = a.x < b.x || (a.x === b.x && a.y < b.y) ? a.k + b.k : b.k + a.k; if (!joints.has(k)) { let n = 0, t = 0; for (const [y, [u, v]] of a.rangs) { const e = b.rangs.get(y); if (!e) continue; t++; if (Math.max(u, e[0]) - Math.min(v, e[1]) < 4) n++; } joints.set(k, t > 8 && n > 0.8 * t); } return joints.get(k); };
    for (const k of l.keys()) {
      if (!reste.delete(k)) continue; const g = [k]; for (let i = 0; i < g.length; i++) for (const n of reste) if (voisins(l.get(g[i]), l.get(n))) { reste.delete(n); g.push(n); } const t = g.map((n) => l.get(n)); if (t.length < 2) continue; asseoir(t); let H = hauteur(t);
      // Son corps : les cases sous ses tranches, puis de proche en proche les obstacles qu'elle couvrait, et ceux collés à son pied. Un trou laisse passer la vue : il ne devient jamais de la roche.
      const dedans = new Set(t.filter((a) => a.obstacle).map((a) => a.n)), couverts = new Set(); cases.forEach((c, n) => { if (c.genre === Plateau.BLOC || c.genre === Plateau.TROU) { if (t.some((a) => n < a.n && couvre(a, c, (a, w, v0) => a.y + v0))) couverts.add(n); } }); for (let bouge = true; bouge;) { bouge = false; for (const n of dedans) for (const v of autour(n)) if (couverts.has(v) && !dedans.has(v)) { dedans.add(v); bouge = true; } } let front = t.map((a) => a.n); for (let i = 0; i < 3; i++) { front = front.flatMap(autour).filter((v) => cases[v].genre === Plateau.BLOC && !dedans.has(v)); for (const v of front) dedans.add(v); }
      // Pour chaque colonne : la hauteur permise par les cases jouables derrière. La roche peut mordre un peu sur le bas d'une case, comme un bloc, jamais sur son milieu.
      const appuis = [], mesurer = (a) => { const pres = []; cases.forEach((c, n) => { if (n < a.n && c.genre === Plateau.SOL && Math.abs(c.x - a.x) < 80) pres.push(c); }); a.col.forEach(([u, v0], i) => { if (i % 2) return; const X = a.x + u, P = a.y + a.pied(u); let lim = -Infinity; for (const c of pres) { const d = Math.abs(c.x - X) / 26.5; if (d < 0.8 && c.y - 14 < P) lim = Math.max(lim, c.y + 13.5 * (1 - d) - MORD); } if (lim === -Infinity) return; const h = P - a.y - v0; if (P - h >= lim) return; let r = H; while (r > 30 && tasser(h, r, H) > P - lim) r -= 3; appuis.push([X, P, Math.max(30, r)]); }); };
      t.forEach(mesurer); if (!appuis.length && !dedans.size) continue; const nue = (n) => !t.some((a) => a.n === n || (n < a.n && couvre(a, cases[n], sommet)));
      // La crête remonte en pente douce de part et d'autre des endroits où elle doit descendre.
      const permis = (X, P) => appuis.reduce((m, [x, y, r]) => Math.min(m, r + PENTE * (Math.abs(X - x) + 0.6 * Math.abs(P - y))), H), regler = (a) => { const pas = a.col.filter((_, i) => i % 3 === 0 || i === a.col.length - 1).map(([u]) => [u, permis(a.x + u, a.y + a.pied(u))]); a.R = (u) => { let i = 1; while (i < pas.length - 1 && pas[i][0] < u) i++; if (pas.length < 2) return pas[0][1]; const [u0, r0] = pas[i - 1], [u1, r1] = pas[i]; return r0 + (r1 - r0) * Math.max(0, Math.min(1, (u - u0) / (u1 - u0 || 1))); }; }, sommet = (a, u, v0) => { const p = a.pied(u); return a.y + p - tasser(p - v0, a.R(u), H); };
      t.forEach(regler); const grandes = t.filter((a) => a.plein > 0.8 * H), nues = [...dedans].filter((n) => cases[n].genre === Plateau.BLOC && nue(n));
      // Une case du corps restée à nu reçoit la roche d'à côté, de préférence celle qui continue dans sa direction.
      const plus = grandes.length ? nues.map((n) => { const c = cases[n], note = (a) => Math.abs(a.x - c.x) + 2 * Math.abs(a.y - c.y0) + ((c.x - a.x) * (c.y0 - a.y) * (a.pied(10) - a.pied(-10)) < 0 ? 40 : 0), de = grandes.reduce((m, a) => (note(a) < note(m) ? a : m)); return { ...de, x: c.x, y: c.y0, n, de: de.k }; }) : []; const tout = [...t, ...plus]; if (plus.length) { asseoir(tout); H = hauteur(tout); appuis.length = 0; tout.forEach(mesurer); tout.forEach(regler); }
      for (const n of dedans) if (cases[n].genre === Plateau.BLOC || !nue(n)) corps.add(n); const fiche = (a) => ({ pied: a.pied, R: a.R, H, n: a.n, haut: Math.max(...a.col.map(([u, v0]) => tasser(a.pied(u) - v0, a.R(u), H))), baisse: H - Math.min(...a.col.map(([u]) => a.R(u))) });
      for (const a of t) tranches.set(a.k, fiche(a)); for (const a of plus) copies.push({ c: a.n, de: a.de, m: fiche(a) });
    }
    return tranches.size ? { tranches, corps, copies } : null;
  }
  // La ligne du pied, la même pour toutes les tranches qui se touchent : à chaque colonne, le pied de celle qui touche vraiment le sol. Sans ça, deux voisines se tassaient autrement et leur joint s'ouvrait.
  function asseoir(l) {
    for (const a of l) { const bas = Math.max(...a.col.map((c) => c[2])); a.pose = a.col.filter((c) => c[2] > bas - 34).map(([u, , v]) => [u, v]); }
    const pied = (b, X) => { const q = b.pose, u = X - b.x; if (u < q[0][0] - 1 || u > q[q.length - 1][0] + 1) return -Infinity; let i = 0; while (i < q.length - 1 && q[i][0] < u) i++; return b.y + q[i][1]; };
    for (const a of l) { const pres = l.filter((b) => Math.abs(a.x - b.x) <= 60 && Math.abs(a.y - b.y) <= 30), brut = a.col.map(([u]) => Math.max(...pres.map((b) => pied(b, a.x + u)))), bons = brut.map((v, i) => [i, v]).filter(([, v]) => v > -Infinity), plein = brut.map((v, i) => (v > -Infinity ? v : bons.reduce((m, q) => (Math.abs(q[0] - i) < Math.abs(m[0] - i) ? q : m))[1])), doux = plein.map((_, i) => { const q = plein.slice(Math.max(0, i - 2), i + 3); return q.reduce((s, v) => s + v, 0) / q.length - a.y; }); a.pied = (u) => { let i = 1; while (i < doux.length - 1 && a.col[i][0] < u) i++; if (doux.length < 2) return doux[0]; const u0 = a.col[i - 1][0], u1 = a.col[i][0]; return doux[i - 1] + (doux[i] - doux[i - 1]) * Math.max(0, Math.min(1, (u - u0) / (u1 - u0 || 1))); }; }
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
    const silhouette = (x) => { const a = x.texture && masque(x.texture), b = x.getLocalBounds(), w = (b.maxX - b.minX) / 48, h = (b.maxY - b.minY) / 48, points = []; let vert = 0; if (a) for (let n = 0; n < 2304; n++) if (a[4 * n + 3] > 90) { if (a[4 * n + 1] >= a[4 * n] && a[4 * n + 1] > a[4 * n + 2] * 1.1) vert++; points.push([(b.minX + (n % 48 + 0.5) * w) * x.scale.x, (b.minY + ((n / 48 | 0) + 0.5) * h) * x.scale.y]); } return { points, b, w, h, verte: vert > points.length * 0.5 }; };
    // Les falaises sont des tranches hautes parmi les sols. Leurs 30 premiers pixels sont l'herbe du dessus, où une plante peut pousser.
    const falaises = s.sols.children.filter((x) => x.zIndex >= 0 && x.texture?.source?.resource).flatMap((x) => { const b = x.getLocalBounds(), h = (b.maxY - b.minY) * Math.abs(x.scale.y); if (!(h > 100 && h < 300)) return []; const { points } = silhouette(x), haut = points.reduce((m, [, v]) => Math.min(m, v), Infinity); return [{ x: x.x, y: x.y, points: points.filter(([, v]) => v > haut + 30) }]; });
    for (const x of pans) falaises.push({ x: x.x, y: x.y, points: silhouette(x).points });
    const sources = [...groupes].filter(([k]) => tries.has(k)).map(([k, l]) => {
      const x = l[0], { points: tout, b, w, h, verte } = silhouette(x), m = p.d.monts?.tranches.get(rangee(x)), points = m ? tout.map(([u, v]) => { const q = m.pied(u); return [u, q - tasser(q - v, m.R(u), m.H)]; }) : tout; // une montagne descendue laisse du vide au-dessus d'elle
      return { l, vide: m && m.baisse > 20 ? tout : null, x: x.x, y: x.y, image: x.texture.uid, rang: x.zIndex, points, aire: points.length * Math.abs(w * h * x.scale.x * x.scale.y), haut: Math.abs((b.maxY - b.minY) * x.scale.y), cache: tries.get(k), plante: plantes.has(k), verte, seule: !!m || recoltes.has(k) || x.zIndex % 100 !== 0 };
    });
    // Du sol, et du vrai : ni le ciel ni la brume peints sur l'image de fond.
    const solide = Plateau.solide(p.d.cases, p.d.essai.commun.sol, sources.filter((q) => q.plante && q.aire < Plateau.GRAND).map((q) => [q.x, q.y])), porte = (x, y) => p.d.porte(x, y) && solide(x, y);
    const copier = (x, ou, k, rang, coupe, part = o.autour / 100) => ajouter(s, p, x, ou, k, rang, coupe, part);
    let poses = []; const poser = (l, part, rangs) => { for (const q of l) { let ombre = null; for (const x of sources[q.n].l) { const i = copier(x, [q.x, q.y], q.k, rangs(q.rang), false, part); ombre ??= i; } if (ombre && q.bloc === undefined) coucher(ombre, part); } }, rangs = (r) => Math.floor(r) * 100 + 5 + r % 1;
    if (o.autour === 0) {} else if (o.combler === 'coupe') { for (const q of sources) if (q.cache && q.aire >= Plateau.GRAND) for (const x of q.l) copier(x, [x.x, x.y], 1, x.zIndex, true); }
    else poser(poses = Plateau.combler(p.d.cases, sources, { genre: o.combler, densite: o.densite, blocs: o.blocs, eau: p.d.z.rive, falaises, terre: porte }), o.autour / 100, rangs);
    if (o.ambiance > 0) poser(Plateau.ambiance(p.d.cases, sources, { force: o.ambiance, quoi: o.ambianceQuoi, largeur: p.d.essai.largeur, blocs: o.blocs, eau: p.d.z.rive, falaises, deja: poses, terre: porte }), 1, rangs);
    if (o.autour > 0) for (const q of Plateau.salle(p.d.cases, sources, { genre: o.salles, blocs: o.blocs, eau: p.d.z.rive, terre: p.d.terre })) for (const x of sources[q.n].l) copier(x, [q.x, q.y], q.k, rangs(q.rang), false, q.part * o.autour / 100); // sans ombre : il n'y a pas de sol
    suivreAjouts(p);
  }
  // L'image d'un grand décor sans ce qui passe sur les cases, faite une fois par image du jeu et par place.
  // mont : une tranche de montagne, tassée à la hauteur permise.
  function decoupe(p, x, mont = null, [X, Y] = [x.x, x.y]) {
    p.decoupes ??= new Map(); const t = x.texture, id = [t.uid, X, Y, x.scale.x, !!mont].join(); if (p.decoupes.has(id)) return p.decoupes.get(id);
    const b = x.getLocalBounds(), e = Math.abs(x.scale.x), c = W.document.createElement('canvas'), f = t.frame, r = t.source.resolution || 1, q = Math.min(1, FIN * e); c.width = Math.ceil((b.maxX - b.minX) * q); c.height = Math.ceil((b.maxY - b.minY) * q); const g = c.getContext('2d');
    g.drawImage(t.source.resource, f.x * r, f.y * r, f.width * r, f.height * r, 0, 0, c.width, c.height);
    if (mont) { const L = c.width, H = c.height, copie = W.document.createElement('canvas'), ey = Math.abs(x.scale.y) / q, J = (v) => v / ey - b.minY * q; copie.width = L; copie.height = H; copie.getContext('2d').drawImage(c, 0, 0); for (let i = 0; i < L; i += 2) { const u = (b.minX + (i + 1) / q) * x.scale.x, r = mont.R(u), pied = mont.pied(u); if (r >= mont.H - 0.5) continue; const cr = Math.min(CRETE, 0.6 * r), f = Math.min(PIED, 0.25 * r), l = Math.min(2, L - i), haut = J(pied - mont.H + cr), bas = J(pied - f), h1 = J(pied - r + cr); g.clearRect(i, 0, l, bas); if (haut > 0) g.drawImage(copie, i, 0, l, haut, i, h1 - haut, l, haut); if (bas > haut) g.drawImage(copie, i, Math.max(0, haut), l, bas - Math.max(0, haut), i, haut > 0 ? h1 : h1 - haut * (bas - h1) / (bas - haut), l, haut > 0 ? bas - h1 : bas * (bas - h1) / (bas - haut)); } }
    const kx = q / x.scale.x, ky = q / x.scale.y; g.setTransform(kx, 0, 0, ky, -X * kx - b.minX * q, -Y * ky - b.minY * q); Plateau.decouper(g, p.d.cases, reglages.options.blocs, mont ? [mont.n, MORD] : [0, 0]);
    const n = W.PIXI.Texture.from(c); n.part = q; p.decoupes.set(id, n); return n;
  }
  function suivreAjouts(p) {
    for (const n of p.ajouts) { const { i, x, part } = n; if (i.destroyed) continue; if (x.destroyed || !x.texture?.source) { i.visible = false; continue; } i.visible = x.visible; i.alpha = x.alpha * part; if (x.tint !== undefined && i.tint !== x.tint) i.tint = x.tint; if (!x.visible || n.uid === x.texture.uid) continue; n.uid = x.texture.uid; if (n.coupe) { const t = decoupe(p, x, n.mont, n.ici), b = x.getLocalBounds(); i.texture = t; i.scale.x = x.scale.x / t.part; i.scale.y = x.scale.y / t.part; i.anchor.x = -b.minX / (b.maxX - b.minX); i.anchor.y = -b.minY / (b.maxY - b.minY); } else i.texture = x.texture; }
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
    etat: () => dit, vignette,
  };
};
