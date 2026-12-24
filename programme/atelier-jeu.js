// Dans la page du vrai jeu, à la suite de plateau.js et tactique.js : entre tout seul, pose notre mode tactique, et laisse l'atelier commander.
/* global Plateau, Tactique */
(() => {
  // Jamais de son : la demande est arrêtée ici, avant de partir. Refusée seulement par le serveur, Internet Download Manager l'attrape au passage et ouvre sa fenêtre. Les balises audio et vidéo, elles, sont bloquées par la protection de la page (media-src, atelier.mjs).
  const SON = /\/audio\/|\.(?:mp3|ogg|wav|m4a|mp4|webm)(?:[?#]|$)/i, demander = window.fetch;
  window.fetch = function (u, ...x) { return SON.test(String(u?.url ?? u)) ? Promise.resolve(new Response('', { status: 404 })) : demander.call(window, u, ...x); };
  // Pas de voix de synthèse non plus, d'où qu'elle vienne.
  if (window.speechSynthesis) window.speechSynthesis.speak = () => {};
  const D = document, nom = new URLSearchParams(location.search).get('jeu') === 'b' ? 'b' : 'a', attendre = (f) => new Promise((r) => { const m = setInterval(() => { const x = f(); if (x) { clearInterval(m); r(x); } }, 50); });
  const bouton = () => D.querySelector('#tactical'), allume = () => bouton()?.getAttribute('aria-pressed') === 'true', combat = () => { const n = D.querySelector('#fight-controls'); return !!n && !n.hidden; };
  let voulu = { style: 'officiel', options: {} }, nue = false, garde = 0, libre = false, derniere = -1, gdm = '', cases = null;
  const avant = window.__PIXI_APP_INIT__; window.__PIXI_APP_INIT__ = (a, v) => { atelier.applis.push(a); return avant?.(a, v); };
  const t = Tactique(window, Plateau, (texte) => { atelier.dit = texte; }), atelier = window.atelier = {
    dit: '', pret: false, applis: [], carte(p) { gdm = p; cases = null; t.carte(p); }, regler(r) { voulu = r; if (!nue) t.regler(r); },
    // Carte nue : ni notre mode tactique, ni celui du jeu.
    nue(oui) { nue = oui; clearInterval(garde); t.regler(oui ? { style: 'officiel', options: {} } : voulu); const poser = () => { if (combat() && bouton() && (nue ? allume() : voulu.style === 'officiel' && !allume())) bouton().click(); }; if (oui) garde = setInterval(poser, 250); else setTimeout(poser, 150); },
    // Le perso libre suit la souris, bouton enfoncé, sur toutes les cases où l'on marche. Le clic n'arrive pas au jeu, qui n'accepte que ses cases de départ.
    libre(oui) { libre = oui; derniere = -1; },
    // La carte telle qu'elle est à l'écran, en image. Le jeu ne garde pas son dessin : on le relit juste après l'avoir fait refaire. terrain : ne garder que le plateau et un peu de son bord.
    photo(terrain) {
      const c = D.querySelector('canvas[data-terrain-mode]'), a = atelier.applis.find((x) => x.canvas === c); if (!a) throw new Error('la carte n’est pas prête'); a.renderer.render(a.stage); let [x, y, l, h] = [0, 0, c.width, c.height];
      if (terrain && gdm) { const g = gdm.split('|'), monde = a.stage.children[0].children[0], q = c.width / a.screen.width, p = monde.toGlobal({ x: -40, y: -30 }), r = monde.toGlobal({ x: (+g[4] - 1) * 53 + 40, y: (+g[5] - 1) * 27 + 26 }); x = Math.max(0, Math.round(p.x * q)); y = Math.max(0, Math.round(p.y * q)); l = Math.min(c.width, Math.round(r.x * q)) - x; h = Math.min(c.height, Math.round(r.y * q)) - y; }
      const t = D.createElement('canvas'); t.width = l; t.height = h; const g = t.getContext('2d'); g.fillStyle = '#14181a'; g.fillRect(0, 0, l, h); g.drawImage(c, x, y, l, h, 0, 0, l, h); return t;
    },
    // Trois photos de la même carte, l'une après l'autre : notre mode, celui du jeu, et la carte sans mode tactique. Tout est remis comme avant.
    async vues(liste) {
      const voulait = voulu, etait = nue, mode = () => D.querySelector('canvas[data-terrain-mode]')?.dataset.terrainMode, pause = (ms) => new Promise((r) => setTimeout(r, ms)), l = [];
      try { for (const v of liste) { atelier.regler(v === 'nous' ? voulait : { style: 'officiel', options: {} }); atelier.nue(v === 'nue'); if (v === 'nous') t.regler(voulait); const pret = () => (v === 'nous' ? atelier.dit.startsWith('Affiché') && mode() !== 'tactical' : (mode() === 'tactical') === (v === 'officiel')); for (let i = 0; i < 80 && !pret(); i++) await pause(100); if (!pret()) throw new Error('une des vues ne s’affiche pas'); await pause(900); l.push(atelier.photo(true)); } return l; }
      finally { voulu = voulait; atelier.nue(etait); if (!etait) t.regler(voulait); }
    },
    seule(oui) { D.documentElement.classList.toggle('seule', oui); window.dispatchEvent(new Event('resize')); },
  };
  // La case sous la souris, ou -1 hors du plateau.
  const sousSouris = (e) => {
    const c = D.querySelector('canvas[data-terrain-mode]'), a = atelier.applis.find((x) => x.canvas === c), monde = a?.stage.children[0]?.children[0]; if (!monde || !gdm) return -1; const g = gdm.split('|'); cases ??= Plateau.lire(g[11], +g[4]);
    const b = c.getBoundingClientRect(), p = monde.toLocal({ x: (e.clientX - b.left) * a.screen.width / b.width, y: (e.clientY - b.top) * a.screen.height / b.height }); return cases.findIndex((k) => k.genre === Plateau.SOL && Math.abs(p.x - k.x) / 26.5 + Math.abs(p.y - k.y) / 13.5 <= 1);
  };
  for (const n of ['pointerdown', 'pointermove', 'pointerup', 'mousedown', 'mouseup', 'click']) window.addEventListener(n, (e) => {
    if (!libre || e.button > 0 || e.target !== D.querySelector('canvas[data-terrain-mode]') || (n === 'pointermove' && e.buttons !== 1)) return; e.stopImmediatePropagation(); if (n !== 'pointerdown' && n !== 'pointermove') return;
    const c = sousSouris(e); if (c < 0 || (c === derniere && n === 'pointermove')) return; derniere = c; demander.call(window, '/atelier/aller', { method: 'POST', headers: { 'X-Atelier': '1' }, body: JSON.stringify({ jeu: nom, cellule: c }) }).catch(() => {});
  }, true);
  // L'écran du jeu reste entier, à ses proportions d'origine. « Carte seule » cache tout le reste, si on le demande.
  const style = D.createElement('style'); style.textContent = 'html.seule #game-view>:not(#game-stage),html.seule #game-stage>:not(#board){display:none!important}html.seule #game-view,html.seule #game-stage,html.seule #board{position:fixed!important;inset:0!important;width:100vw!important;height:100vh!important;max-width:none!important;max-height:none!important;margin:0!important;transform:none!important}'; D.head.append(style);
  (async () => {
    const f = await attendre(() => { const x = D.querySelector('#login-screen input[name=account]')?.form; return x && window.PIXI && !x.querySelector('[type=submit]').disabled ? x : null; });
    f.account.value = 'atelier-' + nom; f.password.value = 'atelier'; f.requestSubmit(); await attendre(() => D.body.classList.contains('game-playing') && !/login-active|choosing-character/.test(D.body.className)); atelier.pret = true;
  })();
})();
