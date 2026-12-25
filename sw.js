// Le jeu demande ses fichiers à la racine du site (« /converted/… ») ; ils sont en fait dans « jeu/ », à côté de la page. Rien ne part ailleurs.
const BASE = new URL('./', self.location).pathname, ICI = new Set(['', 'index.html', 'jeu.html', 'sw.js', 'apercu.jpg', 'atelier', 'programme', 'donnees', 'local', 'jeu']), SON = /\/audio\/|\.(?:mp3|ogg|wav|m4a|mp4|webm)$/i;
const DEDANS = ['liaison.js', 'plateau.js', 'tactique-jeu.js', 'jeu.js'].map((f) => `<script src="${BASE}atelier/${f}?v=1.2.0"></script>`).join('');
const REGLES = "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; media-src 'none'; worker-src 'self' blob:; object-src 'none'; frame-ancestors 'self'; base-uri 'none'; form-action 'self'";
self.addEventListener('install', () => self.skipWaiting()); self.addEventListener('activate', (e) => e.waitUntil(Promise.all([self.clients.claim(), caches.keys().then((l) => Promise.all(l.filter((n) => n.startsWith('jeu-') && n !== RESERVE).map((n) => caches.delete(n))))])));
async function page() { const r = await fetch(BASE + 'jeu/index.html', { cache: 'no-cache' }); return new Response((await r.text()).replace('<head>', () => '<head>' + DEDANS), { status: r.status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': REGLES } }); }
// Images et cartes du jeu déjà vues : gardées dans le navigateur, la visite suivante est bien plus rapide. Rien en local ; tout est repris quand le jeu ou l'atelier change de version.
const RESERVE = 'jeu-ba0c7fe4-1.2.0';
// Un décor qui manque devient une image vide : sinon le jeu renonce à toute la carte. Pas pour les « ~99 », que le jeu sait remplacer.
const VIDE = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVR4nGNgAAIAAAUAAXpeqz8AAAAASUVORK5CYII='), (c) => c.charCodeAt(0));
// La page suit le chargement : fichiers demandés, finis, et octets reçus, par petits paquets.
let compte = null; const noter = (quoi, n = 1) => { if (!compte) { compte = { lances: 0, finis: 0, octets: 0 }; setTimeout(async () => { const x = compte; compte = null; for (const c of await self.clients.matchAll({ type: 'window', includeUncontrolled: true })) c.postMessage(x); }, 80); } compte[quoi] += n; };
// Réponse refaite à neuf : sinon le navigateur retient l'adresse dans « jeu/ », et le même module du jeu serait chargé deux fois.
async function fichier(p, e) {
  noter('lances'); const u = BASE + 'jeu/' + p, garder = RESERVE && p.startsWith('converted/'); let r = garder ? await caches.match(u, { cacheName: RESERVE }).catch(() => null) : null; const gardee = !!r;
  try { r ??= await fetch(u, garder ? { cache: 'no-cache' } : {}); } catch (x) { noter('finis'); throw x; }
  if (r.status === 404 && /^converted\/terrain\/tiles\/(?!.*~9\d\.)/.test(p)) { noter('finis'); return new Response(new Uint8Array(VIDE), { headers: { 'Content-Type': 'image/png' } }); }
  if (garder && !gardee && r.ok) { const copie = r.clone(); e.waitUntil(caches.open(RESERVE).then((c) => c.put(u, copie)).catch(() => {})); }
  const suivi = r.body?.pipeThrough(new TransformStream({ transform(x, c) { if (!gardee) noter('octets', x.length); c.enqueue(x); }, flush() { noter('finis'); } })); if (!suivi) noter('finis');
  return new Response(suivi ?? null, { status: r.status, headers: { 'Content-Type': p.endsWith('.wasm') ? 'application/wasm' : r.headers.get('Content-Type') ?? 'application/octet-stream' } });
}
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url); if (u.origin !== self.location.origin) return; const p = u.pathname.startsWith(BASE) ? u.pathname.slice(BASE.length) : u.pathname.slice(1);
  if (p === 'jeu.html') return e.respondWith(page()); if (ICI.has(p.split('/')[0])) return;
  if (e.request.method !== 'GET') return e.respondWith(new Response(null, { status: 204 })); // les mesures que le jeu envoie à son site
  e.respondWith(SON.test(u.pathname) ? new Response('', { status: 404 }) : fichier(p, e));
});
