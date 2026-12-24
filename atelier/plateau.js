// Notre mode tactique, fondu dans la carte. La carte vivante du jeu reste (eau animée, arbres, ombres, nuit, météo) ; ici on dessine seulement ce qui se glisse entre son sol et ses ombres : cases, blocs, trous et berges.
// Reçoit les cases, une petite image du vrai sol et le masque d'eau du jeu, rend un canvas. Aucun lien avec le jeu ni avec le réseau.
// Quatre styles et leurs variantes, tous dessinés par le code. Les cases s'arrêtent à la vraie rive, et le bord du terrain se perd dans le sol d'à côté (herbe, terre, pierre ou neige).
// Priorité : lire le combat d'un coup d'œil (sol calme, bloc en relief, trou noir en creux), puis la beauté. Bleu, rouge et violet restent réservés au combat.
const Plateau = (() => {
  const B64 = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-_', LX = 26.5, LY = 13.5;
  // Sols d'eau du jeu : jamais recouverts, l'eau animée du jeu reste visible (aucune case d'eau n'est marchable).
  const EAU = new Set([27, 28, 29, 30, 31, 44, 45, 46, 47, 48, 83, 84, 85, 272, 273]);
  const DEHORS = 0, SOL = 1, BLOC = 2, TROU = 3, FOND = 17;

  // Cases du texte de carte (paquet GDM). x, y : centre, comme dans le jeu (vérifié sur 52 690 cases, relief compris). Une pente est mise à plat, comme son mode tactique.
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
    const calme = (v) => { const [h, s, c] = tsl(v); return [h, borne(Math.min(s * 0.86, h > 160 && h < 350 ? 0.2 : 0.62) * (o.couleur ?? 100) / 100, 0, 0.9), borne(0.255 + 0.52 * c + (o.clarte ?? 0) / 100, 0.08, 0.92)]; };
    return { cases: l.map(calme), vrais: l.map(tsl), moyenne: calme(moy), vraie: tsl(moy) };
  }
  // Pierre des blocs et des berges : la teinte de la carte, et toujours l'inverse du sol en clarté, pour se détacher partout.
  function pierre([h, s, l], ton) {
    const t = h >= 20 && h <= 160 ? 40 + (h - 40) * 0.25 : 34, f = borne(s * 0.35, 0.08, 0.16), clair = ton === 'auto' ? l < 0.56 : ton === 'claire';
    return clair ? { clair, dessus: teinte(t, f, 0.72), bord: teinte(t, f + 0.1, 0.9), grave: teinte(t - 6, f + 0.06, 0.5), cote: [teinte(t - 6, f + 0.03, 0.47), teinte(t - 10, f + 0.08, 0.25)], cote2: [teinte(t - 6, f + 0.03, 0.36), teinte(t - 10, f + 0.08, 0.17)] }
      : { clair, dessus: teinte(t - 10, f, 0.36), bord: teinte(t, f + 0.18, 0.74), grave: teinte(t - 10, f + 0.05, 0.22), cote: [teinte(t - 10, f + 0.05, 0.28), teinte(t - 12, f + 0.1, 0.13)], cote2: [teinte(t - 10, f + 0.05, 0.21), teinte(t - 12, f + 0.1, 0.09)] };
  }

  const losange = (g, x, y, r = 0) => { g.beginPath(); g.moveTo(x - LX + r, y); g.lineTo(x, y - LY + r * 0.51); g.lineTo(x + LX - r, y); g.lineTo(x, y + LY - r * 0.51); g.closePath(); };
  // Même case aux coins arrondis. r : retrait, k : arrondi, de 0 à 0,5.
  const arrondi = (g, x, y, r, k) => { const a = LX - r, b = LY - r * 0.51, p = [[-a, 0], [0, -b], [a, 0], [0, b]]; g.beginPath(); p.forEach(([u, v], n) => { const [pu, pv] = p[(n + 3) % 4], [su, sv] = p[(n + 1) % 4]; g[n ? 'lineTo' : 'moveTo'](x + u + (pu - u) * k, y + v + (pv - v) * k); g.quadraticCurveTo(x + u, y + v, x + u + (su - u) * k, y + v + (sv - v) * k); }); g.closePath(); };
  // Face avant d'une case, à droite (s = 1) ou à gauche (s = -1), de haut en bas.
  const face = (g, x, y, s, h) => { g.beginPath(); g.moveTo(x, y + LY); g.lineTo(x + s * LX, y); g.lineTo(x + s * LX, y + h); g.lineTo(x, y + LY + h); g.closePath(); };
  // Dégradé qui suit la pente de la face : toutes les faces d'un même bord se raccordent. y : haut de la face à la pointe basse de la case.
  const PENTE = LX * LX + LY * LY;
  const degrade = (g, x, y, s, h, a, b) => { const n = h * LX / PENTE, d = g.createLinearGradient(x, y, x + s * LY * n, y + LX * n); d.addColorStop(0, a); d.addColorStop(1, b); return d; };
  const tache = (g, x, y, a, b, r = 0) => { g.beginPath(); g.ellipse(x, y, a, b, r, 0, 7); g.fill(); };
  const arete = (g, x, y, [, sx, sy], r = 0) => { g.moveTo(x + sx * (LX - r), y); g.lineTo(x, y + sy * (LY - r * 0.51)); };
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
    return { niveau, avancer, boite: [(b[0] - 1 - e) / a, (b[1] - 1 - f) / a, (b[2] + 2 - e) / a, (b[3] + 2 - f) / a] };
  }
  // Image de la bande où l'eau est entre deux niveaux, d'une seule couleur : elle suit la rive en douceur.
  function bande(z, bas, haut, couleur = [0, 0, 0]) {
    const g = z.toile(), { a, e, f } = g.getTransform(), [x0, y0, x1, y1] = z.rive.boite, X = Math.max(0, Math.floor(x0 * a + e)), Y = Math.max(0, Math.floor(y0 * a + f)), w = Math.min(g.canvas.width, Math.ceil(x1 * a + e)) - X, h = Math.min(g.canvas.height, Math.ceil(y1 * a + f)) - Y; if (w < 1 || h < 1) return g.canvas;
    const im = g.createImageData(w, h), d = im.data, D = 0.035;
    for (let j = 0, n = 0; j < h; j++) for (let i = 0; i < w; i++, n += 4) { const v = z.rive.niveau((i + X + 0.5 - e) / a, (j + Y + 0.5 - f) / a), t = borne((v - bas) / D + 0.5, 0, 1) * (haut < 1 ? borne((haut - v) / D + 0.5, 0, 1) : 1); d[n] = couleur[0]; d[n + 1] = couleur[1]; d[n + 2] = couleur[2]; d[n + 3] = 255 * t; }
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
  // Coups de pinceau qui débordent du terrain, de la couleur de la case.
  function pinceau(z, g, force) {
    if (!force) return; g.save(); for (const [c, q] of bords(z)) { const { x, y } = z.cases[c], a = Math.atan2(LY, LX) * -q[1] * q[2]; for (let n = 0; n < 6; n++) { const r = (m) => hasard(c * 7 + q[0], 1000 + n * 5 + m), u = r(0), d = (r(1) * 9 - 2) * force, px = x + q[1] * (LX * u + d * 0.55), py = y + q[2] * (LY * (1 - u) + d * 0.8); if (z.rive && z.rive.niveau(px, py) > RIVE - 0.12) continue; g.fillStyle = z.t(c, (r(2) - 0.5) * 0.09, 0.3 + 0.35 * r(3)); tache(g, px, py, 6 + 9 * r(4), 1.6 + 1.8 * r(2), a + (r(1) - 0.5) * 0.3); } } g.restore();
  }
  // Arêtes d'une case qui touchent le décor. Rend [case, arête, voisine].
  const bords = (z) => z.ordre.filter((c) => z.cases[c].genre === SOL).flatMap((c) => z.pas.map((q) => [c, q, z.cases[voisine(z.cases, c, q)]]).filter(([, , v]) => !v || v.genre === DEHORS));
  // Ronge le bord d'un calque, sans régularité : le vrai sol du jeu revient par petites baies.
  function ronger(z, g, force) {
    if (!force) return; g.save(); g.globalCompositeOperation = 'destination-out'; g.fillStyle = '#000';
    for (const [c, q] of bords(z)) { const { x, y } = z.cases[c]; for (let n = 0; n < 9; n++) { const u = (n + hasard(c, 50 + n + q[0])) / 9, r = (1 + 3.2 * hasard(c, 60 + n + q[0]) ** 2) * force; g.globalAlpha = 0.75; tache(g, x + q[1] * (LX * u + 0.6), y + q[2] * (LY * (1 - u) + 0.6), r * 1.5, r * 0.8); } } g.restore();
  }
  // Herbe, terre, cailloux ou neige sur le bord du terrain et le long de l'eau, de la couleur du sol juste à côté.
  function lisiere(z, g, force, { fleurs = true, trous = 0 } = {}) {
    if (!force) return; const l = [], f = Math.min(force, 1.4), eau = (co) => co[0] > 125 && co[0] < 260; // couleur prise dans l'eau
    const longer = (c, q, t, n0) => { const { x, y } = z.cases[c], [, sx, sy] = q; for (let n = 0; n < n0; n++) { const id = c * 31 + n + q[0] * 7, u = (n + hasard(id, 1)) / n0, r = sy > 0 ? 0.6 : -1.6, px = x + sx * (LX * u + r * 0.5), py = y + sy * (LY * (1 - u) + r), co = z.la(px + sx * 5, py + sy * 5); if (!co || (z.rive && (z.rive.niveau(px, py) > RIVE - 0.08 || (eau(co) && z.rive.niveau(px + sx * 5, py + sy * 5) > 0.02)))) continue; l.push([px, py, co, t, id, hasard(id, 2) < 0.2 * force, t === f]); } };
    for (const [c, q] of bords(z)) longer(c, q, f, Math.round(11 * Math.min(force, 1.6)));
    if (trous) for (const c of z.ordre) if (z.cases[c].genre === SOL) for (const q of z.pas) if (z.cases[voisine(z.cases, c, q)]?.genre === TROU) longer(c, q, f * trous, 6);
    if (z.rive) { const pres = z.ordre.filter((c) => z.cases[c].genre === SOL && !z.ponts.has(c) && [[0, 0], [-1, 0], [1, 0], [0, -1], [0, 1]].some(([u, v]) => z.rive.niveau(z.cases[c].x + u * LX, z.cases[c].y + v * LY) > 0.05)), [x0, y0, x1, y1] = z.rive.boite;
      for (let y = y0, n = 0; y < y1; y += 1.5) for (let x = x0; x < x1; x += 1.5) { n++; if (hasard(n, 3) > 0.3 * force) continue; const v = z.rive.niveau(x, y); if (v < RIVE - 0.075 || v > RIVE - 0.01 || !pres.some((c) => Math.abs(x - z.cases[c].x) / LX + Math.abs(y - z.cases[c].y) / LY < 1.02)) continue; const co = z.la(x, y); if (co && !eau(co)) l.push([x, y, co, f * 0.8, n, hasard(n, 2) < 0.16, true]); } }
    l.sort((a, b) => a[1] - b[1]); for (const [x, y, co, t, n, gros, dehors] of l) debord(g, x, y, co, t, n, gros, fleurs && dehors);
  }

  // ---------- Trous ----------
  function trous(z, g, terre = 0.24) {
    for (const c of z.ordre) if (z.cases[c].genre === TROU) { losange(g, z.cases[c].x, z.cases[c].y, -0.7); g.fillStyle = '#0b0805'; g.fill(); }
    // Les parois sont plus hautes qu'une demi-case : on les garde dans les trous.
    g.save(); g.beginPath(); for (const { genre, x, y } of z.cases) if (genre === TROU) { g.moveTo(x - LX, y); g.lineTo(x, y - LY); g.lineTo(x + LX, y); g.lineTo(x, y + LY); g.closePath(); } g.clip();
    for (const c of z.ordre) if (z.cases[c].genre !== TROU) for (const q of [z.pas[0], z.pas[1]]) if (z.cases[voisine(z.cases, c, q)]?.genre === TROU) { const { x, y } = z.cases[c], s = q[1]; face(g, x, y, s, FOND); g.fillStyle = degrade(g, x, y + LY, s, FOND, teinte(30, terre, s > 0 ? 0.3 : 0.42), '#0b0805'); g.fill(); }
    g.restore();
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
  const doree = (z, ton = 'auto') => { const p = pierre(z.moyenne, ton); return { ...p, grave: p.clair ? 'hsl(38 48% 50%)' : 'hsl(42 60% 62%)' }; };
  const poserObstacles = (z, g, ton) => obstacles(z, g, g === 'mur' ? PIERRE_MUR : doree(z, ton));

  // ---------- Les styles ----------
  const impaire = (k) => Math.round(k.x / LX) & 1, SOLS = (z) => z.ordre.filter((c) => z.cases[c].genre !== TROU);
  // Forme d'un carreau doux : [retrait, arrondi].
  const FORMES = { carreaux: [1.5, 0.17], nets: [0.9, 0.05] };
  const plateau = (z, g, r = -0.3) => { g.beginPath(); for (const c of z.ordre) { const { x, y } = z.cases[c]; g.moveTo(x - LX + r, y); g.lineTo(x, y - LY + r * 0.51); g.lineTo(x + LX - r, y); g.lineTo(x, y + LY - r * 0.51); g.closePath(); } };
  // Voile uni sur tout ce qui n'est ni une case, ni de l'eau.
  function voiler(z, couleur, a) { if (!a) return; const g = z.toile(), t = g.getTransform(); g.fillStyle = couleur; g.fillRect(-t.e / t.a, 0, g.canvas.width / t.a, g.canvas.height / t.a); g.globalCompositeOperation = 'destination-out'; if (z.rive) calque(g, bande(z, 0.42, 1)); z.g.save(); z.g.globalAlpha = a; calque(z.g, g.canvas); z.g.restore(); }
  // Cases dessinées par f sur un calque, coupées à la rive. Un pont posé sur l'eau reste entier.
  function poserCases(z, f, { ourlet, ronge = 0, estompe = 0, avant } = {}) { const g = z.toile(); avant?.(g); const l = SOLS(z); for (const c of l) if (!z.ponts.has(c)) f(g, c); eclairer(z, g, 1); estomper(z, g, estompe); ronger(z, g, ronge); if (!z.entieres) couper(z, g, ourlet); for (const c of l) if (z.ponts.has(c)) f(g, c); calque(z.g, g.canvas); }

  // ---------- Lumière ----------
  // La lumière vient d'en haut à gauche et traverse le terrain en larges bandes : de 0 (terne) à 1 (la case brille).
  const eclat = (c, x, y) => borne(0.32 + 0.5 * Math.max(0, Math.sin((x * 0.5 + y) / 62 + 0.6)) ** 3 + 0.22 * (hasard(c, 1200) - 0.3), 0.12, 1);
  // Arêtes du haut qui accrochent la lumière, rebond léger en bas à droite, et un voile brillant sur la case. forme : trace la case, en retrait.
  function refleter(q, c, { x, y }, force, forme, r) {
    if (!force) return; const e = eclat(c, x, y), f = force / 100, a = LX - r - 0.6, b = LY - (r + 0.6) * 0.51, blanc = (v) => `rgb(255 252 232 / ${borne(v, 0, 0.95).toFixed(3)})`; q.save(); forme(); q.clip();
    const v = q.createLinearGradient(x - 13, y - 8, x + 11, y + 9); v.addColorStop(0, blanc(0.2 * e * f)); v.addColorStop(0.42, blanc(0.07 * e * f)); v.addColorStop(0.5, blanc(0)); v.addColorStop(1, blanc(0)); q.fillStyle = v; q.fillRect(x - LX, y - LY, 2 * LX, 2 * LY);
    for (const [x0, y0, x1, y1, m, p, l] of [[x - a, y, x, y - b, 0.95, 0.35 + 0.4 * e, 1.7], [x, y - b, x + a, y, 0.55, 0.12 + 0.2 * e, 1.3], [x, y + b, x + a, y, 0.26, 0.6, 1]]) { const d = q.createLinearGradient(x0, y0, x1, y1); d.addColorStop(0, blanc(0.08 * m * f)); d.addColorStop(p, blanc(m * e * f)); d.addColorStop(1, blanc(0.05 * m * f)); q.beginPath(); q.moveTo(x0, y0); q.lineTo(x1, y1); q.lineWidth = l; q.strokeStyle = d; q.stroke(); }
    q.restore();
    if (e > 0.72 && f > 0.4) { const px = x - a * 0.5, py = y - b * 0.5, h = q.createRadialGradient(px, py, 0, px, py, 7); h.addColorStop(0, blanc(0.55 * f * e)); h.addColorStop(1, blanc(0)); q.fillStyle = h; q.fillRect(px - 7, py - 7, 14, 14); }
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
      poserCases(z, (q, c) => { const k = z.cases[c]; losange(q, k.x, k.y, -0.3); q.fillStyle = c0((impaire(k) ? -1 : 1) * o.damier / 200); q.fill(); if (o.contour) { losange(q, k.x, k.y); q.lineWidth = 0.9; q.strokeStyle = c0(-0.3, 0.75 * o.contour / 100); q.stroke(); } if (k.genre === SOL) refleter(q, c, k, o.reflets, () => losange(q, k.x, k.y), 0.4); }, { ourlet: [[70, 66, 52], 0.85, 0.07], avant: (q) => { for (const [c, e] of bords(z)) if (e[2] > 0) { const k = z.cases[c]; face(q, k.x, k.y, e[1], 5); q.fillStyle = c0(e[1] > 0 ? -0.46 : -0.4); q.fill(); } trous(z, q, 0.1); } });
      cernerTrous(z, g, c0(-0.42), 1.4); g.beginPath(); for (const [c, q] of bords(z)) { const k = z.cases[c]; if (!z.rive || z.entieres || z.rive.niveau(k.x + q[1] * LX / 2, k.y + q[2] * LY / 2) < RIVE - 0.12) arete(g, k.x, k.y, q); } g.lineWidth = 1.5; g.strokeStyle = c0(-0.42); g.stroke();
      const b = [h > 20 && h < 160 ? 34 : h, 0.13], p = { dessus: teinte(...b, 0.45), bord: teinte(...b, 0.17), grave: teinte(...b, 0.3), cote: [teinte(...b, 0.3), ''], cote2: [teinte(...b, 0.2), ''] }; obstacles(z, 'net', p);
    },
    // Façon Dofus 3 : carreaux doux aux coins arrondis, couleur de la carte, lumière du haut, bord qui se fond.
    fondu(z) {
      const { g, o, t } = z, [r, a0] = FORMES[o.forme]; voiler(z, teinte(z.moyenne[0], z.moyenne[1] * 0.8, z.moyenne[2] + 0.12), (o.brume ?? 0) / 100);
      poserCases(z, (q, c) => { const k = z.cases[c], dl = (hasard(c) - 0.5) * 0.02 + (impaire(k) ? -1 : 1) * o.damier / 200, a = k.genre === BLOC ? 1 : o.voile / 100 * (o.teinte === 'verre' ? 0.5 : 1), d = q.createLinearGradient(k.x - 6, k.y - LY, k.x + 6, k.y + LY); d.addColorStop(0, t(c, dl + 0.07, a)); d.addColorStop(1, t(c, dl - 0.02, a)); arrondi(q, k.x, k.y, r, a0); q.fillStyle = d; q.fill();
        if (o.teinte === 'aquarelle' && k.genre === SOL) { q.save(); q.clip(); for (let n = 0; n < 9; n++) { const h = (m) => hasard(c, 1100 + n * 5 + m); q.fillStyle = t(c, (h(0) - 0.45) * 0.24, 0.24, 0.1); tache(q, k.x + (h(1) - 0.5) * 46, k.y + (h(2) - 0.5) * 22, 5 + 11 * h(3), 2.5 + 5 * h(4), h(0) * 3); } q.restore(); }
        if (o.contour) { const f = o.contour / 100; q.save(); arrondi(q, k.x, k.y, r + 0.4, a0); q.clip(); q.lineWidth = 1.6; q.beginPath(); q.moveTo(k.x - LX, k.y + 0.6); q.lineTo(k.x, k.y - LY + 1.8); q.lineTo(k.x + LX, k.y + 0.6); q.strokeStyle = t(c, 0.27, borne(0.6 * f, 0, 1)); q.stroke(); q.beginPath(); q.moveTo(k.x - LX, k.y - 0.2); q.lineTo(k.x, k.y + LY - 1.4); q.lineTo(k.x + LX, k.y - 0.2); q.strokeStyle = t(c, -0.14, borne(0.5 * f, 0, 1)); q.stroke(); q.restore(); } if (k.genre === SOL) refleter(q, c, k, o.reflets, () => arrondi(q, k.x, k.y, r, a0), r); },
      { ronge: o.fondu === 'doux' ? 0 : 0.8 * o.bordure / 100, estompe: { doux: 17, pinceau: 5 }[o.fondu] * o.bordure / 100 || 9 * o.bordure / 100, ourlet: [[255, 250, 214], 0.5, 0.07], avant: (q) => { q.save(); q.shadowColor = `rgb(16 22 6 / ${0.42 * Math.min(1, o.bordure / 100)})`; q.shadowBlur = 30; plateau(z, q); q.fillStyle = teinte(z.moyenne[0], z.moyenne[1], z.moyenne[2] - 0.3); q.fill(); q.restore(); q.save(); q.globalCompositeOperation = 'destination-out'; q.globalAlpha = 0.45; plateau(z, q); q.fill(); q.restore(); trous(z, q); } });
      if (o.fondu === 'pinceau') pinceau(z, g, Math.min(1.5, o.bordure / 100)); cernerTrous(z, g, teinte(48, 0.5, 0.88, 0.9), 1.3); if (o.fondu !== 'doux') lisiere(z, g, (o.fondu === 'pinceau' ? 0.25 : 0.7) * o.bordure / 100); poserObstacles(z, o.obstacles, o.pierre);
    },
    // Vieilles dalles claires et verdies, herbe dans les joints.
    dalles(z) {
      const { g, o } = z, base = borne(0.7 + (z.vraie[2] - 0.45) * 0.3 + o.clarte / 100, 0.3, 0.86), joint = (c, dl = 0, a = 1) => { const [h, s, l] = z.vert(c); return teinte(h, s, Math.max(0.2, l * 0.8) + dl, a); };
      poserCases(z, (q, c) => { const k = z.cases[c], r = (n) => hasard(c, n), verte = r(3) * 0.5 + impaire(k) * 0.5 < o.vertes / 100, h = verte ? 64 : 37 + 6 * r(4), s0 = verte ? 0.27 : 0.44, s = z.neige ? s0 * 0.35 : s0, l = (z.neige ? 0.08 : 0) + base - (verte ? 0.07 : 0) + (r(5) - 0.5) * 0.05, e = o.joints / 100 * 1.05 + 0.3;
        losange(q, k.x, k.y, -0.3); q.fillStyle = joint(c); q.fill(); if (k.genre === BLOC) return;
        // Quatre coins un peu de travers, comme taillés à la main.
        const j = (n) => (r(n) - 0.5) * 1.3, pts = [[k.x - LX + 2 * e + j(6), k.y + j(7) * 0.5], [k.x + j(8), k.y - LY + e + j(9) * 0.5], [k.x + LX - 2 * e + j(10), k.y + j(11) * 0.5], [k.x + j(12), k.y + LY - e + j(13) * 0.5]], forme = () => { q.beginPath(); pts.forEach(([u, v], n) => q[n ? 'lineTo' : 'moveTo'](u, v)); q.closePath(); };
        q.save(); forme(); q.fillStyle = teinte(h, s, l); q.fill(); q.clip(); for (let n = 0; n < 7; n++) { q.fillStyle = teinte(h + (r(20 + n) - 0.5) * 22, s * 0.9, l + (r(30 + n) - 0.5) * 0.15, 0.4); tache(q, k.x + (r(40 + n) - 0.5) * 42, k.y + (r(50 + n) - 0.5) * 20, 4 + 8 * r(60 + n), 2 + 3.5 * r(70 + n), r(80 + n)); }
        for (let n = 0; n < 9; n++) { q.fillStyle = teinte(h - 8, s, l - 0.2, 0.45); tache(q, k.x + (r(140 + n) - 0.5) * 44, k.y + (r(150 + n) - 0.5) * 20, 0.6, 0.4); }
        if (r(90) < o.usure / 100 * 0.6) { let u = k.x + (r(91) - 0.5) * 20, v = k.y - LY * 0.7; q.beginPath(); q.moveTo(u, v); for (let n = 0; n < 4; n++) { u += (r(92 + n) - 0.5) * 12; v += 5; q.lineTo(u, v); } q.lineWidth = 0.7; q.strokeStyle = teinte(h - 6, s, l - 0.3, 0.7); q.stroke(); } q.restore();
        q.lineWidth = 0.9; q.beginPath(); q.moveTo(...pts[0]); q.lineTo(...pts[1]); q.lineTo(...pts[2]); q.strokeStyle = teinte(h, s, l + 0.14, 0.8); q.stroke(); q.beginPath(); q.moveTo(...pts[0]); q.lineTo(...pts[3]); q.lineTo(...pts[2]); q.strokeStyle = teinte(h - 6, s, l - 0.24, 0.75); q.stroke();
        for (let n = 0; n < 7 * o.joints / 100; n++) { const s1 = r(160 + n) > 0.5 ? 1 : -1, u = r(170 + n); brin(q, k.x + s1 * LX * u, k.y + LY * (1 - u) + 0.6, (r(180 + n) - 0.5) * 2.5, 1.8 + 2.2 * r(190 + n), 0.6, joint(c, 0.04 + 0.12 * r(181 + n))); } },
      { ourlet: [[62, 66, 26], 0.75, 0.06], ronge: 0.9 * o.touffes / 100, estompe: 4 * o.touffes / 100, avant: (q) => trous(z, q) });
      cernerTrous(z, g, joint(z.ordre[0] ?? 0, 0.02), 2); lisiere(z, g, o.touffes / 100, { fleurs: o.fleurs, trous: 0.6 }); poserObstacles(z, o.obstacles);
    },
    // Jardin : pelouse tondue en damier (ou sable ratissé selon le sol), haies taillées pour les obstacles.
    jardin(z) {
      const { g, o } = z, vert = !z.neige && o.saison !== 'zen' && o.saison !== 'automne' && (matiere(z.vraie) === 'herbe' || o.saison === 'printemps'), ton = (c, dl, a = 1) => { const [h, s, l] = z.teintes[c]; return teinte(vert ? borne(h, 70, 105) : h, vert ? borne(s * 1.15, 0.3 * o.couleur / 100, 0.62) : s, l + dl, a); };
      poserCases(z, (q, c) => { const k = z.cases[c], i = impaire(k), dl = (i ? -1 : 1) * o.damier / 200; losange(q, k.x, k.y, -0.3); q.fillStyle = ton(c, dl, 0.94); q.fill(); q.save(); q.clip();
        // Traces de tonte ou de râteau : un sens par couleur du damier.
        const s = i ? 1 : -1; for (let n = 0; n < 9; n++) { const u = (n + 0.5) / 9 * 2 - 1, cx = k.x + s * u * LX / 2, cy = k.y - u * LY / 2; q.beginPath(); q.moveTo(cx - s * LX / 2, cy - LY / 2); q.lineTo(cx + s * LX / 2, cy + LY / 2); q.lineWidth = 1.3; q.strokeStyle = ton(c, dl + (n % 2 ? 0.045 : -0.04), 0.55 * o.tonte / 100); q.stroke(); } q.restore();
        if (o.contour) { q.beginPath(); arete(q, k.x, k.y, z.pas[0]); arete(q, k.x, k.y, z.pas[1]); q.lineWidth = 0.9; q.strokeStyle = ton(c, -0.24, 0.8 * Math.min(1.25, o.contour / 100)); q.stroke(); } },
      { ourlet: [vert ? [54, 78, 20] : [96, 74, 40], 0.7, 0.05], ronge: 0.7 * o.touffes / 100, estompe: 7 * o.touffes / 100, avant: (q) => trous(z, q, 0.36) });
      cernerTrous(z, g, 'rgb(48 32 12 / .9)', 1.6); lisiere(z, g, o.touffes / 100, { fleurs: false, trous: 0.5 }); if (o.fleurs && !z.neige) massifs(z, g); if (!z.neige) semis(z, g); poserObstacles(z, o.obstacles);
    },
  };
  // Petits massifs de fleurs aux coins du terrain.
  function massifs(z, g) { for (const [c, q] of bords(z)) { if (hasard(c, 700 + q[0]) > 0.3) continue; const k = z.cases[c]; for (let n = 0; n < 5; n++) { const u = 0.1 + 0.8 * hasard(c, 710 + n), x = k.x + q[1] * (LX * u + 1.5) + (hasard(c, 730 + n) - 0.5) * 8, y = k.y + q[2] * (LY * (1 - u) + 1) + (hasard(c, 720 + n) - 0.5) * 7; if (z.rive && z.rive.niveau(x, y) > RIVE - 0.1) continue; fleur(g, x, y - 1.5, c + n, 0.85 + 0.4 * hasard(c, 740 + n)); } } }

  // Posé sur les cases, sans les charger : fleurs des champs au printemps, feuilles mortes en automne.
  function semis(z, g) { const s = z.o.saison; if (s !== 'printemps' && s !== 'automne') return; for (const c of z.ordre) { const k = z.cases[c]; if (k.genre !== SOL || z.langues.has(c)) continue; for (let n = 0; n < 4; n++) { if (hasard(c, 800 + n) > 0.42) continue; const u = hasard(c, 810 + n) * 1.5 - 0.75, v = hasard(c, 820 + n) * 1.5 - 0.75, x = k.x + (u + v) * LX / 2, y = k.y + (u - v) * LY / 2; if (z.rive && z.rive.niveau(x, y) > RIVE - 0.06) continue; if (s === 'printemps') fleur(g, x, y - 1.5, c + n, 0.62 + 0.3 * hasard(c, 830 + n)); else { const a = hasard(c, 840 + n) * 3; g.fillStyle = 'rgb(40 24 6 / .3)'; tache(g, x + 0.5, y + 0.8, 2, 1, a); g.fillStyle = ['#c9791f', '#b9571c', '#d8a22c'][(hasard(c, 850 + n) * 3) | 0]; tache(g, x, y, 2.1, 1.05, a); } } } }

  // ---------- Cases de départ du combat ----------
  // camps : [case, 0 rouge ou 1 bleu]. Même forme et même matière que le style, couleur franche, liseré clair : impossible à rater, sans jurer.
  function zones(z, g, camps) {
    const { style, o } = z, r = g; g.lineJoin = g.lineCap = 'round';
    for (const [c, camp] of camps) {
      const k = z.cases[c]; if (!k || k.genre === DEHORS) continue; const { x, y } = k, [h, s, l] = camp ? [207, 0.8, 0.47] : [6, 0.76, 0.51], coul = (dl = 0, a = 1, ds = 0) => teinte(h, s + ds, l + dl, a), alea = (n) => hasard(c, 900 + n);
      const [ret, arr] = style === 'fondu' ? FORMES[o.forme] : style === 'tactique' ? [1.4, 0] : style === 'dalles' ? [1.6, 0.06] : [1, 0.04], forme = (q = 0) => arrondi(r, x, y, ret + q, arr);
      // Halo de la couleur du camp, puis la case elle-même.
      r.save(); r.shadowColor = coul(0.12, 0.9); r.shadowBlur = 9; forme(); r.fillStyle = coul(); r.fill(); r.restore();
      const d = r.createLinearGradient(x - 6, y - LY, x + 6, y + LY); d.addColorStop(0, coul(style === 'tactique' ? 0 : 0.1)); d.addColorStop(1, coul(style === 'tactique' ? 0 : -0.07)); forme(); r.fillStyle = d; r.fill(); r.save(); forme(); r.clip();
      if (style === 'dalles') for (let n = 0; n < 9; n++) { r.fillStyle = coul((alea(n) - 0.5) * 0.18, 0.45, -0.15); tache(r, x + (alea(n + 10) - 0.5) * 42, y + (alea(n + 20) - 0.5) * 20, 4 + 7 * alea(n + 30), 2 + 3 * alea(n + 40), alea(n + 50)); }
      if (style === 'jardin') { // un parterre serré : coquelicots ou bleuets
        r.fillStyle = teinte(105, 0.4, 0.2, 0.5); tache(r, x, y, LX, LY); for (let n = 0; n < 46; n++) { const u = (n % 7 + 0.5 + (alea(n) - 0.5) * 0.9) / 7 * 2 - 1, v = ((n / 7 | 0) + 0.5 + (alea(n + 60) - 0.5) * 0.9) / 7 * 2 - 1, fx = x + (u + v) * LX / 2, fy = y + (u - v) * LY / 2, t = 1.9 + 0.7 * alea(n + 120); r.fillStyle = coul(-0.16); tache(r, fx + 0.4, fy + 0.7, t * 1.1, t * 0.72); r.fillStyle = coul(0.02 + 0.14 * alea(n + 180)); tache(r, fx, fy, t, t * 0.66); r.fillStyle = camp ? '#eaf4ff' : '#3a1208'; tache(r, fx, fy - 0.1, 0.5, 0.36); }
      }
      if (style === 'fondu') { losange(r, x, y - 0.5, 9); r.fillStyle = coul(0.12, 0.4); r.fill(); }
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
  function combler(cases, sources, { genre, densite = 100, blocs = 0, eau = null, falaises = [], terre = () => true }) {
    if (genre === 'rien' || genre === 'coupe') return []; const Q = 4, l = [], cle = (x, y, q = Q) => Math.round(x / q) * 8192 + Math.round(y / q), interdit = new Set();
    for (const { genre: g, x, y } of cases) if (g !== DEHORS) for (let v = -LY - 2 - (g === BLOC ? blocs : 0); v <= LY + 6; v += Q) for (let u = -LX - 3; u <= LX + 3; u += Q) if (Math.abs(u) / (LX + 3) + Math.max(0, Math.abs(v + (g === BLOC && v < 0 ? blocs : 0)) - 1) / (LY + 2) <= 1) interdit.add(cle(x + u, y + v));
    for (const { eau: e, x, y0 } of cases) if (e) for (let v = -LY; v <= LY; v += Q) for (let u = -LX; u <= LX; u += Q) if (Math.abs(u) / LX + Math.abs(v) / LY <= 1) interdit.add(cle(x + u, y0 + v));
    const pris = (x, y) => interdit.has(cle(x, y)) || (!!eau && eau.niveau(x, y) > 0.1), part = (pts, x, y, k, f, saut = 1) => { let n = 0, t = 0; for (let i = 0; i < pts.length; i += saut) { t++; if (f(x + pts[i][0] * k, y + pts[i][1] * k)) n++; } return t ? n / t : 1; };
    // Même compte, mais arrêté dès que la limite est passée : sur un grand décor, presque toutes les places sont refusées après quelques points.
    const depasse = (pts, x, y, k, f, max, saut = 1) => { const t = Math.ceil(pts.length / saut); let n = 0; for (let i = 0; i < pts.length; i += saut) if (f(x + pts[i][0] * k, y + pts[i][1] * k) && ++n / t > max) return true; return false; };
    const rang = (x, y) => cases.reduce((m, c, i) => { const d = Math.hypot(c.x - x, (c.y0 - y) * 2); return d < m[1] ? [i, d] : m; }, [0, Infinity])[0], dehors = (x, y) => cases[rang(x, y)]?.genre === DEHORS;
    const caches = sources.map((s, n) => ({ ...s, n })).filter((s) => s.cache && s.points.length), grands = caches.filter((s) => s.aire >= GRAND), trous = [...grands, ...caches.filter((s) => s.aire < GRAND && dehors(s.x, s.y))];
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
    let choix = [...vus.values()].filter((s) => s.plante); if (!choix.length) choix = [...vus.values()].filter((s) => s.fois > 1); if (!choix.length) return l;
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
  function ambiance(cases, sources, { force, blocs = 0, eau = null, falaises = [], deja = [], terre = () => true }) {
    if (!(force > 0)) return []; const Q = 4, cle = (x, y, q = Q) => Math.round(x / q) * 8192 + Math.round(y / q), jouable = new Set(), l = [];
    for (const { genre: g, x, y } of cases) if (g === SOL || g === TROU) for (let v = -LY; v <= LY; v += 2) for (let u = -LX; u <= LX; u += 2) if (Math.abs(u) / LX + Math.abs(v) / LY <= 0.94) jouable.add(cle(x + u, y + v));
    const part = (s, x, y, k, f) => { let n = 0; for (const [u, v] of s.points) if (f(x + u * k, y + v * k)) n++; return n / s.points.length; }, gene = (x, y) => jouable.has(cle(x, y)), mouille = (x, y) => !!eau && eau.niveau(x, y) > 0.1;
    const vus = new Map(); sources.forEach((s, n) => { if (s.seule || s.points.length < 20 || s.haut < 10 || s.aire >= GRAND) return; const v = vus.get(s.image); if (v) { v.fois++; v.cache ||= s.cache; } else { let a = Infinity, b = -Infinity, bas = -Infinity; for (const [u, w] of s.points) { a = Math.min(a, u); b = Math.max(b, u); bas = Math.max(bas, w); } vus.set(s.image, { ...s, n, fois: 1, large: b - a, milieu: (a + b) / 2, bas }); } });
    const tous = [...vus.values()], retires = tous.filter((s) => s.cache), autres = tous.filter((s) => !s.cache && (s.plante || s.fois > 1)), choix = retires.length > 2 ? retires : [...retires, ...autres.slice(0, 6)]; if (!choix.length) return [];
    // Essaie quelques décors, du plus grand au plus petit, et garde le premier qui ne gêne rien.
    const poser = (id, x, y, haut, large, min, bloc, f) => { for (let i = 0; i < 6; i++) { const s = choix[(hasard(id, 1410 + i) * choix.length) | 0]; for (let k = Math.min(0.8, haut / s.haut, large / s.large); k * s.haut >= min; k *= 0.84) { const px = x - s.milieu * k, py = y - s.bas * k; if (part(s, px, py, k, gene) > 0.03 || (f && part(s, px, py, k, f) > 0.02)) continue; return { n: s.n, x: px, y: py, k, bloc }; } } return null; };
    cases.forEach(({ genre: g, x, y }, c) => { if (g !== BLOC || hasard(c, 1400) > 0.25 + 0.7 * force / 100) return; const deux = force > 60 && hasard(c, 1401) > 0.55; for (const s of deux ? [-1, 1] : [0]) { const p = poser(c * 3 + s, x + s * 9 + (hasard(c, 1402 + s) - 0.5) * 6, y - blocs + 4 + s * 1.5, deux ? 20 : 30, deux ? 20 : 36, 9, c); if (p) l.push({ ...p, rang: c + 0.02 + s * 0.01 }); } });
    // Les vides : du décor (ni eau, ni falaise), près du terrain, que rien ne couvre déjà.
    const sols = cases.filter((k) => k.genre === SOL), plein = new Set([...falaises, ...sources.filter((s) => !s.cache)].flatMap((s) => s.points.map(([u, v]) => cle(s.x + u, s.y + v, 14)))), poses = deja.map((d) => [d.x, d.y, 46]); for (const d of deja) for (const [u, v] of sources[d.n].points) plein.add(cle(d.x + u * d.k, d.y + v * d.k, 14));
    cases.forEach((k, c) => { if (k.genre !== DEHORS || k.eau || k.y0 < 20 || ![[0, 4], [-18, 4], [18, 4]].every(([u, v]) => terre(k.x + u, k.y0 + v)) || hasard(c, 1403) > 0.5 * force / 100 || [[0, 0], [-16, 6], [16, 6], [0, 16], [0, -10]].some(([u, v]) => mouille(k.x + u, k.y0 + v)) || plein.has(cle(k.x, k.y0, 14)) || !sols.some((s) => Math.hypot(s.x - k.x, (s.y - k.y0) * 2) < 150)) return; if (poses.some(([u, v, d]) => Math.hypot(u - k.x, (v - k.y0) * 1.7) < d)) return;
      const p = poser(c * 3 + 2, k.x + (hasard(c, 1404) - 0.5) * 16, k.y0 + 4, 40, 44, 12, undefined, (x, y) => mouille(x, y) || cases.some((b) => b.genre === BLOC && Math.abs(b.x - x) / LX + Math.abs(b.y - blocs / 2 - y) / (LY + blocs / 2) < 1)); if (p) { poses.push([k.x, k.y0, 52]); l.push({ ...p, rang: c + 0.03 }); } });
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
  function decouper(g, cases, blocs) { g.save(); g.globalCompositeOperation = 'destination-out'; g.shadowColor = '#000'; g.shadowBlur = 5; g.fillStyle = '#000'; g.beginPath(); for (const { genre, x, y } of cases) if (genre !== DEHORS) { const h = genre === BLOC ? blocs : 0, a = LX + 1, b = LY + 0.6; g.moveTo(x - a, y); g.lineTo(x - a, y - h); g.lineTo(x, y - h - b); g.lineTo(x + a, y - h); g.lineTo(x + a, y); g.lineTo(x, y + b); g.closePath(); } g.fill(); g.restore(); }

  // Variations de « Couleurs de la carte » : chacune part de la couleur calmée de la case. vers : tire la teinte vers une autre, par le plus court chemin.
  const vers = (h, but, part) => h + (((but - h + 540) % 360) - 180) * part, CARTES = {
    vive: ([h, s, l], m) => [h, borne(s * 1.4 + 0.05, 0, 0.78), m + (l - m) * 1.25],
    doree: ([h, s, l]) => [vers(h, 42, 0.5), borne(s * 0.92 + 0.05, 0, 0.52), l + 0.01],
    fraiche: ([h, s, l]) => [vers(h, 158, 0.36), borne(s * 1.02 + 0.03, 0, 0.55), l],
    pastel: ([h, s, l], m) => [h, borne(s * 0.85 + 0.06, 0, 0.5), 0.735 + (l - m) * 0.6],
    profonde: ([h, s, l], m) => [vers(h, 130, 0.08), borne(s * 1.25 + 0.03, 0, 0.7), borne(m - 0.15, 0.2, 0.42) + (l - m)],
    bicolore: ([h, s, l], m, i) => [vers(h, i ? 44 : 140, 0.28), borne(s * 1.15 + 0.04, 0, 0.66), l + (i ? 0.045 : -0.045)],
  };
  // Matières au choix pour les carreaux : teinte et couleur, la clarté suit la carte.
  const MATIERES = { pierre: [40, 0.14, 0.7], sable: [42, 0.44, 0.66], mousse: [86, 0.36, 0.44], ardoise: [214, 0.13, 0.42] }, SAISONS = { automne: [47, 0.42, 0.5], zen: [42, 0.36, 0.74] };

  // Dessine tout ce qui se pose sur la carte, fond transparent. g est déjà placé : (0, 0) est le centre de la première case. toile() rend un calque vide de même taille, déjà placé pareil.
  // sol : petite image du vrai sol ; eau : masque d'eau du jeu ; tous deux facultatifs. neige : vrai quand le jeu en couvre le sol ; manteau : sa neige, à découper sur la rive. relief : calque des obstacles, posé par-dessus les surlignages du jeu. Rend de quoi dessiner les zones ensuite. o : réglages du style (programme/tactique.mjs), tous présents.
  function dessiner(g, cases, largeur, { style, sol, eau, neige, manteau, toile, relief, o }) {
    const bord = rive(eau), { cases: teintes, vrais, moyenne, vraie } = couleurs(cases, largeur, sol, o, bord), pas = PAS(largeur), ordre = cases.map((_, c) => c).filter((c) => cases[c].genre !== DEHORS).sort((a, b) => cases[a].y0 - cases[b].y0 || a - b);
    const z = { g, cases, pas, o, toile, ordre, teintes, vrais, moyenne, vraie, rive: bord, neige, style, r: relief ?? g, haie: o.saison === 'automne' ? [28, 0.55] : [118, 0.42], entieres: o.rive === 'entieres', ponts: new Set(), langues: new Set(), t: (c, dl = 0, a = 1, ds = 0) => teinte(teintes[c][0], teintes[c][1] + ds, teintes[c][2] + dl, a) };
    const fixe = (style === 'fondu' && MATIERES[o.teinte]) || (style === 'jardin' && SAISONS[o.saison]); if (fixe) { const f = ([, , l]) => [fixe[0], borne(fixe[1] * (o.couleur ?? 100) / 100, 0, 0.9), borne(fixe[2] + (l - moyenne[2]) * 0.7 + (o.clarte ?? 0) / 100, 0.1, 0.92)]; z.teintes = teintes.map(f); z.moyenne = f(moyenne); z.t = (c, dl = 0, a = 1, ds = 0) => teinte(z.teintes[c][0], z.teintes[c][1] + ds, z.teintes[c][2] + dl, a); }
    const variante = style === 'fondu' && CARTES[o.teinte]; if (variante) { const m = moyenne[2], gris = (o.couleur ?? 100) / 100, f = (v, c) => { const r = variante(v, m, c === undefined ? 0 : impaire(cases[c])); return [(r[0] + 360) % 360, r[1] * Math.min(1, gris), borne(r[2], 0.08, 0.92)]; }; z.teintes = teintes.map(f); z.moyenne = f(moyenne); z.t = (c, dl = 0, a = 1, ds = 0) => teinte(z.teintes[c][0], z.teintes[c][1] + ds, z.teintes[c][2] + dl, a); }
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
  return { DEHORS, SOL, BLOC, TROU, lire, etangs, dessiner, zones, ombres, combler, ambiance, salle, masqueHerbes, decoupes, decouper, GRAND, SOLEIL };
})();

