// Notre mode tactique, fondu dans la carte. La carte vivante du jeu reste (eau animée, arbres, ombres, nuit, météo) ; ici on dessine seulement ce qui se glisse entre son sol et ses ombres : cases, blocs, trous et berges.
// Reçoit les cases, une petite image du vrai sol et le masque d'eau du jeu, rend un canvas. Aucun lien avec le jeu ni avec le réseau.
// Six styles et leurs variantes, tous dessinés par le code. Les cases s'arrêtent à la vraie rive, et le bord du terrain se perd dans le sol d'à côté (herbe, terre, pierre ou neige).
// Priorité : lire le combat d'un coup d'œil (sol calme, bloc en relief, trou noir en creux), puis la beauté. Bleu, rouge et violet restent réservés au combat.
const Plateau = (() => {
  const B64 = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-_', LX = 26.5, LY = 13.5;
  // Sols d'eau du jeu : jamais recouverts, l'eau animée du jeu reste visible (aucune case d'eau n'est marchable).
  const EAU = new Set([27, 28, 29, 30, 31, 44, 45, 46, 47, 48, 83, 84, 85, 272, 273]);
  const DEHORS = 0, SOL = 1, BLOC = 2, TROU = 3, FOND = 17;

  // Cases du texte de carte (paquet GDM). x, y : centre, comme dans le jeu (vérifié sur 52 690 cases, relief compris). Les coins d'une case en pente : voir « plis ».
  function lire(texte, largeur) {
    const cases = [], rang = 2 * largeur - 1;
    for (let c = 0; (c + 1) * 10 <= texte.length; c++) {
      const d = Array.from(texte.slice(c * 10, c * 10 + 10), (l) => B64.indexOf(l)), k = c % rang, impair = k >= largeur, pente = (d[4] & 60) >> 2, haut = 20 * ((d[1] & 15) - 7);
      const o2 = ((d[0] & 2) << 12) + ((d[7] & 1) << 12) + (d[8] << 6) + d[9], actif = (d[0] & 32) !== 0 && o2 !== 4561 && o2 !== 4562, marche = (d[2] & 56) >> 3;
      const y = Math.floor(c / rang) * 27 + (impair ? 13.5 : 0) - haut;
      cases.push({ x: impair ? (k - largeur) * 53 + LX : k * 53, y: y - (pente === 1 ? 0 : 10), y0: y, pente, genre: !actif ? DEHORS : marche > 1 ? SOL : d[0] & 1 ? TROU : BLOC,
        sol: ((d[0] & 24) << 6) + ((d[2] & 7) << 6) + d[3], solTourne: (d[1] & 48) >> 4, solMiroir: (d[4] & 2) >> 1, o1: ((d[0] & 4) << 11) + ((d[4] & 1) << 12) + (d[5] << 6) + d[6], o1Tourne: (d[7] & 48) >> 4, o1Miroir: (d[7] & 8) >> 3, o2, o2Miroir: (d[7] & 2) >> 1, visible: (d[0] & 32) !== 0 });
    }
    return ranger(cases, largeur);
  }
  // Voisine à [sens x, sens y] : bas-droite, bas-gauche, haut-gauche, haut-droite.
  const PAS = (l) => [[l, 1, 1], [l - 1, -1, 1], [-l, -1, -1], [1 - l, 1, -1]];
  function voisine(cases, c, [pas, sx]) { const v = cases[c + pas]; return v && Math.abs(v.x - cases[c].x - sx * LX) < 1 ? c + pas : -1; }
  // Ce qui touche le bord de la carte sans qu'on y marche, c'est le décor. Mais un mur ou un trou pris entre deux cases du plateau compte pour le combat : il est gardé.
  function ranger(cases, largeur) {
    const pas = PAS(largeur), dehors = new Set(), file = [], entrer = (c) => { if (cases[c].genre !== SOL && !dehors.has(c)) { dehors.add(c); file.push(c); } };
    cases.forEach((_, c) => { if (pas.some((p) => voisine(cases, c, p) < 0)) entrer(c); });
    while (file.length) { const c = file.pop(); for (const p of pas) { const v = voisine(cases, c, p); if (v >= 0) entrer(v); } }
    const loin = (c, p, max) => { for (let n = 0, v = c; n < max; n++) { v = voisine(cases, v, p); if (v < 0) return false; if (cases[v].genre === SOL) return true; } return false; };
    const entre = (c, max) => [[0, 2], [1, 3]].filter(([a, b]) => loin(c, pas[a], max) && loin(c, pas[b], max)).length;
    const garder = [...dehors].filter((c) => (cases[c].genre === BLOC ? entre(c, 6) >= 1 : entre(c, 4) >= 2));
    for (const c of garder) dehors.delete(c);
    // Un trou gardé qui touche encore le décor n'aurait pas de bord : il redevient décor, et ainsi de suite.
    for (let n = -1; n !== dehors.size;) { n = dehors.size; for (const c of garder) if (cases[c].genre !== BLOC && pas.some((p) => { const v = voisine(cases, c, p); return v < 0 || dehors.has(v); })) dehors.add(c); }
    cases.forEach((k, c) => { if (dehors.has(c)) k.genre = DEHORS; else if (k.genre === DEHORS) k.genre = TROU; k.eau = k.genre !== SOL && EAU.has(k.sol); if (k.eau) k.genre = DEHORS; });
    return cases;
  }

  // Un étang pris entre les cases passait pour un trou noir, avec un bout d'eau au milieu. Un groupe de trous dans l'eau redevient du décor : l'eau du jeu reste visible.
  // eau : masque d'eau du jeu, absent sur une carte sans eau. Il oublie souvent ces étangs ; on les reconnaît alors à leurs cases sans dalle de sol, sur une carte où l'on marche presque partout sur des dalles.
  function etangs(cases, largeur, eau) {
    if (!eau) return; const { a, e, f } = eau.getTransform(), { width: l, height: h } = eau.canvas, d = eau.getImageData(0, 0, l, h).data, mouille = ({ x, y0 }) => { const X = Math.round(x * a + e), Y = Math.round(y0 * a + f), i = 4 * (Y * l + X); return X >= 0 && Y >= 0 && X < l && Y < h && d[i] > 150 && d[i + 3] > 100; };
    if (cases.filter(mouille).length < 4) return; const sols = cases.filter((k) => k.genre === SOL), dalles = sols.filter((k) => !k.sol).length < 0.35 * sols.length, pas = PAS(largeur), vus = new Set();
    cases.forEach((k, c) => {
      if (k.genre !== TROU || vus.has(c)) return; const groupe = [c]; vus.add(c); for (let i = 0; i < groupe.length; i++) for (const p of pas) { const v = voisine(cases, groupe[i], p); if (v >= 0 && cases[v].genre === TROU && !vus.has(v)) { vus.add(v); groupe.push(v); } }
      const part = (f) => groupe.filter((v) => f(cases[v])).length / groupe.length; if (part(mouille) >= 0.3 || (dalles && groupe.length > 2 && part((v) => !v.sol) >= 0.4)) for (const v of groupe) { cases[v].genre = DEHORS; cases[v].eau = true; }
    });
  }

  const borne = (v, a, b) => Math.max(a, Math.min(b, v));
  // Hasard toujours pareil pour une même case : le plateau ne change pas d'un combat à l'autre.
  const hasard = (c, n = 0) => { const v = Math.sin(c * 127.1 + n * 311.7 + 7.3) * 43758.5453; return v - Math.floor(v); };
  function tsl([r, v, b]) { r /= 255; v /= 255; b /= 255; const M = Math.max(r, v, b), m = Math.min(r, v, b), d = M - m, l = (M + m) / 2; return [d ? 60 * (M === r ? ((v - b) / d + 6) % 6 : M === v ? (b - r) / d + 2 : (r - v) / d + 4) : 0, d ? d / (1 - Math.abs(2 * l - 1)) : 0, l]; }
  const rvb = ([h, s, l]) => { s = borne(s, 0, 1); l = borne(l, 0, 1); const a = s * Math.min(l, 1 - l), f = (n) => { const k = (n + (((h % 360) + 360) % 360) / 30) % 12; return 255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))); }; return [f(0), f(8), f(4)]; };
  const teinte = (t, s, l, a = 1) => `hsl(${t.toFixed(1)} ${(borne(s, 0, 1) * 100).toFixed(1)}% ${(borne(l, 0, 1) * 100).toFixed(1)}% / ${a})`;
  // Couleur de chaque case : celle du vrai sol juste dessous, calmée, éclaircie si la carte est sombre, puis fondue avec ses voisines. L'herbe reste verte, le sable reste sable.
  function couleurs(cases, largeur, sol, o, eau) {
    const pas = PAS(largeur), brut = cases.map(() => null);
    if (sol) {
      const { a, e, f } = sol.getTransform(), { width: w, height: h } = sol.canvas, d = sol.getImageData(0, 0, w, h).data;
      cases.forEach((k, c) => { if (k.genre === DEHORS) return; const r = [0, 0, 0]; let n = 0;
        for (const [dx, dy] of [[0, 0], [-13, 0], [13, 0], [0, -6], [0, 6]]) { const x = Math.round((k.x + dx) * a + e), y = Math.round((k.y0 + dy) * a + f), i = 4 * (y * w + x); if (x < 0 || y < 0 || x >= w || y >= h || d[i + 3] < 200 || (eau && eau.niveau(k.x + dx, k.y0 + dy) > 0.15)) continue; for (let j = 0; j < 3; j++) r[j] += d[i + j]; n++; }
        if (n) brut[c] = r.map((v) => v / n); });
    }
    const connus = brut.filter(Boolean), moy = connus.length ? [0, 1, 2].map((j) => connus.reduce((t, v) => t + v[j], 0) / connus.length) : [150, 145, 120];
    let l = brut.map((v, c) => v ?? pas.map((p) => brut[voisine(cases, c, p)]).find(Boolean) ?? moy);
    for (let n = 0; n < 2; n++) l = l.map((v, c) => { if (cases[c].genre === DEHORS) return v; const t = v.map((x) => x * 2); let q = 2; for (const p of pas) { const o = voisine(cases, c, p); if (o >= 0 && cases[o].genre !== DEHORS) { l[o].forEach((x, j) => (t[j] += x)); q++; } } return t.map((x) => x / q); });
    if (o.nettete) l = l.map((v, c) => (brut[c] ? v.map((x, j) => x + (brut[c][j] - x) * o.nettete / 100) : v));
    const calme = (v) => { const [h, s, c] = tsl(v); return [h, borne(Math.min(s * 0.86, h > 160 && h < 350 ? 0.2 : 0.62) * (o.couleur ?? 100) / 100, 0, 0.9), borne(0.255 + 0.52 * c + (o.clarte ?? 0) / 100, 0.08, 0.92)]; };
    return { cases: l.map(calme), vrais: l.map(tsl), moyenne: calme(moy), vraie: tsl(moy) };
  }
  // ---------- Couleurs de la map ----------
  // Cinq façons d'accorder les cases à leur carte (réglage « rendu »). Les couleurs d'origine sont une moyenne, donc un peu grises : ici, on regarde d'abord toute la carte, puis chaque case reçoit sa propre correction.
  // Une couleur se découpe en clarté L et en écart (r - L, v - L, b - L). Correction d'une case : [clarté d'avant, clarté voulue, contraste, vivacité, part de la couleur visée, son écart (3)]. Rend z.corriger(c, d, n), qui corrige le point n de l'image d, et change les couleurs de z.
  const clarteDe = (r, v, b) => r * 0.3 + v * 0.59 + b * 0.11, RENDUS = {
    // Dofus, en plus moderne : cases propres et claires, couleurs franches, lumière dorée d'un côté, ombre bleutée de l'autre, damier léger.
    dofus: { vif: 0.37, max: 3, clair: 0.62, etendue: 1.05, contraste: 0.75, lumiere: [255, 214, 120, 0.16], ombre: [28, 62, 84, 0.18], damier: 0.02, chaud: 0.018, pente: 0.045 },
    // Éclat : le réglage d'une photo, calculé pour chaque carte. Rien n'est teinté.
    eclat: { vif: 0.38, max: 3, clair: 0.58, etendue: 1.25, contraste: 1.1 },
    // Thème : la couleur la plus marquante du terrain prend le dessus partout, et une carte sombre reste sombre.
    theme: { vif: 0.46, max: 2.8, clair: 0.5, vers: 0.3, etendue: 1.05, contraste: 0.95, theme: 0.7 },
    // Palette : les cinq grandes couleurs du terrain, chaque case prend la plus proche, franche.
    palette: { vif: 0.34, max: 2.4, clair: 0.6, etendue: 0.95, contraste: 0.8, palette: 0.85 },
    // Décor : la lumière prend la couleur vive du décor (feuillages, fleurs), l'ombre prend sa couleur sombre.
    decor: { vif: 0.28, max: 2.2, clair: 0.57, etendue: 1.1, contraste: 1.1, accent: 0.85, fond: 0.7 },
  };
  // Entre le beige et le vert, un jaune sale : une pierre y va vers le beige, une herbe vers le vrai vert.
  const franche = (h, s) => h + (36 + 48 * marche(s, 0.2, 0.42) * marche(h, 48, 64) - h) * 0.8 * marche(h, 34, 50) * (1 - marche(h, 76, 94));
  // Le bleu et le rouge vifs restent aux cases de départ : une couleur qui s'en approche est calmée.
  const reserve = (h) => { const d = (a) => Math.abs(((h - a + 540) % 360) - 180); return Math.min(1, 0.42 + 0.58 * Math.min(marche(d(212), 14, 42), marche(d(0), 10, 28))); };
  // Range des couleurs [r, v, b, poids] en n familles, toujours pareil pour une même carte.
  function familles(l, n) {
    const forme = ([r, v, b]) => { const L = clarteDe(r, v, b), k = 128 / (L + 30); return [L * 0.45, (r - L) * k * 1.3, (b - L) * k * 1.3]; }, pts = l.map((c) => [...forme(c), c[3]]), dist = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2; if (!pts.length) return [];
    let centres = [pts.reduce((m, p) => (p[3] > m[3] ? p : m)).slice(0, 3)]; while (centres.length < Math.min(n, pts.length)) { const loin = pts.reduce((m, p) => { const d = Math.min(...centres.map((c) => dist(c, p))) * Math.sqrt(p[3]); return d > m[1] ? [p, d] : m; }, [null, 0])[0]; if (!loin) break; centres.push(loin.slice(0, 3)); }
    let choix = []; for (let t = 0; t < 8; t++) { choix = pts.map((p) => centres.reduce((m, c, i) => { const d = dist(c, p); return d < m[1] ? [i, d] : m; }, [0, Infinity])[0]); centres = centres.map((c, i) => { let s = 0; const r = [0, 0, 0]; pts.forEach((p, j) => { if (choix[j] !== i) return; s += p[3]; for (let q = 0; q < 3; q++) r[q] += p[q] * p[3]; }); return s ? r.map((v) => v / s) : c; }); }
    return centres.map((_, i) => { const r = [0, 0, 0, 0]; l.forEach((c, j) => { if (choix[j] !== i) return; for (let q = 0; q < 3; q++) r[q] += c[q] * c[3]; r[3] += c[3]; }); return r[3] ? [r[0] / r[3], r[1] / r[3], r[2] / r[3], r[3]] : null; }).filter(Boolean);
  }
  function accorder(z, sol) {
    const R = RENDUS[z.o.rendu], force = (z.o.renduForce ?? 100) / 100; if (!R || !force || z.neige) return; const { cases, ordre } = z, sols = ordre.filter((c) => cases[c].genre === SOL); if (!sols.length) return;
    const base = z.teintes.map((t) => rvb(t)), clartes = base.map((c) => clarteDe(...c)), ecart = (c) => { const L = clarteDe(...c); return c.map((v) => v - L); }, taille = (e) => Math.max(...e) - Math.min(...e), moyenne = (l) => l.reduce((t, v) => t + v, 0) / l.length, tri = (l) => [...l].sort((a, b) => a - b), rang = (l, p) => l[Math.min(l.length - 1, (l.length * p) | 0)];
    // Toute la carte, relue en petit : son sol, et ce que la végétation y ajoute.
    const nuancier = []; if (sol) { const { width: w, height: h } = sol.canvas, d = sol.getImageData(0, 0, w, h).data, l = new Map(); for (let j = 1; j < h; j += 3) for (let i = 1; i < w; i += 3) { const n = 4 * (j * w + i); if (d[n + 3] < 200) continue; const k = (d[n] >> 4) << 8 | (d[n + 1] >> 4) << 4 | d[n + 2] >> 4, e = l.get(k) ?? [0, 0, 0, 0]; e[0] += d[n]; e[1] += d[n + 1]; e[2] += d[n + 2]; e[3]++; l.set(k, e); } for (const [r, v, b, n] of l.values()) nuancier.push([r / n, v / n, b / n, n]); }
    const total = nuancier.reduce((t, c) => t + c[3], 0) || 1, flore = palette(z).map((t, i) => [...rvb(t), total * 0.05 / (i + 1)]), vive = (c) => taille(ecart(c)) / (clarteDe(...c) + 40) * reserve(tsl(c)[0]);
    // Vivacité : la même pour toute la carte, pour que le gris y reste plus gris que l'herbe. Une carte terne monte beaucoup, une carte déjà vive presque pas.
    const vifs = tri(sols.map((c) => taille(ecart(base[c])) / (clartes[c] + 40))), gain = borne(R.vif / Math.max(0.03, rang(vifs, 0.6)), 1.1, R.max), milieu = rang(tri(sols.map((c) => clartes[c])), 0.5), voulu = milieu + (R.clair * 255 - milieu) * (R.vers ?? 0.55), xs = sols.map((c) => cases[c].x), ys = sols.map((c) => cases[c].y), x0 = Math.min(...xs), l0 = Math.max(1, Math.max(...xs) - x0), y0 = Math.min(...ys), h0 = Math.max(1, Math.max(...ys) - y0);
    let cibles = null; if (R.theme) { // le terrain décide, le décor pèse un quart
      const part = sols.length / total * 0.25, l = [...sols.map((c) => [...base[c], 1]), ...nuancier.map(([r, v, b, n]) => [r, v, b, n * part])].map((c) => [tsl(c), c[3] * vive(c) ** 1.3]), tours = new Float32Array(36), vifsPar = new Float32Array(36); for (const [[h, s], p] of l) for (let q = -2; q <= 2; q++) { const k = ((h / 10 | 0) + q + 36) % 36, m = p * (3 - Math.abs(q)); tours[k] += m; vifsPar[k] += m * s; } const k = tours.indexOf(Math.max(...tours)), h = franche(k * 10 + 5, vifsPar[k] / (tours[k] || 1)); cibles = [rvb([h, 0.6 * reserve(h), 0.5])]; }
    if (R.palette) cibles = familles(sols.map((c) => [...base[c], 1]), 5).map((c) => { const [h, s, l] = tsl(c); return rvb([franche(h, s), borne(s * 1.5 + 0.08, 0, 0.66) * reserve(h), borne(l, 0.35, 0.65)]); });
    const accents = R.accent ? familles([...nuancier, ...flore.map((c) => [c[0], c[1], c[2], c[3] * 2])], 6) : [], pris = (l, f) => l.reduce((m, c) => (f(c) > f(m) ? c : m)), teinter = (c, l) => { const [h, s] = tsl(c); return rvb([h, borne(s * 1.4 + 0.1, 0.2, 0.66) * reserve(h), l]); }, lumiere = R.lumiere ?? (accents.length ? [...teinter(pris(accents, (c) => vive(c) * (0.4 + clarteDe(...c) / 255) * c[3] ** 0.25), 0.62), R.accent] : null), ombre = R.ombre ?? (accents.length ? [...teinter(pris(accents, (c) => vive(c) * (1.2 - clarteDe(...c) / 255) * c[3] ** 0.25), 0.24), R.fond] : null);
    // Lumière et ombre : une couleur ajoutée selon la clarté du point, sans changer cette clarté.
    const T = new Float32Array(768); for (let L = 0; L < 256; L++) { const u = (L - voulu) / 255, a = marche(u, -0.06, 0.3), b = 1 - marche(u, -0.32, 0.04); for (const [c, p] of [[lumiere, a], [ombre, b]]) if (c && p) { const e = ecart(c); for (let q = 0; q < 3; q++) T[3 * L + q] += e[q] * c[3] * p * force; } }
    const N = 8, K = new Float32Array(cases.length * N); cases.forEach((k, c) => {
      const b = base[c], L = clartes[c], e = ecart(b), i = impaire(k), penche = R.pente ? 1 - 2 * ((k.x - x0) / l0 * 0.45 + (k.y - y0) / h0 * 0.55) : 0, haut = borne(voulu + (L - milieu) * R.etendue * (L < milieu ? 0.6 : 1) /* une ombre peinte sur le sol ne fait plus un trou sombre */ + 255 * ((R.pente ?? 0) * penche - (R.damier ?? 0) * (i ? 1 : -1)), 38, 222); let vise = [0, 0, 0], part = 0, vif = Math.min(gain, Math.max(1, 0.62 * (L + 40) / Math.max(1, taille(e)))) /* une case déjà vive au milieu du gris ne devient pas fluo */ * borne((haut + 40) / (L + 40), 0.85, 1.5) /* éclaircie, elle garde sa couleur */;
      if (cibles) { // entre deux couleurs de la palette, une case prend un peu des deux : pas de case seule d'une autre couleur au milieu des autres
        let somme = 0; for (const q of cibles) { const f = ecart(q), M = clarteDe(...q) + 40, w = R.palette ? 1 / (0.03 + Math.hypot(...f.map((v, j) => v / M - e[j] / (L + 40))) + Math.abs(M - 40 - L) / 900) ** 4 : 1; somme += w; vise = vise.map((v, j) => v + f[j] * (haut + 40) / M * w); } vise = vise.map((v) => v / somme); part = R.palette ?? R.theme; }
      if (R.chaud) { const p = R.chaud * 255 * (i ? -0.5 : 1); vise = [0.55 * p, 0.1 * p, -1.95 * p].map((v, j) => v - [0.55 * p, 0.1 * p, -1.95 * p].reduce((t, q, w) => t + q * [0.3, 0.59, 0.11][w], 0)); part = 1; }
      // La teinte franche de la case compte pour les deux tiers ; le reste garde les nuances du sol, point par point.
      { const [h, s, l] = tsl(b), f = ecart(rvb([franche(h, s), s, l])), p = R.chaud ? 1 : 1 - part; vise = vise.map((v, q) => v * part + f[q] * vif * 0.66 * p); vif *= 0.34 * p; }
      const melange = (q) => e[q] * vif + vise[q], fini = [haut + melange(0), haut + melange(1), haut + melange(2)], frein = reserve(tsl(fini.map((v) => borne(v, 0, 255)))[0]), garde1 = (v) => 1 + (v - 1) * force;
      K.set([L, L + (haut - L) * force, garde1(R.contraste), garde1(vif * frein), ...vise.map((v) => v * frein * force)], c * N); });
    z.corriger = (c, d, n) => { const o = c * N, L = clarteDe(d[n], d[n + 1], d[n + 2]); let H = K[o + 1] + (L - K[o]) * K[o + 2]; H = H < 0 ? 0 : H > 255 ? 255 : H; const t = 3 * (H | 0), v = K[o + 3], r = d[n] - L, g = d[n + 1] - L, b = d[n + 2] - L; d[n] = H + r * v + K[o + 4] + T[t]; d[n + 1] = H + g * v + K[o + 5] + T[t + 1]; d[n + 2] = H + b * v + K[o + 6] + T[t + 2]; };
    // brutes : les couleurs d'avant, avec lesquelles les cases sont peintes ; la correction vient ensuite, point par point. Tout le reste (contours, mousse, bord) prend les nouvelles.
    const neuve = (c, t) => { const p = rvb(t); z.corriger(c, p, 0); return tsl(p.map((v) => borne(v, 0, 255))); }; z.brutes = z.teintes; z.teintes = z.teintes.map((t, c) => (cases[c].genre === DEHORS ? t : neuve(c, t))); z.t = (c, dl = 0, a = 1, ds = 0) => teinte(z.teintes[c][0], z.teintes[c][1] + ds, z.teintes[c][2] + dl, a); const m = [0, 1, 2].map((q) => moyenne(sols.map((c) => rvb(z.teintes[c])[q]))); z.claire = z.moyenne[2]; z.moyenne = tsl(m);
  }
  // Pierre des blocs et des berges : la teinte de la carte, et toujours l'inverse du sol en clarté, pour se détacher partout.
  function pierre([h, s, l], ton) {
    const t = h >= 20 && h <= 160 ? 40 + (h - 40) * 0.25 : 34, f = borne(s * 0.35, 0.08, 0.16), clair = ton === 'auto' ? l < 0.56 : ton === 'claire';
    return clair ? { clair, dessus: teinte(t, f, 0.72), bord: teinte(t, f + 0.1, 0.9), grave: teinte(t - 6, f + 0.06, 0.5), cote: [teinte(t - 6, f + 0.03, 0.47), teinte(t - 10, f + 0.08, 0.25)], cote2: [teinte(t - 6, f + 0.03, 0.36), teinte(t - 10, f + 0.08, 0.17)] }
      : { clair, dessus: teinte(t - 10, f, 0.36), bord: teinte(t, f + 0.18, 0.74), grave: teinte(t - 10, f + 0.05, 0.22), cote: [teinte(t - 10, f + 0.05, 0.28), teinte(t - 12, f + 0.1, 0.13)], cote2: [teinte(t - 10, f + 0.05, 0.21), teinte(t - 12, f + 0.1, 0.09)] };
  }

  // Une pente : le jeu dit quels coins de la case sont relevés (gauche, haut, droite, bas). Chaque coin tombe pile sur celui des voisines, et la case suit la carte au lieu de rester à plat. plis : l'écart de chaque coin avec une case plate.
  const PLAT = [0, 0, 0, 0]; let PLIS = new Map(), inclinees = null;
  const plis = (x, y) => (PLIS.size ? PLIS.get(x + '|' + y) ?? PLAT : PLAT), incliner = (cases, neuf) => { if (cases === inclinees && !neuf) return; inclinees = cases; PLIS = new Map(); for (const k of cases) if (k.genre === SOL && k.pente > 1) PLIS.set(k.x + '|' + k.y, PLAT.map((_, n) => ((k.pente - 1) >> n & 1 ? -10 : 10))); };
  // La case jouable sous un point de la carte, ou -1.
  const dedans = (cases, x, y) => { incliner(cases); return cases.findIndex((k) => { if (k.genre !== SOL) return false; const u = (x - k.x) / LX, [a, b, c, d] = plis(k.x, k.y), p = Math.abs(u); return p <= 1 && p + Math.abs(y - k.y - (b + d) / 2 * (1 - p) - (u < 0 ? a : c) * p) / (LY + (d - b) / 2) <= 1; }); };
  const losange = (g, x, y, r = 0) => { const [a, b, c, d] = plis(x, y); g.beginPath(); g.moveTo(x - LX + r, y + a); g.lineTo(x, y - LY + r * 0.51 + b); g.lineTo(x + LX - r, y + c); g.lineTo(x, y + LY - r * 0.51 + d); g.closePath(); };
  // Même case aux coins arrondis. r : retrait, k : arrondi, de 0 à 0,5.
  // travers : numéro de la case, pour des coins un peu de travers, comme taillés à la main. entailles : par côté (le côté n finit au coin n), des morceaux cassés [où, largeur, creux, travers].
  const arrondi = (g, x, y, r, k, travers = null, entailles = null) => { const a = LX - r, b = LY - r * 0.51, p = [[-a, 0], [0, -b], [a, 0], [0, b]].map(([u, v], n) => { if (travers === null) return [u, v]; const s = 1 - 0.085 * hasard(travers, 1600 + n), m = (hasard(travers, 1610 + n) - 0.5) * 0.1; return u ? [u * s, Math.abs(u) * 0.5 * m] : [Math.abs(v) * 2 * m, v * s]; }), pl = plis(x, y); if (pl !== PLAT) p.forEach((q, n) => { q[1] += pl[n]; }); g.beginPath();
    const casser = (n) => { for (const e of entailles?.[n] ?? []) for (const [u, v] of cassure(p[(n + 3) % 4], p[n], e)) g.lineTo(x + u, y + v); };
    p.forEach(([u, v], n) => { const [pu, pv] = p[(n + 3) % 4], [su, sv] = p[(n + 1) % 4]; if (n) casser(n); g[n ? 'lineTo' : 'moveTo'](x + u + (pu - u) * k, y + v + (pv - v) * k); g.quadraticCurveTo(x + u, y + v, x + u + (su - u) * k, y + v + (sv - v) * k); }); casser(0); g.closePath(); };
  // Un morceau cassé sur le côté qui va de A à B : quatre points, plus creux d'un côté que de l'autre, vers le centre de la case.
  const cassure = ([au, av], [bu, bv], [ou, l, creux, biais]) => { const m = [(au + bu) / 2, (av + bv) / 2], d = Math.hypot(...m) || 1, n = [-m[0] / d * creux, -m[1] / d * creux], pt = (s, c) => [au + (bu - au) * s + n[0] * c, av + (bv - av) * s + n[1] * c]; return [pt(borne(ou - l / 2, 0.02, 0.98), 0), pt(borne(ou - l * 0.28 * biais, 0.03, 0.97), 1), pt(borne(ou + l * 0.3 * (1 - biais), 0.03, 0.97), 0.72), pt(borne(ou + l / 2, 0.02, 0.98), 0)]; };
  // Face avant d'une case, à droite (s = 1) ou à gauche (s = -1), de haut en bas.
  const face = (g, x, y, s, h) => { g.beginPath(); g.moveTo(x, y + LY); g.lineTo(x + s * LX, y); g.lineTo(x + s * LX, y + h); g.lineTo(x, y + LY + h); g.closePath(); };
  // Dégradé qui suit la pente de la face : toutes les faces d'un même bord se raccordent. y : haut de la face à la pointe basse de la case.
  const PENTE = LX * LX + LY * LY;
  const degrade = (g, x, y, s, h, a, b) => { const n = h * LX / PENTE, d = g.createLinearGradient(x, y, x + s * LY * n, y + LX * n); d.addColorStop(0, a); d.addColorStop(1, b); return d; };
  const tache = (g, x, y, a, b, r = 0) => { g.beginPath(); g.ellipse(x, y, a, b, r, 0, 7); g.fill(); };
  const dansCase = (g, x, y) => { const [a, b, c, d] = plis(x, y); g.moveTo(x - LX, y + a); g.lineTo(x, y - LY + b); g.lineTo(x + LX, y + c); g.lineTo(x, y + LY + d); g.closePath(); };
  const arete = (g, x, y, [, sx, sy], r = 0) => { const p = plis(x, y); g.moveTo(x + sx * (LX - r), y + p[1 + sx]); g.lineTo(x, y + sy * (LY - r * 0.51) + p[2 + sy]); };
  const calque = (g, image) => { g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(image, 0, 0); g.restore(); };

  // ---------- La vraie rive ----------
  // eau : le masque d'eau du jeu (rouge = eau), relu en petit. Adouci, il donne partout la proximité de l'eau : 0 loin, 0,5 sur la rive, 1 au large.
  const RIVE = 0.24;
  function rive(eau) {
    if (!eau) return null; const { a, e, f } = eau.getTransform(), { width: w, height: h } = eau.canvas, d = eau.getImageData(0, 0, w, h).data; let v = new Float32Array(w * h), vide = true;
    for (let n = 0; n < v.length; n++) if (d[4 * n] > 150 && d[4 * n + 3] > 100) { v[n] = 1; vide = false; } if (vide) return null;
    const R = 2, flou = (s, long, large, pas, saut) => { const r = new Float32Array(s.length); for (let j = 0; j < large; j++) for (let i = 0; i < long; i++) { let t = 0; for (let k = -R; k <= R; k++) t += s[j * saut + borne(i + k, 0, long - 1) * pas]; r[j * saut + i * pas] = t / (2 * R + 1); } return r; };
    for (let n = 0; n < 2; n++) v = flou(flou(v, w, h, 1, w), h, w, w, 1);
    const niveau = (x, y) => { const u = borne(x * a + e - 0.5, 0, w - 1.01), t = borne(y * a + f - 0.5, 0, h - 1.01), i = u | 0, j = t | 0, p = u - i, q = t - j, n = j * w + i; return (v[n] * (1 - p) + v[n + 1] * p) * (1 - q) + (v[n + w] * (1 - p) + v[n + w + 1] * p) * q; };
    const b = [w, h, 0, 0]; for (let n = 0; n < v.length; n++) if (v[n] > 0.01) { const x = n % w, y = (n / w) | 0; b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], y); b[2] = Math.max(b[2], x); b[3] = Math.max(b[3], y); }
    // Une case presque toute dans l'eau garde une langue de terre arrondie, pour qu'on voie qu'on peut y marcher.
    const avancer = (l) => { for (const k of l) for (let j = Math.floor((k.y - LY) * a + f); j <= (k.y + LY) * a + f; j++) for (let i = Math.floor((k.x - LX) * a + e); i <= (k.x + LX) * a + e; i++) { if (i < 0 || j < 0 || i >= w || j >= h) continue; const u = Math.abs((i + 0.5 - e) / a - k.x) / LX, t = Math.abs((j + 0.5 - f) / a - k.y) / LY, m = (u ** 1.35 + t ** 1.35) ** (1 / 1.35); v[j * w + i] = Math.min(v[j * w + i], borne((m - 0.5) * 0.75, 0, 1)); } };
    return { niveau, avancer, champ: { v, w, h, a, e, f }, boite: [(b[0] - 1 - e) / a, (b[1] - 1 - f) / a, (b[2] + 2 - e) / a, (b[3] + 2 - f) / a] };
  }
  // Image de la bande où l'eau est entre deux niveaux, d'une seule couleur : elle suit la rive en douceur.
  function bande(z, bas, haut, couleur = [0, 0, 0]) {
    const g = z.toile(), { a, e, f } = g.getTransform(), [x0, y0, x1, y1] = z.rive.boite, X = Math.max(0, Math.floor(x0 * a + e)), Y = Math.max(0, Math.floor(y0 * a + f)), w = Math.min(g.canvas.width, Math.ceil(x1 * a + e)) - X, h = Math.min(g.canvas.height, Math.ceil(y1 * a + f)) - Y; if (w < 1 || h < 1) return g.canvas;
    const im = g.createImageData(w, h), d = im.data, D = 0.035;
    // Le même calcul que « niveau », mais la place de chaque colonne n'est cherchée qu'une fois.
    const { v: N, w: lw, h: lh, a: ra, e: re, f: rf } = z.rive.champ, I = new Int32Array(w), P = new Float64Array(w); for (let i = 0; i < w; i++) { const u = borne((i + X + 0.5 - e) / a * ra + re - 0.5, 0, lw - 1.01); I[i] = u; P[i] = u - I[i]; }
    for (let j = 0, n = 0; j < h; j++) { const y = borne((j + Y + 0.5 - f) / a * ra + rf - 0.5, 0, lh - 1.01), r = (y | 0) * lw, q = y - (y | 0); for (let i = 0; i < w; i++, n += 4) { const p = P[i], m = r + I[i], v = (N[m] * (1 - p) + N[m + 1] * p) * (1 - q) + (N[m + lw] * (1 - p) + N[m + lw + 1] * p) * q, t = borne((v - bas) / D + 0.5, 0, 1) * (haut < 1 ? borne((haut - v) / D + 0.5, 0, 1) : 1); if (!t) continue; d[n] = couleur[0]; d[n + 1] = couleur[1]; d[n + 2] = couleur[2]; d[n + 3] = 255 * t; } }
    g.putImageData(im, X, Y); return g.canvas;
  }
  // Retire d'un calque tout ce qui passe la rive. ourlet : [couleur, force], une ligne fine qui longe l'eau, dans les cases seulement.
  function couper(z, g, ourlet) {
    if (!z.rive) return; if (ourlet) { g.save(); g.globalCompositeOperation = 'source-atop'; g.globalAlpha = ourlet[1]; calque(g, bande(z, RIVE - (ourlet[2] ?? 0.09), 1, ourlet[0])); g.restore(); }
    g.save(); g.globalCompositeOperation = 'destination-out'; calque(g, z.mouille ??= bande(z, RIVE, 1)); g.restore();
  }

  // ---------- Le bord du terrain ----------
  const matiere = ([h, s, l]) => (l > 0.78 && s < 0.3 ? 'neige' : h > 52 && h < 175 && s > 0.12 ? 'herbe' : s < 0.13 ? 'pierre' : 'terre');
  // Un brin d'herbe, de sa racine à sa pointe.
  const brin = (g, x, y, dx, h, l, c) => { g.beginPath(); g.moveTo(x - l, y); g.quadraticCurveTo(x - l * 0.4 + dx * 0.2, y - h * 0.6, x + dx, y - h); g.quadraticCurveTo(x + l + dx * 0.3, y - h * 0.5, x + l, y); g.closePath(); g.fillStyle = c; g.fill(); };
  function touffe(g, x, y, [h, s, l], t, n) {
    g.fillStyle = teinte(h, s, l * 0.45, 0.28); tache(g, x, y, 5.5 * t, 2 * t);
    for (let i = 0; i < 9; i++) { const u = (i / 8 - 0.5) * 2, r = hasard(n, i); brin(g, x + u * 3.8 * t, y + (r - 0.5) * 1.4, u * 4.2 * t + (r - 0.5) * 2, (8.5 - Math.abs(u) * 3.6) * t * (0.7 + 0.5 * r), 0.75 * t, teinte(h - 6 + 12 * r, s * (0.9 + 0.2 * r), l + (i % 3 ? 0.02 + 0.13 * r : -0.09))); }
  }
  const FLEURS = ['#fdfbf0', '#fff3a6', '#ffd9a8'];
  function fleur(g, x, y, n, t = 1) { g.strokeStyle = 'rgb(60 90 20 / .7)'; g.lineWidth = 0.6; g.beginPath(); g.moveTo(x, y + 3 * t); g.lineTo(x, y); g.stroke(); const c = FLEURS[(hasard(n, 91) * 3) | 0]; g.fillStyle = 'rgb(30 40 10 / .3)'; tache(g, x + 0.4, y + 0.7, 2 * t, 1.5 * t); g.fillStyle = c; for (let i = 0; i < 5; i++) tache(g, x + Math.cos(i * 1.257) * 1.35 * t, y + Math.sin(i * 1.257) * t, 0.95 * t, 0.8 * t); g.fillStyle = '#e8a818'; tache(g, x, y, 0.7 * t, 0.6 * t); }
  function caillou(g, x, y, [h, s, l], t, n) { const r = t * (1.3 + 1.6 * hasard(n, 5)); g.fillStyle = 'rgb(20 14 6 / .3)'; tache(g, x + 0.6, y + 0.8, r * 1.1, r * 0.62); g.fillStyle = teinte(h, s * 0.7, l * 0.8); tache(g, x, y, r, r * 0.6); g.fillStyle = teinte(h, s * 0.6, l + 0.13); tache(g, x - r * 0.15, y - r * 0.18, r * 0.7, r * 0.34); }
  // Un petit morceau du sol d'à côté, qui déborde sur les cases.
  function debord(g, x, y, c, t, n, gros, fleurs) {
    const m = matiere(c), r = hasard(n, 40);
    if (m === 'herbe') { if (gros) touffe(g, x, y, c, t * (0.75 + 0.5 * r), n); else brin(g, x, y + 0.5, (r - 0.5) * 4, (2.5 + 3 * hasard(n, 41)) * t, 0.75, teinte(c[0], c[1], c[2] + (r > 0.35 ? 0.09 * r : -0.07))); if (gros && fleurs && hasard(n, 42) < 0.24) for (let i = 0; i < 1 + hasard(n, 39) * 2.6; i++) fleur(g, x + (hasard(n, 46 + i) - 0.5) * 15, y - 1.5 + (hasard(n, 43 + i) - 0.5) * 8, n + i, 0.7 + 0.45 * hasard(n, 49 + i)); }
    else if (m === 'neige') { g.fillStyle = teinte(c[0], c[1], 0.94, gros ? 0.9 : 0.6); tache(g, x, y, (gros ? 6 : 3) * t, (gros ? 2.6 : 1.4) * t); }
    else { g.fillStyle = teinte(c[0], c[1], c[2] + (r - 0.5) * 0.06, 0.5); tache(g, x, y, (gros ? 5.5 : 3) * t, (gros ? 2.3 : 1.3) * t); if (gros || r > 0.6) caillou(g, x, y, m === 'pierre' ? c : [c[0], c[1] * 0.6, c[2]], t * (gros ? 1 : 0.6), n); if (gros && m === 'terre' && r > 0.6) touffe(g, x, y, [48, borne(c[1], 0.2, 0.45), borne(c[2], 0.25, 0.6)], t * 0.7, n); }
  }
  // Le bord du terrain s'efface peu à peu : tout ce qui l'entoure, flouté, mord sur les cases.
  function estomper(z, g, large) {
    if (!(large > 0)) return; const m = z.toile(), { a, e } = m.getTransform(); m.fillStyle = '#000'; m.fillRect(-e / a, 0, m.canvas.width / a, m.canvas.height / a); m.globalCompositeOperation = 'destination-out'; plateau(z, m); m.fill();
    g.save(); g.globalCompositeOperation = 'destination-out'; g.filter = `blur(${(large * a * 0.5).toFixed(1)}px)`; for (let n = 0; n < 2; n++) calque(g, m.canvas); g.restore();
  }
  // Coups de pinceau secs, couchés le long du bord : chacun est fait de plusieurs poils, de longueurs différentes. Certains débordent, de la couleur de la case ; d'autres mordent dedans (gomme).
  function pinceau(z, g, force, gomme) {
    if (!force) return; g.save(); if (gomme) g.globalCompositeOperation = 'destination-out'; g.lineCap = 'round'; for (const [c, q] of bords(z)) { const { x, y } = z.cases[c]; for (let n = 0; n < 2; n++) { const r = (m) => hasard(c * 7 + q[0], (gomme ? 1100 : 1000) + n * 9 + m), u = r(0), d = (gomme ? -1 - 8 * r(1) : 1 + 7 * r(1)) * force, px = x + q[1] * (LX * u + d * 0.6), py = y + q[2] * (LY * (1 - u) + d * 0.6); if (z.rive && z.rive.niveau(px, py) > RIVE - 0.12) continue; const a = Math.atan2(LY, LX) * -q[1] * q[2] + (r(2) - 0.5) * 0.24, ca = Math.cos(a), sa = Math.sin(a), l = 17 + 17 * r(3), P = 9; for (let i = 0; i < P; i++) { const e = (i / (P - 1) - 0.5) * (6.5 + 3 * r(4)), w = Math.sqrt(1 - (i / (P - 1) * 2 - 1) ** 2 * 0.8), s0 = -l * w * (0.7 + 0.5 * hasard(c + n, 1200 + i)), s1 = l * w * (0.7 + 0.5 * hasard(c + n, 1220 + i)); if (hasard(c + n * 3, 1240 + i) > 0.86) continue; g.lineWidth = 0.9 + 0.8 * hasard(c + n, 1260 + i); g.strokeStyle = gomme ? `rgb(0 0 0 / ${0.55 + 0.4 * r(5)})` : z.t(c, (hasard(c + n, 1280 + i) - 0.5) * 0.1, 0.55 + 0.35 * r(5)); g.beginPath(); g.moveTo(px + ca * s0 - sa * e, py + sa * s0 + ca * e * 0.6); g.quadraticCurveTo(px - sa * (e + 1.5 * (r(6) - 0.5) * 4), py + ca * e * 0.6, px + ca * s1 - sa * e, py + sa * s1 + ca * e * 0.6); g.stroke(); } } } g.restore();
  }
  // Filtres sur toute l'image, une ligne ou une colonne à la fois, recopiée avec ses bords : rien n'est créé pour chaque point. r : rayon ; debout : par colonnes ; faire(ligne, longueur, r, sortie, départ, pas).
  const filtrer = (s, w, h, r, debout, faire, vide = false) => { const long = debout ? h : w, large = debout ? w : h, pas = debout ? w : 1, o = new Float32Array(s.length), l = new Float32Array(long + 2 * r + 1); for (let j = 0; j < large; j++) { const b = debout ? j : j * w; for (let i = 0; i < long; i++) l[i + r] = s[b + i * pas]; l.fill(vide ? 0 : l[r], 0, r); l.fill(vide ? 0 : l[long + r - 1], long + r); faire(l, long, r, o, b, pas); } return o; };
  const moyenner = (l, long, r, o, b, pas) => { const R = 2 * r + 1; for (let i = 0; i < long; i++) { let t = 0; for (let q = 0; q < R; q++) t += l[i + q]; o[b + i * pas] = t / R; } };
  const glisser = (l, long, r, o, b, pas) => { const R = 2 * r + 1; let t = 0; for (let q = 0; q < R; q++) t += l[q]; for (let i = 0; i < long; i++) { o[b + i * pas] = t / R; t += l[i + R] - l[i]; } };
  const dilater = (l, long, r, o, b, pas) => { const R = 2 * r + 1; let k = 1; for (; 2 * k <= R; k *= 2) for (let i = 0; i + k < l.length; i++) if (l[i + k] > l[i]) l[i] = l[i + k]; for (let i = 0; i < long; i++) o[b + i * pas] = Math.max(l[i], l[i + R - k]); };
  // Distance au bord du terrain, en pixels de carte le long d'une case, 0 dehors. Adoucie : le bord en dents de scie des cases devient une courbe. Une valeur tous les 4 pixels d'image.
  const PB = 4; function distances(z) {
    return (z.loin ??= (() => { const m = z.toile(), { a, e, f } = m.getTransform(), w = Math.ceil(m.canvas.width / PB), h = Math.ceil(m.canvas.height / PB); m.setTransform(a / PB, 0, 0, a / PB, e / PB, f / PB); plateau(z, m); m.fillStyle = '#000'; m.fill(); const p = m.getImageData(0, 0, w, h).data, u = PB / a, U = [u, 2 * u, Math.hypot(u, 2 * u)]; let d = new Float32Array(w * h); for (let n = 0; n < w * h; n++) d[n] = p[4 * n + 3] > 127 ? 1e4 : 0;
      const B = z.extrait ? 1e4 : 0, [U0, U1, U2] = U, D = d, voir = (n, v) => { if (v < D[n]) D[n] = v; };
      for (let j = 0, n = 0; j < h; j++) for (let i = 0; i < w; i++, n++) { const g = i > 0, r = i < w - 1, k = j > 0; voir(n, (g ? D[n - 1] : B) + U0); voir(n, (k ? D[n - w] : B) + U1); voir(n, (g && k ? D[n - w - 1] : B) + U2); voir(n, (r && k ? D[n - w + 1] : B) + U2); }
      for (let j = h - 1, n = w * h - 1; j >= 0; j--) for (let i = w - 1; i >= 0; i--, n--) { const g = i > 0, r = i < w - 1, k = j < h - 1; voir(n, (r ? D[n + 1] : B) + U0); voir(n, (k ? D[n + w] : B) + U1); voir(n, (r && k ? D[n + w + 1] : B) + U2); voir(n, (g && k ? D[n + w - 1] : B) + U2); }
      for (let k = 0; k < 2; k++) d = filtrer(filtrer(d, w, h, 5, false, moyenner), w, h, 3, true, moyenner);
      // Épaisseur du terrain aux alentours : sur une bande étroite, le bord s'efface moins loin, pour qu'aucune case ne disparaisse.
      const m1 = filtrer(filtrer(d, w, h, Math.round(48 / u), false, dilater, true), w, h, Math.round(24 / u), true, dilater, true); return { w, h, d, epais: m1 }; })());
  }
  // Largeur du fondu, et part gardée en un point selon le genre de bord. d : distance au bord.
  const EFFACES = {
    irregulier: (d, L, i, x, y) => marche(d / L - i * (nappe(x, y, 62, 60) - 0.3) * 1.25, 0.12, 1),
    flore: (d, L, i, x, y) => marche(d / L - i * (nappe(x, y, 48, 60) - 0.25) * 1.5, 0.2, 0.75),
    decoupe: (d, L, i, x, y) => marche(d / L - i * (nappe(x, y, 74, 60) - 0.3) * 1.1 - i * 0.12 * bruit(x, y, 20, 64), 0.3, 0.3 + 1.6 / L),
    poussiere: (d, L, i, x, y) => marche(d / L * 0.8 + (nappe(x, y, 10, 61) - 0.5) * 1.15 - i * (nappe(x, y, 60, 60) - 0.45) * 0.7, 0.4, 0.4 + 2.4 / L),
  };
  function effacer(z, g) {
    const { o } = z, f = EFFACES[o.fondu]; if (!f) return; const L0 = Math.max(4, 26 * (o.bordLarge ?? 100) / 100 * Math.min(1.6, o.bordure / 100)), ineg = (o.bordInegal ?? 100) / 100, { w: lw, h: lh, d, epais } = distances(z), { a, e, f: fy } = g.getTransform(), W = g.canvas.width, H = g.canvas.height, im = g.getImageData(0, 0, W, H), D = im.data, max = L0 * (1.6 + 1.5 * ineg); if (!(o.bordure > 0)) return;
    for (let j = 0; j < H; j++) { const v = borne(j / PB - 0.5, 0, lh - 1.01), jj = v | 0, q = v - jj; for (let i = 0; i < W; i++) { const n = 4 * (j * W + i) + 3; if (!D[n]) continue; const u = borne(i / PB - 0.5, 0, lw - 1.01), ii = u | 0, p = u - ii, m = jj * lw + ii, dd = (d[m] * (1 - p) + d[m + 1] * p) * (1 - q) + (d[m + lw] * (1 - p) + d[m + lw + 1] * p) * q; if (dd > max) continue; const x = (i - e) / a, y = (j - fy) / a, L = Math.max(3, Math.min(L0, epais[m] * 0.34)), k = f(dd, L, ineg, x, y); if (o.fondu === 'decoupe' && k > 0) { const s = f(dd - 2.6, L, ineg, x, y); if (s < 1) for (let c = 1; c < 4; c++) D[n - c] *= 0.8 + 0.2 * s; } D[n] *= k; } } g.putImageData(im, 0, 0);
  }
  // ---------- Fondu au loin ----------
  // « Naturel », poussé plus loin que le bord : la couleur des cases s'efface sur plusieurs rangs, continue dehors, et l'on voit encore où finit chaque case. À 0, rien ne change. RANG : largeur d'une case, dans la mesure de « distances ».
  const RANG = 37.5, auLoin = (o) => (o.fondu ?? 'naturel') === 'naturel' && !(o.tranche > 0) && ((o.bordLoin ?? 0) > 0 || (o.bordDehors ?? 0) > 0);
  const lisser = (s, w, h, r) => filtrer(filtrer(s, w, h, r, false, glisser), w, h, r, true, glisser);
  // Autour du terrain, tous les PB pixels : distance au bord, couleur des cases les plus proches, et part du décor qui peut la prendre (même genre de sol, ni eau, ni vide).
  function alentours(z) {
    return (z.autour ??= (() => {
      const { w, h } = distances(z), { a, e, f } = z.toile().getTransform(), u = PB / a, U = [u, 2 * u, Math.hypot(u, 2 * u)], d = new Float32Array(w * h).fill(1e4), qui = new Int32Array(w * h).fill(-1);
      for (const c of z.ordre) { const { x, y } = z.cases[c]; for (let j = Math.max(0, Math.floor(((y - LY) * a + f) / PB)); j <= Math.min(h - 1, ((y + LY) * a + f) / PB); j++) for (let i = Math.max(0, Math.floor(((x - LX) * a + e) / PB)); i <= Math.min(w - 1, ((x + LX) * a + e) / PB); i++) if (Math.abs(((i + 0.5) * PB - e) / a - x) / LX + Math.abs(((j + 0.5) * PB - f) / a - y) / LY <= 1.02) { d[j * w + i] = 0; qui[j * w + i] = c; } }
      const [U0, U1, U2] = U, voir = (n, m, c) => { if (d[m] + c < d[n]) { d[n] = d[m] + c; qui[n] = qui[m]; } };
      for (let j = 0, n = 0; j < h; j++) for (let i = 0; i < w; i++, n++) { if (i > 0) voir(n, n - 1, U0); if (j > 0) { voir(n, n - w, U1); if (i > 0) voir(n, n - w - 1, U2); if (i < w - 1) voir(n, n - w + 1, U2); } }
      for (let j = h - 1, n = w * h - 1; j >= 0; j--) for (let i = w - 1; i >= 0; i--, n--) { if (i < w - 1) voir(n, n + 1, U0); if (j < h - 1) { voir(n, n + w, U1); if (i < w - 1) voir(n, n + w + 1, U2); if (i > 0) voir(n, n + w - 1, U2); } }
      const v = [0, 1, 2, 3, 4, 5].map(() => new Float32Array(w * h)), T = new Map(); for (const c of z.ordre) T.set(c, [...rvb(z.teintes[c]), ...rvb(z.vrais[c])]); for (let n = 0; n < w * h; n++) { const t = T.get(qui[n]); if (t) for (let q = 0; q < 6; q++) v[q][n] = t[q]; }
      const [r, g, b, r0, g0, b0] = v.map((s) => lisser(lisser(s, w, h, 5), w, h, 5)); let pris = new Float32Array(w * h);
      // Le décor n'est regardé que là où la couleur déborde et où les éclats tombent, avec un rang de marge pour l'adoucir.
      const portee = Math.min(8, Math.max(1.8 * (z.o.bordDehors ?? 0), 3) + 1) * RANG;
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const n = j * w + i, x = ((i + 0.5) * PB - e) / a, y = ((j + 0.5) * PB - f) / a, co = d[n] < portee && z.la(x, y); if (!co) continue; const [p, q, s] = rvb(co); pris[n] = (1 - marche(Math.hypot(p - r0[n], q - g0[n], s - b0[n]), 70, 170)) * (z.rive ? 1 - marche(z.rive.niveau(x, y), RIVE - 0.16, RIVE - 0.02) : 1); }
      return { w, h, d, qui, r, g, b, pris: lisser(pris, w, h, 2) };
    })());
  }
  // Force des cases selon la distance au bord, en largeurs de fondu : 0 dehors au loin, 1 dedans au loin, « gardé » sur la ligne. Aucune marche nulle part : c'est ce qui efface le trait.
  const pente = (v, garde) => (v < 0 ? garde * borne(1 + v, 0, 1) ** 1.6 : garde + (1 - garde) * (0.35 * Math.min(1, v) + 0.65 * marche(v, 0, 1)));
  const largeurs = (o) => [Math.max(0.35, o.bordLoin ?? 0) * RANG, (o.bordDehors ?? 0) * RANG, (o.bordGarde ?? 35) / 100, (o.bordVagues ?? 100) / 100], vague = (x, y, k) => k && k * borne((nappe(x, y, 96, 80) - 0.42) * 1.5 + (bruit(x, y, 24, 83) - 0.5) * 0.35, -0.42, 0.7);
  // Part gardée d'une case entière, pour le fondu case par case : toutes différentes, comme des dalles posées une à une.
  const parCase = (z, c) => { const { w, h, d } = distances(z), { a, e, f } = (z.repere ??= z.toile().getTransform()), { x, y } = z.cases[c], [L, , gr, k] = largeurs(z.o), i = borne((x * a + e) / PB | 0, 0, w - 1), j = borne((y * a + f) / PB | 0, 0, h - 1), [l, g] = (z.ajuste ??= ajuster(z, L, gr))(j * w + i); return pente(Math.max(-0.4, (d[j * w + i] - 0.3 * RANG) / l + vague(x, y, k) * 0.6 + (hasard(c, 2700) - 0.5) * 0.55 * Math.max(0.4, k)), g); };
  // Sur une bande étroite, le fondu se resserre et les cases gardent plus de couleur : on y voit toujours où cliquer. Rend, pour un point, la largeur du fondu et la part gardée sur la dernière case.
  function ajuster(z, L, gr) {
    const { w, h, d } = distances(z), { a } = (z.repere ??= z.toile().getTransform()), u = PB / a, max = (s, r, pas, long, i0) => { const o = new Float32Array(w * h); for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const n = j * w + i, k = i0 ? j : i; let t = s[n]; for (let q = -Math.min(r, k); q <= Math.min(r, long - 1 - k); q += 2) { const v = s[n + q * pas]; if (v > t) t = v; } o[n] = t; } return o; };
    const e = (z.bandes ??= lisser(max(max(d, Math.round(1.15 * L / u), 1, w, false), Math.round(0.6 * L / u), w, h, true), w, h, 6)); return (n) => { const r = borne(e[n] / (0.92 * L), 0, 1); return r >= 1 ? [L, gr] : [Math.max(0.35 * RANG, L * r * 0.8), Math.max(gr, gr + (0.72 - gr) * Math.min(1, (1 - r) * 1.6))]; };
  }
  // Efface les cases vers le bord. Un masque dessiné en petit, puis agrandi : rien n'est relu.
  function dissoudre(z, g) {
    const { w, h, d } = distances(z), { a, e, f } = g.getTransform(), [L, , gr, k] = largeurs(z.o), p = (z.o.bordParCase ?? 0) / 100, m = z.toile(), im = m.createImageData(w, h), D = im.data, la = (z.ajuste ??= ajuster(z, L, gr)); for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const n = j * w + i, x = ((i + 0.5) * PB - e) / a, y = ((j + 0.5) * PB - f) / a, [l, g2] = d[n] > 1.5 * L ? [1, 1] : la(n), s = d[n] / l; D[4 * n + 3] = 255 * (s > 1.5 ? 1 : pente(s + vague(x, y, k), g2)); }
    agrandir(z, m, im, 1 - p); if (p) { m.globalCompositeOperation = 'lighter'; for (const c of z.ordre) { losange(m, z.cases[c].x, z.cases[c].y, -0.3); m.fillStyle = `rgb(0 0 0 / ${(p * (z.cases[c].genre === TROU ? 1 : parCase(z, c))).toFixed(3)})`; m.fill(); } }
    if (z.ordre.some((c) => z.cases[c].genre === TROU)) { m.globalCompositeOperation = 'source-over'; m.beginPath(); for (const c of z.ordre) if (z.cases[c].genre === TROU) dansCase(m, z.cases[c].x, z.cases[c].y); m.fillStyle = '#000'; m.fill(); } // un trou reste noir jusqu'au bord
    g.save(); g.globalCompositeOperation = 'destination-in'; calque(g, m.canvas); g.restore();
  }
  function agrandir(z, m, im, force = 1) { const p = z.toile(); p.setTransform(1, 0, 0, 1, 0, 0); p.putImageData(im, 0, 0); m.save(); m.setTransform(PB, 0, 0, PB, 0, 0); m.globalAlpha = force; m.imageSmoothingQuality = 'high'; m.drawImage(p.canvas, 0, 0, im.width, im.height, 0, 0, im.width, im.height); m.restore(); }
  // La couleur des cases, qui déborde sur le décor et s'y perd.
  function deborder(z, g) {
    const [, L, gr, k] = largeurs(z.o); if (!L) return; const { w, h, d, r, g: v, b, pris } = alentours(z), { a, e, f } = g.getTransform(), m = z.toile(), im = m.createImageData(w, h), D = im.data;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const n = j * w + i; if (d[n] > L * 1.8) continue; const x = ((i + 0.5) * PB - e) / a, y = ((j + 0.5) * PB - f) / a, t = pente(Math.min(0, vague(x, y, k) * Math.min(1, d[n] / 20 + 0.3)) - d[n] / L + (d[n] > 0 ? Math.max(0, vague(x, y, k)) * 0.5 * Math.min(1, d[n] / 30) : 0), gr); D[4 * n] = r[n]; D[4 * n + 1] = v[n]; D[4 * n + 2] = b[n]; D[4 * n + 3] = 255 * t * pris[n] * (0.82 + 0.36 * bruit(x, y, 11, 85)); }
    agrandir(z, m, im); m.globalCompositeOperation = 'destination-out'; plateau(z, m); m.fillStyle = '#000'; m.fill(); calque(g, m.canvas);
  }
  // ---------- Les cases du bord ----------
  // Le sol d'un point est-il de l'eau ? De 0 à 1, d'après le masque du jeu, et la couleur : une eau pâle, sur une plage, n'est pas toujours dans le masque.
  const mouille = (z, x, y, c) => { if (z.neige || !z.rive) return 0; const m = marche(z.rive.niveau(x, y), RIVE - 0.14, RIVE); if (m === 1) return 1; const s = z.la(x, y); return s && s[0] > 118 && s[0] < 215 && s[1] > 0.18 && s[2] > 0.35 && (c === undefined || Math.abs(s[0] - z.vrais[c][0]) > 28) ? 1 : m; };
  // Les côtés d'une case qui donnent sur le décor, dans l'ordre : bas droite, bas gauche, haut gauche, haut droite. Deux côtés de suite font un coin : on l'arrondit.
  const coinsDe = (z, c) => { const { x, y } = z.cases[c], [a, b, r, d] = plis(x, y); return [[x + LX, y + r], [x, y + LY + d], [x - LX, y + a], [x, y - LY + b]]; }, vers2 = ([a, b], [c, d], p) => [a + (c - a) * p, b + (d - b) * p];
  const ouverts = (z, c) => ((z.ouverts ??= new Map()).get(c) ?? (() => { const l = z.pas.map((q) => { const v = z.cases[voisine(z.cases, c, q)]; return !v || v.genre === DEHORS; }); z.ouverts.set(c, l); return l; })());
  // Le tour extérieur d'une case. i : un seul côté, ou tous.
  function tourner(z, g, c, i) { const P = coinsDe(z, c), o = ouverts(z, c), p = 0.42 * (z.o.bordCoins ?? 0) / 100; if (!o[i]) return; const A = P[i], B = P[(i + 1) % 4], C = P[(i + 2) % 4], avant = p && o[(i + 3) % 4], apres = p && o[(i + 1) % 4]; g.moveTo(...(avant ? vers2(A, B, p) : A)); g.lineTo(...(apres ? vers2(B, A, p) : B)); if (apres) g.quadraticCurveTo(...B, ...vers2(B, C, p)); }
  // Enlève la pointe des coins arrondis.
  function rogner(z, g, l) { const p = 0.42 * (z.o.bordCoins ?? 0) / 100; if (!p) return; g.save(); g.globalCompositeOperation = 'destination-out'; g.fillStyle = '#000'; g.beginPath(); for (const c of l ?? z.ordre) { if (z.cases[c].genre !== SOL) continue; const P = coinsDe(z, c), o = ouverts(z, c), { x, y } = z.cases[c]; for (let i = 0; i < 4; i++) { if (!o[i] || !o[(i + 1) % 4]) continue; const B = P[(i + 1) % 4], M = vers2(B, P[i], p), N = vers2(B, P[(i + 2) % 4], p), k = (q) => vers2([x, y], q, 1.06), E = vers2([x, y], B, 1.2); g.moveTo(...M); g.lineTo(...k(M)); g.lineTo(...E); g.lineTo(...k(N)); g.lineTo(...N); g.quadraticCurveTo(...B, ...M); g.closePath(); } } g.fill(); g.restore(); }
  // L'entre-deux : les cases du bord ne sont pas tout à fait comme celles du milieu. Tout reste dans les cases, rien n'est peint dehors.
  // Le rang d'une case : 1 au bord du décor, 2 juste derrière. Un côté ou une pointe qui touche le décor suffit, pour une rangée sans vide. Un trou ou un bloc n'est pas un bord.
  const rangees = (z) => (z.rangees ??= (() => { const r = new Map(), n = (z.o.bordRang ?? 'rien') === 'rien' ? 0 : z.o.bordRangs ?? 1, bon = (c) => z.cases[c]?.genre === SOL, cle = (x, y) => Math.round(x) + '|' + Math.round(y), ici = new Set(n ? z.cases.filter((k) => k.genre !== DEHORS).map((k) => cle(k.x, k.y0)) : []), pointe = (c) => { const { x, y0 } = z.cases[c]; return [[2, 0], [-2, 0], [0, 2], [0, -2]].some(([u, v]) => !ici.has(cle(x + u * LX, y0 + v * LY))); }; let l = n ? z.ordre.filter((c) => bon(c) && (ouverts(z, c).some(Boolean) || pointe(c))) : []; for (let k = 1; k <= n && l.length; k++) { for (const c of l) r.set(c, k); l = [...new Set(l.flatMap((c) => z.pas.map((q) => voisine(z.cases, c, q)).filter((v) => bon(v) && !r.has(v))))]; } return r; })());
  // La couleur du décor qui touche chaque case du bord. Ni l'eau ni une falaise : la case garde alors son vrai sol. Plus loin, c'est la moyenne de ses voisines.
  const voisinages = (z) => (z.voisinages ??= (() => { const T = new Map(), L = rangees(z); for (const [c, k] of L) { const { x, y } = z.cases[c], o = ouverts(z, c), l = []; if (k === 1) z.pas.forEach((q, i) => { if (!o[i]) return; for (const m of [0.8, 1.15, 1.5]) for (const e of [-0.3, 0, 0.3]) { const X = x + (q[1] * m - e * q[1]) * LX * 0.6, Y = y + (q[2] * m + e * q[2]) * LY * 0.6 + (m - 0.8) * q[2] * 6, s = z.la(X, Y); if (s && !mouille(z, X, Y, c) && s[2] > z.vrais[c][2] - 0.2) l.push(rvb(s)); } }); else for (const q of z.pas) { const v = voisine(z.cases, c, q); if (L.get(v) < k) l.push(T.get(v)); } T.set(c, l.length ? [0, 1, 2].map((n) => l.reduce((t, p) => t + p[n], 0) / l.length) : rvb(z.vrais[c])); } return T; })());
  function nuancer(z, g) {
    const genre = z.o.bordRang ?? 'rien', L = rangees(z); if (!L.size) return; const f = (z.o.bordRangForce ?? 100) / 100, N = z.o.bordRangs ?? 1, T = voisinages(z), eau = noyees(z), l = [...L].filter(([c]) => !eau.has(c) && !z.ponts.has(c)), dit = ([r, v, b], dl, a) => { const p = (q) => Math.round(dl > 0 ? q + (255 - q) * dl : q * (1 + dl)); return `rgb(${p(r)} ${p(v)} ${p(b)} / ${borne(a, 0, 1).toFixed(3)})`; };
    for (const [c, k] of l) { const { x, y } = z.cases[c], p = f * (1 - (k - 1) / N), t = T.get(c), dl = (hasard(c, 3100) - 0.5) * 0.1; g.save(); g.beginPath(); dansCase(g, x, y); g.clip();
      if (genre === 'claire' || genre === 'foncee') { g.fillStyle = genre === 'claire' ? dit(t, 0.5, 0.4 * p) : dit(t, -0.55, 0.32 * p); g.fillRect(x - LX, y - LY - 10, 2 * LX, 2 * LY + 20); }
      if (genre === 'cadre' && k === 1) { const o = ouverts(z, c), W = 4.6 * Math.min(1.5, 0.6 + 0.4 * N); g.lineJoin = 'miter'; for (const [w, s] of [[W + 1, dit(t, -0.55, 0.5 * f)], [W, dit(t, 0.16, 0.8 * f)]]) { g.beginPath(); for (let i = 0; i < 4; i++) if (o[i]) { const P = coinsDe(z, c); g.moveTo(...P[i]); g.lineTo(...P[(i + 1) % 4]); } g.lineWidth = 2 * w; g.strokeStyle = s; g.stroke(); } }
      if (genre === 'espacees') { const e = 2 + 1.5 * p, b = LY + 12; g.globalCompositeOperation = 'destination-out'; arrondi(g, x, y, e, 0.3); g.rect(x - LX, y - b, 2 * LX, 2 * b); g.fillStyle = '#000'; g.fill('evenodd'); g.globalCompositeOperation = 'source-over'; arrondi(g, x, y, e, 0.3); const d = g.createLinearGradient(x - 6, y - LY, x + 6, y + LY); d.addColorStop(0, z.t(c, dl + 0.06, 0.74)); d.addColorStop(1, z.t(c, dl - 0.05, 0.74)); g.fillStyle = d; g.fill(); g.lineWidth = 2.2; g.strokeStyle = dit(t, -0.6, 0.4); g.stroke(); arrondi(g, x, y, e + 0.9, 0.3); g.lineWidth = 0.9; g.strokeStyle = z.t(c, 0.24, 0.6); g.stroke(); }
      g.restore(); }
  }
  // Les cases qui sont vraiment dans l'eau : ni pont, ni ponton. On y voit l'eau, cerclée d'écume, au lieu d'un carré de terre posé dessus.
  const noyees = (z) => (z.noyees ??= new Set((z.o.bordEau ?? 'cases') !== 'ecume' || z.neige || !z.rive ? [] : z.ordre.filter((c) => { const k = z.cases[c]; return k.genre === SOL && [[0, 0], [-0.45, 0], [0.45, 0], [0, -0.45], [0, 0.45]].filter(([u, v]) => { const x = k.x + u * LX, y = k.y + v * LY, s = z.la(x, y); return z.rive.niveau(x, y) > RIVE && (!s || (s[0] > 118 && s[0] < 222 && s[1] > 0.1)); }).length > 2; })));
  // Le tour des cases du bord : la grille continue jusqu'à la dernière case, même là où sa couleur a fondu. Le joint sombre et l'arête claire, comme entre deux cases du milieu.
  function cerner(z, g, forme) {
    const f = (z.o.bordCases ?? 0) / 100; if (!f) return; const loin = auLoin(z.o), force = new Map(), fort = (c) => { if (!force.has(c)) force.set(c, loin ? borne((1 - parCase(z, c)) * 1.5, 0, 1) : 0); return force.get(c); }, m = z.toile(), ton = z.moyenne, claires = new Set(), eau = noyees(z), seules = z.o.bordRang === 'espacees' ? rangees(z) : new Map(), ecume = (z.o.bordEau ?? 'cases') === 'ecume', doux = (z.o.bordDoux ?? 0) / 100, mousse = [];
    m.lineCap = 'round'; for (const c of z.ordre) { if (z.cases[c].genre !== SOL) continue; const { x, y } = z.cases[c]; for (const q of z.pas) { const n = voisine(z.cases, c, q), v = z.cases[n], dehors = !v || v.genre === DEHORS; if (!dehors && (v.genre !== SOL || n < c)) continue; const p = dehors ? 1 : Math.max(fort(c), fort(n)); if (dehors) claires.add(c); if (p < 0.05 || (eau.has(c) && (dehors || eau.has(n))) || (seules.has(c) && (dehors || seules.has(n)))) continue; const i = z.pas.indexOf(q); if (dehors && ecume && mouille(z, x + q[1] * LX * 0.66, y + q[2] * LY * 0.66, c) > 0.5) { mousse.push([c, i]); continue; } m.beginPath(); if (dehors) tourner(z, m, c, i); else arete(m, x, y, q); m.lineWidth = 1.7 + (dehors ? doux * 0.9 : 0); m.strokeStyle = teinte(ton[0], ton[1], ton[2] - 0.3, borne(0.62 * p * f * (dehors ? 1 - 0.72 * doux : 1), 0, 0.95)); m.stroke(); } }
    if (mousse.length) { m.beginPath(); for (const [c, i] of mousse) tourner(z, m, c, i); m.lineWidth = 3.2; m.strokeStyle = 'rgb(20 80 90 / .16)'; m.stroke(); m.lineWidth = 1.4; m.strokeStyle = `rgb(252 255 250 / ${borne(0.8 * f, 0, 0.95)})`; m.stroke(); }
    const clair = z.o.bordCoins ? z.toile() : m; clair.lineWidth = 0.9; for (const c of z.ordre) { if (z.cases[c].genre !== SOL) continue; const p = Math.max(fort(c), claires.has(c) ? 0.75 * (1 - 0.4 * doux) : 0); if (p < 0.05 || eau.has(c) || seules.has(c)) continue; forme(clair, c); clair.strokeStyle = z.t(c, 0.24, borne(0.6 * p * f, 0, 0.95)); clair.stroke(); }
    if (z.o.bordCoins) { rogner(z, clair); calque(m, clair.canvas); } if (!z.entieres) couper(z, m); calque(g, m.canvas);
  }
  // Morceaux de dalles perdus dans l'herbe, de la couleur des cases, de plus en plus petits et rares.
  function semerEclats(z, g) {
    const f = (z.o.bordEclats ?? 0) / 100; if (!f || z.neige) return; const { w, h, d, pris } = alentours(z), { a, e, f: fy } = g.getTransform(), l = [];
    for (const [c, q] of bords(z)) for (let n = 0; n < 3 * f; n++) { const r = (m) => hasard(c * 5 + q[0], 2800 + n * 11 + m); if (r(0) > 0.42) continue; const { x, y } = z.cases[c], loin = r(1) ** 1.7 * 1.7 * RANG + 3, px = x + q[1] * LX * r(2) + q[1] * loin * 0.7, py = y + q[2] * LY * (1 - r(2)) + q[2] * loin * 0.36, i = borne(((px * a + e) / PB) | 0, 0, w - 1), j = borne(((py * a + fy) / PB) | 0, 0, h - 1); if (d[j * w + i] < 1 || pris[j * w + i] < 0.45) continue; l.push([px, py, c, (5.6 - 3.4 * Math.min(1, loin / 60)) * (0.55 + 0.75 * r(3)), r(4) * 6.28, r]); }
    l.sort((p, q) => p[1] - q[1]); for (const [x, y, c, t, an, r] of l) { const pts = [0, 1, 2, 3, 4].slice(0, r(5) > 0.5 ? 5 : 4).map((n, _, s) => { const b = an + n * 6.28 / s.length + (r(6) - 0.5) * 0.5, k = t * (0.7 + 0.5 * hasard(c + n, 2890)); return [x + Math.cos(b) * k, y + Math.sin(b) * k * 0.51]; }), trace = (dy) => { g.beginPath(); pts.forEach(([u, v], n) => g[n ? 'lineTo' : 'moveTo'](u, v + dy)); g.closePath(); }; trace(1.5); g.fillStyle = z.t(c, -0.26, 0.8); g.fill(); trace(0); g.fillStyle = z.t(c, 0.05 + (r(7) - 0.5) * 0.12); g.fill(); g.lineWidth = 0.6; g.strokeStyle = z.t(c, 0.26, 0.7); g.stroke(); }
  }
  // Les vraies herbes de la carte, qui avancent sur les premières cases, sans régularité.
  function envahir(z, g) {
    const f = (z.o.bordFlore ?? 0) / 100; if (!f || !z.flore || z.neige) return; const m = z.toile(), W = m.canvas.width, H = m.canvas.height, w = W >> 1, h = H >> 1, im = m.createImageData(w, h), D = im.data, { a, e, f: fy } = m.getTransform(), { w: lw, d, epais } = distances(z), L0 = 22 * Math.min(2, f) * (z.o.bordLarge ?? 100) / 100 * (1 + 0.55 * (z.o.bordSemis ?? 0)); for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const n = (j * 2 / PB | 0) * lw + (i * 2 / PB | 0), dd = d[n], L = Math.max(3, Math.min(L0, epais[n] * 0.28)); if (!dd || dd > L * 2.6) continue; const x = (i * 2 - e) / a, y = (j * 2 - fy) / a; /* à 0, bien loin des cases : effacé plus bas de toute façon */ D[4 * (j * w + i) + 3] = 255 * Math.min(1, 0.55 + 0.45 * f) * (1 - marche(dd / L - (nappe(x, y, 40, 66) - 0.35) * 2.2, 0.2, 0.8)); }
    const p = z.toile(); p.setTransform(1, 0, 0, 1, 0, 0); p.putImageData(im, 0, 0); m.save(); m.setTransform(2, 0, 0, 2, 0, 0); m.drawImage(p.canvas, 0, 0, w, h, 0, 0, w, h); m.restore(); m.globalCompositeOperation = 'source-in'; calque(m, florale(z, 'herbes')); m.globalCompositeOperation = 'destination-in'; plateau(z, m); m.fill(); if (z.rive && !z.entieres) couper(z, m); calque(g, m.canvas);
  }
  // Le trait des cases du bord, remis par-dessus le fondu : on voit encore où elles finissent.
  function rappeler(z, g, forme) { const f = (z.o.bordTrait ?? 0) / 100; if (!f) return; const vues = new Set(bords(z).map(([c]) => c)), m = z.toile(); m.lineWidth = 1; for (const c of vues) { forme(m, c); m.strokeStyle = z.t(c, 0.24, 0.75 * Math.min(1, f)); m.stroke(); } if (!z.entieres) couper(z, m); calque(g, m.canvas); }
  // Le terrain posé sur la carte comme un plateau de jeu : un socle aux bords arrondis, un peu plus large que les cases, avec sa tranche de terre, son ourlet d'herbe et son ombre au sol.
  function trancher(z, g) {
    const { o } = z, h = o.tranche ?? 0; if (!h) return; const m = z.toile(), { a } = m.getTransform(), W = m.canvas.width, H = m.canvas.height, n = Math.round(h * a), genre = o.trancheGenre, [mh, ms, ml] = z.moyenne, [th, ts, tl] = z.neige && genre !== 'bois' ? [214, 0.14, 0.5] : TRANCHES[genre] ?? [mh, ms * 0.6, borne(ml * 0.62, 0.2, 0.5)], force = (o.trancheDetails ?? 60) / 100, teindre = (c) => { m.save(); m.setTransform(1, 0, 0, 1, 0, 0); m.globalCompositeOperation = 'source-in'; m.fillStyle = c; m.fillRect(0, 0, W, H); m.restore(); }, poser = (dy) => { g.save(); g.setTransform(1, 0, 0, 1, 0, dy); g.drawImage(m.canvas, 0, 0); g.restore(); };
    // Élargi, flouté, puis tranché net : les dents des cases du bord deviennent une ligne souple.
    { const b = z.toile(); plateau(z, b); b.lineJoin = 'round'; b.lineWidth = 2 * ((o.trancheMarge ?? 14) + 4); b.stroke(); b.fill(); m.filter = `blur(${7 * a}px)`; calque(m, b.canvas); m.filter = 'none'; } const im = m.getImageData(0, 0, W, H), p = im.data; for (let i = 3; i < p.length; i += 4) p[i] = 255 * borne((p[i] / 255 - 0.64) * 6 * a + 0.5, 0, 1); m.save(); m.setTransform(1, 0, 0, 1, 0, 0); m.putImageData(im, 0, 0); m.restore();
    // Le bas du socle, colonne par colonne : les points où il s'arrête.
    const bas = Array.from({ length: W }, () => []); for (let i = 0; i < W; i++) for (let j = 1; j < H; j++) if (p[4 * ((j - 1) * W + i) + 3] > 127 && p[4 * (j * W + i) + 3] <= 127) bas[i].push(j); const pente = (i, j) => { const pres = (k) => bas[borne(k, 0, W - 1)].find((v) => Math.abs(v - j) < 9 * a) ?? j; return pres(i + 5) - pres(i - 5); };
    g.save(); g.shadowColor = 'rgb(10 14 4 / .6)'; g.shadowBlur = 16 * a; g.shadowOffsetX = h * 0.5 * a; g.shadowOffsetY = h * 0.7 * a; teindre('#1a1408'); poser(n); g.restore();
    // La tranche, de bas en haut : des couches de terre, des rangs de pierres ou des planches.
    const rang = genre === 'pierre' ? 6 : genre === 'bois' ? 8 : 0, N = Math.min(n, 40); for (let k = N; k > 0; k--) { const y = h * k / N, u = y / h; let l = tl * (1.12 - 0.5 * u); if (rang) l *= y % rang < h / N * 1.01 ? 0.62 : y % rang < 1.6 ? 1.12 : 1; else l *= 1 + force * 0.11 * Math.sin(y * 0.9 + Math.sin(y * 0.37) * 2); teindre(teinte(th - 5 * u, ts, l)); poser(Math.round(n * k / N)); }
    g.save(); g.setTransform(1, 0, 0, 1, 0, 0); for (let i = 0; i < W; i++) for (const j of bas[i]) { const s = borne(-pente(i, j) / 8, -1, 1); g.fillStyle = s > 0 ? `rgb(8 6 2 / ${0.3 * s})` : `rgb(255 236 190 / ${-0.1 * s})`; g.fillRect(i, j, 1, n); }
    const tous = bas.flatMap((l, i) => l.map((j) => [i, j])); tous.forEach(([i, j], k) => { const r = (q) => hasard(k, 2900 + q); if (rang) { const pas = genre === 'pierre' ? 15 : 52; for (let y = 0, t = 0; y < h; y += rang, t++) if (Math.round(i / a + t * pas * 0.5) % pas === 0 && Math.round((i - 1) / a + t * pas * 0.5) % pas !== 0) { g.fillStyle = 'rgb(16 12 6 / .45)'; g.fillRect(i, j + y * a, a, Math.min(rang, h - y) * a); } }
      else { if (r(0) < 0.05 * force / a) { const y = 4 + r(1) * Math.max(1, h - 7), t = (0.9 + 1.7 * r(2)) * a; if (y + t / a < h - 1) { g.fillStyle = 'rgb(20 12 4 / .4)'; tache(g, i, j + y * a + 0.8 * a, t * 1.35, t); g.fillStyle = teinte(th + 8, ts * 0.5, tl + 0.12 + 0.12 * r(3)); tache(g, i, j + y * a, t * 1.3, t * 0.85); } } if (r(4) < 0.018 * force / a) { g.beginPath(); g.moveTo(i, j); g.quadraticCurveTo(i + (r(5) - 0.5) * 8 * a, j + h * 0.3 * a, i + (r(6) - 0.5) * 9 * a, j + h * (0.35 + 0.4 * r(7)) * a); g.lineWidth = 0.9 * a; g.strokeStyle = teinte(th + 6, ts, tl + 0.1, 0.8); g.stroke(); } } }); g.restore();
    // Le dessus : la couleur des cases du bord, qui continue sur le rebord, puis retombe un peu sur la tranche.
    teindre(z.neige ? 'hsl(208 30% 88%)' : teinte(mh, ms, ml - 0.05)); m.globalCompositeOperation = 'source-atop'; if (!z.neige) for (const [c, q] of bords(z)) { const { x, y } = z.cases[c]; for (const [t, e] of [[1.5, 0.35], [1.1, 0.8]]) { m.fillStyle = z.t(c, -0.05, e); tache(m, x + q[1] * LX * 0.5, y + q[2] * LY * 0.5, LX * t, LY * t); } }
    const d = m.getImageData(0, 0, W, H).data; g.save(); g.setTransform(1, 0, 0, 1, 0, 0); for (let i = 0; i < W; i++) for (const j of bas[i]) { const q = 4 * ((j - 2) * W + i), l = (1.4 + 4.2 * bruit(i / a, j / a, 6, 70) ** 2 + 1.6 * bruit(i / a, j / a, 2.6, 71)) * a * Math.min(1, h / 12); g.fillStyle = `rgb(${d[q] * 0.78 | 0} ${d[q + 1] * 0.78 | 0} ${d[q + 2] * 0.78 | 0})`; g.fillRect(i, j - 1, 1, l + 1); g.fillStyle = 'rgb(10 8 2 / .3)'; g.fillRect(i, j + l, 1, 1.6 * a); } g.restore(); poser(0);
  }
  const TRANCHES = { terre: [28, 0.4, 0.36], pierre: [38, 0.12, 0.5], bois: [27, 0.45, 0.42] };
  // Arêtes d'une case qui touchent le décor. Rend [case, arête, voisine].
  const bords = (z) => z.ordre.filter((c) => z.cases[c].genre === SOL).flatMap((c) => z.pas.map((q) => [c, q, z.cases[voisine(z.cases, c, q)]]).filter(([, , v]) => !v || v.genre === DEHORS));
  // Ronge le bord d'un calque, sans régularité : le vrai sol du jeu revient par petites baies.
  function ronger(z, g, force) {
    if (!force) return; g.save(); g.globalCompositeOperation = 'destination-out'; g.fillStyle = '#000';
    for (const [c, q] of bords(z)) { const { x, y } = z.cases[c]; for (let n = 0; n < 9; n++) { const u = (n + hasard(c, 50 + n + q[0])) / 9, r = (1 + 3.2 * hasard(c, 60 + n + q[0]) ** 2) * force; g.globalAlpha = 0.75; tache(g, x + q[1] * (LX * u + 0.6), y + q[2] * (LY * (1 - u) + 0.6), r * 1.5, r * 0.8); } } g.restore();
  }
  // Herbe, terre, cailloux ou neige sur le bord du terrain et le long de l'eau, de la couleur du sol juste à côté.
  function lisiere(z, g, force, { fleurs = true, trous = 0, seulement = false } = {}) {
    if (!force) return; const l = [], f = Math.min(force, 1.4), eau = (co) => co[0] > 125 && co[0] < 260; // couleur prise dans l'eau
    // Semé plus loin : la même herbe et les mêmes cailloux, écartés du bord au hasard, surtout vers le dehors, et plus petits au loin. Il n'y a plus de rangée le long du terrain.
    const semis = seulement ? 0 : z.o.bordSemis ?? 0, ecarter = (px, py, sx, sy, id) => { for (let n = 0; n < 1 + semis * 0.5; n++) { const r = (m) => hasard(id, 2900 + n * 7 + m); if (n && r(0) > 0.75) continue; const dehors = r(1) < 0.68, loin = r(2) ** 1.5 * semis * RANG * (dehors ? 1 : 0.55), x = px + (dehors ? 1 : -1) * sx * loin * 0.7 + (r(3) - 0.5) * 12, y = py + (dehors ? 1 : -1) * sy * loin * 0.36 + (r(4) - 0.5) * 6, co = z.la(x, y); if (!co || eau(co) || (z.rive && z.rive.niveau(x, y) > RIVE - 0.1) || (dehors && !proche(x, y))) continue; l.push([x, y, co, f * (1 - 0.45 * loin / (semis * RANG)) * (dehors ? 1 : 0.85), id + n * 977, r(5) < 0.2 * force, dehors]); } }, proche = (x, y) => { const { w, h, pris } = alentours(z), { a, e, f: fy } = (z.repere ??= z.toile().getTransform()); return pris[borne(((y * a + fy) / PB) | 0, 0, h - 1) * w + borne(((x * a + e) / PB) | 0, 0, w - 1)] > 0.4; };
    const longer = (c, q, t, n0) => { const { x, y } = z.cases[c], [, sx, sy] = q; for (let n = 0; n < n0; n++) { const id = c * 31 + n + q[0] * 7, u = (n + hasard(id, 1)) / n0, r = sy > 0 ? 0.6 : -1.6, px = x + sx * (LX * u + r * 0.5), py = y + sy * (LY * (1 - u) + r), co = z.la(px + sx * 5, py + sy * 5); if (!co || (z.rive && (z.rive.niveau(px, py) > RIVE - 0.08 || (eau(co) && z.rive.niveau(px + sx * 5, py + sy * 5) > 0.02)))) continue; if (semis && t === f) { ecarter(px, py, sx, sy, id); continue; } l.push([px, py, co, t, id, hasard(id, 2) < 0.2 * force, t === f]); } };
    if (!seulement) for (const [c, q] of bords(z)) longer(c, q, f, Math.round(11 * Math.min(force, 1.6)));
    if (trous) for (const c of z.ordre) if (z.cases[c].genre === SOL) for (const q of z.pas) if (z.cases[voisine(z.cases, c, q)]?.genre === TROU) longer(c, q, f * trous, 6);
    if (z.rive && !seulement) { const pres = z.ordre.filter((c) => z.cases[c].genre === SOL && !z.ponts.has(c) && [[0, 0], [-1, 0], [1, 0], [0, -1], [0, 1]].some(([u, v]) => z.rive.niveau(z.cases[c].x + u * LX, z.cases[c].y + v * LY) > 0.05)), [x0, y0, x1, y1] = z.rive.boite;
      for (let y = y0, n = 0; y < y1; y += 1.5) for (let x = x0; x < x1; x += 1.5) { n++; if (hasard(n, 3) > 0.3 * force) continue; const v = z.rive.niveau(x, y); if (v < RIVE - 0.075 || v > RIVE - 0.01 || !pres.some((c) => Math.abs(x - z.cases[c].x) / LX + Math.abs(y - z.cases[c].y) / LY < 1.02)) continue; const co = z.la(x, y); if (co && !eau(co)) l.push([x, y, co, f * 0.8, n, hasard(n, 2) < 0.16, true]); } }
    l.sort((a, b) => a[1] - b[1]); for (const [x, y, co, t, n, gros, dehors] of l) debord(g, x, y, co, t, n, gros, fleurs && dehors);
  }

  // ---------- Trous ----------
  // Des trous qui se touchent n'en font qu'un : même fond, même profondeur. Rend la première case de chacun.
  function reunir(z) { const de = new Map(); for (const c of z.ordre) { if (z.cases[c].genre !== TROU || de.has(c)) continue; de.set(c, c); for (const l = [c]; l.length;) { const n = l.pop(); for (const q of z.pas) { const v = voisine(z.cases, n, q); if (z.cases[v]?.genre === TROU && !de.has(v)) { de.set(v, c); l.push(v); } } } } return de; }
  // Les genres de fond. Rouge, bleu et violet vifs restent au combat : l'eau est verte et sombre, les braises orange.
  const MELANGE = ['noir', 'carte', 'pierre', 'eau', 'noir', 'carte', 'pierre', 'cristaux'];
  function trous(z, g, terre = 0.24) {
    const { o } = z, de = reunir(z); if (!de.size) return; const va = (o.trousVaries ?? 0) / 100, [mh, ms] = z.moyenne, clair = 1 - (o.noirceur ?? 100) / 100, noir = clair ? teinte(mh, ms * 0.7, 0.031 + 0.26 * clair) : '#0b0805', humide = (l, a) => teinte(172, 0.34, l + 0.08 * clair, a);
    const vus = new Map(), trou = (c) => { const i = de.get(c); if (!vus.has(i)) { const r = (n) => hasard(i, 1700 + n), genre = o.vide === 'varie' ? MELANGE[(r(0) * MELANGE.length) | 0] : o.vide ?? 'noir'; vus.set(i, { genre, h: (o.profondeur ?? FOND) * (1 + va * (r(1) - 0.5) * 1.1), dt: va * (r(2) - 0.5) * 44, dl: va * (r(3) - 0.5) * 0.2, r }); } return vus.get(i); };
    const FONDS = { eau: humide(0.13), braises: teinte(14, 0.6, 0.07 + 0.06 * clair), etoiles: teinte(236, 0.3, 0.05 + 0.08 * clair), plat: teinte(mh, ms * 0.6, 0.11 + 0.2 * clair), brume: teinte(mh, ms * 0.5, 0.09 + 0.2 * clair) };
    for (const c of de.keys()) { losange(g, z.cases[c].x, z.cases[c].y, -0.7); g.fillStyle = FONDS[trou(c).genre] ?? noir; g.fill(); }
    // Les parois sont plus hautes qu'une demi-case : on les garde dans les trous.
    g.save(); g.beginPath(); for (const c of de.keys()) dansCase(g, z.cases[c].x, z.cases[c].y); g.clip();
    for (const c of de.keys()) { // ce qu'il y a au fond, avant les parois
      const { x, y } = z.cases[c], { genre } = trou(c), r = (n) => hasard(c, 1720 + n), ou = (n) => [x + (r(n) - 0.5) * 44, y + (r(n + 1) - 0.5) * 22 + 3];
      if (genre === 'eau') for (let n = 0; n < 7; n++) { const [u, v] = ou(n * 3); g.fillStyle = humide(n % 3 ? 0.24 : 0.5, n % 3 ? 0.5 : 0.55); tache(g, u, v, 3 + 6 * r(n * 3 + 2), n % 3 ? 1.1 : 0.5); }
      else if (genre === 'braises') { g.lineWidth = 1; for (let n = 0; n < 5; n++) { const [u, v] = ou(n * 5); g.beginPath(); g.moveTo(u, v); g.lineTo(u + (r(n * 5 + 2) - 0.5) * 16, v + (r(n * 5 + 3) - 0.3) * 6); g.lineTo(u + (r(n * 5 + 4) - 0.5) * 26, v + 4 + 5 * r(n * 5 + 3)); g.strokeStyle = teinte(24 + 14 * r(n), 0.95, 0.52, 0.85); g.stroke(); } }
    }
    for (const c of z.ordre) if (z.cases[c].genre !== TROU) for (const q of [z.pas[0], z.pas[1]]) { const v = voisine(z.cases, c, q); if (z.cases[v]?.genre !== TROU) continue; const { x, y } = z.cases[c], s = q[1], { genre, h, dt, dl } = trou(v); if (genre === 'plat') continue;
      const cote = s > 0 ? 0 : 0.12, [ch, cs, cl] = z.teintes[c], carte = teinte(ch + dt, cs * 0.75, borne(cl * 0.62 + cote - 0.05 + dl, 0.1, 0.7)), haut = { carte, brume: teinte(ch + dt, cs * 0.6, borne(cl * 0.4 + cote + dl, 0.1, 0.45)), eau: carte, pierre: teinte(38 + dt * 0.5, 0.12, 0.42 + cote + dl), etoiles: teinte(236, 0.1, 0.2 + cote * 0.7 + dl), braises: teinte(22 + dt * 0.3, 0.28, 0.17 + cote * 0.8), cristaux: teinte(180 + dt, 0.16, 0.3 + cote + dl) }[genre] ?? teinte(30 + dt, terre, 0.3 + cote + dl), bas = { eau: humide(0.17), braises: teinte(22, 0.8, 0.21 + cote * 0.4), brume: FONDS.brume, etoiles: FONDS.etoiles }[genre] ?? noir;
      face(g, x, y, s, h); g.fillStyle = degrade(g, x, y + LY, s, h, haut, bas); g.fill();
      if (genre === 'pierre') { g.beginPath(); for (let n = 0, y0 = y; y0 < y + h; n++, y0 += 5.5) { if (n) { g.moveTo(x, y0 + LY); g.lineTo(x + s * LX, y0); } for (const u of n % 2 ? [0.17, 0.5, 0.83] : [0.34, 0.67, 1]) { g.moveTo(x + s * LX * u, y0 + LY * (1 - u)); g.lineTo(x + s * LX * u, y0 + LY * (1 - u) + 5.5); } } g.lineWidth = 0.8; g.strokeStyle = 'rgb(16 12 6 / .6)'; g.stroke(); }
      if (genre === 'eau') { g.beginPath(); g.moveTo(x, y + LY + h); g.lineTo(x + s * LX, y + h); g.lineWidth = 0.9; g.strokeStyle = humide(0.55, 0.6); g.stroke(); }
      habiller(z, g, c, s, h, (o.parois ?? 0) / 100, teinte(ch, cs * 0.6, borne(cl * 0.75 + 0.1, 0.2, 0.75)), genre); }
    for (const c of de.keys()) { // devant les parois
      const { x, y } = z.cases[c], { genre, r } = trou(c), rond = (co, a, t, dy = 5) => { const d = g.createRadialGradient(0, 0, 0, 0, 0, t); d.addColorStop(0, co(a)); d.addColorStop(1, co(0)); g.save(); g.translate(x, y + dy); g.scale(1, 0.5); g.fillStyle = d; g.fillRect(-t, -t, 2 * t, 2 * t); g.restore(); };
      if (genre === 'brume') { rond((a) => teinte(mh, 0.14, 0.72, a), 0.42, 21, 8); for (let n = 0; n < 4; n++) { g.fillStyle = teinte(mh, 0.1, 0.86, 0.1); tache(g, x + (hasard(c, 1760 + n) - 0.5) * 26, y + 4 + 7 * hasard(c, 1765 + n), 7 + 8 * hasard(c, 1770 + n), 2.2 + 2 * hasard(c, 1775 + n)); } }
      else if (genre === 'braises') rond((a) => `rgb(255 140 40 / ${a})`, 0.26, 24);
      else if (genre === 'etoiles') { const r = (n) => hasard(c, 1720 + n), ou = (n) => [x + (r(n) - 0.5) * 44, y + (r(n + 1) - 0.5) * 22 + 3]; for (let n = 0; n < 11; n++) { const [u, v] = ou(n * 3), t = 0.3 + 0.55 * r(n * 3 + 2) ** 2; g.fillStyle = teinte(n % 3 ? 200 : 46, 0.6, 0.86, 0.5 + 0.5 * r(n + 50)); tache(g, u, v, t, t); if (t > 0.72) { g.globalAlpha = 0.3; tache(g, u, v, t * 3, t * 0.5); tache(g, u, v, t * 0.5, t * 2.4); g.globalAlpha = 1; } } }
      else if (genre === 'cristaux') { rond((a) => teinte(168, 0.7, 0.6, a), 0.3, 26); for (let n = 0; n < 3; n++) { const a = (m) => hasard(c, 1780 + n * 6 + m), u = x + (n - 1) * 9 + (a(0) - 0.5) * 6, v = y + 9 - Math.abs(n - 1) * 3, t = 6 + 6 * a(1), p = (a(2) - 0.5) * 7, l = 1.6 + 1.4 * a(3), th = 158 + 26 * r(5); for (const [m, k] of [[-l, 0.62], [l, 0.42]]) { g.beginPath(); g.moveTo(u, v); g.lineTo(u + m, v - 1.2); g.lineTo(u + m * 0.9 + p * 0.75, v - t * 0.75); g.lineTo(u + p, v - t); g.closePath(); g.fillStyle = teinte(th, 0.5, k); g.fill(); } } }
      else if (genre === 'plat') { g.save(); losange(g, x, y, 3.5); g.lineWidth = 1; g.strokeStyle = teinte(mh, ms * 0.5, 0.05 + 0.12 * clair, 0.8); g.stroke(); g.restore(); } }
    g.restore();
  }
  // Ce qui rend une paroi vivante : couches de terre, pierres prises dedans, racines qui pendent. couleur : celle du sol au-dessus.
  function habiller(z, g, c, s, h, force, couleur, genre) {
    if (!force || h < 4) return; const { x, y } = z.cases[c], r = (n) => hasard(c, 1800 + n + (s > 0 ? 60 : 0)), point = (u, v) => [x + s * LX * u, y + LY * (1 - u) + h * v]; g.save(); face(g, x, y, s, h); g.clip();
    if (genre !== 'pierre') for (let n = 0; n < 3; n++) { if (r(n) > 0.45 + 0.3 * force) continue; const v = 0.16 + 0.24 * n; g.beginPath(); for (let i = 0; i <= 6; i++) { const [a, b] = point(i / 6, v + (r(3 + n * 7 + i) - 0.5) * 0.09); g[i ? 'lineTo' : 'moveTo'](a, b); } g.lineWidth = 1 + 1.4 * r(24 + n); g.strokeStyle = n % 2 ? 'rgb(255 236 200 / .13)' : 'rgb(10 6 0 / .3)'; g.stroke(); }
    if (genre !== 'pierre') for (let n = 0; n < 4 * force; n++) { const [a, b] = point(0.08 + 0.84 * r(28 + n), 0.15 + 0.5 * r(32 + n)), t = 1.1 + 1.5 * r(36 + n); g.fillStyle = 'rgb(8 5 0 / .4)'; tache(g, a + 0.4, b + 0.7, t * 1.1, t * 0.8); g.fillStyle = teinte(38, 0.12, 0.5 - 0.2 * r(40 + n), 0.85); tache(g, a, b, t, t * 0.72); }
    g.lineCap = 'round'; for (let n = 0; n < 5 * force; n++) { const u = 0.05 + 0.9 * r(44 + n), [a, b] = point(u, -0.02), l = h * (0.2 + 0.4 * r(49 + n)); g.beginPath(); g.moveTo(a, b); g.quadraticCurveTo(a + (r(52 + n) - 0.5) * 4, b + l * 0.6, a + (r(55 + n) - 0.5) * 5, b + l); g.lineWidth = 0.6 + 0.6 * r(57 + n); g.strokeStyle = n % 3 ? couleur : 'rgb(70 46 22 / .9)'; g.stroke(); } g.restore();
  }
  // Le bord d'un trou : celui du style, ou celui qu'on a choisi. herbe : force de l'herbe que le style y met de lui-même.
  function border(z, g, couleur, l, herbe = 0) {
    const m = z.o.margelle ?? 'auto'; if (m === 'aucun') return; if (m === 'auto') { cernerTrous(z, g, couleur, l); if (herbe) lisiere(z, g, 1, { fleurs: false, trous: herbe, seulement: true }); return; }
    if (m === 'clair') return cernerTrous(z, g, teinte(48, 0.5, 0.88, 0.9), 1.3); if (m === 'sombre') return cernerTrous(z, g, 'rgb(20 14 6 / .85)', 1.6);
    if (m === 'herbe') { cernerTrous(z, g, z.t(z.ordre[0] ?? 0, -0.2, 0.9), 1.4); return lisiere(z, g, 1, { fleurs: false, trous: 0.75, seulement: true }); }
    const l0 = []; for (const c of z.ordre) if (z.cases[c].genre !== TROU) for (const q of z.pas) if (z.cases[voisine(z.cases, c, q)]?.genre === TROU) { const { x, y } = z.cases[c]; for (let n = 0; n < 5; n++) { const u = (n + 0.5) / 5, i = c * 7 + q[0] * 3 + n; l0.push([x + q[1] * LX * u, y + q[2] * LY * (1 - u), i]); } }
    l0.sort((a, b) => a[1] - b[1]); for (const [x, y, i] of l0) { const t = 2.5 + 0.9 * hasard(i, 1850), k = 0.52 + 0.16 * hasard(i, 1851); g.fillStyle = 'rgb(14 10 4 / .5)'; tache(g, x + 0.4, y + 1, t * 1.12, t * 0.72); g.fillStyle = teinte(40, 0.13, k); tache(g, x, y, t, t * 0.62); g.fillStyle = teinte(44, 0.14, k + 0.16); tache(g, x - 0.4, y - 0.5, t * 0.66, t * 0.32); }
  }
  // Un trait net tout autour des trous.
  function cernerTrous(z, g, couleur, l) { g.beginPath(); for (const c of z.ordre) if (z.cases[c].genre !== TROU) for (const q of z.pas) if (z.cases[voisine(z.cases, c, q)]?.genre === TROU) arete(g, z.cases[c].x, z.cases[c].y, q, 0.6); g.lineWidth = l; g.strokeStyle = couleur; g.stroke(); }

  // ---------- Obstacles ----------
  const colles = (z, c) => z.pas.map((q) => { const v = z.cases[voisine(z.cases, c, q)]; return v?.genre === BLOC && Math.abs(v.y - z.cases[c].y - q[2] * LY) < 1; });
  const ombre = (g, x, y, a = 0.18) => { const d = g.createRadialGradient(0, 0, 4, 0, 0, 30); d.addColorStop(0, `rgb(10 12 6 / ${a})`); d.addColorStop(0.7, `rgb(10 12 6 / ${a * 0.8})`); d.addColorStop(1, 'rgb(10 12 6 / 0)'); g.save(); g.translate(x + 2, y + 3); g.scale(1, 0.52); g.fillStyle = d; g.fillRect(-32, -32, 64, 64); g.restore(); };
  // Pierre taillée, assez basse pour ne rien cacher du combattant de derrière. Des blocs voisins se fondent en un seul. genre : 'grave' (motif au centre), 'net' (cube lisse), 'mur' (rangs de pierres).
  function bloc(z, g, c, p, genre) {
    const { cases, t, o } = z, { x, y } = cases[c], [bd, bg, hg, hd] = colles(z, c), h = o.blocs, net = genre === 'net';
    g.fillStyle = 'rgb(12 14 6 / .3)'; for (const [s, non] of [[1, bd], [-1, bg]]) if (!non) { face(g, x, y, s, 4); g.fill(); }
    for (const [s, non, [a, b]] of [[-1, bg, p.cote], [1, bd, p.cote2]]) if (!non) {
      face(g, x, y - h, s, h); g.fillStyle = net ? a : degrade(g, x, y - h + LY, s, h, a, b); g.fill();
      if (genre === 'mur') { const rangs = Math.max(1, Math.round(h / 7)); g.beginPath(); for (let r = 0; r < rangs; r++) { const y0 = y - h + h * r / rangs, dh = h / rangs; if (r) { g.moveTo(x, y0 + LY); g.lineTo(x + s * LX, y0); } for (const u of r % 2 ? [0.33, 0.7] : [0.5]) { const v = u + (hasard(c, 70 + r + s) - 0.5) * 0.14; g.moveTo(x + s * LX * v, y0 + LY * (1 - v)); g.lineTo(x + s * LX * v, y0 + LY * (1 - v) + dh); } } g.lineWidth = 0.9; g.strokeStyle = 'rgb(20 16 8 / .55)'; g.stroke(); }
      if (!o.mousse && !z.neige) continue; // mousse (ou neige) au pied, de la couleur du sol
      g.save(); face(g, x, y - h, s, h); g.clip(); g.beginPath(); g.moveTo(x, y + LY + 2); for (let n = 0; n <= 4; n++) { const u = n / 4; g.lineTo(x + s * LX * u, y + LY * (1 - u) - 1.2 - 4 * hasard(c, 20 + n + 7 * s)); } g.lineTo(x + s * LX, y + 2); g.closePath(); g.fillStyle = t(c, -0.12, 0.85, 0.04); g.fill(); g.restore();
    }
    losange(g, x, y - h, -0.4); g.fillStyle = p.dessus; g.fill();
    if (genre === 'mur') { g.save(); losange(g, x, y - h); g.clip(); g.fillStyle = p.grave; for (let n = 0; n < 5; n++) { g.globalAlpha = 0.1 + 0.12 * hasard(c, 80 + n); tache(g, x + (hasard(c, 81 + n) - 0.5) * 40, y - h + (hasard(c, 85 + n) - 0.5) * 18, 4 + 7 * hasard(c, 89 + n), 2 + 3 * hasard(c, 88 + n)); } g.restore(); }
    if (genre === 'grave') { losange(g, x, y - h, 13); g.lineWidth = 0.9; g.strokeStyle = p.grave; g.stroke(); losange(g, x, y - h, 19.5); g.fillStyle = p.grave; g.globalAlpha = 0.55; g.fill(); g.globalAlpha = 1; }
    if (z.neige || (o.mousse && hasard(c, 30) > 0.45)) { // une touche de mousse dans un coin du dessus
      const s = hasard(c, 31) > 0.5 ? 1 : -1, r = 5 + 5 * hasard(c, 32); g.save(); losange(g, x, y - h); g.clip(); g.beginPath(); g.ellipse(x + s * (LX - 6), y - h + 1, r, r * 0.55, 0, 0, 7); g.ellipse(x + s * (LX - 13), y - h - 5, r * 0.6, r * 0.34, 0, 0, 7); g.fillStyle = t(c, -0.06, 0.8); g.fill(); g.restore();
    }
    for (const [sx, sy, non] of [[1, 1, bd], [-1, 1, bg], [-1, -1, hg], [1, -1, hd]]) { if (non && net) continue; g.beginPath(); g.moveTo(x + sx * (LX - (non ? 0 : 0.8)), y - h); g.lineTo(x, y - h + sy * (LY - (non ? 0 : 0.4))); g.lineWidth = non ? 0.7 : 1.4; g.strokeStyle = non ? p.grave : p.bord; g.stroke(); }
  }
  // Rocher : facettes éclairées de la gauche, dessus moussu, herbe au pied.
  function rocher(z, g, c, p) {
    const { x, y } = z.cases[c], h = z.o.blocs, N = 7, H = [], B = [], r = (n) => hasard(c, 100 + n); ombre(g, x, y, 0.24);
    for (let n = 0; n <= N; n++) { const a = Math.PI * n / N; B.push([x + Math.cos(a) * (22.5 + 2 * r(n)), y + 1 + Math.sin(a) * (10.5 + r(n))]); H.push([x + Math.cos(a) * (15 + 5 * r(n + 9)), y - h + Math.sin(a) * (7 + 2 * r(n + 9)) + (r(n + 20) - 0.5) * 2.5]); }
    const arriere = []; for (let n = 1; n < 5; n++) { const a = Math.PI * (1 + n / 5); arriere.push([x + Math.cos(a) * (15 + 4 * r(n + 30)), y - h + Math.sin(a) * (6 + 3 * r(n + 30))]); }
    const forme = (l) => { g.beginPath(); l.forEach(([u, v], n) => g[n ? 'lineTo' : 'moveTo'](u, v)); g.closePath(); }, [th, ts, tl] = p.base;
    forme([...B, ...H.toReversed()]); g.lineWidth = 2; g.strokeStyle = teinte(th, ts, 0.13); g.stroke(); forme([...H, ...arriere]); g.stroke();
    for (let n = 0; n < N; n++) { forme([H[n], H[n + 1], B[n + 1], B[n]]); const l = tl * (0.42 + 0.5 * (n + 0.5) / N) + (r(n + 40) - 0.5) * 0.05, d = g.createLinearGradient(x, y - h, x, y + 11); d.addColorStop(0, teinte(th, ts, l + 0.03)); d.addColorStop(1, teinte(th, ts + 0.05, l * 0.62)); g.fillStyle = d; g.fill(); g.lineWidth = 0.6; g.strokeStyle = teinte(th, ts, l * 0.8); g.stroke(); }
    forme([...H, ...arriere]); g.fillStyle = teinte(th, ts, tl + 0.06); g.fill();
    g.save(); g.clip(); g.fillStyle = teinte(th, ts, tl + 0.14); tache(g, x - 5, y - h - 2, 9, 4); if (z.o.mousse || z.neige) { const m = z.t(c, 0.02, 0.95, z.neige ? 0 : 0.1); g.fillStyle = z.t(c, -0.12, 0.95, z.neige ? 0 : 0.08); const s = r(49) > 0.5 ? 1 : -1; for (const d of [1.3, 0]) { if (!d) g.fillStyle = m; for (let n = 0; n < 6; n++) tache(g, x + s * (2 + n * 3.1), y - h + d - 3 + 6.5 * r(51 + n), 3 + 4 * r(57 + n), 1.8 + 2.2 * r(63 + n)); } } g.restore();
    forme([...H, ...arriere]); g.lineWidth = 0.9; g.strokeStyle = teinte(th, ts + 0.05, 0.9, 0.5); g.stroke();
    for (let n = 0; n < 3; n++) { const a = Math.PI * (0.18 + 0.32 * n + 0.1 * r(n + 60)), px = x + Math.cos(a) * 23, py = y + 2 + Math.sin(a) * 10.5; debord(g, px, py, z.vert(c), 0.7, c * 7 + n, true, false); }
  }
  // Haie taillée au carré : petites feuilles, dessus éclairé, quelques fleurs.
  function haie(z, g, c) {
    const { x, y } = z.cases[c], h = z.o.blocs, [bd, bg, hg, hd] = colles(z, c), [hh, hs] = z.haie, vert = (l, a = 1) => teinte(hh, hs, l, a), r = (n) => hasard(c, 200 + n);
    if (!bd && !bg) ombre(g, x, y, 0.22); g.fillStyle = 'rgb(8 14 4 / .4)'; for (const [s, non] of [[1, bd], [-1, bg]]) if (!non) { face(g, x, y, s, 4.5); g.fill(); }
    for (const [s, non, l] of [[-1, bg, 0.24], [1, bd, 0.165]]) if (!non) { face(g, x, y - h, s, h); g.fillStyle = degrade(g, x, y - h + LY, s, h, vert(l), vert(l * 0.55)); g.fill(); g.save(); face(g, x, y - h, s, h + 1); g.clip(); for (let n = 0; n < 34; n++) { const u = r(n + s * 50), v = r(n + 71 + s * 50); g.fillStyle = vert(l + (r(n + 7) - 0.4) * 0.13, 0.9); tache(g, x + s * LX * u, y - h + LY * (1 - u) + h * v, 1.9, 1.2, s * 0.5); } g.restore(); }
    losange(g, x, y - h, -0.4); g.fillStyle = vert(0.36); g.fill(); g.save(); losange(g, x, y - h, -0.6); g.clip(); for (let n = 0; n < 60; n++) { const u = r(n + 300) * 2 - 1, v = r(n + 400) * 2 - 1; g.fillStyle = vert(0.36 + (r(n + 500) - 0.45) * 0.2, 0.9); tache(g, x + (u + v) * LX / 2, y - h + (u - v) * LY / 2, 2.1, 1.2, r(n) * 3); } g.restore();
    // Arêtes feuillues, claires : la haie se détache même sur l'herbe.
    for (const [sx, sy, non] of [[-1, -1, hg], [1, -1, hd], [1, 1, bd], [-1, 1, bg]]) if (!non) for (let n = 0; n < 13; n++) { const u = n / 12; g.fillStyle = z.neige ? teinte(208, 0.3, 0.86) : teinte(hh - 34 * (hh > 80), hs + 0.08, 0.52 + 0.16 * r(n + sx * 20 + sy * 40)); tache(g, x + sx * LX * u, y - h + sy * LY * (1 - u), 1.7, 1.05, r(n) * 3); }
    if (z.neige) { g.save(); losange(g, x, y - h, 1); g.clip(); for (let n = 0; n < 16; n++) { g.fillStyle = teinte(208, 0.3, 0.84 + 0.1 * r(n + 640), 0.85); tache(g, x + (r(n + 660) - 0.5) * 44, y - h + (r(n + 680) - 0.5) * 22, 4 + 5 * r(n + 700), 2 + 2.5 * r(n + 720)); } g.restore(); }
    else if (z.o.fleurs) for (let n = 0; n < 3; n++) if (r(n + 600) > 0.35) { const u = r(n + 610) * 1.4 - 0.7, v = r(n + 620) * 1.4 - 0.7; fleur(g, x + (u + v) * LX / 2, y - h + (u - v) * LY / 2 - 1, c + n, 1.05); }
  }

  // Obstacles au choix du joueur, sinon ceux du style.
  function obstacles(z, genre, p) { for (const c of z.ordre) if (z.cases[c].genre === BLOC) { const { x, y } = z.cases[c]; if (genre === 'haies') { haie(z, z.r, c); continue; } if (genre === 'rochers') { rocher(z, z.r, c, { base: [44, 0.13, 0.62] }); continue; } if (genre !== 'net' && !colles(z, c).some(Boolean)) ombre(z.r, x, y); bloc(z, z.r, c, p, genre); } }
  const MUR = [36, 0.16], PIERRE_MUR = { dessus: teinte(...MUR, 0.5), bord: teinte(...MUR, 0.76), grave: teinte(...MUR, 0.34), cote: [teinte(...MUR, 0.4), teinte(...MUR, 0.22)], cote2: [teinte(...MUR, 0.28), teinte(...MUR, 0.14)] };
  const doree = (z, ton = 'auto') => { const p = pierre(z.claire === undefined ? z.moyenne : [z.moyenne[0], z.moyenne[1], z.claire], ton); return { ...p, grave: p.clair ? 'hsl(38 48% 50%)' : 'hsl(42 60% 62%)' }; };
  const poserObstacles = (z, g, ton) => obstacles(z, g, g === 'mur' ? PIERRE_MUR : doree(z, ton));

  // ---------- Les styles ----------
  const impaire = (k) => Math.round(k.x / LX) & 1, SOLS = (z) => z.ordre.filter((c) => z.cases[c].genre !== TROU);
  // Forme d'un carreau doux : [retrait, arrondi].
  const CARREAUX = new Set(['fondu', 'peinture', 'maquette']), FORMES = { carreaux: [1.5, 0.17], nets: [0.9, 0.05], tailles: [0.7, 0.07] }, formeDe = (o) => { const [r, k] = FORMES[o.forme] ?? FORMES.nets; return [r + (o.espace ?? 0), k]; };
  const plateau = (z, g, r = -0.3) => { g.beginPath(); for (const n of z.ordre) { const { x, y } = z.cases[n], [a, b, c, d] = plis(x, y); g.moveTo(x - LX + r, y + a); g.lineTo(x, y - LY + r * 0.51 + b); g.lineTo(x + LX - r, y + c); g.lineTo(x, y + LY - r * 0.51 + d); g.closePath(); } };
  // Voile uni sur tout ce qui n'est ni une case, ni de l'eau.
  function voiler(z, couleur, a) { if (!a) return; const g = z.toile(), t = g.getTransform(); g.fillStyle = couleur; g.fillRect(-t.e / t.a, 0, g.canvas.width / t.a, g.canvas.height / t.a); g.globalCompositeOperation = 'destination-out'; if (z.rive) calque(g, bande(z, 0.42, 1)); z.g.save(); z.g.globalAlpha = a; calque(z.g, g.canvas); z.g.restore(); }
  // Cases dessinées par f sur un calque, coupées à la rive. Un pont posé sur l'eau reste entier.
  // dessus : ce qui se dessine après le motif du vrai sol (contour, reflets).
  function poserCases(z, f, { ourlet, ronge = 0, estompe = 0, avant, dessus, bord } = {}) { const g = z.toile(); avant?.(g); const l = SOLS(z), poser = (q, l) => { const neuves = z.teintes; if (z.brutes) z.teintes = z.brutes; for (const c of l) f(q, c); peindre(z, q, l); z.teintes = neuves; effeuiller(z, q, l); if (dessus) for (const c of l) dessus(q, c); joindre(z, q, l); }; poser(g, l.filter((c) => !z.ponts.has(c))); eclairer(z, g, 1); estomper(z, g, estompe); ronger(z, g, ronge); bord?.(g); nuancer(z, g); rogner(z, g); const eau = noyees(z); if (!z.entieres) couper(z, g, ourlet); if (z.ponts.size) { const p = z.toile(); poser(p, l.filter((c) => z.ponts.has(c) && !eau.has(c))); rogner(z, p); calque(g, p.canvas); } if (eau.size) mouiller(z, g, eau, (q, c) => arrondi(q, z.cases[c].x, z.cases[c].y, 3.2, 0.42)); calque(z.g, g.canvas); }
  // Une case dans l'eau : presque transparente, un voile clair, et un double filet d'écume aux coins ronds.
  function mouiller(z, g, eau, forme) { g.save(); g.globalCompositeOperation = 'destination-out'; g.beginPath(); for (const c of eau) dansCase(g, z.cases[c].x, z.cases[c].y); g.fill(); g.restore(); for (const c of eau) { const k = z.cases[c]; forme(g, c); const d = g.createRadialGradient(k.x, k.y, 2, k.x, k.y, LX); d.addColorStop(0, 'rgb(235 255 250 / .1)'); d.addColorStop(1, 'rgb(235 255 250 / .32)'); g.fillStyle = d; g.fill(); g.lineWidth = 3; g.strokeStyle = 'rgb(20 80 90 / .2)'; g.stroke(); g.lineWidth = 1.3; g.strokeStyle = 'rgb(250 255 252 / .8)'; g.stroke(); } }

  // ---------- Hasard en nappes ----------
  // Un hasard continu, de 0 à 1, qui ne s'arrête pas au bord des cases : taches, bord du terrain et répartition des détails. t : taille des nappes ; n : graine. Tourné de travers, pour ne jamais suivre la grille.
  const jet = (i, j, n) => { let v = (Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(n, 1274126177)) | 0; v = Math.imul(v ^ (v >>> 13), 1274126177); return ((v ^ (v >>> 16)) >>> 0) / 4294967296; };
  // D'un point au suivant, on reste presque toujours entre les quatre mêmes coins : les derniers de chaque graine sont gardés, au lieu d'être retirés au sort à chaque pixel.
  const COINS = new Float64Array(256 * 8).fill(NaN), bruit = (x, y, t, n) => {
    const u = (x * 0.83 + y * 1.12) / t, v = (y * 1.66 - x * 0.56) / t, i = Math.floor(u), j = Math.floor(v), p = u - i, q = v - j, a = p * p * (3 - 2 * p), b = q * q * (3 - 2 * q), m = (n & 255) * 8;
    if (COINS[m] !== i || COINS[m + 1] !== j || COINS[m + 2] !== n) { COINS[m] = i; COINS[m + 1] = j; COINS[m + 2] = n; COINS[m + 3] = jet(i, j, n); COINS[m + 4] = jet(i + 1, j, n); COINS[m + 5] = jet(i, j + 1, n); COINS[m + 6] = jet(i + 1, j + 1, n); }
    return (COINS[m + 3] * (1 - a) + COINS[m + 4] * a) * (1 - b) + (COINS[m + 5] * (1 - a) + COINS[m + 6] * a) * b;
  };
  const nappe = (x, y, t, n) => borne((0.66 * bruit(x, y, t, n) + 0.34 * bruit(x, y, t * 0.43, n + 1) - 0.5) * 1.35 + 0.5, 0, 1);
  // Traits de pinceau couchés le long des cases, dans un sens ou dans l'autre selon l'endroit.
  const trainee = (x, y, t, n) => { const s = bruit(x, y, t * 5, n + 7) > 0.5 ? 1 : -1, u = (x + 2 * s * y) / t, v = (2 * y - s * x) / (t * 0.2), i = Math.floor(u), j = Math.floor(v), p = u - i, q = v - j, a = p * p * (3 - 2 * p), b = q * q * (3 - 2 * q); return (jet(i, j, n) * (1 - a) + jet(i + 1, j, n) * a) * (1 - b) + (jet(i, j + 1, n) * (1 - a) + jet(i + 1, j + 1, n) * a) * b; };
  // « Par endroits » : à 0, un détail est partout pareil ; à 100, il se rassemble en quelques coins, et manque ailleurs.
  const presence = (o, x, y, n) => { const p = (o.endroits ?? 0) / 100; return p ? 1 - p + p * 1.6 * marche(nappe(x, y, 150, 40 + n), 0.47, 0.66) : 1; };
  const marche = (v, a, b) => { const t = borne((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

  // ---------- Le vrai sol, redessiné dans la couleur des cases ----------
  // z.fin : le vrai sol en grand. On n'en garde que l'écart avec son alentour flou : les pavés, les brins et les taches reviennent, mais la case garde sa couleur et sa clarté. Rien n'est transparent.
  // z.flore : ce que le combat retire et qui donne sa couleur à la carte, trois images à part, { herbes, plantes, arbres } (les arbres y sont couchés autour de leur pied). Ni maison, ni mur, ni rocher.
  const lus = new WeakMap(), garde = (de, cle, faire, max = 12) => { let m = lus.get(de); if (!m) lus.set(de, (m = new Map())); if (!m.has(cle)) { if (m.size >= max) m.clear(); m.set(cle, faire()); } return m.get(cle); }; // relectures gardées d'un réglage à l'autre : glisser un curseur ne relit rien
  const QUOI = { tout: ['arbres', 'herbes', 'plantes'], bas: ['herbes', 'plantes'], herbes: ['herbes'], arbres: ['arbres'] };
  const florale = (z, quoi) => garde(z.flore, 'image ' + quoi, () => { const g = z.toile(); for (const n of QUOI[quoi] ?? QUOI.tout) if (z.flore[n]) calque(g, z.flore[n]); return g.canvas; });
  // L'image dont on reprend le dessin : le sol seul, ou avec ses herbes et ses fleurs peintes dessus. peint : simplifiée en grands coups de pinceau, bords gardés.
  function modele(z) {
    const { motif, motifQuoi = 'sol', motifTaille = 20 } = z.o, avec = z.flore && motifQuoi !== 'sol', sol = avec ? garde(z.flore, 'sol ' + motifQuoi, () => { const g = z.toile(); calque(g, z.fin); g.globalAlpha = 0.85; calque(g, florale(z, motifQuoi === 'herbes' ? 'herbes' : 'bas')); return g.canvas; }) : z.fin;
    return motif === 'peint' ? garde(sol, 'peint ' + Math.round(motifTaille / 7), () => peindreAuCouteau(z, sol, 2 + Math.round(motifTaille / 7)), 3) : sol;
  }
  // Filtre de Kuwahara : chaque point prend la couleur du plus uni des quatre carrés qui l'entourent. L'image devient de grands aplats aux bords nets, comme peinte : plus de brins ni de points, mais les formes restent.
  function peindreAuCouteau(z, image, r) {
    const g = z.toile(), W = g.canvas.width, H = g.canvas.height, w = W >> 1, h = H >> 1; g.setTransform(0.5, 0, 0, 0.5, 0, 0); g.imageSmoothingQuality = 'high'; g.drawImage(image, 0, 0); const im = g.getImageData(0, 0, w, h), d = im.data, L = w + 1, T = L * (h + 1), A = new Int32Array(T), B = new Int32Array(T), C = new Int32Array(T), E = new Float64Array(T);
    for (let j = 0; j < h; j++) { let a = 0, b = 0, c = 0, e = 0; for (let i = 0, n = 4 * j * w, m = (j + 1) * L + 1; i < w; i++, n += 4, m++) { const l = d[n] * 0.3 + d[n + 1] * 0.59 + d[n + 2] * 0.11; a += d[n]; b += d[n + 1]; c += d[n + 2]; e += l * l; A[m] = A[m - L] + a; B[m] = B[m - L] + b; C[m] = C[m - L] + c; E[m] = E[m - L] + e; } }
    // Le carré en haut à gauche d'un point est aussi celui en bas à droite d'un autre : chacun n'est mesuré qu'une fois. Seules les lignes encore utiles sont gardées : couleur moyenne et poids, par quatre.
    const rx = r * 2, ry = r, M = 4 * (w + rx), F = new Float64Array(M * (ry + 1)), ligne = (j) => (j + ry) % (ry + 1) * M, mesurer = (j) => {
      const y0 = Math.max(0, j) * L, y1 = Math.min(h, j + ry + 1) * L, hy = (y1 - y0) / L; for (let i = -rx, o = ligne(j); i < w; i++, o += 4) {
        const x0 = Math.max(0, i), x1 = Math.min(w, i + rx + 1), n = (x1 - x0) * hy, p = y1 + x1, q = y0 + x1, s = y1 + x0, t = y0 + x0, a = (A[p] - A[q] - A[s] + A[t]) / n, b = (B[p] - B[q] - B[s] + B[t]) / n, c = (C[p] - C[q] - C[s] + C[t]) / n, l = a * 0.3 + b * 0.59 + c * 0.11, e = 4 + Math.max(0, (E[p] - E[q] - E[s] + E[t]) / n - l * l), v = 1 / (e * e * e);
        F[o] = a * v; F[o + 1] = b * v; F[o + 2] = c * v; F[o + 3] = v; } };
    for (let j = -ry; j < 0; j++) mesurer(j);
    for (let j = 0, n = 0; j < h; j++) { mesurer(j); for (let i = 0, o = ligne(j - ry), u = ligne(j), D = 4 * rx; i < w; i++, n += 4, o += 4, u += 4) { const P = F[o + 3] + F[o + D + 3] + F[u + 3] + F[u + D + 3]; d[n] = (F[o] + F[o + D] + F[u] + F[u + D]) / P; d[n + 1] = (F[o + 1] + F[o + D + 1] + F[u + 1] + F[u + D + 1]) / P; d[n + 2] = (F[o + 2] + F[o + D + 2] + F[u + 2] + F[u + D + 2]) / P; } }
    const m = z.toile(); m.setTransform(1, 0, 0, 1, 0, 0); m.putImageData(im, 0, 0); const f = z.toile(); f.setTransform(2, 0, 0, 2, 0, 0); f.imageSmoothingQuality = 'high'; f.drawImage(m.canvas, 0, 0, w, h, 0, 0, w, h); return f.canvas;
  }
  function relire(z, image, X, Y, w, h, taille) { const lire = (flou) => garde(image, [X, Y, w, h, flou].join(), () => { const g = z.toile(); g.filter = `blur(${flou}px)`; calque(g, image); g.filter = 'none'; return g.getImageData(X, Y, w, h).data; }, 8); return [lire(0.6), lire(taille)]; }
  // La flore retirée, en nappes de couleur : part couverte et couleur, une valeur tous les Q pixels. taille : étendue des nappes. Ses couleurs sont calmées comme celles des cases, et le rouge vif tiré vers l'orangé : il reste aux cases de départ.
  const Q = 8, calmer = ([h, s, l]) => [h < 14 || h > 352 ? 15 : h, Math.min(s * 1.08, h > 150 && h < 290 && l > 0.45 ? 0.14 : h > 160 && h < 335 ? 0.34 : h > 335 || h < 24 ? 0.58 : 0.68), h > 150 && h < 290 && l > 0.45 ? 0.6 + 0.3 * l : 0.24 + 0.58 * l]; // les fleurs blanches ont des ombres bleutées : elles redeviennent claires
  const champ = (z, quoi, taille) => garde(z.flore, `champ ${quoi} ${taille}`, () => {
    // Ce qui tranche sur le sol (coquelicots, feuilles d'automne) compte bien plus que l'herbe verte sur l'herbe verte : sinon les couleurs rares se noient dans la moyenne.
    const g = z.toile(), { a } = g.getTransform(), w = Math.ceil(g.canvas.width / Q), h = Math.ceil(g.canvas.height / Q), F = Q / 2, L = w * F, H = h * F, fond = rvb(z.vraie ?? z.moyenne); let v = garde(z.flore, `brut ${quoi} ${fond}`, () => { g.setTransform(0.5, 0, 0, 0.5, 0, 0); g.imageSmoothingQuality = 'high'; g.drawImage(florale(z, quoi), 0, 0); const d = g.getImageData(0, 0, L, H).data, v = [0, 1, 2, 3].map(() => new Float32Array(w * h));
    for (let j = 0; j < H; j++) for (let i = 0; i < L; i++) { const m = 4 * (j * L + i); if (!d[m + 3]) continue; const n = (j / F | 0) * w + (i / F | 0), M = Math.max(d[m], d[m + 1], d[m + 2]) / 255, vif = borne(0.15 + 2 * (M - Math.min(d[m], d[m + 1], d[m + 2]) / 255) + 3 * Math.max(0, M - 0.72), 0, 1), p = d[m + 3] / 255 / (F * F) * vif * (0.1 + 0.9 * marche(Math.hypot(d[m] - fond[0], d[m + 1] - fond[1], d[m + 2] - fond[2]), 45, 125)); v[3][n] += p; for (let q = 0; q < 3; q++) v[q][n] += d[m + q] * p; } return v; }, 16);
    const r = Math.max(1, Math.round(taille * a / Q / 2)); for (let n = 0; n < 2; n++) v = v.map((s) => lisser(s, w, h, r)); for (let n = 0; n < w * h; n++) { const p = v[3][n]; if (p > 0.004) { const c = rvb(calmer(tsl([v[0][n] / p, v[1][n] / p, v[2][n] / p]))); for (let q = 0; q < 3; q++) v[q][n] = c[q]; v[3][n] = 1 - Math.exp(-3.2 * p); } else for (let q = 0; q < 4; q++) v[q][n] = 0; }
    return { w, h, v };
  }, 16);
  // Couverture et couleur en un point de l'image (en pixels), adoucies entre les valeurs. Rend la part couverte ; la couleur va dans co.
  function sonder({ w, h, v }, i, j, co) { const u = borne(i / Q - 0.5, 0, w - 1.01), t = borne(j / Q - 0.5, 0, h - 1.01), x = u | 0, y = t | 0, p = u - x, q = t - y, n = y * w + x, a = (1 - p) * (1 - q) * v[3][n], b = p * (1 - q) * v[3][n + 1], c = (1 - p) * q * v[3][n + w], d = p * q * v[3][n + w + 1], s = a + b + c + d; if (s > 0.004) for (let k = 0; k < 3; k++) co[k] = (a * v[k][n] + b * v[k][n + 1] + c * v[k][n + w] + d * v[k][n + w + 1]) / s; return s; }
  // Les grandes couleurs de la carte, de la plus présente à la plus rare : fleurs, feuillages, herbes et sol.
  const palette = (z) => (z.flore ? garde(z.flore, 'palette', () => { const { w, h, v } = champ(z, 'tout', 6), l = new Map(); for (let n = 0; n < w * h; n++) { if (v[3][n] < 0.25) continue; const c = tsl([v[0][n], v[1][n], v[2][n]]), k = c[1] < 0.12 ? -1 : Math.floor(c[0] / 24), e = l.get(k) ?? [0, 0, 0, 0]; e[0]++; e[1] += c[0]; e[2] += c[1]; e[3] += c[2]; l.set(k, e); } const t = [...l.values()].reduce((s, e) => s + e[0], 0); return [...l.values()].filter((e) => e[0] > t * 0.02).sort((a, b) => b[0] - a[0]).slice(0, 6).map(([n, a, b, c]) => [a / n, b / n, c / n]); }) : []);

  // Dessin d'une nappe de couleur, selon ce qui la couvre (v, de 0 à 1). Rend sa force.
  const NAPPES = { douces: (v) => marche(v, 0.12, 0.95), aplats: (v) => 0.55 * marche(v, 0.34, 0.37) + 0.45 * marche(v, 0.6, 0.63), lavis: (v) => 0.6 * marche(v, 0.34, 0.37) + 0.4 * marche(v, 0.34, 0.36) * (1 - marche(v, 0.37, 0.47)) + 0.2 * marche(v, 0.62, 0.8), touches: (v) => marche(v, 0.42, 0.6) };
  // Tout ce qui change la couleur d'une case point par point : taches, couleurs de la flore retirée, dessin du vrai sol.
  function peindre(z, g, liste) {
    const { o } = z, { motif = 'aucun', motifForce = 100, motifTaille = 20, calme = 0, ame = 'aucune', ameForce = 100, ameTaille = 24, nuances = 0, taches = 'rondes', tachesTaille = 100, tachesCouleurs = 'case' } = o, l = liste.filter((c) => z.cases[c].genre === SOL), dessin = !!z.fin && motif !== 'aucun' && motifForce > 0, tache = nuances > 0 && !!NAPPES[taches], peint = motif === 'peint' && !z.neige, vie = !!z.flore && !z.neige && ameForce > 0 && (!!NAPPES[ame] || ame === 'case'); if (!l.length || !(dessin || tache || vie || z.corriger)) return;
    const { a, e, f } = g.getTransform(), W = g.canvas.width, xs = l.map((c) => z.cases[c].x), ys = l.map((c) => z.cases[c].y), X = Math.max(0, Math.floor((Math.min(...xs) - LX) * a + e)), Y = Math.max(0, Math.floor((Math.min(...ys) - LY - 12) * a + f)), w = Math.min(W, Math.ceil((Math.max(...xs) + LX) * a + e)) - X, h = Math.min(g.canvas.height, Math.ceil((Math.max(...ys) + LY + 12) * a + f)) - Y; if (!(w > 2 && h > 2)) return;
    const [net, flou] = dessin ? relire(z, modele(z), X, Y, w, h, motifTaille * a / 2) : [], im = g.getImageData(X, Y, w, h), D = im.data, k = motifForce / 100 * (z.neige ? 0.35 : 1), lum = (d, i) => d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11, limite = (v) => (v > 1.7 ? 1.7 : v < 0.5 ? 0.5 : v);
    const ch = vie ? champ(z, o.ameQuoi ?? 'tout', ameTaille) : null, fa = ameForce / 100, co = [0, 0, 0], moy = [0, 0, 0], fn = nuances / 100, T = 46 * tachesTaille / 100, pal = tachesCouleurs === 'carte' ? palette(z) : [];
    // Mêle la couleur [r, v, b] au point n, en gardant un peu de sa clarté : la case reste aussi lisible.
    const meler = (n, c, p) => { const e = (D[n] * 0.3 + D[n + 1] * 0.59 + D[n + 2] * 0.11 + 1) / (c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11 + 1) - 1, m = 1 + e * (e < 0 ? 0.25 : 0.5); for (let q = 0; q < 3; q++) D[n + q] += (c[q] * m - D[n + q]) * p; };
    for (const c of l) { const { x, y, y0 } = z.cases[c], cx = x * a + e - X, cy = y * a + f - Y, saut = Math.round((y0 - y) * a), pl = plis(x, y), pli = pl !== PLAT, demi = LY + (pl[3] - pl[1]) / 2, coeur = (pl[1] + pl[3]) / 2, j0 = Math.max(1, Math.ceil(cy - (LY + (pli ? 10 : 0)) * a)), j1 = Math.min(h - 2, cy + (LY + (pli ? 10 : 0)) * a), i0 = Math.max(1, Math.ceil(cx - LX * a)), i1 = Math.min(w - 2, cx + LX * a);
      let plein = 0; if (vie) { let t = 0; moy.fill(0); for (const [u, v] of [[0, 0], [-0.5, 0], [0.5, 0], [0, -0.5], [0, 0.5]]) { const s = sonder(ch, cx + X + u * LX * a, cy + Y + saut + v * LY * a, co); t += s; for (let q = 0; q < 3; q++) moy[q] += co[q] * s; } plein = t / 5; if (t > 0.02) for (let q = 0; q < 3; q++) moy[q] /= t; else plein = 0; }
      // Les deux tons des taches : un clair et un foncé, de la couleur de la case, de ses cousines, ou des vraies couleurs de la carte.
      let clair, sombre; if (tache) { const [th, ts, tl] = z.teintes[c], dt = tachesCouleurs === 'case' ? 7 : 20, i = Math.floor(nappe(x, y, 170, 21) * 2.99), pc = pal.length ? pal[i % pal.length] : null, pf = pal.length ? pal[(i + 1) % pal.length] : null; clair = rvb(pc ? [pc[0], z.neige ? 0.2 : pc[1], tl + 0.07] : [th - dt, ts * 1.05, tl + 0.085]); sombre = rvb(pf ? [pf[0], z.neige ? 0.2 : pf[1], tl - 0.07] : [th + dt, ts * 1.1, tl - 0.085]); }
      for (let j = j0; j <= j1; j++) { const js = j + saut, dans = js >= 1 && js <= h - 2, v = Math.abs(j - cy) / (LY * a), py = (j + Y - f) / a;
        for (let i = i0; i <= i1; i++) { const t0 = Math.abs(i - cx) / (LX * a), m = t0 + (pli ? Math.abs((j - cy) / a - coeur * (1 - t0) - (i < cx ? pl[0] : pl[2]) * t0) / demi : v); if (t0 >= 1 || m >= 1) continue; const n = 4 * (j * w + i); if (!D[n + 3]) continue; const px = (i + X - e) / a, libre = 1 - calme / 100 * (1 - m * m);
          // Sol peint, en premier : la vraie teinte du sol, à la clarté de la case. Un pavé gris reste gris, et les fleurs passent par-dessus.
          if (peint && dans) { const s = 4 * (js * w + i), p = k * Math.min(1, (1 - m) * 14) * libre; if (net[s + 3] >= 200 && p > 0) { const ln = lum(net, s) + 1, u = borne((lum(D, n) + (ln - lum(flou, s) - 1) * 0.75) / ln, 0.4, 1.9), t = Math.min(0.92, 0.62 * p); for (let q = 0; q < 3; q++) D[n + q] += ((net[s + q] * 0.86 + ln * 0.14) * u - D[n + q]) * t; } }
          if (tache) { const b = taches === 'touches' ? trainee(px, py, T, 11) : nappe(px, py, T, 11), u = NAPPES[taches](taches === 'touches' ? b : borne((b - 0.5) * 2.4, 0, 1)), s = NAPPES[taches](taches === 'touches' ? 1 - b : borne((0.5 - b) * 2.4, 0, 1)); if (u > 0 || s > 0) { const p = fn * libre * presence(o, px, py, 0); if (u > 0) meler(n, clair, Math.min(0.9, u * p * 0.6)); if (s > 0) meler(n, sombre, Math.min(0.9, s * p * 0.6)); } }
          if (vie && plein > 0.003) { if (ame === 'case') meler(n, moy, Math.min(0.85, marche(plein * 1.25, 0.08, 0.9) * 0.62 * fa)); else { let s = sonder(ch, i + X, js + Y, co) * 1.25; if (s > 0.02) { if (ame === 'touches') s += (trainee(px, py, 26, 31) - 0.5) * 1.1 * Math.min(1, s * 2.5); else if (ame !== 'douces') s += (nappe(px, py, 17, 31) - 0.5) * 0.5 * Math.min(1, s * 3); const p = NAPPES[ame](s) * 0.62 * fa * libre; if (p > 0) meler(n, co, Math.min(0.85, p)); } } }
          if (z.corriger) z.corriger(c, D, n);
          if (!dessin || peint || !dans) continue; const s = 4 * (js * w + i); if (net[s + 3] < 200) continue;
          const p = k * Math.min(1, (1 - m) * 14) * libre; if (p <= 0) continue; const base = lum(flou, s) + 14, d = (lum(net, s) + 14) / base - 1;
          if (!z.neige && motif === 'couleurs') { /* sous la neige, plus de couleur : seulement le relief */ for (let q = 0; q < 3; q++) D[n + q] *= limite(1 + (borne((net[s + q] + 14) / (flou[s + q] + 14), (1 + d) * 0.7, (1 + d) * 1.32) - 1) * p); continue; }
          let t = d; if (motif === 'dessin') t = 0.13 * (marche(d, 0.03, 0.055) + marche(d, 0.13, 0.16) - marche(-d, 0.03, 0.055) - marche(-d, 0.13, 0.16));
          else if (motif === 'traits') { const pente = Math.hypot(lum(net, s + 4) - lum(net, s - 4), lum(net, s + 4 * w) - lum(net, s - 4 * w)) / base; t = -0.42 * marche(pente, 0.07, 0.26) + 0.25 * d; }
          const u = limite(1 + t * p); D[n] *= u; D[n + 1] *= u; D[n + 2] *= u; } } }
    g.putImageData(im, X, Y);
  }

  // ---------- Petits détails ----------
  // Ce qui rend une case moins plate, de sa propre couleur [teinte, vivacité, clarté] : taches, saletés, et fissures des vieilles dalles. Les taches en nappes sont dans « peindre ». trace : dessine la forme de la case.
  function orner(z, q, c, trace, [h, s, l]) {
    const { o } = z, k = z.cases[c]; if (k.genre !== SOL) return; const { taches = 'rondes', tachesCouleurs = 'case', usure = 0, calme = 0 } = o, taille = (o.tachesTaille ?? 100) / 100, nuances = NAPPES[taches] ? 0 : (o.nuances ?? 0) / 100 * presence(o, k.x, k.y, 0), grain = (o.grain ?? 0) / 100 * presence(o, k.x, k.y, 9); if (!(nuances > 0.02 || grain > 0.02 || usure)) return;
    const r = (n) => hasard(c, 2000 + n), co = (dl, a = 1, dt = 0) => teinte(h + dt, s, l + (z.neige && dl > 0 ? dl * 0.5 : dl), a), ou = (n, max = 0.88) => { const u = (r(n) * 2 - 1) * max, v = (r(n + 1) * 2 - 1) * max; return Math.max(Math.abs(u), Math.abs(v)) < calme / 100 * 0.72 ? null : [k.x + (u + v) * LX / 2, k.y + (u - v) * LY / 2]; };
    const pal = tachesCouleurs === 'carte' && !z.neige ? palette(z) : [], ton = (n, dl, a) => { if (pal.length) { const p = pal[(r(n + 900) * pal.length) | 0]; return teinte(p[0], p[1], l + (p[2] - l) * 0.35 + dl, a); } return co(dl, a, (r(n + 3) - 0.5) * (tachesCouleurs === 'case' ? 20 : 80)); }, fonce = (n) => (r(n + 2) - 0.5) * 0.15 * Math.max(1, nuances * 0.77);
    q.save(); trace(); q.clip();
    if (taches === 'rondes') for (let n = 0; n < 7 * Math.min(1.6, nuances) / Math.max(1, taille); n++) { const p = ou(n * 6, 0.95); if (!p) continue; q.fillStyle = ton(n * 6, fonce(n * 6), 0.4); const g0 = (5 + 9 * r(n * 6 + 4)) * taille; tache(q, ...p, g0, g0 * (0.3 + 0.18 * r(n * 6 + 5)), (r(n * 6 + 2) - 0.5) * 0.6); }
    else if (taches === 'eclats') for (let n = 0; n < 6 * Math.min(1.8, nuances); n++) { const p = ou(n * 6, 0.92); if (!p) continue; const g0 = (3.5 + 6 * r(n * 6 + 4)) * taille, a = r(n * 6 + 5) * 6.28; q.fillStyle = ton(n * 6, fonce(n * 6) * 1.1, 0.5); q.beginPath(); for (let i = 0; i < 4; i++) { const b = a + i * 1.57 + (r(n * 6 + i + 60) - 0.5) * 1.1, m = g0 * (0.55 + 0.6 * r(n * 6 + i + 70)); q[i ? 'lineTo' : 'moveTo'](p[0] + Math.cos(b) * m, p[1] + Math.sin(b) * m * 0.45); } q.closePath(); q.fill(); }
    else if (taches === 'mouchetis') for (let n = 0; n < 2.4 * Math.min(2, nuances); n++) { const p = ou(n * 6, 0.8); if (!p) continue; const dl = fonce(n * 6) > 0 ? 0.1 : -0.11; for (let i = 0; i < 9; i++) { const a = r(n * 20 + i + 80) * 6.28, m = 11 * taille * r(n * 20 + i + 280) ** 0.7, t = (0.5 + 1.5 * r(n * 20 + i + 480) ** 2) * Math.sqrt(taille); q.fillStyle = ton(n * 6, dl * (0.7 + 0.6 * r(i + n * 20 + 680)), 0.6); tache(q, p[0] + Math.cos(a) * m, p[1] + Math.sin(a) * m * 0.5, t * 1.25, t * 0.75); } }
    else if (taches === 'feuilles') for (let n = 0; n < 4; n++) { if (r(n * 6 + 1) > 0.42 * nuances) continue; const p = ou(n * 6, 0.86); if (p) feuille(q, ...p, (3.2 + 2.6 * r(n * 6 + 4)) * taille, r(n * 6 + 5) * 6.28, ton(n * 6, 0.08 + 0.1 * r(n * 6 + 2), 0.95), co(-0.2, 0.45), true); }
    for (let n = 0; n < 11 * grain; n++) { const p = ou(200 + n * 3); if (!p) continue; const t = 0.4 + 0.7 * r(202 + n * 3) ** 2; q.fillStyle = co(n % 4 ? -0.18 : 0.14, 0.5); tache(q, ...p, t * 1.3, t * 0.85); }
    for (let i = 0; i < 2; i++) if (r(320 + i) < usure / 100 * 0.6 - i * 0.5) { let u = k.x + (r(322 + i) - 0.5) * 26, v = k.y - LY * (0.7 - 0.5 * i); q.beginPath(); q.moveTo(u, v); for (let n = 0; n < 4; n++) { u += (r(324 + n + i * 5) - 0.5) * 12; v += 5; q.lineTo(u, v); } q.lineWidth = 0.7; q.strokeStyle = co(-0.26, 0.7); q.stroke(); }
    q.restore();
  }
  // Une petite feuille ou un pétale tombé à plat, avec son ombre ; nervure : un trait plus sombre au milieu.
  function feuille(q, x, y, t, a, couleur, ombre, nervure) { const c = Math.cos(a) * t, s = Math.sin(a) * t * 0.6, n = [-Math.sin(a) * t * 0.95, Math.cos(a) * t * 0.57], forme = (u, v) => { q.beginPath(); q.moveTo(u - c, v - s); q.quadraticCurveTo(u - c * 0.1 + n[0], v - s * 0.1 + n[1], u + c, v + s); q.quadraticCurveTo(u - c * 0.1 - n[0], v - s * 0.1 - n[1], u - c, v - s); q.closePath(); }; if (ombre) { q.fillStyle = ombre; forme(x + 0.6, y + 1); q.fill(); } q.fillStyle = couleur; forme(x, y); q.fill(); if (nervure) { q.beginPath(); q.moveTo(x - c * 1.25, y - s * 1.25); q.lineTo(x + c * 0.6, y + s * 0.6); q.lineWidth = 0.5; q.strokeStyle = 'rgb(30 20 4 / .35)'; q.stroke(); } }
  // Pétales et feuilles tombés là où le jeu avait des fleurs, des herbes ou des arbres, de leur couleur.
  function effeuiller(z, q, l) {
    const { o } = z; if (!z.flore || z.neige || o.ame !== 'petales' || !(o.ameForce > 0)) return; const ch = champ(z, o.ameQuoi ?? 'tout', Math.min(16, o.ameTaille ?? 24)), { a, e, f } = q.getTransform(), co = [0, 0, 0], t0 = 0.75 + (o.ameTaille ?? 24) / 90; q.save(); q.beginPath(); for (const c of l) if (z.cases[c].genre === SOL) dansCase(q, z.cases[c].x, z.cases[c].y); q.clip();
    for (const c of l) { const { genre, x, y, y0 } = z.cases[c]; if (genre !== SOL) continue; for (let n = 0; n < 12 * Math.min(2, o.ameForce / 100); n++) { const r = (m) => hasard(c, 3000 + n * 7 + m), u = r(0) * 2 - 1, v = r(1) * 2 - 1; if (Math.max(Math.abs(u), Math.abs(v)) < (o.calme ?? 0) / 100 * 0.72) continue; const px = x + (u + v) * LX / 2, py = y + (u - v) * LY / 2, s = sonder(ch, px * a + e, (py + y0 - y) * a + f, co); if (r(2) > s * 1.5) continue; const [h, sa, li] = tsl(co); feuille(q, px, py, (1.7 + 1.9 * r(3)) * t0, r(4) * 6.28, teinte(h + (r(5) - 0.5) * 14, sa * 1.1, li + (r(6) - 0.35) * 0.16, 0.95), 'rgb(20 26 6 / .28)'); } } q.restore();
  }
  // Morceaux cassés au bord d'une case : pas partout, pas deux fois pareil. Rend un tableau par côté, ou null.
  function entailler(z, c) {
    const f = (z.o.ebreche ?? 0) / 100, k = z.cases[c]; if (!f || k.genre !== SOL) return null; const p = f * presence(z.o, k.x, k.y, 3); if (p < 0.05) return null; return garde(z, 'entailles ' + c, () => [0, 1, 2, 3].map((n) => { const r = (m) => hasard(c, 2300 + n * 20 + m), l = []; if (r(0) < 0.3 * p) l.push([0.12 + 0.35 * r(1), 0.16 + 0.24 * r(2), 1.1 + 2.7 * r(3) ** 2 * Math.min(1.5, 0.5 + f * 0.6), r(4)]); if (r(5) < 0.22 * p) l.push([0.62 + 0.3 * r(6), 0.12 + 0.2 * r(7), 0.9 + 2.2 * r(8) ** 2, r(9)]); if (r(10) < 0.12 * p) l.push([0.985, 0.14 + 0.1 * r(11), 1.6 + 1.8 * r(12), 0.5]); return l; }), 4000);
  }
  // Le creux d'une cassure : sombre en haut, un filet clair en bas, là où la lumière frappe la tranche.
  function creuser(z, q, c, r) { const l = entailler(z, c); if (!l) return; const { x, y } = z.cases[c], a = LX - r, b = LY - r * 0.51, pl = plis(x, y), p = [[-a, pl[0]], [0, pl[1] - b], [a, pl[2]], [0, b + pl[3]]]; q.save(); q.lineWidth = 0.8; l.forEach((e, n) => { for (const m of e) { const pts = cassure(p[(n + 3) % 4], p[n], m); q.beginPath(); pts.forEach(([u, v], i) => q[i ? 'lineTo' : 'moveTo'](x + u, y + v)); q.strokeStyle = n === 1 || n === 2 ? z.t(c, 0.2, 0.75) : z.t(c, -0.22, 0.6); q.stroke(); } }); q.restore(); }

  // Ce qui pousse entre deux cases. Rien n'est régulier : la verdure suit des nappes, et manque par endroits.
  const JOINTS = {
    // Une mousse basse, en petits coussins inégaux, qui se tait par endroits.
    mousse(z, q, c, f) { const { x, y } = z.cases[c], [h, s, l] = z.vert(c), v = Math.max(0.2, l * 0.88), pts = []; for (const [, sx, sy] of [z.pas[0], z.pas[1]]) for (let n = 0; n < 9; n++) { const k = n + (sx + 1) * 10, u = (n + hasard(c, 2400 + k)) / 9, px = x + sx * LX * u, py = y + sy * LY * (1 - u), m = marche(nappe(px, py, 38, 50) + 0.2 * Math.abs(u - 0.5) * 2 - 0.08, 0.56 - 0.12 * Math.min(1.6, f), 0.95) * Math.min(1.5, f) * presence(z.o, px, py, 6); if (m < 0.05 || hasard(c, 2430 + k) < 0.22) continue; const e = (hasard(c, 2450 + k) - 0.5) * 3 * m, t = 0.8 + 3.1 * m * (0.35 + 0.65 * hasard(c, 2470 + k)); pts.push([px + e * 0.5, py - e * sx * 0.6, t * 1.3, t * 0.72, hasard(c, 2490 + k)]); if (m > 0.35 && hasard(c, 2510 + k) > 0.5) pts.push([px + sx * 2 - e, py + 1.3 * m, t * 0.7, t * 0.42, hasard(c, 2530 + k)]); }
      q.fillStyle = teinte(h, s, v * 0.45, 0.2); for (const [px, py, a, b] of pts) tache(q, px + 0.4, py + 0.8, a * 1.1, b * 1.12); for (const [px, py, a, b, r] of pts) { q.fillStyle = teinte(h - 5 + 10 * r, s * 0.95, v + (r - 0.5) * 0.07); tache(q, px, py, a, b); } for (const [px, py, a, b, r] of pts) if (r > 0.35 && a > 1.8) { q.fillStyle = teinte(h - 4, s, v + 0.07, 0.6); tache(q, px - a * 0.22, py - b * 0.28, a * 0.5, b * 0.45); } },
    // La mousse, avec quelques petites fleurs aux couleurs de la carte.
    fleurs(z, q, c, f) { JOINTS.mousse(z, q, c, f * 0.75); const { x, y } = z.cases[c], pal = palette(z).filter((p) => p[2] > 0.5 || p[1] < 0.2 || p[0] < 60 || p[0] > 300); for (let n = 0; n < 4; n++) { const r = (m) => hasard(c, 2600 + n * 9 + m), sx = r(0) > 0.5 ? 1 : -1, u = r(1), px = x + sx * LX * u, py = y + LY * (1 - u); if (r(2) > marche(nappe(px, py, 44, 50), 0.5, 0.8) * 0.8 * f * presence(z.o, px, py, 6)) continue; const p = pal.length ? pal[(r(3) * pal.length) | 0] : [48, 0.5, 0.85], co = teinte(p[0], Math.min(0.95, p[1] * 1.5), Math.max(0.74, p[2] + 0.16)), t = 1 + 0.55 * r(4); q.fillStyle = 'rgb(20 30 6 / .3)'; tache(q, px + 0.3, py + 0.7, 1.9 * t, 1.1 * t); q.fillStyle = co; for (let i = 0; i < 5; i++) tache(q, px + Math.cos(i * 1.257) * 1.1 * t, py + Math.sin(i * 1.257) * 0.75 * t, 0.8 * t, 0.6 * t); q.fillStyle = '#e8b030'; tache(q, px, py, 0.55 * t, 0.42 * t); } },
    // Des brins d'herbe droits, tout du long.
    brins(z, q, c, f) { const [h, s, l] = z.vert(c); pousser(z, q, c, f, (dl) => teinte(h, s, Math.max(0.2, l * 0.85) + dl)); },
  };
  function joindre(z, q, l) {
    const f = (z.o.joints ?? 0) / 100, genre = z.o.jointsGenre ?? 'mousse'; if (!f) return; const sols = l.filter((c) => z.cases[c].genre === SOL); if (genre !== 'vraie') return sols.forEach((c) => JOINTS[genre]?.(z, q, c, f)); if (!z.flore) return;
    // Les vraies herbes de la carte, gardées seulement le long des joints.
    const m = z.toile(); m.lineCap = 'round'; m.strokeStyle = '#000'; for (const c of sols) { const { x, y } = z.cases[c]; for (const [, sx, sy] of [z.pas[0], z.pas[1]]) for (let n = 0; n < 6; n++) { const u = n / 6, px = x + sx * LX * (u + 0.08), py = y + sy * LY * (0.92 - u), t = marche(nappe(px, py, 50, 55), 0.3, 0.8) * 6.5 * Math.min(1.6, f) * presence(z.o, px, py, 6); if (t < 0.5) continue; m.globalAlpha = 0.55; for (const k of [1, 0.6]) { m.lineWidth = t * k; m.beginPath(); m.moveTo(x + sx * LX * u, y + sy * LY * (1 - u)); m.lineTo(x + sx * LX * (u + 1 / 6), y + sy * LY * (5 / 6 - u)); m.stroke(); } } } m.globalAlpha = 1; m.globalCompositeOperation = 'source-in'; calque(m, florale(z, 'herbes')); calque(q, m.canvas);
  }
  // Herbe droite entre deux cases, pour les vieilles dalles.
  function pousser(z, q, c, force, co) { const k = z.cases[c], r = (n) => hasard(c, n); if (k.genre === SOL) for (let n = 0; n < 7 * force * presence(z.o, k.x, k.y, 6); n++) { const s = r(160 + n) > 0.5 ? 1 : -1, u = r(170 + n); brin(q, k.x + s * LX * u, k.y + LY * (1 - u) + 0.6, (r(180 + n) - 0.5) * 2.5, 1.8 + 2.2 * r(190 + n), 0.6, co(0.04 + 0.12 * r(181 + n))); } }

  // ---------- Lumière ----------
  // La lumière vient d'en haut à gauche et traverse le terrain en larges bandes : de 0 (terne) à 1 (la case brille).
  const eclat = (c, x, y) => borne(0.32 + 0.5 * Math.max(0, Math.sin((x * 0.5 + y) / 62 + 0.6)) ** 3 + 0.22 * (hasard(c, 1200) - 0.3), 0.12, 1);
  // Arêtes du haut qui accrochent la lumière, rebond léger en bas à droite, et un voile brillant sur la case. forme : trace la case, en retrait.
  // o.reflets : les arêtes ; o.brillance : le voile ; o.eclats : les petites boules de lumière. Chacun se règle seul.
  function refleter(q, c, { x, y }, o, forme, r) {
    const f = o.reflets / 100, fv = (o.brillance ?? 0) / 100, fe = (o.eclats ?? 0) / 100; if (!f && !fv && !fe) return; const i = (o.inegal ?? 100) / 100, e = 0.55 + (eclat(c, x, y) - 0.55) * i, gros = 1 + 0.3 * Math.max(0, f - 1), a = LX - r - 0.6, b = LY - (r + 0.6) * 0.51, blanc = (v) => `rgb(255 252 232 / ${borne(v, 0, 0.95).toFixed(3)})`; q.save(); forme(); q.clip();
    const v = q.createLinearGradient(x - 13, y - 8, x + 11, y + 9); v.addColorStop(0, blanc(0.2 * e * fv)); v.addColorStop(0.42, blanc(0.07 * e * fv)); v.addColorStop(0.5, blanc(0)); v.addColorStop(1, blanc(0)); if (fv) { q.fillStyle = v; q.fillRect(x - LX, y - LY, 2 * LX, 2 * LY); }
    if (f) for (const [x0, y0, x1, y1, m, p, l] of [[x - a, y, x, y - b, 0.95, 0.35 + 0.4 * e, 1.7], [x, y - b, x + a, y, 0.55, 0.12 + 0.2 * e, 1.3], [x, y + b, x + a, y, 0.26, 0.6, 1]]) { const d = q.createLinearGradient(x0, y0, x1, y1); const bout = 0.08 + 0.75 * (1 - i); d.addColorStop(0, blanc(bout * m * f)); d.addColorStop(p, blanc(m * e * f)); d.addColorStop(1, blanc((bout - 0.03) * m * f)); q.beginPath(); q.moveTo(x0, y0); q.lineTo(x1, y1); q.lineWidth = l * gros; q.strokeStyle = d; q.stroke(); }
    q.restore();
    if (fe && eclat(c, x, y) > 0.72 - 0.25 * Math.max(0, fe - 1)) { const px = x - a * 0.5, py = y - b * 0.5, h = q.createRadialGradient(px, py, 0, px, py, 7); h.addColorStop(0, blanc(0.75 * fe * e)); h.addColorStop(1, blanc(0)); q.fillStyle = h; q.fillRect(px - 7, py - 7, 14, 14); }
  }
  // Ambiance lumineuse, peinte seulement sur ce qui est déjà dessiné. force : 1 sur le terrain, moins sur les obstacles.
  function eclairer(z, g, force) {
    const genre = z.o.lumiere; if (!genre || genre === 'neutre' || !z.ordre.length) return; const xs = z.ordre.map((c) => z.cases[c].x), ys = z.ordre.map((c) => z.cases[c].y); g.save(); g.beginPath(); g.rect(-2000, -2000, 9000, 9000); if (force === 1) for (const { genre: t, x, y } of z.cases) if (t === TROU) { g.moveTo(x - LX, y); g.lineTo(x, y - LY); g.lineTo(x + LX, y); g.lineTo(x, y + LY); g.closePath(); } g.clip('evenodd'); // un trou reste noir
    const x0 = Math.min(...xs) - 40, x1 = Math.max(...xs) + 40, y0 = Math.min(...ys) - 50, y1 = Math.max(...ys) + 30, l = x1 - x0, h = y1 - y0;
    const peindre = (mode, a, d) => { g.save(); g.globalCompositeOperation = 'source-atop'; const t = z.toile(); t.fillStyle = d; t.fillRect(x0, y0, l, h); g.globalAlpha = a * force; if (mode) { // couleur mêlée au dessin, sans déborder : le mélange se fait sur une copie
        const m = z.toile(); calque(m, g.canvas); m.globalCompositeOperation = mode; calque(m, t.canvas); calque(g, m.canvas); } else calque(g, t.canvas); g.restore(); };
    const ligne = (...s) => { const d = g.createLinearGradient(x0, y0, x0 + l * 0.75, y0 + h * 1.25); s.forEach(([n, c]) => d.addColorStop(n, c)); return d; }, rond = (u, v, r, ...s) => { const x = x0 + l * u, y = y0 + h * v, d = g.createRadialGradient(x, y, 0, x, y, r * l); s.forEach(([n, c]) => d.addColorStop(n, c)); return d; };
    if (genre === 'soleil') { peindre('soft-light', 0.55, ligne([0, '#fff0b0'], [0.45, '#ffd98a'], [1, '#6d7a86'])); peindre('', 1, rond(0.16, 0.08, 0.6, [0, 'rgb(255 236 170 / .24)'], [1, 'rgb(255 236 160 / 0)'])); }
    else if (genre === 'couchant') { peindre('soft-light', 0.9, ligne([0, '#ffc060'], [0.4, '#ff8f5c'], [0.75, '#a0607e'], [1, '#4d4a78'])); peindre('', 1, rond(0.02, 0.3, 0.65, [0, 'rgb(255 170 80 / .34)'], [1, 'rgb(255 130 80 / 0)'])); }
    else if (genre === 'lune') { peindre('multiply', 0.55, '#8fa6cf'); peindre('', 1, rond(0.55, 0.35, 0.48, [0, 'rgb(200 224 255 / .32)'], [0.5, 'rgb(180 208 250 / .12)'], [1, 'rgb(160 190 240 / 0)'])); }
    else if (genre === 'feerie') { peindre('soft-light', 0.9, ligne([0, '#8ff0c8'], [0.35, '#6fb8b4'], [0.65, '#b58ad0'], [1, '#f0a8c8'])); peindre('', 1, rond(0.5, 0.5, 0.45, [0, 'rgb(190 255 220 / .16)'], [1, 'rgb(190 255 220 / 0)'])); }
    else if (genre === 'sousbois') peindre('multiply', 0.5, '#7f9a78');
    if (genre !== 'sousbois' && genre !== 'feerie') return g.restore();
    // Taches de soleil entre les feuilles, ou lucioles : par petits groupes, sur les cases seulement.
    g.save(); g.globalCompositeOperation = 'source-atop'; const bois = genre === 'sousbois'; for (const c of z.ordre) { if (hasard(c, 1300) > (bois ? 0.42 : 0.3)) continue; const k = z.cases[c]; for (let n = 0; n < (bois ? 5 : 2); n++) { const r = (m) => hasard(c, 1310 + n * 5 + m), x = k.x + (r(0) - 0.5) * 56, y = k.y + (r(1) - 0.5) * 28, t = bois ? 6 + 13 * r(2) : 3 + 4 * r(2), d = g.createRadialGradient(0, 0, 0, 0, 0, t), co = bois ? '255 244 170' : '240 255 170', a = (bois ? 0.42 : 0.7) * force; d.addColorStop(0, `rgb(${co} / ${a})`); d.addColorStop(bois ? 0.55 : 0.18, `rgb(${co} / ${a * (bois ? 0.6 : 0.5)})`); d.addColorStop(1, `rgb(${co} / 0)`); g.save(); g.translate(x, y); g.scale(1, 0.55); g.fillStyle = d; g.fillRect(-t, -t, 2 * t, 2 * t); g.restore(); } } g.restore(); g.restore();
  }

  const DESSINS = {
    // Façon 2.0 : sol uni en damier, blocs lisses, trous noirs, rien autour.
    tactique(z) {
      const { g, o, moyenne: [h, s, l] } = z, clair = borne(0.75 + (l - 0.5) * 0.2 + o.clarte / 100, 0.3, 0.9), sat = borne(s * 0.6, 0.05, 0.24) * o.couleur / 100, c0 = (dl, a = 1) => teinte(h, sat, clair + dl, a);
      voiler(z, teinte(h, sat * 1.15, clair - 0.23), 1 - o.autour / 100);
      // Une petite épaisseur sous le plateau le détache du fond.
      poserCases(z, (q, c) => { const k = z.cases[c]; losange(q, k.x, k.y, -0.3); const dl = (impaire(k) ? -1 : 1) * o.damier / 200; q.fillStyle = c0(dl); q.fill(); orner(z, q, c, () => losange(q, k.x, k.y), [h, sat, clair + dl]); }, { dessus: (q, c) => { const k = z.cases[c]; if (o.contour) { losange(q, k.x, k.y); q.lineWidth = 0.9; q.strokeStyle = c0(-0.3, 0.75 * o.contour / 100); q.stroke(); } if (k.genre === SOL) refleter(q, c, k, o, () => losange(q, k.x, k.y), 0.4); }, ourlet: [[70, 66, 52], 0.85, 0.07], avant: (q) => { for (const [c, e] of bords(z)) if (e[2] > 0) { const k = z.cases[c]; face(q, k.x, k.y, e[1], 5); q.fillStyle = c0(e[1] > 0 ? -0.46 : -0.4); q.fill(); } trous(z, q, 0.1); } });
      border(z, g, c0(-0.42), 1.4); g.beginPath(); for (const [c, q] of bords(z)) { const k = z.cases[c]; if (!z.rive || z.entieres || z.rive.niveau(k.x + q[1] * LX / 2, k.y + q[2] * LY / 2) < RIVE - 0.12) arete(g, k.x, k.y, q); } g.lineWidth = 1.5; g.strokeStyle = c0(-0.42); g.stroke();
      const b = [h > 20 && h < 160 ? 34 : h, 0.13], p = { dessus: teinte(...b, 0.45), bord: teinte(...b, 0.17), grave: teinte(...b, 0.3), cote: [teinte(...b, 0.3), ''], cote2: [teinte(...b, 0.2), ''] }; obstacles(z, 'net', p);
    },
    // Façon Dofus 3 : carreaux doux aux coins arrondis, couleur de la carte, lumière du haut, bord qui se fond.
    fondu(z) {
      const { g, o, t } = z, [r, a0] = formeDe(o), tracer = (q, c, plus = 0) => arrondi(q, z.cases[c].x, z.cases[c].y, r + plus, a0, o.forme === 'tailles' ? c : null, entailler(z, c)), la = Math.min(1, o.voile / 80), genre = o.fondu, neuf = !!EFFACES[genre], fb = o.bordure / 100, tranche = o.tranche > 0, loin = auLoin(o); voiler(z, teinte(z.moyenne[0], z.moyenne[1] * 0.8, z.moyenne[2] + 0.12), (o.brume ?? 0) / 100); if (loin) deborder(z, g); // la : avec des cases transparentes, le fond sombre s'efface aussi
      poserCases(z, (q, c) => { const k = z.cases[c], dl = (hasard(c) - 0.5) * o.varier / 500 + (impaire(k) ? -1 : 1) * o.damier / 200, a = k.genre === BLOC && o.obstacles !== 'rochers' ? 1 : o.voile / 100 * (o.teinte === 'verre' ? 0.5 : 1), b = o.bombe / 100, d = q.createLinearGradient(k.x - 6, k.y - LY, k.x + 6, k.y + LY); d.addColorStop(0, t(c, dl + 0.07 * b, a)); d.addColorStop(1, t(c, dl - 0.02 * b, a)); tracer(q, c); q.fillStyle = d; q.fill();
        if (o.teinte === 'aquarelle' && k.genre === SOL) { q.save(); q.clip(); for (let n = 0; n < 9; n++) { const h = (m) => hasard(c, 1100 + n * 5 + m); q.fillStyle = t(c, (h(0) - 0.45) * 0.24, 0.24, 0.1); tache(q, k.x + (h(1) - 0.5) * 46, k.y + (h(2) - 0.5) * 22, 5 + 11 * h(3), 2.5 + 5 * h(4), h(0) * 3); } q.restore(); }
        const [h, s, l] = z.teintes[c]; orner(z, q, c, () => tracer(q, c), [h, s, l + dl]); },
      { dessus: (q, c) => { const k = z.cases[c], f = o.contour / 100; if (o.coeur && k.genre === SOL) { const d = q.createRadialGradient(0, 0, 0, 0, 0, LX * 0.86); d.addColorStop(0, `rgb(0 0 0 / ${o.coeur / 100})`); d.addColorStop(0.45, `rgb(0 0 0 / ${o.coeur / 100})`); d.addColorStop(1, 'rgb(0 0 0 / 0)'); q.save(); tracer(q, c); q.clip(); q.globalCompositeOperation = 'destination-out'; q.translate(k.x, k.y); q.scale(1, LY / LX); q.fillStyle = d; q.fillRect(-LX, -LX, 2 * LX, 2 * LX); q.restore(); }
        if (f && (o.trait === 'main' || o.trait === 'coins')) griffonner(z, q, c, f, o.epais / 100, o.trait); else if (f) { const ep = o.epais / 100; q.save(); tracer(q, c, 0.4); if (o.trait === 'encre') { q.lineWidth = 0.9 * ep; q.strokeStyle = t(c, -0.34, borne(0.8 * f, 0, 1)); q.stroke(); } else { const pl = plis(k.x, k.y); q.clip(); q.lineWidth = 1.6 * ep; q.beginPath(); q.moveTo(k.x - LX, k.y + 0.6 + pl[0]); q.lineTo(k.x, k.y - LY + 1.8 + pl[1]); q.lineTo(k.x + LX, k.y + 0.6 + pl[2]); q.strokeStyle = o.trait === 'sombre' ? t(c, -0.16, borne(0.5 * f, 0, 1)) : t(c, 0.27, borne(0.6 * f, 0, 1)); q.stroke(); q.beginPath(); q.moveTo(k.x - LX, k.y - 0.2 + pl[0]); q.lineTo(k.x, k.y + LY - 1.4 + pl[3]); q.lineTo(k.x + LX, k.y - 0.2 + pl[2]); q.strokeStyle = o.trait === 'clair' ? t(c, 0.22, borne(0.5 * f, 0, 1)) : t(c, -0.14, borne(0.5 * f, 0, 1)); q.stroke(); } q.restore(); }
        if (o.ebreche) creuser(z, q, c, r); if (k.genre === SOL) refleter(q, c, k, o, () => tracer(q, c), r); },
      ronge: neuf || tranche || (loin && o.bordDehors) ? 0 : 0.8 * fb, estompe: neuf || tranche || (loin && o.bordDehors) ? 0 : (genre === 'pinceau' ? 5 : 9) * fb, bord: loin ? (q) => dissoudre(z, q) : tranche ? (q) => { if (!z.rive || z.entieres) return; q.save(); q.globalCompositeOperation = 'destination-out'; calque(q, bande(z, RIVE - 0.15, 1)); q.restore(); } : neuf ? (q) => effacer(z, q) : genre === 'pinceau' ? (q) => pinceau(z, q, Math.min(1.5, fb), true) : null, ourlet: [[255, 250, 214], 0.5, 0.07], avant: (q) => { const sombre = teinte(z.moyenne[0], z.moyenne[1], z.moyenne[2] - 0.3); if (tranche) trancher(z, q); else if (!loin) { q.save(); q.shadowColor = `rgb(16 22 6 / ${0.42 * Math.min(1, fb) * la * Math.min(2, o.halo / 100)})`; q.shadowBlur = 30; plateau(z, q); q.fillStyle = sombre; q.fill(); q.restore(); } q.save(); q.globalCompositeOperation = 'destination-out'; plateau(z, q); q.fill(); q.restore(); q.save(); q.globalAlpha = o.dessous / 100 * la; plateau(z, q); q.fillStyle = sombre; q.fill(); q.restore(); trous(z, q); } });
      if (!tranche) { if (genre === 'pinceau') pinceau(z, g, Math.min(1.5, fb)); rappeler(z, g, (q, c) => tracer(q, c)); envahir(z, g); semerEclats(z, g); } border(z, g, teinte(48, 0.5, 0.88, 0.9), 1.3); lisiere(z, g, (tranche ? 0 : { pinceau: 0.25, decoupe: 0.4, poussiere: 0.45 }[genre] ?? 0.7) * fb * (o.bordTouffes ?? 100) / 100); if (!tranche) cerner(z, g, (q, c) => tracer(q, c)); poserObstacles(z, o.obstacles, o.pierre);
    },
    // La carte peinte et la maquette partent des mêmes cases : ce sont leurs réglages (programme/tactique.mjs) qui changent tout.
    peinture(z) { DESSINS.fondu(z); }, maquette(z) { DESSINS.fondu(z); },
    // Vieilles dalles claires et verdies, herbe dans les joints.
    dalles(z) {
      const { g, o } = z, joint = (c, dl = 0, a = 1) => { const [h, s, l] = z.vert(c); return teinte(h, s, Math.max(0.2, l * 0.8) + dl, a); }, vif = o.couleur / 100, jour = (z.vraie[2] - 0.45) * 0.3 + o.clarte / 100;
      // Couleur d'une dalle : la première du damier, ou la deuxième. Sous la neige, il n'en reste qu'un souvenir.
      const roche = (nom, c, ton) => (nom === 'carte' ? z.teintes[c] : nom === 'libre' ? [ton, 0.4 * vif, 0.56 + jour] : (([h, s, l]) => [h, s * vif, l + jour])(COULEURS[nom] ?? COULEURS.calcaire)), dalle = (c) => { const k = z.cases[c], r = (n) => hasard(c, n), deux = o.seconde !== 'meme' && r(3) * 0.5 + impaire(k) * 0.5 < o.vertes / 100, un = roche(o.roche, c, o.ton), [h, s, l] = !deux ? un : o.seconde === 'verdie' ? [64, 0.27 * vif, un[2] - 0.07] : roche(o.seconde, c, o.ton2); return [h + 6 * r(4) - 3, z.neige ? s * 0.35 : s, borne(l + (z.neige ? 0.08 : 0) + (r(5) - 0.5) * 0.05 + (impaire(k) ? -1 : 1) * o.damier / 200, 0.12, 0.9)]; };
      poserCases(z, (q, c) => { const k = z.cases[c], r = (n) => hasard(c, n), [h, s, l] = dalle(c), e = o.joints / 100 * 1.05 + 0.3;
        losange(q, k.x, k.y, -0.3); q.fillStyle = joint(c); q.fill(); if (k.genre === BLOC) return;
        // Quatre coins un peu de travers, comme taillés à la main.
        const j = (n) => (r(n) - 0.5) * 1.3, pl = plis(k.x, k.y), pts = [[k.x - LX + 2 * e + j(6), k.y + pl[0] + j(7) * 0.5], [k.x + j(8), k.y + pl[1] - LY + e + j(9) * 0.5], [k.x + LX - 2 * e + j(10), k.y + pl[2] + j(11) * 0.5], [k.x + j(12), k.y + pl[3] + LY - e + j(13) * 0.5]], forme = () => { q.beginPath(); pts.forEach(([u, v], n) => q[n ? 'lineTo' : 'moveTo'](u, v)); q.closePath(); };
        forme(); q.fillStyle = teinte(h, s, l); q.fill(); orner(z, q, c, forme, [h, s, l]);
        q.lineWidth = 0.9; q.beginPath(); q.moveTo(...pts[0]); q.lineTo(...pts[1]); q.lineTo(...pts[2]); q.strokeStyle = teinte(h, s, l + 0.14, 0.8); q.stroke(); q.beginPath(); q.moveTo(...pts[0]); q.lineTo(...pts[3]); q.lineTo(...pts[2]); q.strokeStyle = teinte(h - 6, s, l - 0.24, 0.75); q.stroke(); },
      { ourlet: [[62, 66, 26], 0.75, 0.06], ronge: 0.9 * o.touffes / 100, estompe: 4 * o.touffes / 100, avant: (q) => trous(z, q) });
      border(z, g, joint(z.ordre[0] ?? 0, 0.02), 2, o.touffes / 100 * 0.6); lisiere(z, g, o.touffes / 100, { fleurs: o.fleurs }); poserObstacles(z, o.obstacles);
    },
    // Jardin : pelouse tondue en damier (ou sable ratissé selon le sol), haies taillées pour les obstacles.
    jardin(z) {
      const { g, o } = z, vert = !z.neige && o.pelouse === 'carte' && o.saison !== 'zen' && o.saison !== 'automne' && (matiere(z.vraie) === 'herbe' || o.saison === 'printemps'), ton = (c, dl, a = 1) => { const [h, s, l] = z.teintes[c]; return teinte(vert ? borne(h, 70, 105) : h, vert ? borne(s * 1.15, 0.3 * o.couleur / 100, 0.62) : s, l + dl, a); }, nu = (c) => { const [h, s, l] = z.teintes[c]; return vert ? [borne(h, 70, 105), borne(s * 1.15, 0.3 * o.couleur / 100, 0.62), l] : [h, s, l]; };
      poserCases(z, (q, c) => { const k = z.cases[c], i = impaire(k), dl = (i ? -1 : 1) * o.damier / 200; losange(q, k.x, k.y, -0.3); q.fillStyle = ton(c, dl, 0.94); q.fill(); q.save(); q.clip();
        // Traces de tonte ou de râteau : un sens par couleur du damier.
        const s = i ? 1 : -1; for (let n = 0; n < 9; n++) { const u = (n + 0.5) / 9 * 2 - 1, cx = k.x + s * u * LX / 2, cy = k.y - u * LY / 2; q.beginPath(); q.moveTo(cx - s * LX / 2, cy - LY / 2); q.lineTo(cx + s * LX / 2, cy + LY / 2); q.lineWidth = 1.3; q.strokeStyle = ton(c, dl + (n % 2 ? 0.045 : -0.04), 0.55 * o.tonte / 100); q.stroke(); } q.restore(); { const [h, s, l] = nu(c); orner(z, q, c, () => losange(q, k.x, k.y), [h, s, l + dl]); } },
      { dessus: (q, c) => { const k = z.cases[c]; if (o.contour) { q.beginPath(); arete(q, k.x, k.y, z.pas[0]); arete(q, k.x, k.y, z.pas[1]); q.lineWidth = 0.9; q.strokeStyle = ton(c, -0.24, 0.8 * Math.min(1.25, o.contour / 100)); q.stroke(); } },
      ourlet: [vert ? [54, 78, 20] : [96, 74, 40], 0.7, 0.05], ronge: 0.7 * o.touffes / 100, estompe: 7 * o.touffes / 100, avant: (q) => trous(z, q, 0.36) });
      border(z, g, 'rgb(48 32 12 / .9)', 1.6, o.touffes / 100 * 0.5); lisiere(z, g, o.touffes / 100, { fleurs: false }); if (o.fleurs && !z.neige) massifs(z, g); if (!z.neige) semis(z, g); poserObstacles(z, o.obstacles);
    },
  };
  // Contour à main levée : un trait clair d'épaisseur inégale, une ombre dessous. « coins » : seulement quatre petits angles, tout le reste de la case est libre.
  function griffonner(z, q, c, f, ep, genre) {
    const { x, y } = z.cases[c], pl = plis(x, y), P = [[-LX, pl[0]], [0, pl[1] - LY], [LX, pl[2]], [0, LY + pl[3]]], trait = (n, a, b, i) => { const [u0, v0] = P[n], [u1, v1] = P[(n + 1) % 4], N = 6, haut = [], bas = []; for (let m = 0; m <= N; m++) { const s = a + (b - a) * m / N, r = hasard(c * 4 + n, 2800 + m + i), d = (hasard(c * 4 + n, 2820 + m + i) - 0.5) * 0.9 * (m && m < N ? 1 : 0), l = ep * (0.28 + 0.62 * r) * (genre === 'coins' ? 1.15 * (1 - 0.85 * (i ? 1 - m / N : m / N) ** 1.5) : 1), px = u0 + (u1 - u0) * s, py = v0 + (v1 - v0) * s + d; haut.push([px, py - l]); bas.push([px, py + l]); } for (const [dy, co] of [[0.95, z.t(c, -0.24, borne(0.55 * f, 0, 1))], [0, z.t(c, 0.27, borne(0.85 * f, 0, 1))]]) { q.beginPath(); [...haut, ...bas.reverse()].forEach(([u, v], m) => q[m ? 'lineTo' : 'moveTo'](x + u, y + v + dy)); bas.reverse(); q.closePath(); q.fillStyle = co; q.fill(); } };
    if (genre === 'main') { trait(0, 0, 1, 0); trait(1, 0, 1, 0); return; } for (let n = 0; n < 4; n++) { trait(n, 0.015, 0.24, 0); trait(n, 0.76, 0.985, 40); }
  }
  // Petits massifs de fleurs aux coins du terrain.
  function massifs(z, g) { for (const [c, q] of bords(z)) { if (hasard(c, 700 + q[0]) > 0.3) continue; const k = z.cases[c]; for (let n = 0; n < 5; n++) { const u = 0.1 + 0.8 * hasard(c, 710 + n), x = k.x + q[1] * (LX * u + 1.5) + (hasard(c, 730 + n) - 0.5) * 8, y = k.y + q[2] * (LY * (1 - u) + 1) + (hasard(c, 720 + n) - 0.5) * 7; if (z.rive && z.rive.niveau(x, y) > RIVE - 0.1) continue; fleur(g, x, y - 1.5, c + n, 0.85 + 0.4 * hasard(c, 740 + n)); } } }

  // Posé sur les cases, sans les charger : fleurs des champs au printemps, feuilles mortes en automne.
  function semis(z, g) { const s = z.o.saison; if (s !== 'printemps' && s !== 'automne') return; for (const c of z.ordre) { const k = z.cases[c]; if (k.genre !== SOL || z.langues.has(c)) continue; for (let n = 0; n < 4; n++) { if (hasard(c, 800 + n) > 0.42) continue; const u = hasard(c, 810 + n) * 1.5 - 0.75, v = hasard(c, 820 + n) * 1.5 - 0.75, x = k.x + (u + v) * LX / 2, y = k.y + (u - v) * LY / 2; if (z.rive && z.rive.niveau(x, y) > RIVE - 0.06) continue; if (s === 'printemps') fleur(g, x, y - 1.5, c + n, 0.62 + 0.3 * hasard(c, 830 + n)); else { const a = hasard(c, 840 + n) * 3; g.fillStyle = 'rgb(40 24 6 / .3)'; tache(g, x + 0.5, y + 0.8, 2, 1, a); g.fillStyle = ['#c9791f', '#b9571c', '#d8a22c'][(hasard(c, 850 + n) * 3) | 0]; tache(g, x, y, 2.1, 1.05, a); } } } }

  // ---------- Cases de départ du combat ----------
  // camps : [case, 0 rouge ou 1 bleu]. Même forme et même matière que le style, couleur franche, liseré clair : impossible à rater, sans jurer.
  function zones(z, g, camps) {
    incliner(z.cases);
    const { style, o } = z, r = g; g.lineJoin = g.lineCap = 'round';
    for (const [c, camp] of camps) {
      const k = z.cases[c]; if (!k || k.genre === DEHORS) continue; const { x, y } = k, [h, s, l] = camp ? [207, 0.8, 0.47] : [6, 0.76, 0.51], coul = (dl = 0, a = 1, ds = 0) => teinte(h, s + ds, l + dl, a), alea = (n) => hasard(c, 900 + n);
      const [ret, arr] = CARREAUX.has(style) ? formeDe(o) : style === 'tactique' ? [1.4, 0] : style === 'dalles' ? [1.6, 0.06] : [1, 0.04], forme = (q = 0) => arrondi(r, x, y, ret + q, arr, CARREAUX.has(style) && o.forme === 'tailles' ? c : null);
      // Halo de la couleur du camp, puis la case elle-même.
      r.save(); r.shadowColor = coul(0.12, 0.9); r.shadowBlur = 9; forme(); r.fillStyle = coul(); r.fill(); r.restore();
      const d = r.createLinearGradient(x - 6, y - LY, x + 6, y + LY); d.addColorStop(0, coul(style === 'tactique' ? 0 : 0.1)); d.addColorStop(1, coul(style === 'tactique' ? 0 : -0.07)); forme(); r.fillStyle = d; r.fill(); r.save(); forme(); r.clip();
      if (style === 'dalles') for (let n = 0; n < 9; n++) { r.fillStyle = coul((alea(n) - 0.5) * 0.18, 0.45, -0.15); tache(r, x + (alea(n + 10) - 0.5) * 42, y + (alea(n + 20) - 0.5) * 20, 4 + 7 * alea(n + 30), 2 + 3 * alea(n + 40), alea(n + 50)); }
      if (style === 'jardin') { // un parterre serré : coquelicots ou bleuets
        r.fillStyle = teinte(105, 0.4, 0.2, 0.5); tache(r, x, y, LX, LY); for (let n = 0; n < 46; n++) { const u = (n % 7 + 0.5 + (alea(n) - 0.5) * 0.9) / 7 * 2 - 1, v = ((n / 7 | 0) + 0.5 + (alea(n + 60) - 0.5) * 0.9) / 7 * 2 - 1, fx = x + (u + v) * LX / 2, fy = y + (u - v) * LY / 2, t = 1.9 + 0.7 * alea(n + 120); r.fillStyle = coul(-0.16); tache(r, fx + 0.4, fy + 0.7, t * 1.1, t * 0.72); r.fillStyle = coul(0.02 + 0.14 * alea(n + 180)); tache(r, fx, fy, t, t * 0.66); r.fillStyle = camp ? '#eaf4ff' : '#3a1208'; tache(r, fx, fy - 0.1, 0.5, 0.36); }
      }
      if (CARREAUX.has(style)) { losange(r, x, y - 0.5, 9); r.fillStyle = coul(0.12, 0.4); r.fill(); }
      r.restore();
      forme(style === 'tactique' ? 2.6 : 1.9); r.lineWidth = 1.5; r.strokeStyle = teinte(h, 0.7, 0.88, 0.92); r.stroke(); forme(-0.1); r.lineWidth = 0.8; r.strokeStyle = coul(-0.26, 0.85); r.stroke();
    }
    if (!z.entieres) couper(z, g);
  }
  // ---------- Ombres au sol ----------
  // Le soleil du jeu : ce qui est à une hauteur h fait son ombre à (0,57 h ; 0,84 h) de son pied. decor : [image, cadre, matrice, part], déjà couché au sol. Une seule teinte à la fin : deux ombres qui se croisent ne se noircissent pas.
  const SOLEIL = [0.569, 0.837];
  function ombres(g, cases, decor, o) {
    const { width, height } = g.canvas; g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, width, height); g.restore();
    for (const [image, f, m, part] of decor) { g.save(); g.transform(...m); g.globalAlpha = part; g.drawImage(image, ...f); g.restore(); }
    // Nos obstacles : leur dessus, projeté au sol. Un peu allongé, sinon leur face avant le cache.
    const h = o.blocs * 1.9, u = SOLEIL[0] * h, v = SOLEIL[1] * h, q = o.obstacles === 'rochers' ? 0.82 : 1, a = LX * q, b = LY * q; g.fillStyle = '#000';
    for (const { genre, x, y } of cases) if (genre === BLOC) { g.beginPath(); for (const [i, j] of [[x - a, y], [x, y - b], [x + a, y], [x + a + u, y + v], [x + u, y + b + v], [x - a + u, y + v]]) g.lineTo(i, j); g.closePath(); g.fill(); }
    g.save(); g.globalCompositeOperation = 'destination-out'; for (const { genre, x, y } of cases) if (genre === TROU) { losange(g, x, y); g.fill(); } g.restore();
    g.save(); g.globalCompositeOperation = 'source-in'; g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = 'rgb(14 36 38)'; g.fillRect(0, 0, width, height); g.restore();
  }
  // ---------- Le vide laissé par le décor caché ----------
  // Une maison cachée laisse un grand trou vide à côté du terrain. On le remplit avec ce que la carte a déjà : le même décor en plus petit, ses propres plantes, ou les deux. Rien ne passe jamais sur une case du plateau ni sur l'eau. Aucune carte n'est traitée à part.
  // terre(x, y) : le jeu a-t-il un vrai sol à cet endroit ? Rien n'est posé dans le noir, autour d'une salle ou au pied d'une falaise.
  // sources : { x, y, haut (hauteur), points (silhouette : écarts depuis x, y), aire, cache (retiré du combat), plante, seule (pas reprise ailleurs) }. Rend [{ n (source), x, y, k (échelle), rang (case, pour l'ordre d'affichage) }].
  const GRAND = 9000;
  // Les décors qui vont par rangées (barrières, poteaux, palissades) : un morceau seul, planté au hasard, ne ressemble à rien. Reconnus à ce que la plupart de leurs exemplaires touchent un autre petit décor.
  function alignes(sources) { const petits = sources.filter((s) => !s.plante && !s.seule && s.aire < GRAND && s.points.length), l = new Map(); for (const s of petits) { const e = l.get(s.image) ?? [0, 0]; e[0]++; if (petits.some((q) => q !== s && Math.hypot(q.x - s.x, (q.y - s.y) * 2) < 62)) e[1]++; l.set(s.image, e); } return new Set([...l].filter(([, [n, touche]]) => touche >= n * 0.4).map(([k]) => k)); }
  // Le fond de certaines cartes est une seule grande image, ciel et brume compris : tout y passait pour du sol, et des palmiers poussaient dans les nuages. Un endroit compte comme sol si sa couleur ressemble à celle d'une case où l'on marche, ou d'un pied de plante restée en place.
  // image : le vrai sol en petit. pieds : [x, y] des plantes du jeu. Rend (x, y) => vrai ou faux.
  function solide(cases, image, pieds = []) {
    const { a, e, f } = image.getTransform(), { width: w, height: h } = image.canvas, d = image.getImageData(0, 0, w, h).data, lire = (x, y) => { const X = Math.round(x * a + e), Y = Math.round(y * a + f), r = [0, 0, 0]; let n = 0; for (let j = -2; j <= 2; j++) for (let i = -3; i <= 3; i++) { const u = X + i, v = Y + j, m = 4 * (v * w + u); if (u < 0 || v < 0 || u >= w || v >= h || d[m + 3] < 120) continue; for (let q = 0; q < 3; q++) r[q] += d[m + q]; n++; } return n > 8 ? r.map((v) => v / n) : null; };
    // Clarté, puis deux écarts de couleur, comptés plus fort : une ombre reste le même sol, un ciel bleu non.
    const vers3 = ([r, v, b]) => { const l = r * 0.3 + v * 0.59 + b * 0.11, k = 150 / (l + 40); return [l * 0.55, (r - l) * k, (b - l) * k]; }, refs = [], vues = new Set(), noter = (x, y) => { const c = lire(x, y); if (!c) return; const t = vers3(c), cle = t.map((v) => Math.round(v / 5)).join(); if (!vues.has(cle)) { vues.add(cle); refs.push(t); } };
    for (const k of cases) if (k.genre === SOL) { noter(k.x - 9, k.y0); noter(k.x + 9, k.y0); } for (const [x, y] of pieds) noter(x, y); if (!refs.length) return () => true;
    return (x, y) => { const c = lire(x, y); if (!c) return false; const t = vers3(c); return refs.some((r) => Math.hypot(r[0] - t[0], r[1] - t[1], r[2] - t[2]) < 13); };
  }
  function combler(cases, sources, { genre, densite = 100, blocs = 0, eau = null, falaises = [], terre = () => true }) {
    if (genre === 'rien' || genre === 'coupe') return []; const Q = 4, l = [], cle = (x, y, q = Q) => Math.round(x / q) * 8192 + Math.round(y / q), interdit = new Set();
    for (const { genre: g, x, y } of cases) if (g !== DEHORS) for (let v = -LY - 2 - (g === BLOC ? blocs : 0); v <= LY + 6; v += Q) for (let u = -LX - 3; u <= LX + 3; u += Q) if (Math.abs(u) / (LX + 3) + Math.max(0, Math.abs(v + (g === BLOC && v < 0 ? blocs : 0)) - 1) / (LY + 2) <= 1) interdit.add(cle(x + u, y + v));
    for (const { eau: e, x, y0 } of cases) if (e) for (let v = -LY; v <= LY; v += Q) for (let u = -LX; u <= LX; u += Q) if (Math.abs(u) / LX + Math.abs(v) / LY <= 1) interdit.add(cle(x + u, y0 + v));
    const pris = (x, y) => interdit.has(cle(x, y)) || (!!eau && eau.niveau(x, y) > 0.1), part = (pts, x, y, k, f, saut = 1) => { let n = 0, t = 0; for (let i = 0; i < pts.length; i += saut) { t++; if (f(x + pts[i][0] * k, y + pts[i][1] * k)) n++; } return t ? n / t : 1; };
    // Même compte, mais arrêté dès que la limite est passée : sur un grand décor, presque toutes les places sont refusées après quelques points.
    const depasse = (pts, x, y, k, f, max, saut = 1) => { const t = Math.ceil(pts.length / saut); let n = 0; for (let i = 0; i < pts.length; i += saut) if (f(x + pts[i][0] * k, y + pts[i][1] * k) && ++n / t > max) return true; return false; };
    const rang = (x, y) => cases.reduce((m, c, i) => { const d = Math.hypot(c.x - x, (c.y0 - y) * 2); return d < m[1] ? [i, d] : m; }, [0, Infinity])[0], dehors = (x, y) => cases[rang(x, y)]?.genre === DEHORS;
    const caches = sources.map((s, n) => ({ ...s, n })).filter((s) => s.cache && s.points.length), grands = caches.filter((s) => s.aire >= GRAND), trous = [...grands, ...caches.filter((s) => s.aire < GRAND && dehors(s.x, s.y)), ...sources.filter((s) => s.vide).map((s) => ({ ...s, points: s.vide }))];
    if (!trous.length) return [];

    // Le même décor, en plus petit. Les morceaux d'un même bâtiment se touchent : ils bougent ensemble.
    const minis = [];
    if (genre !== 'plantes') {
      const reste = [...grands], boite = (s) => { let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; for (const [u, v] of s.points) { a = Math.min(a, s.x + u); b = Math.min(b, s.y + v); c = Math.max(c, s.x + u); d = Math.max(d, s.y + v); } return [a, b, c, d]; };
      while (reste.length) {
        const groupe = [reste.shift()]; for (let i = 0; i < groupe.length; i++) { const a = boite(groupe[i]); for (let j = reste.length; j--;) { const b = boite(reste[j]); if (a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3]) groupe.push(...reste.splice(j, 1)); } }
        const [x0, y0, x1, y1] = groupe.map(boite).reduce((a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
        const pts = groupe.flatMap((s) => s.points.map(([u, v]) => [s.x + u - cx, s.y + v - cy])), place = new Set(pts.map(([u, v]) => cle(cx + u, cy + v, 14))), saut = Math.max(1, Math.floor(pts.length / 260)), dans = (u, v) => place.has(cle(u, v, 14)) && v > 4, hors = (u, v) => !dans(u, v); let mieux = null;
        for (let k = 0.85; k > 0.29 && !mieux; k -= 0.05) for (let y = y0; y <= y1; y += 9) for (let x = x0; x <= x1; x += 9) {
          // Du moins cher au plus cher : le compte de tous les points (des dizaines de milliers sur un cimetière) ne sert que pour une place meilleure que la précédente.
          const loin = Math.hypot(x - cx, y - cy) / 2000; if ((mieux && 1 - loin <= mieux.note) || pris(x, y) || !terre(x, y + (y1 - cy) * k - 8) || depasse(pts, x, y, k, pris, 0.02, saut * 5) || depasse(pts, x, y, k, hors, 0.2801, saut)) continue;
          const dedans = part(pts, x, y, k, dans, saut), note = dedans - loin; if (dedans < 0.72 || (mieux && note <= mieux.note) || depasse(pts, x, y, k, pris, 0.002)) continue; mieux = { x, y, k, note };
        }
        if (!mieux) continue; const { x, y, k } = mieux, bas = y + (y1 - cy) * k, r = rang(x, bas - (y1 - y0) * k * 0.14); minis.push({ bas, forme: new Set(pts.map(([u, v]) => cle(x + u * k, y + v * k, 14))) });
        groupe.sort((a, b) => a.rang - b.rang).forEach((s, i) => l.push({ n: s.n, x: x + (s.x - cx) * k, y: y + (s.y - cy) * k, k, rang: r + i / 1000, grand: true }));
      }
      if (genre === 'reduit') return l;
    }

    // Les plantes de la carte. S'il n'y en a pas (donjon, maison), ses petits décors présents plusieurs fois. Jamais une ressource à récolter : elle ferait croire qu'on peut la cueillir.
    const vus = new Map(); sources.forEach((s, n) => { if (s.seule || !s.points.length || s.aire >= GRAND || s.haut < 12 || s.haut > 170 || (eau && eau.niveau(s.x, s.y) > 0.1)) return; const v = vus.get(s.image); if (v) v.fois++; else vus.set(s.image, { ...s, n, fois: 1 }); });
    let choix = [...vus.values()].filter((s) => s.plante); if (!choix.length) { const rangees = alignes(sources); choix = [...vus.values()].filter((s) => s.fois > 1 && !rangees.has(s.image)); } if (!choix.length) return l;
    const TAILLES = [[70, 171, 74], [34, 70, 46], [12, 34, 30]], sortes = TAILLES.map(([a, b]) => choix.filter((s) => s.haut >= a && s.haut < b)), poses = sources.filter((s) => !s.cache && s.haut >= 34).map((s) => [s.x, s.y, 40]);
    // Ni sur une falaise ou un mur qui reste affiché : une plante y flotterait.
    const murs = new Set([...falaises, ...sources.filter((s) => !s.cache && !s.plante && s.aire >= GRAND)].flatMap((s) => s.points.map(([u, v]) => cle(s.x + u, s.y + v, 14))));
    const vide = cases.map((k, c) => [k, c]).filter(([k]) => k.genre === DEHORS && k.y0 > 6 && !pris(k.x, k.y0) && terre(k.x, k.y0) && !murs.has(cle(k.x, k.y0, 14)) && trous.some((s) => { let n = 0; for (const [u, v] of s.points) if (Math.abs(s.x + u - k.x) / LX + Math.abs(s.y + v - k.y0) / LY < 1.1 && ++n > 1) return true; return false; })).sort((a, b) => hasard(a[1], 951) - hasard(b[1], 951));
    TAILLES.forEach(([, , ecart], t) => { const l0 = sortes[t]; if (!l0.length) return; const e = ecart / Math.sqrt(borne(densite, 10, 200) / 100);
      for (const [q, c] of vide) for (let i = 0; i < 3; i++) {
        const a = (m) => hasard(c, 960 + t * 40 + i * 7 + m), x = q.x + (a(1) - 0.5) * 30, y = q.y0 + (a(2) - 0.5) * 15, s = l0[(a(3) * l0.length) | 0], k = 0.85 + 0.25 * a(4);
        if (pris(x, y) || !terre(x - 9, y) || !terre(x + 9, y) || murs.has(cle(x, y, 14)) || poses.some(([u, v, d]) => Math.hypot(u - x, (v - y) * 1.7) < (d + e) / 2) || minis.some((m) => m.forme.has(cle(x, y, 14)) || m.forme.has(cle(x, y - 14, 14)) || (y > m.bas - 40 && part(s.points, x, y, k, (u, v) => m.forme.has(cle(u, v, 14))) > 0.45)) || part(s.points, x, y, k, pris) > 0.02) continue;
        poses.push([x, y, e]); l.push({ n: s.n, x, y, k, rang: rang(x, y) + 0.01 }); break;
      } });
    return l;
  }
  // Le décor retiré revient en miniature, pour l'ambiance : sur les obstacles, et dans les vides autour du terrain. Jamais devant une case où l'on marche ni un trou : ce qui en cacherait un morceau est réduit, puis abandonné.
  // Mêmes sources que combler ; deja : ce qu'il a posé. Rend la même chose, avec en plus bloc : la case de l'obstacle, ou undefined.
  // quoi : 'verdure' (buissons et herbes de la carte, rares, dans les joints des grands blocs ; là, seulement des vertes : sèches et si petites, elles ont l'air de mottes de terre) ou 'tout' (portes, barrières, tonneaux… en miniature, partout).
  function ambiance(cases, sources, { force, quoi = 'verdure', largeur = 0, blocs = 0, eau = null, falaises = [], deja = [], terre = () => true }) {
    if (!(force > 0)) return []; const discret = quoi !== 'tout'; const Q = 4, cle = (x, y, q = Q) => Math.round(x / q) * 8192 + Math.round(y / q), jouable = new Set(), l = [];
    for (const { genre: g, x, y } of cases) if (g === SOL || g === TROU) for (let v = -LY; v <= LY; v += 2) for (let u = -LX; u <= LX; u += 2) if (Math.abs(u) / LX + Math.abs(v) / LY <= 0.94) jouable.add(cle(x + u, y + v));
    const part = (s, x, y, k, f) => { let n = 0; for (const [u, v] of s.points) if (f(x + u * k, y + v * k)) n++; return n / s.points.length; }, gene = (x, y) => jouable.has(cle(x, y)), mouille = (x, y) => !!eau && eau.niveau(x, y) > 0.1;
    const vus = new Map(); sources.forEach((s, n) => { if (s.seule || s.points.length < 20 || s.haut < 10 || s.aire >= GRAND) return; const v = vus.get(s.image); if (v) { v.fois++; v.cache ||= s.cache; } else { let a = Infinity, b = -Infinity, bas = -Infinity; for (const [u, w] of s.points) { a = Math.min(a, u); b = Math.max(b, u); bas = Math.max(bas, w); } vus.set(s.image, { ...s, n, fois: 1, large: b - a, milieu: (a + b) / 2, bas }); } });
    const tous = [...vus.values()].filter((s) => !discret || (s.plante && s.haut < 100 && s.large > 0.8 * s.haut)) /* un arbre en miniature fait jouet : seulement ce qui est bas et touffu */, retires = tous.filter((s) => s.cache), autres = tous.filter((s) => !s.cache && (s.plante || s.fois > 1)), choix = retires.length > 2 && !discret ? retires : [...retires, ...autres.slice(0, 6)]; if (!choix.length) return [];
    // Essaie quelques décors, du plus grand au plus petit, et garde le premier qui ne gêne rien.
    const poser = (id, x, y, haut, large, min, bloc, f, parmi = choix) => { for (let i = 0; i < 6 && parmi.length; i++) { const s = parmi[(hasard(id, 1410 + i) * parmi.length) | 0]; for (let k = Math.min(0.8, haut / s.haut, large / s.large); k * s.haut >= min; k *= 0.84) { const px = x - s.milieu * k, py = y - s.bas * k; if (part(s, px, py, k, gene) > 0.03 || (f && part(s, px, py, k, f) > 0.02)) continue; return { n: s.n, x: px, y: py, k, bloc }; } } return null; };
    // Discret : une petite touffe de temps en temps, qui sort d'un joint entre quatre blocs. Jamais au bord, où elle passerait devant une case, ni deux côte à côte.
    const pas = largeur ? PAS(largeur) : [], fleuris = [], vertes = choix.filter((s) => s.verte !== false); if (discret) cases.forEach(({ genre: g, x, y }, c) => {
      if (g !== BLOC || hasard(c, 1400) > 0.32 * force / 100 || fleuris.some(([u, v]) => Math.hypot(u - x, (v - y) * 2) < 120)) return; const colle = pas.map((p) => { const v = voisine(cases, c, p); return v >= 0 && cases[v].genre === BLOC; }); if (!colle[2] || !colle[3]) return;
      const p = poser(c * 3, x + (hasard(c, 1402) - 0.5) * 5, y - blocs - LY + 5, 15, 23, 8, c, null, vertes); if (p) { fleuris.push([x, y]); l.push({ ...p, rang: c + 0.02 }); } });
    else cases.forEach(({ genre: g, x, y }, c) => { if (g !== BLOC || hasard(c, 1400) > 0.25 + 0.7 * force / 100) return; const deux = force > 60 && hasard(c, 1401) > 0.55; for (const s of deux ? [-1, 1] : [0]) { const p = poser(c * 3 + s, x + s * 9 + (hasard(c, 1402 + s) - 0.5) * 6, y - blocs + 4 + s * 1.5, deux ? 20 : 30, deux ? 20 : 36, 9, c); if (p) l.push({ ...p, rang: c + 0.02 + s * 0.01 }); } });
    // Les vides : du décor (ni eau, ni falaise), près du terrain, que rien ne couvre déjà.
    const sols = cases.filter((k) => k.genre === SOL), plein = new Set([...falaises, ...sources.filter((s) => !s.cache)].flatMap((s) => s.points.map(([u, v]) => cle(s.x + u, s.y + v, 14)))), poses = deja.map((d) => [d.x, d.y, 46]); for (const d of deja) for (const [u, v] of sources[d.n].points) plein.add(cle(d.x + u * d.k, d.y + v * d.k, 14));
    cases.forEach((k, c) => { if (k.genre !== DEHORS || k.eau || k.y0 < 20 || ![[0, 4], [-18, 4], [18, 4]].every(([u, v]) => terre(k.x + u, k.y0 + v)) || hasard(c, 1403) > 0.5 * force / 100 || [[0, 0], [-16, 6], [16, 6], [0, 16], [0, -10]].some(([u, v]) => mouille(k.x + u, k.y0 + v)) || plein.has(cle(k.x, k.y0, 14)) || !sols.some((s) => Math.hypot(s.x - k.x, (s.y - k.y0) * 2) < 150)) return; if (poses.some(([u, v, d]) => Math.hypot(u - k.x, (v - k.y0) * 1.7) < d)) return;
      const p = poser(c * 3 + 2, k.x + (hasard(c, 1404) - 0.5) * 16, k.y0 + 4, 40, discret ? 58 : 44, discret ? 18 : 12, undefined, (x, y) => mouille(x, y) || cases.some((b) => b.genre === BLOC && Math.abs(b.x - x) / LX + Math.abs(b.y - blocs / 2 - y) / (LY + blocs / 2) < 1)); if (p) { poses.push([k.x, k.y0, 52]); l.push({ ...p, rang: c + 0.03 }); } });
    return l;
  }
  // Autour d'une salle, il n'y a que du noir. genre : 'rien', 'leger' (quelques petits objets, pâles) ou 'varie' (plus d'objets, jamais deux fois le même). Mêmes sources que combler ; part : ce qui reste visible.
  const SALLES = { leger: { max: 5, ecart: 130, haut: 24, part: 0.45 }, varie: { max: 14, ecart: 84, haut: 40, part: 0.8 } };
  function salle(cases, sources, { genre, terre, blocs = 0, eau = null }) {
    const g = SALLES[genre]; if (!g) return []; const sols = cases.filter((k) => k.genre !== DEHORS), l = [], vus = new Map();
    sources.forEach((s, n) => { if (s.seule || s.points.length < 20 || s.haut < 10 || s.aire >= GRAND || (vus.has(s.image) && !s.cache)) return; const xs = s.points.map((p) => p[0]); vus.set(s.image, { ...s, n, large: Math.max(...xs) - Math.min(...xs) }); });
    const choix = [...vus.values()].sort((a, b) => (b.cache - a.cache) || hasard(a.n, 1500) - hasard(b.n, 1500));
    const places = cases.map((k, c) => [k, c]).filter(([k]) => k.genre === DEHORS && !k.eau && k.y0 > 20 && !terre(k.x, k.y0) && sols.some((s) => Math.hypot(s.x - k.x, (s.y - k.y0) * 2) < 170)).sort((a, b) => hasard(a[1], 1501) - hasard(b[1], 1501));
    for (const [q, c] of places) { if (l.length >= g.max || !choix.length) break; if (l.some((p) => Math.hypot(p.x - q.x, (p.y - q.y0) * 1.7) < g.ecart)) continue;
      const i = choix.findIndex((s) => { const k = Math.min(0.75, g.haut / s.haut, g.haut * 1.5 / s.large); return s.points.every(([u, v]) => { const x = q.x + u * k, y = q.y0 + v * k; return !terre(x, y) && !(eau && eau.niveau(x, y) > 0.1) && !sols.some((b) => Math.abs(b.x - x) / LX + Math.abs(b.y - (b.genre === BLOC ? blocs / 2 : 0) - y) / (LY + blocs / 2) < 1.05); }); }); if (i < 0) continue;
      const [s] = choix.splice(i, 1); l.push({ n: s.n, x: q.x, y: q.y0, k: Math.min(0.75, g.haut / s.haut, g.haut * 1.5 / s.large), rang: c + 0.04, part: g.part }); }
    return l;
  }
  // Où les hautes herbes ont le droit de se montrer : partout en blanc, sauf sur le plateau, avec un court dégradé entre les deux. g est déjà placé ; flou en pixels de l'image.
  function masqueHerbes(g, cases, blocs, flou, x0, y0, l, h) {
    g.fillStyle = '#fff'; g.fillRect(x0, y0, l, h); g.save(); g.globalCompositeOperation = 'destination-out'; g.fillStyle = '#000'; g.shadowColor = '#000'; g.shadowBlur = flou;
    for (let n = 0; n < 2; n++) { g.beginPath(); for (const { genre, x, y } of cases) if (genre !== DEHORS) { const b = genre === BLOC ? blocs : 0, u = LX - 1, v = LY - 0.5; g.moveTo(x - u, y); g.lineTo(x - u, y - b); g.lineTo(x, y - b - v); g.lineTo(x + u, y - b); g.lineTo(x + u, y); g.lineTo(x, y + v); g.closePath(); } g.fill(); } g.restore();
  }
  // Chaque obstacle découpé à part, rangé dans une grille : de quoi le remettre devant le décor planté derrière lui. liste : cases. Rend la case (largeur, hauteur) de la grille et son nombre de colonnes.
  function decoupes(g, relief, cases, liste, blocs, marge, fin) {
    const l = 60, h = blocs + 34, col = 8; liste.forEach((c, n) => { const { x, y } = cases[c], X = (n % col) * l, Y = (n / col | 0) * h, u = LX + 1.2, v = LY + 0.8, cx = X + l / 2, cy = Y + h - 17; g.save(); g.beginPath(); g.moveTo(cx - u, cy); g.lineTo(cx - u, cy - blocs - 1); g.lineTo(cx, cy - blocs - v - 1); g.lineTo(cx + u, cy - blocs - 1); g.lineTo(cx + u, cy); g.lineTo(cx, cy + v); g.closePath(); g.clip(); g.drawImage(relief, (x - l / 2 + marge) * fin, (y + 17 - h) * fin, l * fin, h * fin, X, Y, l, h); g.restore(); });
    return { l, h, col };
  }
  // Retire d'une image tout ce qui passe sur le plateau, bord adouci. g : déjà placé dans les coordonnées de la carte.
  function decouper(g, cases, blocs, [derriere, mord] = [0, 0]) { g.save(); g.globalCompositeOperation = 'destination-out'; g.shadowColor = '#000'; g.shadowBlur = 5; g.fillStyle = '#000'; incliner(cases); g.beginPath(); for (let c = 0; c < cases.length; c++) if (cases[c].genre !== DEHORS) { const { genre, x } = cases[c], pl = plis(x, cases[c].y), y = cases[c].y - (c < derriere && genre === SOL ? mord : 0), h = genre === BLOC ? blocs : 0, a = LX + 1, b = LY + 0.6; g.moveTo(x - a, y + pl[0]); g.lineTo(x - a, y - h + pl[0]); g.lineTo(x, y - h - b + pl[1]); g.lineTo(x + a, y - h + pl[2]); g.lineTo(x + a, y + pl[2]); g.lineTo(x, y + b + pl[3]); g.closePath(); } g.fill(); g.restore(); }

  // Variations de « Couleurs de la carte » : chacune part de la couleur calmée de la case. vers : tire la teinte vers une autre, par le plus court chemin.
  const vers = (h, but, part) => h + (((but - h + 540) % 360) - 180) * part, CARTES = {
    vive: ([h, s, l], m) => [h, borne(s * 1.4 + 0.05, 0, 0.78), m + (l - m) * 1.25],
    doree: ([h, s, l]) => [vers(h, 42, 0.5), borne(s * 0.92 + 0.05, 0, 0.52), l + 0.01],
    fraiche: ([h, s, l]) => [vers(h, 158, 0.36), borne(s * 1.02 + 0.03, 0, 0.55), l],
    pastel: ([h, s, l], m) => [h, borne(s * 0.85 + 0.06, 0, 0.5), 0.735 + (l - m) * 0.6],
    profonde: ([h, s, l], m) => [vers(h, 130, 0.08), borne(s * 1.25 + 0.03, 0, 0.7), borne(m - 0.15, 0.2, 0.42) + (l - m)],
    bicolore: ([h, s, l], m, i) => [vers(h, i ? 44 : 140, 0.28), borne(s * 1.15 + 0.04, 0, 0.66), l + (i ? 0.045 : -0.045)],
  };
  // Couleurs au choix, les mêmes pour tous les styles : teinte, vivacité et clarté, la clarté suit un peu la carte.
  const COULEURS = { pierre: [40, 0.14, 0.7], calcaire: [40, 0.42, 0.7], craie: [44, 0.16, 0.84], granit: [60, 0.03, 0.56], ardoise: [214, 0.13, 0.42], basalte: [215, 0.07, 0.29], sable: [42, 0.44, 0.66], ble: [45, 0.6, 0.57], gres: [16, 0.32, 0.65], terre: [18, 0.44, 0.5], brun: [28, 0.32, 0.38], tendre: [88, 0.48, 0.56], mousse: [86, 0.36, 0.44], olive: [62, 0.38, 0.42], profond: [116, 0.38, 0.32], emeraude: [152, 0.42, 0.38], menthe: [142, 0.32, 0.68], jade: [160, 0.26, 0.52] }, SAISONS = { automne: [47, 0.42, 0.5], zen: [42, 0.36, 0.74] };

  // Dessine tout ce qui se pose sur la carte, fond transparent. g est déjà placé : (0, 0) est le centre de la première case. toile() rend un calque vide de même taille, déjà placé pareil.
  // sol : petite image du vrai sol ; fin : la même en grand, seulement si on veut voir son relief ; flore : herbes, plantes et arbres du jeu, à part, seulement si on veut leurs couleurs ; eau : masque d'eau du jeu ; tous deux facultatifs. neige : vrai quand le jeu en couvre le sol ; manteau : sa neige, à découper sur la rive. relief : calque des obstacles, posé par-dessus les surlignages du jeu. Rend de quoi dessiner les zones ensuite. o : réglages du style (programme/tactique.mjs), tous présents.
  function dessiner(g, cases, largeur, { style, sol, fin, flore, eau, neige, manteau, toile, relief, extrait, o }) {
    incliner(cases, true);
    const bord = rive(eau), { cases: teintes, vrais, moyenne, vraie } = couleurs(cases, largeur, sol, o, bord), pas = PAS(largeur), ordre = cases.map((_, c) => c).filter((c) => cases[c].genre !== DEHORS).sort((a, b) => cases[a].y0 - cases[b].y0 || a - b);
    const z = { g, cases, pas, o, toile, extrait, /* un bout de la carte seulement : son cadre n'est pas un bord */ fin, flore, ordre, teintes, vrais, moyenne, vraie, rive: bord, neige, style, r: relief ?? g, haie: o.saison === 'automne' ? [28, 0.55] : [118, 0.42], entieres: o.rive === 'entieres', ponts: new Set(), langues: new Set(), t: (c, dl = 0, a = 1, ds = 0) => teinte(teintes[c][0], teintes[c][1] + ds, teintes[c][2] + dl, a) };
    const unie = (nom, ton) => (nom === 'libre' ? [ton, 0.42, 0.52] : COULEURS[nom]), carreaux = CARREAUX.has(style), fixe = (carreaux && unie(o.teinte, o.ton)) || (style === 'jardin' && (unie(o.pelouse, o.ton) || SAISONS[o.saison])); if (fixe) { const f = ([, , l]) => [fixe[0], borne(fixe[1] * (o.couleur ?? 100) / 100, 0, 0.9), borne(fixe[2] + (l - moyenne[2]) * 0.7 + (o.clarte ?? 0) / 100, 0.1, 0.92)]; z.teintes = teintes.map(f); z.moyenne = f(moyenne); z.t = (c, dl = 0, a = 1, ds = 0) => teinte(z.teintes[c][0], z.teintes[c][1] + ds, z.teintes[c][2] + dl, a); }
    const variante = carreaux && CARTES[o.teinte]; if (variante) { const m = moyenne[2], gris = (o.couleur ?? 100) / 100, f = (v, c) => { const r = variante(v, m, c === undefined ? 0 : impaire(cases[c])); return [(r[0] + 360) % 360, r[1] * Math.min(1, gris), borne(r[2], 0.08, 0.92)]; }; z.teintes = teintes.map(f); z.moyenne = f(moyenne); z.t = (c, dl = 0, a = 1, ds = 0) => teinte(z.teintes[c][0], z.teintes[c][1] + ds, z.teintes[c][2] + dl, a); }
    // Deuxième couleur du damier : une case sur deux tire vers elle.
    const autre = (carreaux || style === 'jardin') && o.seconde !== 'meme' && unie(o.seconde, o.ton2); if (autre) { const p = o.melange / 100, m = z.moyenne[2]; z.teintes = z.teintes.map(([h, s, l], c) => (impaire(cases[c]) ? [(vers(h, autre[0], p) + 360) % 360, s + (autre[1] * (o.couleur ?? 100) / 100 - s) * p, l + (autre[2] + (l - m) * 0.7 + (o.clarte ?? 0) / 100 - l) * p] : [h, s, l])); z.t = (c, dl = 0, a = 1, ds = 0) => teinte(z.teintes[c][0], z.teintes[c][1] + ds, z.teintes[c][2] + dl, a); }
    if (carreaux && !fixe && o.rendu !== 'aucun') accorder(z, sol);
    // Sous la neige, tout blanchit : un reste de la couleur du dessous, de quoi reconnaître le style.
    if (neige) { const f = ([, , l]) => [210, 0.2, borne(0.83 + (l - 0.5) * 0.1 + (o.clarte ?? 0) / 200, 0.6, 0.95)]; z.teintes = z.teintes.map(f); z.moyenne = f(z.moyenne); z.vrais = vrais.map(f); z.vraie = f(vraie); z.t = (c, dl = 0, a = 1, ds = 0) => teinte(210, 0.2 + ds, z.teintes[c][2] + (dl > 0 ? dl * 0.6 : dl), a); }
    // Couleur du vrai sol en un point, ou null hors de la carte.
    let d = null, m = null; if (sol) { m = sol.getTransform(); d = sol.getImageData(0, 0, sol.canvas.width, sol.canvas.height).data; }
    z.la = (x, y) => { if (neige) return [208, 0.2, 0.86]; if (!d) return vraie; const w = sol.canvas.width, X = Math.round(x * m.a + m.e), Y = Math.round(y * m.a + m.f), i = 4 * (Y * w + X); return X < 0 || Y < 0 || X >= w || Y >= sol.canvas.height || d[i + 3] < 200 ? null : tsl([d[i], d[i + 1], d[i + 2]]); };
    // Le vert du coin : le sol s'il est vert, sinon une herbe sèche de même clarté.
    z.vert = (c) => { if (neige) return [160, 0.14, 0.62]; const [h, s, l] = vrais[c]; return matiere(vrais[c]) === 'herbe' ? [h, s, l] : [62, borne(s, 0.18, 0.35), borne(l * 0.8, 0.18, 0.5)]; };
    // Cases entières : rien n'est coupé à la rive, donc ni langue de terre ni pont à part.
    if (z.rive && !z.entieres) for (const c of ordre) { let n = 0; for (const u of [-0.7, -0.35, 0, 0.35, 0.7]) for (const v of [-0.7, -0.35, 0, 0.35, 0.7]) if (z.rive.niveau(cases[c].x + (u + v) * LX / 2, cases[c].y + (u - v) * LY / 2) > RIVE) n++; if (n > 20) z.ponts.add(c); else if (n > 11) z.langues.add(c); } if (z.langues.size) z.rive.avancer([...z.langues].map((c) => cases[c]));
    g.lineJoin = g.lineCap = 'round'; if (manteau && z.rive) { const m = toile(); calque(m, bande(z, 0.03, 1, [226, 234, 241])); m.save(); m.setTransform(1, 0, 0, 1, 0, 0); m.drawImage(manteau, 0, 0, m.canvas.width, m.canvas.height); m.restore(); calque(m, bande(z, 0.33, 1, [150, 178, 202])); m.save(); m.globalCompositeOperation = 'destination-out'; calque(m, bande(z, 0.42, 1)); m.restore(); calque(g, m.canvas); }
    (DESSINS[style] ?? DESSINS.fondu)(z); if (relief) eclairer(z, relief, 0.55); return z;
  }
  return { DEHORS, SOL, BLOC, TROU, dedans, lire, etangs, solide, dessiner, zones, ombres, combler, ambiance, salle, masqueHerbes, decoupes, decouper, GRAND, SOLEIL };
})();

