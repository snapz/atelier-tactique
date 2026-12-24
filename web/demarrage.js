// Version web de l'atelier : ouvre l'atelier dans la page elle-même, puis la fenêtre du jeu, puis la page normale.
import { BASE, appeler, brancher } from './noeud.js';

const attente = document.getElementById('attente');
try {
  if (!navigator.serviceWorker) throw new Error('Ouvre cette page par son adresse en https (ou localhost), dans une fenêtre normale : ni en double-cliquant sur le fichier, ni en navigation privée.');
  const presentes = new Set(await (await fetch(BASE + 'donnees/presentes.json')).json());
  // Les fichiers du jeu sont dans « jeu/ », à côté de la page. Seules les cartes copiées avec leur décor sont proposées.
  const lire = async (u) => { const p = new URL(u).pathname, r = await fetch(BASE + 'jeu' + p); return p === '/converted/world/index.json' && r.ok ? new Response(JSON.stringify(Object.fromEntries(Object.entries(await r.json()).filter(([id]) => presentes.has(Number(id)))))) : r; };
  const { ouvrirAtelier } = await import('../programme/atelier.mjs'); await ouvrirAtelier({ site: 'https://jeu.invalid', lire });
  window.atelierWeb = { appeler, brancher }; const demander = window.fetch;
  window.fetch = async (u, x) => { if (!String(u).startsWith('/atelier/')) return demander.call(window, u, x); const r = await appeler(String(u), x); return new Response(r.corps, { status: r.status, headers: r.headers }); };
  await navigator.serviceWorker.register(BASE + 'sw.js', { updateViaCache: 'none' }); await navigator.serviceWorker.ready;
  document.getElementById('jeu').src = 'jeu.html?jeu=a'; await import('../programme/atelier.js');
} catch (e) { attente.hidden = false; attente.textContent = 'L’atelier ne s’ouvre pas. ' + e.message; throw e; }
