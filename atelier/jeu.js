// Dans la page du vrai jeu, à la suite de plateau.js et tactique.js : entre tout seul, pose notre mode tactique, et laisse l'atelier commander.
/* global Plateau, Tactique */
(() => {
  // Jamais de son : la demande est arrêtée ici, avant de partir. Refusée seulement par le serveur, Internet Download Manager l'attrape au passage et ouvre sa fenêtre. Les balises audio et vidéo, elles, sont bloquées par la protection de la page (media-src, sw.js).
  const SON = /\/audio\/|\.(?:mp3|ogg|wav|m4a|mp4|webm)(?:[?#]|$)/i, demander = window.fetch;
  window.fetch = function (u, ...x) { return SON.test(String(u?.url ?? u)) ? Promise.resolve(new Response('', { status: 404 })) : demander.call(window, u, ...x); };
  // Pas de voix de synthèse non plus, d'où qu'elle vienne.
  if (window.speechSynthesis) window.speechSynthesis.speak = () => {};
  const D = document, nom = new URLSearchParams(location.search).get('jeu') === 'b' ? 'b' : 'a', attendre = (f) => new Promise((r) => { const m = setInterval(() => { const x = f(); if (x) { clearInterval(m); r(x); } }, 50); });
  const bouton = () => D.querySelector('#tactical'), allume = () => bouton()?.getAttribute('aria-pressed') === 'true', combat = () => { const n = D.querySelector('#fight-controls'); return !!n && !n.hidden; };
  let voulu = { style: 'officiel', options: {} }, nue = false, garde = 0, derniere = -1, gdm = '', cases = null;
  const avant = window.__PIXI_APP_INIT__; window.__PIXI_APP_INIT__ = (a, v) => { atelier.applis.push(a); return avant?.(a, v); };
  const t = Tactique(window, Plateau, (texte) => { atelier.dit = texte; }), atelier = window.atelier = {
    dit: '', pret: false, applis: [], carte(p) { gdm = p; cases = null; t.carte(p); }, regler(r) { voulu = r; if (!nue) t.regler(r); },
    // Carte nue : ni notre mode tactique, ni celui du jeu.
    nue(oui) { nue = oui; clearInterval(garde); t.regler(oui ? { style: 'officiel', options: {} } : voulu); const poser = () => { if (combat() && bouton() && (nue ? allume() : voulu.style === 'officiel' && !allume())) bouton().click(); }; if (oui) garde = setInterval(poser, 250); else setTimeout(poser, 150); },
    // La carte demandée est-elle dessinée ? 'oui', 'non', ou 'officiel' si notre dessin n'a pas pu se poser.
    affichee() { const mode = D.querySelector('canvas[data-terrain-mode]')?.dataset.terrainMode; if (!mode || !combat()) return 'non'; if (nue) return mode === 'normal' ? 'oui' : 'non'; if (voulu.style === 'officiel') return mode === 'tactical' ? 'oui' : 'non'; return atelier.dit.startsWith('Affiché') ? 'oui' : /^Le jeu a changé/.test(atelier.dit) ? 'officiel' : 'non'; },
    // La carte telle qu'elle est à l'écran, en image. Le jeu ne garde pas son dessin : on le relit juste après l'avoir fait refaire. terrain : ne garder que le plateau et un peu de son bord.
    photo(terrain) {
      const c = D.querySelector('canvas[data-terrain-mode]'), a = atelier.applis.find((x) => x.canvas === c); if (!a) throw new Error('la carte n’est pas prête'); a.renderer.render(a.stage); let [x, y, l, h] = [0, 0, c.width, c.height];
      if (terrain && gdm) { const g = gdm.split('|'), monde = a.stage.children[0].children[0], q = c.width / a.screen.width, p = monde.toGlobal({ x: -40, y: -30 }), r = monde.toGlobal({ x: (+g[4] - 1) * 53 + 40, y: (+g[5] - 1) * 27 + 26 }); x = Math.max(0, Math.round(p.x * q)); y = Math.max(0, Math.round(p.y * q)); l = Math.min(c.width, Math.round(r.x * q)) - x; h = Math.min(c.height, Math.round(r.y * q)) - y; }
      const t = D.createElement('canvas'); t.width = l; t.height = h; const g = t.getContext('2d'); g.fillStyle = '#14181a'; g.fillRect(0, 0, l, h); g.drawImage(c, x, y, l, h, 0, 0, l, h); return t;
    },
    // Des photos de la même carte, l'une après l'autre, chacune avec son réglage (« nue » : sans mode tactique). Tout est remis comme avant.
    async vues(liste, terrain) {
      const voulait = voulu, etait = nue, mode = () => D.querySelector('canvas[data-terrain-mode]')?.dataset.terrainMode, pause = (ms) => new Promise((r) => setTimeout(r, ms)), l = [], OFF = { style: 'officiel', options: {} };
      try {
        for (const v of liste) {
          const nu = v === 'nue', nous = !nu && v.style !== 'officiel', r = nous ? v : OFF, pret = () => (nous ? atelier.dit.startsWith('Affiché') && mode() !== 'tactical' : (mode() === 'tactical') === !nu); if (nous) { atelier.nue(false); t.regler(OFF); await pause(300); } // on repasse par l'officiel : sinon rien ne dit que le nouveau style est dessiné
          atelier.regler(r); atelier.nue(nu); for (let i = 0; i < 80 && !pret(); i++) await pause(100); if (!pret()) throw new Error('une des maps ne s’affiche pas'); await pause(900); l.push(atelier.photo(terrain));
        } return l;
      } finally { voulu = voulait; atelier.nue(etait); if (!etait) t.regler(voulait); }
    },
    // La mini-carte du jeu, à sa place d'origine, où le combat affiche d'habitude un panneau vide. La page la dessine et l'anime (monde.js).
    carteMonde() {
      const zone = D.querySelector('#hud-info'); if (!zone) return null; let m = zone.querySelector('#atelier-monde');
      if (!m) { m = D.createElement('div'); m.id = 'atelier-monde'; const c = D.createElement('canvas'), n = D.createElement('span'), b = D.createElement('button'); b.type = 'button'; b.textContent = '⤢ Agrandir'; b.title = 'Ouvrir la carte du monde en grand'; b.onclick = () => window.parent.atelierPage.ouvrirMonde(); m.append(c, n, b); zone.append(m); }
      return { toile: m.firstChild, dire(t) { m.children[1].textContent = t; } };
    },
    // Une ligne dans le chat du jeu : en haut (journal) ou en bas. liens : [texte, action], cliquables.
    ecrire(texte, journal, liens) {
      const l = D.querySelector(journal ? '#fight-messages' : '#messages'); if (!l) return; const n = D.createElement('li'); n.className = 'atelier-dit'; n.textContent = texte;
      for (const [t, f] of liens) { const b = D.createElement('button'); b.type = 'button'; b.textContent = t; b.onclick = f; n.append(b); } l.append(n); while (l.children.length > 80) l.firstChild.remove(); l.scrollTop = l.scrollHeight;
    },
    seule(oui) { D.documentElement.classList.toggle('seule', oui); window.dispatchEvent(new Event('resize')); },
  };
  // La case sous la souris, ou -1 hors du plateau.
  const sousSouris = (e) => {
    const c = D.querySelector('canvas[data-terrain-mode]'), a = atelier.applis.find((x) => x.canvas === c), monde = a?.stage.children[0]?.children[0]; if (!monde || !gdm) return -1; const g = gdm.split('|'); cases ??= Plateau.lire(g[11], +g[4]);
    const b = c.getBoundingClientRect(), p = monde.toLocal({ x: (e.clientX - b.left) * a.screen.width / b.width, y: (e.clientY - b.top) * a.screen.height / b.height }); return cases.findIndex((k) => k.genre === Plateau.SOL && Math.abs(p.x - k.x) / 26.5 + Math.abs(p.y - k.y) / 13.5 <= 1);
  };
  // Tous les persos se prennent et se glissent à la souris ou au doigt : la page décide, le clic n'arrive pas au jeu.
  for (const n of ['pointerdown', 'pointermove', 'pointerup', 'mousedown', 'mouseup', 'click']) window.addEventListener(n, (e) => {
    if (!combat() || e.button > 0 || e.target !== D.querySelector('canvas[data-terrain-mode]') || (n === 'pointermove' && e.buttons !== 1)) return; e.stopImmediatePropagation(); if (n !== 'pointerdown' && n !== 'pointermove') return;
    const c = sousSouris(e); if (c < 0 || (c === derniere && n === 'pointermove')) return; derniere = c; window.parent.atelierPage?.toucher(nom, c, n === 'pointermove');
  }, true);
  // L'écran du jeu reste entier, à ses proportions d'origine. « Carte seule » cache tout le reste, si on le demande.
  const style = D.createElement('style'); style.textContent = 'html.seule #game-view>:not(#game-stage),html.seule #game-stage>:not(#board){display:none!important}html.seule #game-view,html.seule #game-stage,html.seule #board{position:fixed!important;inset:0!important;width:100vw!important;height:100vh!important;max-width:none!important;max-height:none!important;margin:0!important;transform:none!important}'; style.textContent += 'canvas[data-terrain-mode]{touch-action:none}#hud-info{position:relative}#atelier-monde{position:absolute;inset:24px 0 0 0;z-index:30;overflow:hidden}#atelier-monde canvas{position:absolute;inset:0;width:100%;height:100%}#atelier-monde span{position:absolute;left:6px;bottom:6px;max-width:calc(100% - 12px);padding:2px 9px;border-radius:7px;background:rgb(20 50 74 / .9);color:#fff;font:600 15px/1.35 sans-serif;pointer-events:none}#atelier-monde span:empty{display:none}#atelier-monde button{position:absolute;right:7px;top:7px;border:1px solid #fffaea;border-radius:8px;background:#cc4d00;color:#fff;font:700 15px/1 sans-serif;padding:7px 11px;cursor:pointer}#atelier-monde button:hover{background:#a83d00}#chat-online,#status{visibility:hidden}.atelier-dit{color:#5a3d00!important;font-weight:600;padding:2px 8px}.atelier-dit button{display:block;border:0;background:none;color:#0b6b70;font:inherit;text-decoration:underline;cursor:pointer;padding:2px 0;text-align:left}';
  window.addEventListener('submit', (e) => { if (e.target.id !== 'chat-form') return; e.preventDefault(); e.stopImmediatePropagation(); const i = D.querySelector('#chat-input'), t = i.value; i.value = ''; window.parent.atelierPage.commande(t); }, true); D.head.append(style);
  (async () => {
    const f = await attendre(() => { const x = D.querySelector('#login-screen input[name=account]')?.form; return x && window.PIXI && !x.querySelector('[type=submit]').disabled ? x : null; });
    f.account.value = 'atelier-' + nom; f.password.value = 'atelier'; f.requestSubmit(); await attendre(() => D.body.classList.contains('game-playing') && !/login-active|choosing-character/.test(D.body.className)); atelier.pret = true;
  })();
})();
