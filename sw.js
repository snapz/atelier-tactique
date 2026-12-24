// Version web de l'atelier : le jeu demande ses fichiers à la racine du site (« /converted/… ») ; ils sont en fait dans « jeu/ », à côté de la page. Rien ne part ailleurs.
const BASE = new URL('./', self.location).pathname, ICI = new Set(['', 'index.html', 'jeu.html', 'sw.js', 'web', 'programme', 'script', 'reglages', 'donnees', 'jeu']), SON = /\/audio\/|\.(?:mp3|ogg|wav|m4a|mp4|webm)$/i;
const DEDANS = ['web/dans-le-jeu.js', 'script/plateau.js', 'script/tactique.js', 'programme/atelier-jeu.js'].map((f) => `<script src="${BASE}${f}"></script>`).join('');
const REGLES = "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; media-src 'none'; worker-src 'self' blob:; object-src 'none'; frame-ancestors 'self'; base-uri 'none'; form-action 'self'";
self.addEventListener('install', () => self.skipWaiting()); self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
async function page() { const r = await fetch(BASE + 'jeu/index.html'); return new Response((await r.text()).replace('<head>', () => '<head>' + DEDANS), { status: r.status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': REGLES } }); }
// Réponse refaite à neuf : sinon le navigateur retient l'adresse dans « jeu/ », et le même module du jeu serait chargé deux fois.
// Un décor qui manque devient une image vide : sinon le jeu renonce à toute la carte. Pas pour les « ~99 », que le jeu sait remplacer.
const VIDE = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='), (c) => c.charCodeAt(0));
async function fichier(p) { const r = await fetch(BASE + 'jeu/' + p); if (r.status === 404 && /^converted\/terrain\/tiles\/(?!.*~9\d\.)/.test(p)) return new Response(new Uint8Array([...VIDE]), { headers: { 'Content-Type': 'image/png' } }); return new Response(r.body, { status: r.status, headers: { 'Content-Type': p.endsWith('.wasm') ? 'application/wasm' : r.headers.get('Content-Type') ?? 'application/octet-stream' } }); }
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url); if (u.origin !== self.location.origin) return; const p = u.pathname.startsWith(BASE) ? u.pathname.slice(BASE.length) : u.pathname.slice(1);
  if (p === 'jeu.html') return e.respondWith(page()); if (ICI.has(p.split('/')[0])) return;
  if (e.request.method !== 'GET') return e.respondWith(new Response(null, { status: 204 })); // les mesures que le jeu envoie à son site
  e.respondWith(SON.test(u.pathname) ? new Response('', { status: 404 }) : fichier(p));
});
