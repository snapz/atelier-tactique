// Version web de l'atelier : le peu de Node dont atelier.mjs a besoin, refait pour le navigateur. Les fichiers vivent en mémoire, le « serveur » est appelé directement par la page : rien n'écoute sur le réseau.
export const BASE = new URL('../', import.meta.url).pathname;
const dec = new TextDecoder(), enc = new TextEncoder(), fichiers = new Map(), GARDE = 'atelier:memoire';

export class Tampon extends Uint8Array {
  static from(x) { if (typeof x === 'string') { const b = enc.encode(x); return new Tampon(b.buffer, b.byteOffset, b.length); } return new Tampon(x); }
  static alloc(n) { return new Tampon(n); }
  static concat(l) { const t = new Tampon(l.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of l) { t.set(x, i); i += x.length; } return t; }
  vue() { return new DataView(this.buffer, this.byteOffset, this.byteLength); }
  readUInt16BE(i) { return this.vue().getUint16(i); }
  writeBigUInt64BE(v, i) { this.vue().setBigUint64(i, v); }
  toString() { return dec.decode(this); }
}
globalThis.Buffer ??= Tampon; globalThis.process ??= { argv: [], env: {}, platform: 'web' };

// node:url et node:path
export const fileURLToPath = (u) => decodeURIComponent(new URL(u).pathname);
export const join = (...l) => { const r = []; for (const x of l.join('/').split('/')) if (x === '..') r.pop(); else if (x && x !== '.') r.push(x); return '/' + r.join('/'); };
export const dirname = (f) => f.slice(0, f.lastIndexOf('/')) || '/';

// node:fs. Seule la mémoire de l'atelier (favoris et thèmes) est gardée d'une visite à l'autre, dans le navigateur.
const RACINE = decodeURIComponent(BASE), MEMOIRE = join(RACINE, 'donnees/atelier/memoire.json');
export const existsSync = (f) => fichiers.has(f), mkdirSync = () => {}, readdirSync = () => [], rmSync = (f) => { fichiers.delete(f); };
export const readFileSync = (f, code) => { const b = fichiers.get(f); if (!b) throw new Error('fichier absent : ' + f); return code ? b.toString() : b; };
export const writeFileSync = (f, x) => { fichiers.set(f, Tampon.from(x)); };
export const renameSync = (a, b) => { fichiers.set(b, fichiers.get(a)); fichiers.delete(a); if (b === MEMOIRE) try { localStorage.setItem(GARDE, fichiers.get(b).toString()); } catch {} };
await Promise.all(['script/plateau.js', 'reglages/places.json', 'donnees/cartes.json'].map(async (f) => { const r = await fetch(BASE + f); if (!r.ok) throw new Error('fichier absent : ' + f); writeFileSync(join(RACINE, f), await r.text()); }));
try { const m = localStorage.getItem(GARDE); if (m) writeFileSync(MEMOIRE, m); } catch {}

export const execFile = () => {}; // node:child_process
export const createHash = () => ({ update() { return this; }, digest: () => '' }); // node:crypto : ne sert qu'à la poignée de main, inutile ici

// node:http
let serveur = null;
export function createServer(repondre) { const suites = {}; let port = 0; return (serveur = { repondre, suites, on(n, f) { suites[n] = f; }, once() {}, listen(p, _, f) { port = p; queueMicrotask(f); }, address: () => ({ port }), closeAllConnections() {}, close(f) { f?.(); } }); }
const entetes = () => { const host = 'localhost:' + serveur.address().port; return { host, origin: 'http://' + host, 'sec-websocket-key': '' }; };
export const appeler = (url, { method = 'GET', headers = {}, body = '' } = {}) => new Promise((bien) => {
  const q = { url, method, headers: { ...entetes(), ...Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v])) }, async *[Symbol.asyncIterator]() { if (body) yield body; } };
  const r = { headersSent: false, writeHead(n, h) { Object.assign(r, { headersSent: true, n, h }); }, end(x = '') { bien({ status: r.n ?? 200, headers: r.h ?? {}, corps: String(x) }); } }; serveur.repondre(q, r);
});
// Une liaison du jeu. recevoir : les octets de chaque message ; fini : la liaison est coupée par l'atelier.
export function brancher(url, recevoir, fini) {
  const suites = { data: [], close: [], error: [] }, p = { destroyed: false, on(n, f) { suites[n]?.push(f); }, end() { p.destroy(); }, destroy() { if (p.destroyed) return; p.destroyed = true; for (const f of suites.close) f(); fini(); },
    write(d) { if (typeof d === 'string') return; const n = d[1] & 127; recevoir(d.subarray(n === 126 ? 4 : n === 127 ? 10 : 2)); } }; // le premier texte est la poignée de main
  serveur.suites.upgrade({ url, headers: entetes() }, p);
  return { fermer: () => p.destroy(), envoyer(x) { const d = Tampon.from(x), n = d.length; for (const f of suites.data) f(Tampon.concat([Tampon.from(n < 126 ? [0x81, n | 128, 0, 0, 0, 0] : [0x81, 254, n >> 8, n & 255, 0, 0, 0, 0]), d])); } };
}
